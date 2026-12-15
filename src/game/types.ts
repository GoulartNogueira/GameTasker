import type { Priority } from './capture.ts'
import type { Size } from './rules.ts'

export interface Task {
  id: string
  parent_id: string | null
  title: string
  size: Size | null
  position: number
  done_at: string | null
  /** Local (game) day the task counts as done on, YYYY-MM-DD. */
  done_day: string | null
  /** Free-form details; the title stays short. */
  notes: string | null
  project: string | null
  tags: string[]
  /** 1 = highest … 4 = none (Todoist). Visual only; order is still manual. */
  priority: Priority
}

/** planned = no commitment yet; committed = commitment locked; skipped = no commitment that day. */
export type DayStatus = 'planned' | 'committed' | 'skipped' | 'sealed' | 'broken'

export interface Day {
  day: string
  status: DayStatus
  /** Everything planned for the day. Always editable, except committed tasks. */
  task_ids: string[]
  /** The commitment: locked subset of task_ids picked when committing. The rest are side quests. */
  committed_ids: string[]
}

/** Where an open task is planned, and whether it's part of that day's commitment (locked). */
export interface PlanEntry {
  day: string
  committed: boolean
}

/** shield_buy = a Streak Shield bought (coins only); shield = one used up instead of breaking the streak. */
export type XpReason = 'task' | 'quest' | 'seal' | 'uncomplete' | 'shield_buy' | 'shield'

export interface XpEvent {
  day: string
  amount: number
  reason: XpReason
  task_id: string | null
  /** Coins gained (or spent, negative) with this event. */
  coins?: number
}

/** Points of a past (or current) day. Committed = locked promise; done = all sized leaves finished that day. */
export interface DayStats {
  committed: number
  /** Committed points finished by the end of that day. */
  committedDone: number
  done: number
  status: DayStatus | null
}

export interface GameState {
  tasks: Task[]
  days: Day[]
  xp: number
  streak: number
  coins: number
  /** Sealed commitments ever: each chest may drop an artifact. */
  seals: number
  /** Streak Shields owned. */
  shields: number
}

/** Changes produced by a game action; applied locally and persisted. */
export interface Effects {
  taskPatches: { id: string; patch: Partial<Task> }[]
  xp: XpEvent[]
  day?: Day
  streak?: number
}
