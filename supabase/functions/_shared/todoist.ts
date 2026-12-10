// Todoist API v1 client and the two sync directions. Sync is best-effort: anything missed is
// caught by the next pull (app load, webhook) or push (next write, app load).
import { planIndex, planTasks } from '../../../src/game/logic.ts'
import type { Day } from '../../../src/game/types.ts'
import { complete, dayOf, TASK_COLS, uncomplete } from './game.ts'
import { type Command, diff, fromItem, type Item, type LinkedTask, parentsFirst, pushCommands, snapshotOf, dueDay } from './mapping.ts'
import { check, db } from './server.ts'

const API = Deno.env.get('TODOIST_API_URL') ?? 'https://api.todoist.com'
export const CLIENT_ID = Deno.env.get('TODOIST_CLIENT_ID') ?? ''
const CLIENT_SECRET = Deno.env.get('TODOIST_CLIENT_SECRET') ?? ''

export interface Account {
  user_id: string
  todoist_user_id: string
  access_token: string
  refresh_token: string | null
  expires_at: string | null
  sync_token: string
  projects: Record<string, string>
  inbox_id: string | null
}

const ACCOUNT_COLS = 'user_id,todoist_user_id,access_token,refresh_token,expires_at,sync_token,projects,inbox_id'

export async function account(match: { user_id: string } | { todoist_user_id: string }): Promise<Account | null> {
  const [k, v] = Object.entries(match)[0]
  return check(await db.from('todoist_accounts').select(ACCOUNT_COLS).eq(k, v).maybeSingle()) as Account | null
}

// ---------- HTTP ----------

/** HMAC-SHA256 (base64) with the app's client secret: webhook signatures and OAuth state. */
export async function sign(data: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(CLIENT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)))))
}

/** OAuth token endpoint: code exchange or refresh. Returns the account fields to store. */
export async function oauthToken(params: Record<string, string>) {
  const res = await fetch(`${API}/oauth/access_token`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, ...params }),
  })
  if (!res.ok) throw new Error(`Todoist OAuth ${res.status}: ${await res.text()}`)
  const t = await res.json()
  return {
    access_token: t.access_token as string,
    expires_at: t.expires_in ? new Date(Date.now() + t.expires_in * 1000).toISOString() : null,
    // Refresh tokens rotate; a refresh within Todoist's 60 s grace window returns none, so keep the stored one.
    ...(t.refresh_token ? { refresh_token: t.refresh_token as string } : {}),
  }
}

async function token(acct: Account): Promise<string> {
  if (!acct.expires_at || !acct.refresh_token || Date.parse(acct.expires_at) > Date.now() + 300_000) return acct.access_token
  const fresh = await oauthToken({ grant_type: 'refresh_token', refresh_token: acct.refresh_token })
  check(await db.from('todoist_accounts').update(fresh).eq('user_id', acct.user_id))
  Object.assign(acct, fresh)
  return acct.access_token
}

