// Pure game logic: no I/O, no React. Every action returns Effects.
import type { Rules } from './rules.ts'
import { addDays } from './time.ts'
import type { Day, DayStats, Effects, GameState, PlanEntry, Task } from './types.ts'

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

/** Has subtasks (open or done). A task without any is a leaf for sizing, done or not. */
export const hasChildren = (tasks: Task[], t: Task) => tasks.some((c) => c.parent_id === t.id)

export function points(tasks: Task[], r: Rules): number {
  return tasks.reduce((sum, t) => sum + (t.size ? r.sizes[t.size].points : 0), 0)
}

/** Sum of points of open sized leaves under (and including) `t`. Parents have no own size. */
export function subtreePoints(tasks: Task[], t: Task, r: Rules): number {
  if (!isOpen(t)) return 0
  if (isLeaf(tasks, t)) return t.size ? r.sizes[t.size].points : 0
  return tasks.filter((c) => c.parent_id === t.id).reduce((s, c) => s + subtreePoints(tasks, c, r), 0)
}

/** Sum of points of all sized leaves under (and including) `t`, done or open. */
export function totalPoints(tasks: Task[], t: Task, r: Rules): number {
  const cs = tasks.filter((c) => c.parent_id === t.id)
  if (cs.length === 0) return t.size ? r.sizes[t.size].points : 0
  return cs.reduce((s, c) => s + totalPoints(tasks, c, r), 0)
}

/** Lowercase, accents stripped: for forgiving text search. */
export const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/**
 * Text filter over the tree: every word must appear in the task's title, #project or @tags.
 * Returns ids to show (hits, their ancestors and their descendants), or null for an empty query.
 */
export function searchIds(tasks: Task[], query: string): Set<string> | null {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return null
  const text = (t: Task) => fold([t.title, t.project && `#${t.project}`, ...t.tags.map((x) => `@${x}`)].filter(Boolean).join(' '))
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const out = new Set<string>()
  const down = (id: string) => {
    out.add(id)
    for (const c of tasks) if (c.parent_id === id) down(c.id)
  }
  for (const t of tasks) {
    if (!words.every((w) => text(t).includes(w))) continue
    down(t.id)
    for (let p = t.parent_id && byId.get(t.parent_id); p; p = p.parent_id ? byId.get(p.parent_id) : undefined) out.add(p.id)
  }
  return out
}

/** Clusters by `project` (no project first, then A-Z), keeping the input order inside each. */
export function groupByProject<T extends { project: string | null }>(items: T[]): { project: string | null; items: T[] }[] {
  const m = new Map<string | null, T[]>()
  for (const x of items) m.set(x.project, [...(m.get(x.project) ?? []), x])
  return [...m].sort(([a], [b]) => (a === null ? -1 : b === null ? 1 : a.localeCompare(b))).map(([project, items]) => ({ project, items }))
}

/** Open sized leaves under `t` (or `t` itself), in tree order. */
export function openLeaves(tasks: Task[], t: Task): Task[] {
  if (!isOpen(t)) return []
  if (isLeaf(tasks, t)) return t.size ? [t] : []
  return children(tasks, t.id).flatMap((c) => openLeaves(tasks, c))
}

/** Ancestors, root first. */
export function ancestors(tasks: Task[], t: Task): Task[] {
  const out: Task[] = []
  for (let p = tasks.find((x) => x.id === t.parent_id); p; p = tasks.find((x) => x.id === p!.parent_id)) out.unshift(p)
  return out
}

/** Titles of ancestors, root first. */
export function ancestry(tasks: Task[], t: Task): string[] {
  return ancestors(tasks, t).map((p) => p.title)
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
  if (!d || d.status === 'planned') return hour < r.commitCutoffHour ? 'planning' : 'free'
  if (d.status === 'committed') return 'committed'
  if (d.status === 'sealed') return 'sealed'
  return 'free' // skipped (broken can only be a past day)
}

/** A day can be committed from the day before until the cutoff hour of the day itself. */
export function canCommit(days: Day[], day: string, today: string, hour: number, r: Rules): boolean {
  const d = days.find((x) => x.day === day)
  if (d && d.status !== 'planned') return false
  if (day === today) return phase(days, today, hour, r) === 'planning'
  return day === addDays(today, 1)
}

