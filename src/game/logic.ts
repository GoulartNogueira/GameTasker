// Pure game logic: no I/O, no React. Every action returns Effects.
import type { Rules } from './rules'
import type { Day, Effects, GameState, Task } from './types'

// ---------- XP, streak, level ----------

export function streakMultiplier(streak: number, r: Rules): number {
  return Math.min(1 + r.streakStep * streak, r.streakMultiplierCap)
}

export function withStreak(baseXp: number, streak: number, r: Rules): number {
  return Math.round(baseXp * streakMultiplier(streak, r))
}

export function levelInfo(xp: number, r: Rules) {
  let level = 1
  let rest = xp
  while (rest >= r.levelBase * level) {
    rest -= r.levelBase * level
    level++
  }
  return { level, into: rest, needed: r.levelBase * level }
}

// ---------- Tasks ----------

export const isOpen = (t: Task) => t.done_at === null

export function children(tasks: Task[], parentId: string | null): Task[] {
  return tasks.filter((t) => t.parent_id === parentId).sort((a, b) => a.position - b.position)
}

/** A leaf is an open task with no open children. Only leaves have a size. */
export function isLeaf(tasks: Task[], t: Task): boolean {
  return isOpen(t) && !tasks.some((c) => c.parent_id === t.id && isOpen(c))
}

export function points(tasks: Task[], r: Rules): number {
  return tasks.reduce((sum, t) => sum + (t.size ? r.sizes[t.size].points : 0), 0)
}

/** Position that puts a new/moved task at the top (or bottom) of its siblings. */
export function edgePosition(tasks: Task[], parentId: string | null, edge: 'top' | 'bottom', exceptId?: string): number {
  const ps = tasks.filter((t) => t.parent_id === parentId && t.id !== exceptId).map((t) => t.position)
  if (ps.length === 0) return 0
  return edge === 'top' ? Math.min(...ps) - 1 : Math.max(...ps) + 1
}

// ---------- Daily loop ----------

export type Phase = 'review' | 'planning' | 'committed' | 'sealed' | 'free'

/** Oldest previous day whose commitment is still unresolved. */
export function dayToReview(days: Day[], today: string): Day | undefined {
  return days.filter((d) => d.status === 'committed' && d.day < today).sort((a, b) => a.day.localeCompare(b.day))[0]
}

export function phase(days: Day[], today: string, hour: number, r: Rules): Phase {
  if (dayToReview(days, today)) return 'review'
  const d = days.find((x) => x.day === today)
  if (!d) return hour < r.commitCutoffHour ? 'planning' : 'free'
  if (d.status === 'committed') return 'committed'
  if (d.status === 'sealed') return 'sealed'
  return 'free' // skipped (broken can only be a past day)
}

export function commitError(state: GameState, ids: string[], today: string, hour: number, r: Rules): string | null {
  if (phase(state.days, today, hour, r) !== 'planning') return 'Commitment is closed for today.'
  if (ids.length === 0) return 'Pick at least one quest.'
  const picked = ids.map((id) => state.tasks.find((t) => t.id === id))
  if (picked.some((t) => !t || !isLeaf(state.tasks, t) || !t.size)) return 'Only open, sized tasks without subtasks can be committed.'
  if (points(picked as Task[], r) > r.capacity) return `Over capacity (${r.capacity} points).`
  return null
}

export function commit(ids: string[], today: string): Effects {
  return { taskPatches: [], xp: [], day: { day: today, status: 'committed', task_ids: ids } }
}

export function skip(today: string): Effects {
  return { taskPatches: [], xp: [], day: { day: today, status: 'skipped', task_ids: [] } }
}

// ---------- Completion ----------

/** Working copy that accumulates effects while actions are chained. */
class Draft {
  tasks: Task[]
  days: Day[]
  streak: number
  fx: Effects = { taskPatches: [], xp: [] }
  private r: Rules
  private nowIso: string

  constructor(s: GameState, r: Rules, nowIso: string) {
    this.r = r
    this.nowIso = nowIso
    this.tasks = s.tasks.map((t) => ({ ...t }))
    this.days = s.days
    this.streak = s.streak
  }

  private patch(t: Task, patch: Partial<Task>) {
    Object.assign(t, patch)
    this.fx.taskPatches.push({ id: t.id, patch })
  }

