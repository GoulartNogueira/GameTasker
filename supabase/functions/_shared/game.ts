// Runs the app's own game rules (src/game) on the server and persists their effects.
import { completeTask, dayToReview, levelInfo, resolveReview, uncompleteTask, type Earned } from '../../../src/game/logic.ts'
import { buildAction, normalizeBuild, type BuildAction } from '../../../src/game/progression.ts'
import { getRules } from '../../../src/game/rules.ts'
import { localTime } from '../../../src/game/time.ts'
import type { Day, Effects, GameState, Task } from '../../../src/game/types.ts'
import { check, db, HttpError } from './server.ts'

export const TASK_COLS = 'id,parent_id,title,size,position,done_at,done_day,notes,project,tags,priority'
/** Base rules: time zone only. Game actions use the player's own rules (`getRules(state.build)`). */
export const rules = getRules()
export const dayOf = (at: Date) => localTime(at, rules.timeZone).day

/**
 * Open tasks (+ `extraIds`, active commitments' tasks and their ancestors), active commitments and
 * plans from today on, streak and build. XP and coins are left at 0 (see `totals`).
 */
export async function loadState(uid: string, extraIds: string[] = []): Promise<GameState> {
  const today = dayOf(new Date())
  const [tasks, daysRes, profile] = await Promise.all([
    db.from('tasks').select(TASK_COLS).eq('user_id', uid).is('done_at', null),
    db.from('days').select('day,status,task_ids,committed_ids').eq('user_id', uid).or(`status.eq.committed,day.gte.${today}`),
    db.from('profiles').select('streak,build').eq('user_id', uid).maybeSingle(),
  ])
  const all = check(tasks) as Task[]
  const days = check(daysRes) as Day[]
  // Done committed tasks count for the chest coins.
  extraIds = [...extraIds, ...days.filter((d) => d.status === 'committed').flatMap((d) => d.committed_ids)]
  for (let ids = extraIds; ; ) {
    ids = ids.filter((id) => !all.some((t) => t.id === id))
    if (!ids.length) break
    const more = check(await db.from('tasks').select(TASK_COLS).eq('user_id', uid).in('id', ids)) as Task[]
    all.push(...more)
    ids = more.map((t) => t.parent_id).filter((p): p is string => !!p)
  }
  const p = check(profile)
  return { tasks: all, days, xp: 0, coins: 0, streak: p?.streak ?? 0, build: normalizeBuild(p?.build) }
}

export async function persist(uid: string, fx: Effects) {
  if (fx.taskPatches.length || fx.xp.length || fx.day || fx.streak !== undefined || fx.build) check(await db.rpc('apply_effects', { uid, fx }))
}

/** Net XP and coins earned per task, from the ledger. */
async function earned(uid: string, ids: string[]): Promise<Earned> {
  const rows = check(await db.from('xp_events').select('task_id,amount,coins').eq('user_id', uid).in('task_id', ids))
  const out: Earned = {}
  for (const r of rows) {
    const e = (out[r.task_id!] ??= { xp: 0, coins: 0 })
    e.xp += r.amount
    e.coins += r.coins
  }
  return out
}

/**
 * Complete `id` as of `at` (its local day decides the commitment and streak), or on `day`:
 * a past day the task was planned for (an overdue task the user did back then).
 */
export async function complete(uid: string, id: string, at = new Date(), day?: string): Promise<Effects> {
  if (day && !(day < dayOf(at) && (await plannedOn(uid, id, day)))) throw new HttpError(400, 'Not planned for that day')
  const s = await loadState(uid)
  const fx = completeTask(s, id, day ?? dayOf(at), at, getRules(s.build))
  await persist(uid, fx)
  return fx
}

async function plannedOn(uid: string, id: string, day: string): Promise<boolean> {
  const row = check(await db.from('days').select('task_ids').eq('user_id', uid).eq('day', day).maybeSingle()) as Pick<Day, 'task_ids'> | null
  return !!row?.task_ids.includes(id)
}

export async function uncomplete(uid: string, id: string): Promise<Effects> {
  const s = await loadState(uid, [id])
  const fx = uncompleteTask(s, id, await earned(uid, s.tasks.filter((t) => t.done_at).map((t) => t.id)), getRules(s.build))
  await persist(uid, fx)
  return fx
}

export async function review(uid: string, doneIds: string[]): Promise<Effects> {
  const s = await loadState(uid)
  const d = dayToReview(s.days, dayOf(new Date()))
  const fx = d ? resolveReview(s, d, doneIds, new Date(), getRules(s.build)) : { taskPatches: [], xp: [] }
  await persist(uid, fx)
  return fx
}

/** Skill points, stats, shop and gear: validated with the same rules as the client. */
export async function build(uid: string, a: BuildAction): Promise<Effects> {
  const [s, t] = await Promise.all([loadState(uid), totals(uid)])
  const r = getRules(s.build)
  const fx = buildAction({ ...s, xp: t.xp, coins: t.coins }, a, levelInfo(t.xp, r).level, r, dayOf(new Date()))
  if (typeof fx === 'string') throw new HttpError(400, fx)
  await persist(uid, fx)
  return fx
}

export async function totals(uid: string) {
  const [xp, profile] = await Promise.all([
    db.from('xp_totals').select('xp,coins').eq('user_id', uid).maybeSingle(),
    db.from('profiles').select('streak,build').eq('user_id', uid).maybeSingle(),
  ])
  const p = check(profile)
  return { xp: check(xp)?.xp ?? 0, coins: check(xp)?.coins ?? 0, streak: p?.streak ?? 0, build: normalizeBuild(p?.build) }
}
