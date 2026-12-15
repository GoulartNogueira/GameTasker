// Runs the app's own game rules (src/game) on the server and persists their effects.
import { buyShield as buyShieldFx, completeTask, dayToReview, playerRules, resolveReview, uncompleteTask, type Earned } from '../../../src/game/logic.ts'
import { getRules } from '../../../src/game/rules.ts'
import { localTime } from '../../../src/game/time.ts'
import type { Day, Effects, GameState, Task } from '../../../src/game/types.ts'
import { check, db, HttpError } from './server.ts'

export const TASK_COLS = 'id,parent_id,title,size,position,done_at,done_day,notes,project,tags,priority'
/** Base rules: time zone only. Game actions use the player's own rules (`playerRules(state)`). */
export const rules = getRules()
export const dayOf = (at: Date) => localTime(at, rules.timeZone).day

/**
 * Open tasks (+ `extraIds`, active commitments' tasks and their ancestors), active commitments and
 * plans from today on, and the totals (XP, coins, streak, seals, shields).
 */
export async function loadState(uid: string, extraIds: string[] = []): Promise<GameState> {
  const today = dayOf(new Date())
  const [tasks, daysRes, t] = await Promise.all([
    db.from('tasks').select(TASK_COLS).eq('user_id', uid).is('done_at', null),
    db.from('days').select('day,status,task_ids,committed_ids').eq('user_id', uid).or(`status.eq.committed,day.gte.${today}`),
    totals(uid),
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
  return { tasks: all, days, ...t }
}

export async function persist(uid: string, fx: Effects) {
  if (fx.taskPatches.length || fx.xp.length || fx.day || fx.streak !== undefined) check(await db.rpc('apply_effects', { uid, fx }))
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
  const fx = completeTask(s, id, day ?? dayOf(at), at, playerRules(s))
  await persist(uid, fx)
  return fx
}

async function plannedOn(uid: string, id: string, day: string): Promise<boolean> {
  const row = check(await db.from('days').select('task_ids').eq('user_id', uid).eq('day', day).maybeSingle()) as Pick<Day, 'task_ids'> | null
  return !!row?.task_ids.includes(id)
}

export async function uncomplete(uid: string, id: string): Promise<Effects> {
  const s = await loadState(uid, [id])
  const fx = uncompleteTask(s, id, await earned(uid, s.tasks.filter((t) => t.done_at).map((t) => t.id)), playerRules(s))
  await persist(uid, fx)
  return fx
}

export async function review(uid: string, doneIds: string[]): Promise<Effects> {
  const s = await loadState(uid)
  const d = dayToReview(s.days, dayOf(new Date()))
  const fx = d ? resolveReview(s, d, doneIds, new Date(), playerRules(s)) : { taskPatches: [], xp: [] }
  await persist(uid, fx)
  return fx
}

export async function buyShield(uid: string): Promise<Effects> {
  const s = await loadState(uid)
  const fx = buyShieldFx(s, dayOf(new Date()), playerRules(s))
  if (typeof fx === 'string') throw new HttpError(400, fx)
  await persist(uid, fx)
  return fx
}

export async function totals(uid: string) {
  const [xp, profile] = await Promise.all([
    db.from('xp_totals').select('xp,coins,seals,shields').eq('user_id', uid).maybeSingle(),
    db.from('profiles').select('streak').eq('user_id', uid).maybeSingle(),
  ])
  const x = check(xp)
  return { xp: x?.xp ?? 0, coins: x?.coins ?? 0, seals: x?.seals ?? 0, shields: x?.shields ?? 0, streak: check(profile)?.streak ?? 0 }
}
