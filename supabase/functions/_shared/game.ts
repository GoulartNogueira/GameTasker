// Runs the app's own game rules (src/game) on the server and persists their effects.
import { completeTask, dayToReview, resolveReview, uncompleteTask } from '../../../src/game/logic.ts'
import { getRules } from '../../../src/game/rules.ts'
import { localTime } from '../../../src/game/time.ts'
import type { Day, Effects, GameState, Task } from '../../../src/game/types.ts'
import { check, db, HttpError } from './server.ts'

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

/**
 * Complete `id` as of `at` (its local day decides the commitment and streak), or on `day`:
 * a past day the task was planned for (an overdue task the user did back then).
 */
export async function complete(uid: string, id: string, at = new Date(), day?: string): Promise<Effects> {
  if (day && !(day < dayOf(at) && (await plannedOn(uid, id, day)))) throw new HttpError(400, 'Not planned for that day')
  const fx = completeTask(await loadState(uid), id, day ?? dayOf(at), at, rules)
  await persist(uid, fx)
  return fx
}

async function plannedOn(uid: string, id: string, day: string): Promise<boolean> {
  const row = check(await db.from('days').select('task_ids').eq('user_id', uid).eq('day', day).maybeSingle()) as Pick<Day, 'task_ids'> | null
  return !!row?.task_ids.includes(id)
}

export async function uncomplete(uid: string, id: string): Promise<Effects> {
  const s = await loadState(uid, [id])
  const fx = uncompleteTask(s, id, await earned(uid, s.tasks.filter((t) => t.done_at).map((t) => t.id)), rules)
  await persist(uid, fx)
  return fx
}

export async function review(uid: string, doneIds: string[]): Promise<Effects> {
  const s = await loadState(uid)
  const d = dayToReview(s.days, dayOf(new Date()))
  const fx = d ? resolveReview(s, d, doneIds, new Date(), rules) : { taskPatches: [], xp: [] }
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
