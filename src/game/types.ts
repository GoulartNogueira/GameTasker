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
}

/** planned = editable draft; committed = locked promise. */
export type DayStatus = 'planned' | 'committed' | 'skipped' | 'sealed' | 'broken'

export interface Day {
  day: string
  status: DayStatus
  task_ids: string[]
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
