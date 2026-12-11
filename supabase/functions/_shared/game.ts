// Runs the app's own game rules (src/game) on the server and persists their effects.
import { completeTask, dayToReview, resolveReview, uncompleteTask } from '../../../src/game/logic.ts'
import { getRules } from '../../../src/game/rules.ts'
import { localTime } from '../../../src/game/time.ts'
import type { Day, Effects, GameState, Task } from '../../../src/game/types.ts'
import { check, db } from './server.ts'

export const TASK_COLS = 'id,parent_id,title,size,position,done_at,done_day,notes,project,tags,priority'
export const rules = getRules()
export const dayOf = (at: Date) => localTime(at, rules.timeZone).day

/** Open tasks (+ `extraIds` and their ancestors), active commitments and plans from today on, streak. */
export async function loadState(uid: string, extraIds: string[] = []): Promise<GameState> {
  const today = dayOf(new Date())
  const [tasks, days, profile] = await Promise.all([
    db.from('tasks').select(TASK_COLS).eq('user_id', uid).is('done_at', null),
    db.from('days').select('day,status,task_ids,committed_ids').eq('user_id', uid).or(`status.eq.committed,day.gte.${today}`),
    db.from('profiles').select('streak').eq('user_id', uid).maybeSingle(),
  ])
  const all = check(tasks) as Task[]
  for (let ids = extraIds; ; ) {
    ids = ids.filter((id) => !all.some((t) => t.id === id))
    if (!ids.length) break
    const more = check(await db.from('tasks').select(TASK_COLS).eq('user_id', uid).in('id', ids)) as Task[]
    all.push(...more)
    ids = more.map((t) => t.parent_id).filter((p): p is string => !!p)
  }
  return { tasks: all, days: check(days) as Day[], xp: 0, streak: check(profile)?.streak ?? 0 }
}

export async function persist(uid: string, fx: Effects) {
  if (fx.taskPatches.length || fx.xp.length || fx.day || fx.streak !== undefined) check(await db.rpc('apply_effects', { uid, fx }))
}

/** Net XP earned per task, from the ledger. */
async function earned(uid: string, ids: string[]): Promise<Record<string, number>> {
  const rows = check(await db.from('xp_events').select('task_id,amount').eq('user_id', uid).in('task_id', ids))
  const out: Record<string, number> = {}
  for (const r of rows) out[r.task_id!] = (out[r.task_id!] ?? 0) + r.amount
  return out
}

/** Complete `id` as of `at` (its local day decides the commitment and streak). */
export async function complete(uid: string, id: string, at = new Date()): Promise<Effects> {
  const fx = completeTask(await loadState(uid), id, dayOf(at), at, rules)
  await persist(uid, fx)
  return fx
}

export async function uncomplete(uid: string, id: string): Promise<Effects> {
  const s = await loadState(uid, [id])
  const fx = uncompleteTask(s, id, await earned(uid, s.tasks.filter((t) => t.done_at).map((t) => t.id)), rules)
  await persist(uid, fx)
  return fx
}

/**
 * Look back: `done` = leftovers the user says were done on the past day they were planned for.
 * Each must be in that day's plan; committed ones of the unresolved commitment also resolve it.
 */
export async function review(uid: string, done: { id: string; day?: string }[]): Promise<Effects> {
  const today = dayOf(new Date())
  const s = await loadState(uid)
  const d = dayToReview(s.days, today)
  // No day = the unresolved commitment's (older clients sent only ids).
  const items = done.flatMap((x) => {
    const day = x.day ?? d?.day
    return day && day < today ? [{ id: x.id, day }] : []
  })
  const asked = [...new Set(items.map((x) => x.day))]
  const plans = asked.length ? (check(await db.from('days').select('day,task_ids').eq('user_id', uid).in('day', asked)) as Pick<Day, 'day' | 'task_ids'>[]) : []
  const valid = items.filter((x) => plans.some((p) => p.day === x.day && p.task_ids.includes(x.id)))
  const committedDone = d ? valid.filter((x) => d.committed_ids.includes(x.id)).map((x) => x.id) : []
  const fx = resolveReview(s, d, committedDone, new Date(), rules, valid)
  await persist(uid, fx)
  return fx
}

export async function totals(uid: string) {
  const [xp, profile] = await Promise.all([
    db.from('xp_totals').select('xp').eq('user_id', uid).maybeSingle(),
    db.from('profiles').select('streak').eq('user_id', uid).maybeSingle(),
  ])
  return { xp: check(xp)?.xp ?? 0, streak: check(profile)?.streak ?? 0 }
}
