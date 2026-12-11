// Pure QuestGuide <-> Todoist field mapping (no I/O): what to write on each side.
import type { Priority } from '../../../src/game/capture.ts'
import type { Size } from '../../../src/game/rules.ts'
import type { Task } from '../../../src/game/types.ts'

export const COMMIT_LABEL = 'commit'
const SIZES: Size[] = ['S', 'M', 'L']
const RESERVED = new Set<string>([COMMIT_LABEL, ...SIZES])

export interface Due {
  date: string
  is_recurring?: boolean
}

/** The Todoist item fields the sync uses (API v1 /sync). */
export interface Item {
  id: string
  content: string
  description: string
  project_id: string
  parent_id: string | null
  labels: string[]
  /** API order: 4 = p1 (urgent) … 1 = p4. */
  priority: number
  due: Due | null
  checked: boolean
  completed_at: string | null
  is_deleted: boolean
  child_order: number
}

/** Last known Todoist state of a linked task (`tasks.todoist`). */
export interface Snapshot {
  content: string
  description: string
  labels: string[]
  priority: number
  /** null = unknown (subtasks follow their parent's project). */
  project_id: string | null
  parent_id: string | null
  due: Due | null
  checked: boolean
  /** done_at we last closed a recurring item for: closing one only moves its date. */
  closed_for?: string | null
}

export type LinkedTask = Task & { todoist_id: string | null; todoist: Snapshot | null }
export type TaskFields = Pick<Task, 'title' | 'notes' | 'project' | 'tags' | 'priority' | 'size'>

export interface Command {
  type: string
  uuid: string
  temp_id?: string
  args: Record<string, unknown>
}

export const snapshotOf = (i: Item, closed_for?: string | null): Snapshot => ({
  content: i.content,
  description: i.description,
  labels: i.labels,
  priority: i.priority,
  project_id: i.project_id,
  parent_id: i.parent_id,
  due: i.due,
  checked: i.checked,
  closed_for,
})

/** Todoist p1 is the API's 4; QuestGuide keeps p1 = 1. */
const priorityFlip = (p: number) => 5 - p

export const dueDay = (due: Due | null) => due?.date.slice(0, 10) ?? null

// ---------- Todoist -> QuestGuide ----------

/** Task fields from an item; `project` is the item's project name (null = Inbox). Parent and plan are the caller's. */
export function fromItem(i: Item, project: string | null): TaskFields {
  return {
    title: i.content.trim().slice(0, 500) || '(untitled)',
    notes: i.description ? i.description.slice(0, 10000) : null,
    project: project?.slice(0, 100) || null,
    tags: i.labels.filter((l) => !RESERVED.has(l)),
    priority: priorityFlip(i.priority) as Priority,
    size: SIZES.find((s) => i.labels.includes(s)) ?? null,
  }
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))

/** The fields of `want` that differ from `t`. */
export function diff(t: TaskFields, want: TaskFields): Partial<TaskFields> {
  const out: Partial<TaskFields> = {}
  for (const k of Object.keys(want) as (keyof TaskFields)[]) {
    const same = k === 'tags' ? sameSet(t.tags, want.tags) : t[k] === want[k]
    if (!same) Object.assign(out, { [k]: want[k] })
  }
  return out
}

