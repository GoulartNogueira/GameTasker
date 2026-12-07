// Persistence only: maps game state/effects to Supabase tables.
import type { Day, Effects, GameState, Task } from '@/game/types'
import { supabase } from './supabase'

const TASK_COLS = 'id,parent_id,title,size,position,done_at,done_day,notes,deleted_at'
const DAY_COLS = 'day,status,task_ids,committed_ids'

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

/** Loads open tasks plus recent history (enough for Today and Review). */
export async function loadState(sinceDay: string): Promise<GameState> {
  const [tasks, days, xp, profile] = await Promise.all([
    supabase.from('tasks').select(TASK_COLS).is('deleted_at', null).or(`done_at.is.null,done_day.gte.${sinceDay}`),
    supabase.from('days').select(DAY_COLS).or(`status.eq.committed,day.gte.${sinceDay}`),
    supabase.from('xp_totals').select('xp').maybeSingle(),
    supabase.from('profiles').select('streak').maybeSingle(),
  ])
  if (!check(profile)) check(await supabase.from('profiles').insert({}))
  return {
    tasks: check(tasks) as Task[],
    days: check(days) as Day[],
    xp: check(xp)?.xp ?? 0,
    streak: check(profile)?.streak ?? 0,
  }
}

export async function insertTask(t: Task) {
  check(await supabase.from('tasks').insert(t))
}

export async function updateTask(id: string, patch: Partial<Task>) {
  check(await supabase.from('tasks').update(patch).eq('id', id))
}

/** Soft delete: the rows stay so history (plans, commitments, done work) is never lost. */
export async function deleteTasks(ids: string[], at: string) {
  check(await supabase.from('tasks').update({ deleted_at: at }).in('id', ids))
}

/** Days in [from, to] plus every task they planned or that was done in that range (deleted ones included). */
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

export async function persistEffects(fx: Effects) {
  const merged = new Map<string, Partial<Task>>()
  for (const p of fx.taskPatches) merged.set(p.id, { ...merged.get(p.id), ...p.patch })
  await Promise.all([...merged].map(([id, patch]) => updateTask(id, patch)))
  if (fx.xp.length) check(await supabase.from('xp_events').insert(fx.xp))
  if (fx.day) check(await supabase.from('days').upsert(fx.day))
  if (fx.streak !== undefined) check(await supabase.from('profiles').update({ streak: fx.streak }).not('user_id', 'is', null))
}
