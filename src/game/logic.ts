// Pure game logic: no I/O, no React. Every action returns Effects.
import type { Priority } from './capture.ts'
import { BASE_RULES, getRules, type Rules, type Size } from './rules.ts'
import { addDays } from './time.ts'
import type { Day, DayStats, Effects, GameState, PlanEntry, Task } from './types.ts'

// ---------- XP, streak, level ----------

export function streakMultiplier(streak: number, r: Rules): number {
  return Math.min(1 + r.streakStep * streak, r.streakMultiplierCap)
}

/** Every XP gain: base × streak multiplier × XP multiplier, rounded. */
export function withStreak(baseXp: number, streak: number, r: Rules): number {
  return Math.round(baseXp * streakMultiplier(streak, r) * r.xpMultiplier)
}

/** The player's rules: base + perks of their level + artifacts of their seals. */
export const playerRules = (s: { xp: number; seals: number }) => getRules({ level: levelInfo(s.xp, BASE_RULES).level, seals: s.seals })

// ---------- Coins ----------

/** Deterministic 0..1 from a string (FNV-1a), so client and server roll the same coins. */
export function roll(seed: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193)
  return (h >>> 0) / 0x100000000
}

/** Base coins of a task (no randomness): size × priority. */
export const baseCoins = (t: { size: Size | null; priority: Priority }, r: Rules) => (t.size ? r.coins.size[t.size] * r.coins.priority[t.priority] : 0)

/** Coins for finishing a task on `day`: base × random 0.5-1.5 × coinMultiplier, at least 1 if sized. */
export function taskCoins(t: Task, day: string, r: Rules): number {
  const base = baseCoins(t, r)
  return base ? Math.max(1, Math.round(base * (0.5 + roll(`${t.id}:${day}`)) * r.coinMultiplier)) : 0
}

