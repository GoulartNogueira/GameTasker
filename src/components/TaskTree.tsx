import { closestCenter, DndContext, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ChevronDown, ChevronRight, GripVertical, Lock, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { children, isLeaf, isOpen, openLeaves, subtreePoints } from '@/game/logic'
import type { Rules, Size } from '@/game/rules'
import type { Day, Task } from '@/game/types'
import type { Game } from '@/hooks/useGame'
import { cn, dayLabel } from '@/lib/utils'

export interface TreeCtx {
  tasks: Task[]
  rules: Rules
  today: string
  /** Day each task is planned/committed for. */
  plans: Map<string, Day>
  /** Show only tasks that still have unplanned work. */
  unplannedOnly?: boolean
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

export function AddTask({ onAdd, placeholder = 'New quest…', rules, autoFocus }: { onAdd: (title: string, size: Size) => void; placeholder?: string; rules: Rules; autoFocus?: boolean }) {
  const [title, setTitle] = useState('')
  const [size, setSize] = useState<Size>('M')
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!title.trim()) return
        onAdd(title.trim(), size)
        setTitle('')
      }}
    >
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} className="h-9 min-w-0 flex-1" enterKeyHint="done" />
      <SizePicker value={size} onChange={setSize} rules={rules} />
      <Button type="submit" size="icon-lg" aria-label="Add" disabled={!title.trim()}>
        <Plus />
      </Button>
    </form>
  )
}

/** Leaf: S/M/L. Parent: total points of its open subtasks. */
export function SizeBadge({ task, tasks, rules }: { task: Task; tasks: Task[]; rules: Rules }) {
  if (isLeaf(tasks, task)) return task.size ? <span className="w-7 shrink-0 text-center text-xs font-semibold text-muted-foreground">{task.size}</span> : null
  return (
    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground tabular-nums" title="Sum of subtask points">
      {subtreePoints(tasks, task, rules)} pt
    </span>
  )
}

export function PlanBadge({ day, today }: { day: Day | undefined; today: string }) {
  if (!day) return null
  return (
    <span className={cn('flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[0.7rem] font-medium', day.status === 'committed' ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200' : 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200')}>
      {day.status === 'committed' && <Lock className="size-3" />}
      {dayLabel(day.day, today, true)}
    </span>
  )
}

function visible(ctx: TreeCtx, t: Task): boolean {
  if (!isOpen(t)) return false
  if (!ctx.unplannedOnly) return true
  const leaves = openLeaves(ctx.tasks, t)
  return leaves.length === 0 || leaves.some((l) => !ctx.plans.has(l.id))
}

/** Sortable list of open siblings; drag only reorders within the same parent. */
export function TaskList({ parentId, ctx }: { parentId: string | null; ctx: TreeCtx }) {
  const items = children(ctx.tasks, parentId).filter((t) => visible(ctx, t))
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) ctx.actions.reorder(String(active.id), String(over.id))
  }
  if (items.length === 0) return null
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={items.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <ul className="flex flex-col">
          {items.map((t) => (
            <TaskNode key={t.id} task={t} ctx={ctx} />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  )
}

function TaskNode({ task, ctx }: { task: Task; ctx: TreeCtx }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: task.id })
  const [expanded, setExpanded] = useState(true)
  const leaf = isLeaf(ctx.tasks, task)

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn(isDragging && 'relative z-20 opacity-80')}>
      <TaskRow
        task={task}
        ctx={ctx}
        grip={
          <button ref={setActivatorNodeRef} {...attributes} {...listeners} className="touch-none p-1 text-muted-foreground/60" aria-label="Drag to reorder">
            <GripVertical className="size-4" />
          </button>
        }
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

/** One task line: [grip] checkbox|chevron · title (tap = details) · plan · size. */
export function TaskRow({ task, ctx, grip, toggle, path, hidePlan }: { task: Task; ctx: TreeCtx; grip?: React.ReactNode; toggle?: React.ReactNode; path?: string; hidePlan?: boolean }) {
  const leaf = isLeaf(ctx.tasks, task)
  const done = !isOpen(task)
  return (
    <div className="flex min-h-11 items-center gap-1.5 rounded-md bg-background">
      {grip}
      {toggle ?? <Checkbox className="size-5" checked={done} disabled={done || !leaf} onCheckedChange={() => ctx.actions.complete(task.id)} aria-label="Complete" />}
      <button className="min-w-0 flex-1 px-1 text-left" onClick={() => ctx.openTask(task.id)}>
        {path && <span className="block truncate text-[0.7rem] text-muted-foreground">{path}</span>}
        <span className={cn('block truncate', done && 'text-muted-foreground line-through', !leaf && 'font-medium')}>{task.title}</span>
      </button>
      {leaf && !done && !hidePlan && <PlanBadge day={ctx.plans.get(task.id)} today={ctx.today} />}
      <SizeBadge task={task} tasks={ctx.tasks} rules={ctx.rules} />
    </div>
  )
}