  setDay(d: Day) {
    this.days = [...this.days.filter((x) => x.day !== d.day), d]
    this.fx.day = d
  }

  setStreak(n: number) {
    this.streak = n
    this.fx.streak = n
  }

  /** Complete a leaf on `day`, cascade to parents, seal the day if it was the last committed task. */
  complete(id: string, day: string) {
    const t = this.tasks.find((x) => x.id === id)
    if (!t || !isLeaf(this.tasks, t)) return
    const r = this.r
    const commitment = this.days.find((d) => d.day === day && d.status === 'committed')
    const committed = !!commitment?.task_ids.includes(id)

    this.patch(t, { done_at: this.nowIso, done_day: day })
    const base = t.size ? r.sizes[t.size].xp : 0
    this.fx.xp.push({ day, reason: 'task', task_id: id, amount: withStreak(base * (committed ? r.commitMultiplier : 1), this.streak, r) })

    // Parent auto-completes when all its children are done -> quest bonus.
    let parentId = t.parent_id
    while (parentId) {
      const p = this.tasks.find((x) => x.id === parentId)
      if (!p || !isOpen(p) || this.tasks.some((c) => c.parent_id === p.id && isOpen(c))) break
      this.patch(p, { done_at: this.nowIso, done_day: day })
      this.fx.xp.push({ day, reason: 'quest', task_id: p.id, amount: withStreak(r.questBonus, this.streak, r) })
      parentId = p.parent_id
    }

    if (commitment && committed && this.allDone(commitment)) {
      this.fx.xp.push({ day, reason: 'seal', task_id: null, amount: withStreak(r.sealBonus, this.streak, r) })
      this.setDay({ ...commitment, status: 'sealed' })
      this.setStreak(this.streak + 1)
    }
  }

  allDone(d: Day) {
    // A committed task that no longer exists cannot block the seal.
    return d.task_ids.every((id) => {
      const t = this.tasks.find((x) => x.id === id)
      return !t || !isOpen(t)
    })
  }

  moveToTop(id: string) {
    const t = this.tasks.find((x) => x.id === id)
    if (t) this.patch(t, { position: edgePosition(this.tasks, t.parent_id, 'top', t.id) })
  }
}

export function completeTask(s: GameState, id: string, today: string, now: Date, r: Rules): Effects {
  const d = new Draft(s, r, now.toISOString())
  d.complete(id, today)
  return d.fx
}

/**
 * Resolve a previous day's commitment. `doneIds` = tasks the user says were
 * done that day (forgot to tick); the rest go to the top of their sibling list.
 */
export function resolveReview(s: GameState, day: Day, doneIds: string[], now: Date, r: Rules): Effects {
  const d = new Draft(s, r, now.toISOString())
  const open = day.task_ids.filter((id) => s.tasks.some((t) => t.id === id && isOpen(t)))
  for (const id of open) if (doneIds.includes(id)) d.complete(id, day.day)
  if (d.days.find((x) => x.day === day.day)?.status === 'committed') {
    if (d.allDone(day)) {
      // Nothing left open (e.g. all ticked elsewhere): seal without a click.
      d.fx.xp.push({ day: day.day, reason: 'seal', task_id: null, amount: withStreak(r.sealBonus, d.streak, r) })
      d.setDay({ ...day, status: 'sealed' })
      d.setStreak(d.streak + 1)
    } else {
      // Reverse so the first committed task ends up on top.
      for (const id of [...open].reverse()) if (!doneIds.includes(id)) d.moveToTop(id)
      d.setDay({ ...day, status: 'broken' })
      d.setStreak(0)
    }
  }
  return d.fx
}

/** Apply effects to state (used for optimistic UI updates). */
export function applyEffects(s: GameState, fx: Effects): GameState {
  const tasks = s.tasks.map((t) => {
    const patches = fx.taskPatches.filter((p) => p.id === t.id)
    return patches.length ? Object.assign({ ...t }, ...patches.map((p) => p.patch)) : t
  })
  const days = fx.day ? [...s.days.filter((d) => d.day !== fx.day!.day), fx.day] : s.days
  return {
    tasks,
    days,
    xp: s.xp + fx.xp.reduce((sum, e) => sum + e.amount, 0),
    streak: fx.streak ?? s.streak,
  }
}