/** Chest coins when a commitment seals: grows with what was committed. */
export function chestCoins(committed: Task[], day: string, r: Rules): number {
  const base = r.coins.chestBase + committed.reduce((s, t) => s + baseCoins(t, r), 0)
  return Math.round(base * (0.75 + roll(`chest:${day}`) / 2) * r.coinMultiplier)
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

export type Phase = 'planning' | 'committed' | 'sealed' | 'free'

/**
 * Oldest previous day whose commitment is still unresolved. Its open committed tasks show as overdue
 * ("Done then" can still seal it); the next commit closes it (resolveReview).
 */
export function dayToReview(days: Day[], today: string): Day | undefined {
  return days.filter((d) => d.status === 'committed' && d.day < today).sort((a, b) => a.day.localeCompare(b.day))[0]
}

export function phase(days: Day[], today: string, hour: number, r: Rules): Phase {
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

/** Open committed tasks of past commitments still unresolved (see dayToReview). */
export function pendingCommitted(days: Day[], tasks: Task[], today: string): Task[] {
  const ids = days.filter((d) => d.status === 'committed' && d.day < today).flatMap((d) => d.committed_ids)
  return tasks.filter((t) => ids.includes(t.id) && isOpen(t))
}

/**
 * Overdue: open leaves whose last plan is a past day, not planned again. Task id -> that day.
 * Past days stay as history; unplanning (planTasks with null) is what clears an overdue date.
 */
export function overdue(days: Day[], tasks: Task[], today: string): Map<string, string> {
  const planned = planIndex(days, today)
  const m = new Map<string, string>()
  for (const d of [...days].sort((a, b) => a.day.localeCompare(b.day))) {
    if (d.day >= today) break
    for (const id of d.task_ids) {
      const t = tasks.find((x) => x.id === id)
      if (t && isLeaf(tasks, t) && !planned.has(id)) m.set(id, d.day)
    }
  }
  return m
}

/**
 * Plan `ids` for `day` (null = unplan), removing them from any other day's plan from today on;
 * unplanning also drops them from past days (clears an overdue date). Committed tasks never move.
 * Returns the changed days.
 */
export function planTasks(days: Day[], ids: string[], day: string | null, today: string): Day[] {
  const locked = new Set(days.filter((d) => d.day >= today).flatMap((d) => d.task_ids.filter((id) => isCommitted(d, id))))
  ids = ids.filter((id) => !locked.has(id))
  if (ids.length === 0) return []
  const changed: Day[] = []
  for (const d of days) {
    if ((d.day < today && day) || d.day === day) continue
    const task_ids = d.task_ids.filter((x) => !ids.includes(x))
    if (task_ids.length !== d.task_ids.length) changed.push({ ...d, task_ids })
  }
  if (day) {
    const d = days.find((x) => x.day === day) ?? { day, status: 'planned', task_ids: [], committed_ids: [] }
    changed.push({ ...d, task_ids: [...d.task_ids, ...ids.filter((x) => !d.task_ids.includes(x))] })
  }
  return changed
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
  shields: number
  fx: Effects = { taskPatches: [], xp: [] }
  private r: Rules
  private nowIso: string

  constructor(s: GameState, r: Rules, nowIso: string) {
    this.r = r
    this.nowIso = nowIso
    this.tasks = s.tasks.map((t) => ({ ...t }))
    this.days = s.days
    this.streak = s.streak
    this.shields = s.shields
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
    this.fx.xp.push({ day, reason: 'task', task_id: id, amount: withStreak(base * (committed ? r.commitMultiplier : 1), this.streak, r), coins: taskCoins(t, day, r) })

    // Parent auto-completes when all its children are done -> quest bonus.
    let parentId = t.parent_id
    while (parentId) {
      const p = this.tasks.find((x) => x.id === parentId)
      if (!p || !isOpen(p) || this.tasks.some((c) => c.parent_id === p.id && isOpen(c))) break
      this.patch(p, { done_at: this.nowIso, done_day: day })
      this.fx.xp.push({ day, reason: 'quest', task_id: p.id, amount: withStreak(r.questBonus, this.streak, r), coins: Math.round(r.coins.quest * r.coinMultiplier) })
      parentId = p.parent_id
    }

    if (commitment && committed && this.allDone(commitment)) this.seal(commitment)
  }

  /** Seal bonus XP + chest coins, streak +1. */
  seal(d: Day) {
    const committed = d.committed_ids.map((id) => this.tasks.find((t) => t.id === id)).filter((t): t is Task => !!t)
    this.fx.xp.push({ day: d.day, reason: 'seal', task_id: null, amount: withStreak(this.r.sealBonus, this.streak, this.r), coins: chestCoins(committed, d.day, this.r) })
    this.setDay({ ...d, status: 'sealed' })
    this.setStreak(this.streak + 1)
  }

  /** A broken commitment resets the streak (keeping `streakKeep` of it), unless a Streak Shield is used up. */
  breakStreak(day: string) {
    if (this.streak === 0) return this.setStreak(0)
    if (this.shields > 0) {
      this.shields--
      this.fx.xp.push({ day, reason: 'shield', task_id: null, amount: 0 })
    } else this.setStreak(Math.floor(this.streak * this.r.streakKeep))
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

  /** Reopen a done task and its done ancestors, taking back the XP and coins each one earned. Seals and streak stay. */
  uncomplete(id: string, earned: Earned) {
    for (let t = this.tasks.find((x) => x.id === id); t && !isOpen(t); t = this.tasks.find((x) => x.id === t!.parent_id)) {
      const { xp = 0, coins = 0 } = earned[t.id] ?? {}
      if (xp > 0 || coins > 0) this.fx.xp.push({ day: t.done_day!, reason: 'uncomplete', task_id: t.id, amount: -Math.max(0, xp), coins: -Math.max(0, coins) })
      this.patch(t, { done_at: null, done_day: null })
    }
  }
}

export function completeTask(s: GameState, id: string, today: string, now: Date, r: Rules): Effects {
  const d = new Draft(s, r, now.toISOString())
  d.complete(id, today)
  return d.fx
}

/** Net XP and coins earned per task id (from the ledger). */
export type Earned = Record<string, { xp: number; coins: number }>

/** Un-completing gives back exactly what was earned. */
export function uncompleteTask(s: GameState, id: string, earned: Earned, r: Rules): Effects {
  const d = new Draft(s, r, new Date().toISOString())
  d.uncomplete(id, earned)
  return d.fx
}

/**
 * Resolve a previous day's commitment. `doneIds` = tasks the user says were
 * done that day (forgot to tick); the rest go to the top of their sibling list.
 */
export function resolveReview(s: GameState, day: Day, doneIds: string[], now: Date, r: Rules): Effects {
  const d = new Draft(s, r, now.toISOString())
  const open = day.committed_ids.filter((id) => s.tasks.some((t) => t.id === id && isOpen(t)))
  for (const id of open) if (doneIds.includes(id)) d.complete(id, day.day)
  if (d.days.find((x) => x.day === day.day)?.status === 'committed') {
    if (d.allDone(day)) {
      // Nothing left open (e.g. all ticked elsewhere): seal without a click.
      d.seal(day)
    } else {
      // Reverse so the first committed task ends up on top.
      for (const id of [...open].reverse()) if (!doneIds.includes(id)) d.moveToTop(id)
      d.setDay({ ...day, status: 'broken' })
      d.breakStreak(day.day)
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
  const count = (reason: string) => fx.xp.filter((e) => e.reason === reason).length
  return {
    tasks,
    days,
    xp: s.xp + fx.xp.reduce((sum, e) => sum + e.amount, 0),
    coins: s.coins + fx.xp.reduce((sum, e) => sum + (e.coins ?? 0), 0),
    streak: fx.streak ?? s.streak,
    seals: s.seals + count('seal'),
    shields: s.shields + count('shield_buy') - count('shield'),
  }
}

/** Buy one Streak Shield, or why not. */
export function buyShield(s: GameState, today: string, r: Rules): Effects | string {
  if (s.shields >= r.shield.max) return `You can hold ${r.shield.max} shields.`
  if (s.coins < r.shield.price) return `Needs ${r.shield.price - s.coins} more coins.`
  return { taskPatches: [], xp: [{ day: today, reason: 'shield_buy', task_id: null, amount: 0, coins: -r.shield.price }] }
}