export function commitError(state: GameState, ids: string[], day: string, today: string, hour: number, r: Rules): string | null {
  if (!canCommit(state.days, day, today, hour, r)) return day <= today ? 'Commitment is closed for this day.' : 'Too early: commit from the day before.'
  if (ids.length === 0) return 'Pick at least one quest.'
  const picked = ids.map((id) => state.tasks.find((t) => t.id === id))
  if (picked.some((t) => !t || !isLeaf(state.tasks, t) || !t.size)) return 'Only open, sized tasks without subtasks can be committed.'
  if (points(picked as Task[], r) > r.capacity) return `Over capacity (${r.capacity} points).`
  return null
}

/** Lock `ids` (picked from the day's plan) as the day's commitment. */
export function commit(ids: string[], day: string, plan: string[] = []): Effects {
  return { taskPatches: [], xp: [], day: { day, status: 'committed', task_ids: [...plan, ...ids.filter((x) => !plan.includes(x))], committed_ids: ids } }
}

/** Default commit selection: plan order, skipping tasks that would exceed capacity. */
export function defaultSelection(ts: Task[], r: Rules): string[] {
  let left = r.capacity
  return ts.filter((t) => {
    const p = t.size ? r.sizes[t.size].points : 0
    if (!t.size || p > left) return false
    left -= p
    return true
  }).map((t) => t.id)
}

// ---------- Planning ----------

/** Tasks planned for a day: open leaves, plus those done on that day. Committed ones first. */
export function dayTasks(day: Day | undefined, tasks: Task[]): Task[] {
  if (!day) return []
  const ts = day.task_ids
    .map((id) => tasks.find((t) => t.id === id))
    .filter((t): t is Task => !!t && (isLeaf(tasks, t) || t.done_day === day.day || day.committed_ids.includes(t.id)))
  return [...ts.filter((t) => day.committed_ids.includes(t.id)), ...ts.filter((t) => !day.committed_ids.includes(t.id))]
}

/** Is `id` part of a locked commitment of this day? */
export const isCommitted = (d: Day, id: string) => (d.status === 'committed' || d.status === 'sealed') && d.committed_ids.includes(id)

/** Where each task is planned (today or later). */
export function planIndex(days: Day[], today: string): Map<string, PlanEntry> {
  const m = new Map<string, PlanEntry>()
  for (const d of days) {
    if (d.day < today) continue
    for (const id of d.task_ids) if (!m.get(id)?.committed) m.set(id, { day: d.day, committed: isCommitted(d, id) })
  }
  return m
}

/**
 * Plan `ids` for `day` (null = unplan), removing them from any other day's plan.
 * Committed tasks never move. Returns the changed days.
 */
export function planTasks(days: Day[], ids: string[], day: string | null, today: string): Day[] {
  const locked = new Set(days.filter((d) => d.day >= today).flatMap((d) => d.task_ids.filter((id) => isCommitted(d, id))))
  ids = ids.filter((id) => !locked.has(id))
  if (ids.length === 0) return []
  const changed: Day[] = []
  for (const d of days) {
    if (d.day < today || d.day === day) continue
    const task_ids = d.task_ids.filter((x) => !ids.includes(x))
    if (task_ids.length !== d.task_ids.length) changed.push({ ...d, task_ids })
  }
  if (day) {
    const d = days.find((x) => x.day === day) ?? { day, status: 'planned', task_ids: [], committed_ids: [] }
    changed.push({ ...d, task_ids: [...d.task_ids, ...ids.filter((x) => !d.task_ids.includes(x))] })
  }
  return changed
}

/** An open task left over from a past day: planned there, not done, not planned again. */
export interface Leftover {
  task: Task
  /** Last past day it was planned for (the commitment's day, if committed). */
  day: string
  committed: boolean
}

/**
 * Loose ends to sort out: open leaves planned on past days not reviewed yet and not planned again,
 * plus the open tasks of the unresolved commitment (those always show, even if planned again).
 */
export function leftovers(days: Day[], tasks: Task[], today: string): Leftover[] {
  const plans = planIndex(days, today)
  const review = dayToReview(days, today)
  const out = new Map<string, Leftover>()
  const past = days.filter((d) => d.day < today && (!d.reviewed || d === review)).sort((a, b) => a.day.localeCompare(b.day))
  for (const d of past) {
    for (const id of d.task_ids) {
      const task = tasks.find((t) => t.id === id)
      if (!task || !isOpen(task) || !isLeaf(tasks, task)) continue
      const committed = d === review && d.committed_ids.includes(id)
      if (!committed && (d.reviewed || plans.has(id) || out.get(id)?.committed)) continue
      out.set(id, { task, day: d.day, committed })
    }
  }
  return [...out.values()].sort((a, b) => Number(b.committed) - Number(a.committed) || a.day.localeCompare(b.day))
}