// deno-lint-ignore no-explicit-any
export async function syncApi(accessToken: string, body: Record<string, unknown>): Promise<any> {
  const form = new URLSearchParams()
  for (const [k, v] of Object.entries(body)) form.set(k, typeof v === 'string' ? v : JSON.stringify(v))
  const res = await fetch(`${API}/api/v1/sync`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` }, body: form })
  if (!res.ok) throw new Error(`Todoist ${res.status}: ${await res.text()}`)
  return res.json()
}

const loadDays = async (uid: string, today: string) =>
  check(await db.from('days').select('day,status,task_ids,committed_ids').eq('user_id', uid).or(`status.eq.committed,day.gte.${today}`)) as Day[]

// ---------- QuestGuide -> Todoist ----------

/** Sends every pending task and pending deletion. */
export async function push(acct: Account) {
  const uid = acct.user_id
  const today = dayOf(new Date())
  const [pendingRes, delsRes, days] = await Promise.all([
    db.from('tasks').select(`${TASK_COLS},todoist_id,todoist,updated_at`).eq('user_id', uid).eq('todoist_pending', true),
    db.from('todoist_deletions').select('todoist_id').eq('user_id', uid),
    loadDays(uid, today),
  ])
  const pending = check(pendingRes) as (LinkedTask & { updated_at: string })[]
  const dels = check(delsRes)
  if (!pending.length && !dels.length) return
  const tok = await token(acct)

  // New projects first, so tasks can use their real ids.
  const projectId = new Map(Object.entries(acct.projects).map(([id, name]) => [name, id]))
  const names = [...new Set(pending.filter((t) => !t.parent_id && t.project && !projectId.has(t.project)).map((t) => t.project!))]
  if (names.length) {
    const cmds = names.map((name) => ({ type: 'project_add', uuid: crypto.randomUUID(), temp_id: crypto.randomUUID(), args: { name } }))
    const r = await syncApi(tok, { commands: cmds })
    for (const c of cmds) {
      const id = r.temp_id_mapping?.[c.temp_id]
      if (id) projectId.set(c.args.name, (acct.projects[id] = c.args.name, id))
    }
    check(await db.from('todoist_accounts').update({ projects: acct.projects }).eq('user_id', uid))
  }

  // Todoist ids of parents; a parent created in this same push is referenced by its temp id (= task id).
  const pendingIds = new Set(pending.map((t) => t.id))
  const outside = [...new Set(pending.map((t) => t.parent_id).filter((p): p is string => !!p && !pendingIds.has(p)))]
  const parents = outside.length ? check(await db.from('tasks').select('id,todoist_id').in('id', outside)) : []
  const todoistIdOf = new Map<string, string | null>([...parents, ...pending].map((t) => [t.id, t.todoist_id]))
  const willAdd = new Set(pending.filter((t) => !t.todoist_id && !t.done_at).map((t) => t.id))

  const plans = planIndex(days, today)
  const committed = new Set(days.filter((d) => d.status === 'committed').flatMap((d) => d.committed_ids))
  const work = parentsFirst(pending, (t) => t.id, (t) => t.parent_id).map((t) => {
    const p = t.parent_id
    const parentId = p ? (todoistIdOf.get(p) ?? (willAdd.has(p) ? p : null)) : null
    const ctx = { parentId, projectId: (t.project && projectId.get(t.project)) || acct.inbox_id!, plannedDay: plans.get(t.id)?.day ?? null, committed: committed.has(t.id), today }
    return { t, ...pushCommands(t, ctx, () => crypto.randomUUID()) }
  })
  const deletes: Command[] = dels.map((d) => ({ type: 'item_delete', uuid: crypto.randomUUID(), args: { id: d.todoist_id } }))

  // At most 100 commands per request; temp ids from earlier requests are swapped for real ids.
  const all = [...work.flatMap((w) => w.commands), ...deletes]
  const status: Record<string, unknown> = {}
  const temp: Record<string, string> = {}
  const real = (v: unknown) => (typeof v === 'string' && temp[v]) || v
  for (let i = 0; i < all.length; i += 100) {
    const chunk = all.slice(i, i + 100).map((c) => {
      const args = { ...c.args }
      for (const k of ['id', 'parent_id']) if (k in args) args[k] = real(args[k])
      return { ...c, args }
    })
    const r = await syncApi(tok, { commands: chunk })
    Object.assign(status, r.sync_status)
    Object.assign(temp, r.temp_id_mapping)
  }

  for (const w of work) {
    const failed = w.commands.filter((c) => status[c.uuid] !== 'ok')
    if (failed.length) {
      console.error('todoist push failed', w.t.id, failed.map((c) => [c.type, status[c.uuid]]))
      continue
    }
    const todoist_id = w.t.todoist_id ?? temp[w.t.id] ?? null
    if (!todoist_id) continue
    // synced_at = the version we sent: an edit made meanwhile stays pending.
    const next = { ...w.next, parent_id: real(w.next.parent_id) }
    check(await db.from('tasks').update({ todoist_id, todoist: next, synced_at: w.t.updated_at }).eq('id', w.t.id))
  }

  // A deletion is done when it worked or can never work (e.g. already gone in Todoist).
  const done = dels.filter((_, i) => {
    const s = status[deletes[i].uuid] as 'ok' | { http_code?: number } | undefined
    return s === 'ok' || (!!s && (s.http_code ?? 500) < 500)
  })
  if (done.length) check(await db.from('todoist_deletions').delete().eq('user_id', uid).in('todoist_id', done.map((d) => d.todoist_id)))
}

// ---------- Todoist -> QuestGuide ----------

type Row = LinkedTask & { todoist_pending: boolean }

/** Runs `fn` on slices of `ids` (keeps `in (...)` filters short). */
async function inChunks(ids: string[], fn: (part: string[]) => Promise<void>) {
  for (let i = 0; i < ids.length; i += 100) await fn(ids.slice(i, i + 100))
}

async function linkedTasks(uid: string, todoistIds: string[]): Promise<Map<string, Row>> {
  const out = new Map<string, Row>()
  await inChunks(todoistIds, async (part) => {
    const rows = check(await db.from('tasks').select(`${TASK_COLS},todoist_id,todoist,todoist_pending`).eq('user_id', uid).in('todoist_id', part)) as Row[]
    for (const r of rows) out.set(r.todoist_id!, r)
  })
  return out
}

/**
 * Applies Todoist changes since the last pull. Returns whether anything changed,
 * or null if another pull for this user is running.
 */
export async function pull(acct: Account): Promise<boolean | null> {
  const uid = acct.user_id
  const now = new Date().toISOString()
  const lease = check(
    await db.from('todoist_accounts').update({ pulling_until: new Date(Date.now() + 60_000).toISOString() })
      .eq('user_id', uid).or(`pulling_until.is.null,pulling_until.lt.${now}`).select('user_id'),
  )
  if (!lease.length) return null
  try {
    return await pullLocked(acct)
  } finally {
    await db.from('todoist_accounts').update({ pulling_until: null }).eq('user_id', uid)
  }
}

async function pullLocked(acct: Account): Promise<boolean> {
  const uid = acct.user_id
  const res = await syncApi(await token(acct), { sync_token: acct.sync_token, resource_types: ['projects', 'items'] })
  let changed = false

  // Projects: keep personal ones only (shared and workspace projects are not synced); follow renames.
  for (const p of res.projects ?? []) {
    if (p.inbox_project) acct.inbox_id = p.id
    const old = acct.projects[p.id]
    if (p.is_deleted || p.is_archived || p.is_shared || p.workspace_id) {
      delete acct.projects[p.id]
      continue
    }
    acct.projects[p.id] = p.name
    if (old && old !== p.name && p.id !== acct.inbox_id) {
      // Not stamped as synced: a pending local edit on these tasks must still be pushed.
      check(await db.from('tasks').update({ project: p.name.slice(0, 100) }).eq('user_id', uid).eq('project', old))
      changed = true
    }
  }
  const projectName = (id: string) => (id === acct.inbox_id ? null : acct.projects[id])

  const items = parentsFirst((res.items ?? []) as Item[], (i) => i.id, (i) => i.parent_id)
  const linked = await linkedTasks(uid, items.map((i) => i.id))
  const newIds = new Map<string, string>()
  const qgId = (todoistId: string) => linked.get(todoistId)?.id ?? newIds.get(todoistId)
  const now = new Date().toISOString()
  const inserts: Record<string, unknown>[] = []
  const deletes: { id: string; todoist_id: string }[] = []
  const due = new Map<string, string | null>()
  const completions: { id: string; at: string }[] = []
  const reopens: string[] = []

  for (const i of items) {
    const t = linked.get(i.id)
    if (i.is_deleted) {
      if (t) deletes.push({ id: t.id, todoist_id: i.id })
      continue
    }
    if (!(i.project_id in acct.projects)) continue
    const fields = fromItem(i, projectName(i.project_id) ?? null)
    if (!t) {
      if (i.checked) continue // finished before linking: no XP for old work
      const id = crypto.randomUUID()
      newIds.set(i.id, id)
      inserts.push({ id, user_id: uid, ...fields, parent_id: i.parent_id ? (qgId(i.parent_id) ?? null) : null, position: i.child_order, todoist_id: i.id, todoist: snapshotOf(i), updated_at: now, synced_at: now })
      due.set(id, dueDay(i.due))
      continue
    }
    if (t.todoist_pending) continue // a local edit wins; the next push sends it
    const patch: Record<string, unknown> = { ...diff(t, fields) }
    const parent = i.parent_id ? qgId(i.parent_id) : null
    if (parent !== undefined && parent !== t.parent_id) patch.parent_id = parent
    if (Object.keys(patch).length) changed = true
    check(await db.from('tasks').update({ ...patch, todoist: snapshotOf(i, t.todoist?.closed_for), synced_at: now }).eq('id', t.id))
    if (i.due?.is_recurring) continue // completing a recurring item only moves its date
    if (i.checked && !t.done_at) completions.push({ id: t.id, at: i.completed_at ?? now })
    else if (!i.checked && t.done_at) reopens.push(t.id)
    else if (!i.checked) due.set(t.id, dueDay(i.due))
  }

  if (inserts.length) check(await db.from('tasks').insert(inserts))
  await inChunks(deletes.map((d) => d.id), async (part) => void check(await db.from('tasks').delete().in('id', part)))
  // Already gone in Todoist: drop the deletions the trigger just queued.
  await inChunks(deletes.map((d) => d.todoist_id), async (part) => void check(await db.from('todoist_deletions').delete().eq('user_id', uid).in('todoist_id', part)))
  changed ||= inserts.length > 0 || deletes.length > 0

  // Due date -> plan. An overdue date leaves the plan alone; committed tasks never move (planTasks).
  const today = dayOf(new Date())
  let days = await loadDays(uid, today)
  const changedDays = new Map<string, Day>()
  const replanned: string[] = []
  for (const [id, d] of due) {
    if (d && d < today) continue
    if ((planIndex(days, today).get(id)?.day ?? null) === d) continue
    const cs = planTasks(days, [id], d, today)
    if (cs.length) replanned.push(id)
    for (const c of cs) {
      days = [...days.filter((x) => x.day !== c.day), c]
      changedDays.set(c.day, c)
    }
  }
  if (changedDays.size) {
    check(await db.from('days').upsert([...changedDays.values()].map((d) => ({ ...d, user_id: uid }))))
    // The plan came from Todoist: no need to push it back.
    const at = new Date().toISOString()
    await inChunks(replanned, async (part) => void check(await db.from('tasks').update({ synced_at: at }).in('id', part)))
    changed = true
  }

  // XP: through the game rules. Leaves first, so parents auto-complete with their quest bonus.
  // Auto-completed or reopened parents stay pending, so the next push mirrors them in Todoist.
  for (const id of reopens) await uncomplete(uid, id).catch((e) => console.error('reopen', id, e.message))
  for (const c of completions.reverse()) await complete(uid, c.id, new Date(c.at)).catch((e) => console.error('complete', c.id, e.message))
  const fromTodoist = [...reopens, ...completions.map((c) => c.id)]
  if (fromTodoist.length) {
    const at = new Date().toISOString()
    await inChunks(fromTodoist, async (part) => void check(await db.from('tasks').update({ synced_at: at }).in('id', part)))
    changed = true
  }

  check(await db.from('todoist_accounts').update({ sync_token: res.sync_token, projects: acct.projects, inbox_id: acct.inbox_id }).eq('user_id', uid))
  acct.sync_token = res.sync_token
  return changed
}
