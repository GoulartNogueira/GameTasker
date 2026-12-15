import { closestCenter, DndContext, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ChevronDown, ChevronRight, GripVertical, Lock, NotebookText } from 'lucide-react'
import { Fragment, useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { ancestors, children, groupByProject, hasChildren, isLeaf, isOpen, openLeaves, subtreePoints, totalPoints } from '@/game/logic'
import type { Rules, Size } from '@/game/rules'
import type { Day, PlanEntry, Task } from '@/game/types'
import type { Game } from '@/hooks/useGame'
import { cn, dayLabel } from '@/lib/utils'
import type { Priority } from '@/game/capture'
import { PRIORITY_CIRCLE, PRIORITY_COLOR } from './QuickAdd'

export interface TreeCtx {
  tasks: Task[]
  rules: Rules
  today: string
  days: Day[]
  /** Day each task is planned for, and whether it's committed. */
  plans: Map<string, PlanEntry>
  /** Show only tasks that still have unplanned work. */
  unplannedOnly?: boolean
  /** Search filter: only these ids are shown (see searchIds). */
  match?: Set<string> | null
  openTask: (id: string) => void
  actions: Game['actions']
}

const SIZES: Size[] = ['S', 'M', 'L']

export function SizePicker({ value, onChange, rules }: { value: Size | null; onChange: (s: Size) => void; rules: Rules }) {
  return (
    <div className="flex rounded-lg border p-0.5" role="radiogroup" aria-label="Size">
      {SIZES.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          title={`${rules.sizes[s].label} · ${rules.sizes[s].points} pt`}
          className={cn('h-7 w-8 rounded-md text-xs font-semibold', value === s ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}
          onClick={() => onChange(s)}
        >
          {s}
        </button>
      ))}
    </div>
  )
}

/** Leaf (open or done): S/M/L. Parent: points of its open subtasks, or of all of them once done. */
export function SizeBadge({ task, tasks, rules }: { task: Task; tasks: Task[]; rules: Rules }) {
  if (isLeaf(tasks, task) || !hasChildren(tasks, task))
    return task.size ? (
      <span className="shrink-0 rounded bg-muted px-1 text-[0.7rem] leading-4 font-semibold text-muted-foreground" title={`${rules.sizes[task.size].label} · ${rules.sizes[task.size].points} pt`}>
        {task.size}
      </span>
    ) : null
  return (
    <span className="shrink-0 rounded bg-muted px-1 text-[0.7rem] leading-4 font-semibold text-muted-foreground tabular-nums" title="Sum of subtask points">
      {isOpen(task) ? subtreePoints(tasks, task, rules) : totalPoints(tasks, task, rules)} pt
    </span>
  )
}