/** Skip today's commitment; the plan stays (as side quests). */
export function skip(today: string, current?: Day): Effects {
  return { taskPatches: [], xp: [], day: { day: today, status: 'skipped', task_ids: current?.task_ids ?? [], committed_ids: [] } }
}

// ---------- History ----------

/**
 * Per-day points. Done = sized leaves finished that day (an auto-completed parent is
 * skipped: the child that completed it is done the same day, so it is always in `tasks`).
 */
export function dayStats(days: Day[], tasks: Task[], r: Rules): Map<string, DayStats> {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const parents = new Set(tasks.map((t) => t.parent_id))
  const pts = (t?: Task) => (t?.size ? r.sizes[t.size].points : 0)
  const m = new Map<string, DayStats>()
  const get = (day: string) => {
    let s = m.get(day)
    if (!s) m.set(day, (s = { committed: 0, committedDone: 0, done: 0, status: null }))
    return s
  }
  for (const t of tasks) if (t.done_day && !parents.has(t.id)) get(t.done_day).done += pts(t)
  for (const d of days) {
    const s = get(d.day)
    s.status = d.status
    for (const id of d.committed_ids) {
      const t = byId.get(id)
      s.committed += pts(t)
      if (t?.done_day && t.done_day <= d.day) s.committedDone += pts(t)
    }
  }
  return m
}

/** GitHub-style intensity 0-4 of done points relative to daily capacity. */
export function heatLevel(done: number, r: Rules): 0 | 1 | 2 | 3 | 4 {
  if (done <= 0) return 0
  const f = done / r.capacity
  return f < 0.25 ? 1 : f < 0.5 ? 2 : f < 1 ? 3 : 4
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
    const committed = !!commitment?.committed_ids.includes(id)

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
    return d.committed_ids.every((id) => {
      const t = this.tasks.find((x) => x.id === id)
      return !t || !isOpen(t)
    })
  }

  moveToTop(id: string) {
    const t = this.tasks.find((x) => x.id === id)
    if (t) this.patch(t, { position: edgePosition(this.tasks, t.parent_id, 'top', t.id) })
  }

  /** Reopen a done task and its done ancestors, taking back the XP each one earned. Seals and streak stay. */
  uncomplete(id: string, earned: Record<string, number>) {
    for (let t = this.tasks.find((x) => x.id === id); t && !isOpen(t); t = this.tasks.find((x) => x.id === t!.parent_id)) {
      const amount = earned[t.id] ?? 0
      if (amount > 0) this.fx.xp.push({ day: t.done_day!, reason: 'uncomplete', task_id: t.id, amount: -amount })
      this.patch(t, { done_at: null, done_day: null })
    }
  }
}

export function completeTask(s: GameState, id: string, today: string, now: Date, r: Rules): Effects {
  const d = new Draft(s, r, now.toISOString())
  d.complete(id, today)
  return d.fx
}

/** `earned` = net XP per task id (from the ledger), so un-completing gives back exactly what was earned. */
export function uncompleteTask(s: GameState, id: string, earned: Record<string, number>, r: Rules): Effects {
  const d = new Draft(s, r, new Date().toISOString())
  d.uncomplete(id, earned)
  return d.fx
}

/**
 * Resolve a previous day's commitment (if any). `doneIds` = committed tasks the user says were
 * done that day (forgot to tick); the rest go to the top of their sibling list.
 * `others` = other leftovers done on the past day they were planned for.
 */
export function resolveReview(s: GameState, day: Day | undefined, doneIds: string[], now: Date, r: Rules, others: { id: string; day: string }[] = []): Effects {
  const d = new Draft(s, r, now.toISOString())
  for (const o of others) if (!day?.committed_ids.includes(o.id) && d.tasks.some((t) => t.id === o.id && isOpen(t))) d.complete(o.id, o.day)
  if (!day) return d.fx
  const open = day.committed_ids.filter((id) => s.tasks.some((t) => t.id === id && isOpen(t)))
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
