import { closestCenter, DndContext, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ChevronDown, ChevronRight, GripVertical, Plus, Target, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { children, isLeaf, isOpen, type Phase } from '@/game/logic'
import type { Size } from '@/game/rules'
import type { Task } from '@/game/types'
import type { Game } from '@/hooks/useGame'
import { cn } from '@/lib/utils'

export interface TreeCtx {
  tasks: Task[]
  phase: Phase
  committed: Set<string>
  selected: Set<string>
  toggleSelect: (id: string) => void
  actions: Game['actions']
}

const SIZES: Size[] = ['S', 'M', 'L']

export function SizePicker({ value, onChange }: { value: Size | null; onChange: (s: Size) => void }) {
  return (
    <div className="flex gap-1">
      {SIZES.map((s) => (
        <Button key={s} type="button" size="sm" variant={value === s ? 'default' : 'outline'} className="w-9" onClick={() => onChange(s)}>
          {s}
        </Button>
      ))}
    </div>
  )
}

export function AddTask({ onAdd, autoFocus, placeholder = 'New quest…' }: { onAdd: (title: string, size: Size) => void; autoFocus?: boolean; placeholder?: string }) {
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
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} className="flex-1" />
      <SizePicker value={size} onChange={setSize} />
      <Button type="submit" size="icon" aria-label="Add">
        <Plus />
      </Button>
    </form>
  )
}

/** Sortable list of open siblings; drag only reorders within the same parent. */
export function TaskList({ parentId, ctx }: { parentId: string | null; ctx: TreeCtx }) {
  const items = children(ctx.tasks, parentId).filter(isOpen)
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
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const leaf = isLeaf(ctx.tasks, task)
  const committed = ctx.committed.has(task.id)
  const { actions } = ctx

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn(isDragging && 'relative z-20 opacity-80')}>
      <div className="flex min-h-11 items-center gap-1 rounded-md bg-background">
        <button ref={setActivatorNodeRef} {...attributes} {...listeners} className="touch-none p-1 text-muted-foreground" aria-label="Drag to reorder">
          <GripVertical className="size-4" />
        </button>
        {leaf ? (
          <Checkbox className="size-5" checked={false} onCheckedChange={() => actions.complete(task.id)} aria-label="Complete" />
        ) : (
          <button className="p-0.5" onClick={() => setExpanded(!expanded)} aria-label={expanded ? 'Collapse' : 'Expand'}>
            {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          </button>
        )}
        <button className="min-w-0 flex-1 truncate px-1 text-left" onClick={() => setEditing(!editing)}>
          {task.title}
        </button>
        {committed && <Target className="size-4 shrink-0 text-amber-600" aria-label="Committed today" />}
        {leaf && task.size && <span className="w-5 shrink-0 text-center text-xs font-semibold text-muted-foreground">{task.size}</span>}
        {ctx.phase === 'planning' && leaf && task.size && (
          <Button
            size="sm"
            variant={ctx.selected.has(task.id) ? 'default' : 'outline'}
            className="h-7 px-2"
            onClick={() => ctx.toggleSelect(task.id)}
          >
            {ctx.selected.has(task.id) ? 'Today ✓' : '+ Today'}
          </Button>
        )}
      </div>

      {leaf && task.size === 'L' && !committed && !adding && (
        <button className="ml-14 text-xs text-amber-700 underline" onClick={() => setAdding(true)}>
          Split me?
        </button>
      )}

      {editing && (
        <div className="ml-7 flex flex-wrap items-center gap-2 pb-2">
          <Input
            defaultValue={task.title}
            className="h-8 min-w-40 flex-1"
            onBlur={(e) => e.target.value.trim() && e.target.value !== task.title && actions.rename(task.id, e.target.value.trim())}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          {leaf && <SizePicker value={task.size} onChange={(s) => actions.setSize(task.id, s)} />}
          {!committed && (
            <>
              <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
                <Plus /> Subtask
              </Button>
              <Button size="sm" variant="ghost" aria-label="Delete" onClick={() => confirm(`Delete "${task.title}" and its subtasks?`) && actions.remove(task.id)}>
                <Trash2 />
              </Button>
            </>
          )}
        </div>
      )}

      {adding && (
        <div className="ml-7 pb-2">
          <AddTask
            autoFocus
            placeholder="Subtask…"
            onAdd={(title, size) => {
              actions.addTask(title, size, task.id)
              setExpanded(true)
            }}
          />
          <button className="mt-1 text-xs text-muted-foreground" onClick={() => setAdding(false)}>
            Done adding
          </button>
        </div>
      )}

      {expanded && (
        <div className="ml-3 border-l pl-2">
          <TaskList parentId={task.id} ctx={ctx} />
        </div>
      )}
    </li>
  )
}