/** A day's locked commitment, shown as a group inside the day. */
export function CommitGroup({ tasks, sealed, note, children }: { tasks: Task[]; sealed: boolean; note?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={cn('my-1 rounded-lg border-2 px-2 pb-1', sealed ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30' : 'border-amber-400 bg-amber-50 dark:bg-amber-950/30')}>
      <h3 className="flex items-center gap-1 pt-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {sealed ? '🏆' : <Lock className="size-3" />} Committed
        <span className="ml-auto font-normal normal-case tabular-nums">
          {tasks.filter((t) => !isOpen(t)).length}/{tasks.length} done
        </span>
      </h3>
      {children}
      {note && <p className="pb-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  )
}

/** Unplanned work, clustered by the root task's project. */
export function ProjectGroups({ ctx }: { ctx: TreeCtx }) {
  const groups = groupByProject(children(ctx.tasks, null).filter((t) => visible(ctx, t)))
  if (groups.length === 1 && groups[0].project === null) return <TaskList parentId={null} ctx={ctx} />
  return groups.map(({ project, items }) => (
    <details key={project ?? ''} open className="group">
      <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" />
        {project ? `#${project}` : 'No project'}
        <span className="font-normal">({items.length})</span>
      </summary>
      <TaskList parentId={null} ctx={ctx} only={(t) => t.project === project} />
    </details>
  ))
}

/** Unplanned open leaves, flat, P1 first; tree order inside each priority. */
export function PriorityGroups({ ctx }: { ctx: TreeCtx }) {
  const leaves: Task[] = []
  const walk = (parentId: string | null) => {
    for (const t of children(ctx.tasks, parentId)) {
      if (!isOpen(t)) continue
      if (isLeaf(ctx.tasks, t)) {
        if (!ctx.plans.has(t.id) && (!ctx.match || ctx.match.has(t.id))) leaves.push(t)
      } else walk(t.id)
    }
  }
  walk(null)
  return ([1, 2, 3, 4] as Priority[]).map((p) => {
    const items = leaves.filter((t) => t.priority === p)
    if (items.length === 0) return null
    return (
      <details key={p} open className="group">
        <summary className={cn('flex cursor-pointer list-none items-center gap-1 text-xs font-semibold tracking-wide uppercase', PRIORITY_COLOR[p])}>
          <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" />
          Priority {p}
          <span className="font-normal text-muted-foreground">({items.length})</span>
        </summary>
        <ul className="flex flex-col">
          {items.map((t) => (
            <li key={t.id}>
              <TaskRow task={t} ctx={ctx} showPath />
            </li>
          ))}
        </ul>
      </details>
    )
  })
}

export function PlanBadge({ plan, today }: { plan: PlanEntry | undefined; today: string }) {
  if (!plan) return null
  return (
    <span
      className={cn(
        'flex shrink-0 items-center gap-0.5 rounded px-1 text-[0.7rem] leading-4 font-medium',
        plan.committed
          ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
          : plan.day < today
            ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200'
            : 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200',
      )}
    >
      {plan.committed && <Lock className="size-3" />}
      {dayLabel(plan.day, today, true)}
    </span>
  )
}

/** #project @tags, or nothing. */
export function Meta({ task }: { task: Task }) {
  if (!task.project && task.tags.length === 0) return null
  return <span className="min-w-0 truncate">{[task.project && `#${task.project}`, ...task.tags.map((t) => `@${t}`)].filter(Boolean).join(' ')}</span>
}

/** Clickable ancestor path: each segment opens that parent. */
export function Breadcrumb({ task, ctx, className }: { task: Task; ctx: TreeCtx; className?: string }) {
  const as = ancestors(ctx.tasks, task)
  if (as.length === 0) return null
  return (
    <span className={cn('flex min-w-0 items-center text-[0.7rem] text-muted-foreground', className)}>
      {as.map((a, i) => (
        <Fragment key={a.id}>
          {i > 0 && <span className="shrink-0 px-0.5">›</span>}
          <button className="max-w-[12rem] min-w-0 truncate py-0.5 hover:underline" onClick={() => ctx.openTask(a.id)}>
            {a.title}
          </button>
        </Fragment>
      ))}
    </span>
  )
}

function visible(ctx: TreeCtx, t: Task): boolean {
  if (!isOpen(t)) return false
  if (ctx.match && !ctx.match.has(t.id)) return false
  if (!ctx.unplannedOnly) return true
  const leaves = openLeaves(ctx.tasks, t)
  return leaves.length === 0 || leaves.some((l) => !ctx.plans.has(l.id))
}

/** Drag-to-reorder list: `onMove(id, overId)` when an item is dropped on another's slot. Items use useSortableRow. */
export function SortableList({ ids, onMove, children }: { ids: string[]; onMove: (id: string, overId: string) => void; children: React.ReactNode }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) onMove(String(active.id), String(over.id))
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul className="flex flex-col">{children}</ul>
      </SortableContext>
    </DndContext>
  )
}

/** Props for a SortableList item's <li>, and its drag handle. */
export function useSortableRow(id: string) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  return {
    li: { ref: setNodeRef, style: { transform: CSS.Translate.toString(transform), transition }, className: cn(isDragging && 'relative z-20 opacity-80') },
    grip: (
      <button ref={setActivatorNodeRef} {...attributes} {...listeners} className="touch-none p-1 text-muted-foreground/60" aria-label="Drag to reorder">
        <GripVertical className="size-4" />
      </button>
    ),
  }
}

/** Sortable list of open siblings; drag only reorders within the same parent. */
export function TaskList({ parentId, ctx, only }: { parentId: string | null; ctx: TreeCtx; only?: (t: Task) => boolean }) {
  const items = children(ctx.tasks, parentId).filter((t) => visible(ctx, t) && (!only || only(t)))
  if (items.length === 0) return null
  return (
    <SortableList ids={items.map((t) => t.id)} onMove={ctx.actions.reorder}>
      {items.map((t) => (
        <TaskNode key={t.id} task={t} ctx={ctx} />
      ))}
    </SortableList>
  )
}

function TaskNode({ task, ctx }: { task: Task; ctx: TreeCtx }) {
  const { li, grip } = useSortableRow(task.id)
  const [expanded, setExpanded] = useState(true)
  const leaf = isLeaf(ctx.tasks, task)

  return (
    <li {...li}>
      <TaskRow
        task={task}
        ctx={ctx}
        grip={grip}
        toggle={
          leaf ? undefined : (
            <button className="flex size-5 items-center justify-center" onClick={() => setExpanded(!expanded)} aria-label={expanded ? 'Collapse' : 'Expand'}>
              {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
          )
        }
      />
      {!leaf && expanded && (
        <div className="ml-4 border-l pl-1">
          <TaskList parentId={task.id} ctx={ctx} />
        </div>
      )}
    </li>
  )
}

/**
 * One task: [grip] checkbox|chevron · title (tap = details) · [extra actions].
 * Second line, metadata: planned day · size · #project @tags (absent when empty).
 */
export function TaskRow({
  task,
  ctx,
  grip,
  toggle,
  showPath,
  hidePlan,
  extra,
}: {
  task: Task
  ctx: TreeCtx
  grip?: React.ReactNode
  toggle?: React.ReactNode
  showPath?: boolean
  hidePlan?: boolean
  extra?: React.ReactNode
}) {
  const leaf = isLeaf(ctx.tasks, task)
  const done = !isOpen(task)
  // A done task without subtasks can be reopened (its XP is taken back).
  const parent = hasChildren(ctx.tasks, task)
  const reopenable = done && !parent
  const plan = leaf && !done && !hidePlan ? ctx.plans.get(task.id) : undefined
  const size = <SizeBadge task={task} tasks={ctx.tasks} rules={ctx.rules} />
  const meta = !!(plan || task.size || parent || task.project || task.tags.length)
  return (
    <div className="flex min-h-11 items-center gap-1.5 rounded-md bg-background">
      {grip}
      {toggle ?? (
        <Checkbox
          className={cn('size-5 rounded-full', !done && ['border-2', PRIORITY_CIRCLE[task.priority]])}
          checked={done}
          disabled={done ? !reopenable : !leaf}
          onCheckedChange={() => (done ? ctx.actions.uncomplete(task.id) : ctx.actions.complete(task.id))}
          aria-label={done ? 'Reopen' : `Complete (priority ${task.priority})`}
        />
      )}
      <div className="min-w-0 flex-1 px-1">
        {showPath && <Breadcrumb task={task} ctx={ctx} />}
        <button className="flex w-full min-w-0 flex-col gap-0.5 py-1 text-left" onClick={() => ctx.openTask(task.id)}>
          <span className="flex w-full min-w-0 items-center gap-1">
            <span className={cn('truncate', done && 'text-muted-foreground line-through', parent && 'font-medium')}>{task.title}</span>
            {task.notes && <NotebookText className="size-3.5 shrink-0 text-muted-foreground" aria-label="Has notes" />}
          </span>
          {meta && (
            <span className="flex min-w-0 items-center gap-1.5 text-[0.7rem] text-muted-foreground">
              <PlanBadge plan={plan} today={ctx.today} />
              {size}
              <Meta task={task} />
            </span>
          )}
        </button>
      </div>
      {extra}
    </div>
  )
}
