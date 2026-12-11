// Persistence only: maps game state/effects to Supabase tables.
import { normalizeBuild, type Build, type BuildAction } from '@/game/progression'
import type { Day, Effects, GameState, Task } from '@/game/types'
import { supabase } from './supabase'

const TASK_COLS = 'id,parent_id,title,size,position,done_at,done_day,notes,project,tags,priority'
const DAY_COLS = 'day,status,task_ids,committed_ids'

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

/** Loads open tasks plus recent history (enough for Today and Review); days from `daysSince` (overdue plans). */
export async function loadState(sinceDay: string, daysSince: string): Promise<GameState> {
  const [tasks, days, xp, profile] = await Promise.all([
    supabase.from('tasks').select(TASK_COLS).or(`done_at.is.null,done_day.gte.${sinceDay}`),
    supabase.from('days').select(DAY_COLS).or(`status.eq.committed,day.gte.${daysSince}`),
    supabase.from('xp_totals').select('xp,coins').maybeSingle(),
    supabase.from('profiles').select('streak,build').maybeSingle(),
  ])
  if (!check(profile)) check(await supabase.from('profiles').upsert({}, { onConflict: 'user_id', ignoreDuplicates: true }))
  return {
    tasks: check(tasks) as Task[],
    days: check(days) as Day[],
    xp: check(xp)?.xp ?? 0,
    coins: check(xp)?.coins ?? 0,
    streak: check(profile)?.streak ?? 0,
    build: normalizeBuild(check(profile)?.build),
  }
}

export async function insertTask(t: Task) {
  check(await supabase.from('tasks').insert(t))
}

export async function updateTask(id: string, patch: Partial<Task>) {
  check(await supabase.from('tasks').update(patch).eq('id', id))
}

export async function deleteTask(id: string) {
  check(await supabase.from('tasks').delete().eq('id', id))
}

/** Days in [from, to] plus every task they planned or that was done in that range . */
export async function loadHistory(from: string, to: string): Promise<{ days: Day[]; tasks: Task[] }> {
  const days = check(await supabase.from('days').select(DAY_COLS).gte('day', from).lte('day', to)) as Day[]
  const ids = [...new Set(days.flatMap((d) => d.task_ids))]
  const filter = `and(done_day.gte.${from},done_day.lte.${to})` + (ids.length ? `,id.in.(${ids.join(',')})` : '')
  const tasks = check(await supabase.from('tasks').select(TASK_COLS).or(filter)) as Task[]
  return { days, tasks }
}

export async function upsertDays(days: Day[]) {
  if (days.length) check(await supabase.from('days').upsert(days))
}

/** Effects without XP (commit, skip). XP and streak are written only by the `game` function. */
export async function persistEffects(fx: Effects) {
  const merged = new Map<string, Partial<Task>>()
  for (const p of fx.taskPatches) merged.set(p.id, { ...merged.get(p.id), ...p.patch })
  await Promise.all([...merged].map(([id, patch]) => updateTask(id, patch)))
  if (fx.day) check(await supabase.from('days').upsert(fx.day))
}

async function invoke<T>(name: string, body: object = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    const detail = await error.context?.json?.().catch(() => null)
    throw new Error(detail?.error ?? error.message)
  }
  return data as T
}

export type GameAction = { action: 'complete'; id: string; day?: string } | { action: 'uncomplete'; id: string } | { action: 'review'; doneIds: string[] } | BuildAction

/** Runs an XP/coin-earning or build action on the server; returns the authoritative totals. */
export const gameAction = (a: GameAction) => invoke<{ xp: number; coins: number; streak: number; build: Build }>('game', a)

export const todoist = (route: 'authorize' | 'pull' | 'push' | 'disconnect') =>
  invoke<{ connected?: boolean; changed?: boolean; url?: string }>(`todoist/${route}`)