/** Sort so that every parent comes before its children. */
export function parentsFirst<T>(xs: T[], id: (x: T) => string, parent: (x: T) => string | null): T[] {
  const byId = new Map(xs.map((x) => [id(x), x]))
  const depth = (x: T): number => {
    const p = parent(x)
    const px = p ? byId.get(p) : undefined
    return px && px !== x ? 1 + depth(px) : 0
  }
  return xs.map((x) => [depth(x), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x)
}

// ---------- QuestGuide -> Todoist ----------

export interface PushCtx {
  /** Todoist id (or the parent task's temp id) of the parent item; null for a root task. */
  parentId: string | null
  /** Todoist project id for the task's project (Inbox when none). Subtasks follow their parent. */
  projectId: string
  /** Day the task is planned for, today or later. */
  plannedDay: string | null
  committed: boolean
  today: string
  /** The user sorted out the past day of the current (overdue) due date and left the task unplanned. */
  dropOverdue?: boolean
}

export const labelsOf = (t: Task, committed: boolean) => [
  ...t.tags.filter((l) => !RESERVED.has(l)),
  ...(t.size ? [t.size] : []),
  ...(committed ? [COMMIT_LABEL] : []),
]

/**
 * The due date to send, or undefined to leave Todoist's as is: recurring dates are never touched,
 * an overdue date isn't cleared just because the day passed (only when `dropOverdue`), and a
 * same-day date keeps its time.
 */
export function dueChange(planned: string | null, current: Due | null, today: string, dropOverdue = false): Due | null | undefined {
  if (current?.is_recurring) return undefined
  const cur = dueDay(current)
  if (planned === cur) return undefined
  if (!planned && cur && cur < today && !dropOverdue) return undefined
  return planned ? { date: planned } : null
}

/** Commands that bring Todoist in line with `t`, and the snapshot to store once they all succeed. */
export function pushCommands(t: LinkedTask, c: PushCtx, uuid: () => string): { commands: Command[]; next: Snapshot } {
  const want = { content: t.title, description: t.notes ?? '', labels: labelsOf(t, c.committed), priority: priorityFlip(t.priority) }
  const place = c.parentId ? { parent_id: c.parentId } : { project_id: c.projectId }

  if (!t.todoist_id) {
    // uuid = task id: Todoist ignores a repeated uuid, so a retried push never creates a duplicate.
    const commands: Command[] = [{ type: 'item_add', uuid: t.id, temp_id: t.id, args: { ...want, ...place, ...(c.plannedDay ? { due: { date: c.plannedDay } } : {}) } }]
    if (t.done_at) commands.push({ type: 'item_close', uuid: uuid(), args: { id: t.id } })
    const due = c.plannedDay ? { date: c.plannedDay } : null
    return { commands, next: { ...want, project_id: c.parentId ? null : c.projectId, parent_id: c.parentId, due, checked: !!t.done_at } }
  }

  const s: Snapshot = t.todoist ?? { content: '', description: '', labels: [], priority: 0, project_id: null, parent_id: null, due: null, checked: false }
  const id = t.todoist_id
  const commands: Command[] = []
  const update: Record<string, unknown> = {}
  if (want.content !== s.content) update.content = want.content
  if (want.description !== s.description) update.description = want.description
  if (want.priority !== s.priority) update.priority = want.priority
  if (!sameSet(want.labels, s.labels)) update.labels = want.labels
  const due = dueChange(c.plannedDay, s.due, c.today, c.dropOverdue)
  if (due !== undefined) update.due = due
  if (Object.keys(update).length) commands.push({ type: 'item_update', uuid: uuid(), args: { id, ...update } })

  const moved = c.parentId !== s.parent_id || (!c.parentId && c.projectId !== s.project_id)
  if (moved) commands.push({ type: 'item_move', uuid: uuid(), args: { id, ...place } })

  const recurring = !!s.due?.is_recurring
  let { checked, closed_for } = s
  if (recurring) {
    if (t.done_at && t.done_at !== s.closed_for) {
      commands.push({ type: 'item_close', uuid: uuid(), args: { id } })
      closed_for = t.done_at
    }
  } else if (!!t.done_at !== s.checked) {
    commands.push({ type: t.done_at ? 'item_close' : 'item_uncomplete', uuid: uuid(), args: { id } })
    checked = !!t.done_at
  }

  const next: Snapshot = {
    ...want,
    project_id: c.parentId ? s.project_id : c.projectId,
    parent_id: c.parentId,
    due: due === undefined ? s.due : due,
    checked,
    closed_for,
  }
  return { commands, next }
}
