import type { Size } from './rules'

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
}

/** planned = editable draft; committed = locked promise. */
export type DayStatus = 'planned' | 'committed' | 'skipped' | 'sealed' | 'broken'

export interface Day {
  day: string
  status: DayStatus
  /** Planned (draft) or committed (locked) tasks. */
  task_ids: string[]
  /** Optional tasks: planned for the day but never committed, so no harm if left undone. Editable on any day. */
  optional_ids?: string[]
}

/** Where an open task is planned: committed (locked), planned (draft, will be committed) or optional. */
export interface PlanEntry {
  day: string
  status: 'planned' | 'committed' | 'optional'
}

export type XpReason = 'task' | 'quest' | 'seal'

export interface XpEvent {
  day: string
  amount: number
  reason: XpReason
  task_id: string | null
}

export interface GameState {
  tasks: Task[]
  days: Day[]
  xp: number
  streak: number
}

/** Changes produced by a game action; applied locally and persisted. */
export interface Effects {
  taskPatches: { id: string; patch: Partial<Task> }[]
  xp: XpEvent[]
  day?: Day
  streak?: number
}
