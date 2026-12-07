import { Dialog } from '@base-ui/react/dialog'
import { ChevronLeft, Lock, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { parseCapture, type Priority } from '@/game/capture'
import { children, isLeaf, isOpen, openLeaves, subtreePoints } from '@/game/logic'
import { addDays } from '@/game/time'
import type { Task } from '@/game/types'
import { cn, dayLabel } from '@/lib/utils'
import { useRef, useState } from 'react'
import { AtSign, Flag, Hash } from 'lucide-react'
import { Chip, PRIORITY_COLOR, QuickAdd, SmartInput, useNames } from './QuickAdd'
import { Breadcrumb, SizePicker, TaskRow, type TreeCtx } from './TaskTree'

/** Bottom sheet with everything about one task: title, size, plan, subtasks, delete. */
export function TaskSheet({ id, ctx, onClose }: { id: string | null; ctx: TreeCtx; onClose: () => void }) {
  const task = id ? ctx.tasks.find((t) => t.id === id) : undefined
  return (
    <Dialog.Root open={!!task} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/30 transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[85dvh] max-w-md overflow-y-auto rounded-t-2xl bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl transition-transform data-[ending-style]:translate-y-full data-[starting-style]:translate-y-full">
          {task && <Body key={task.id} task={task} ctx={ctx} onClose={onClose} />}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Body({ task, ctx, onClose }: { task: Task; ctx: TreeCtx; onClose: () => void }) {
  const { tasks, actions, rules, today, plans } = ctx
  const leaf = isLeaf(tasks, task)
  const open = isOpen(task)
  const leaves = openLeaves(tasks, task)
  const plan = leaf ? plans.get(task.id) : undefined
  const locked = leaves.some((l) => plans.get(l.id)?.committed)
  const plannedDays = new Set(leaves.map((l) => plans.get(l.id)?.day ?? null))
  const current = plannedDays.size === 1 ? [...plannedDays][0] : undefined // undefined = mixed
  const parent = tasks.find((t) => t.id === task.parent_id)
  const subs = children(tasks, task.id).filter(isOpen)

  const choose = (day: string | null) => actions.plan([task.id], day)
  const chips: [string, string | null][] = [
    ['Today', today],
    ['Tomorrow', addDays(today, 1)],
    ['Not planned', null],
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-1">
        {parent ? (
          <>
            <button className="shrink-0 p-1 text-muted-foreground" onClick={() => ctx.openTask(parent.id)} aria-label="Open parent">
              <ChevronLeft className="size-4" />
            </button>
            <Breadcrumb task={task} ctx={ctx} className="text-xs" />
          </>
        ) : (
          <span className="text-xs text-muted-foreground">Quest</span>
        )}
        <Dialog.Close className="ml-auto p-1 text-muted-foreground" aria-label="Close">
          <X className="size-5" />
        </Dialog.Close>
      </div>

      <Dialog.Title render={<div />}>
        <TitleEditor key={task.title} task={task} ctx={ctx} canPlan={open && !locked} />
      </Dialog.Title>

      <textarea
        key={task.notes ?? ''}
        defaultValue={task.notes ?? ''}
        placeholder="Notes, details, links…"
        aria-label="Notes"
        maxLength={10000}
        rows={2}
        className="field-sizing-content max-h-60 min-h-16 w-full resize-none rounded-lg border bg-transparent px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        onBlur={(e) => e.target.value.trim() !== (task.notes ?? '') && actions.setNotes(task.id, e.target.value)}
      />

      {open && (
        <Field label="Size">
          {leaf ? (
            <div className="flex items-center gap-3">
              <SizePicker value={task.size} onChange={(s) => actions.setSize(task.id, s)} rules={rules} />
              {task.size && (
                <span className="text-xs text-muted-foreground">
                  {rules.sizes[task.size].label} · {rules.sizes[task.size].points} pt
                </span>
              )}
            </div>
          ) : (
            <p className="text-sm">
              <b className="tabular-nums">{subtreePoints(tasks, task, rules)} pt</b> <span className="text-muted-foreground">· sum of open subtasks</span>
            </p>
          )}
        </Field>
      )}

      {open && leaves.length > 0 && (
        <Field label={leaf ? 'Plan' : `Plan all ${leaves.length} subtasks`}>
          {locked ? (
            <p className="flex items-center gap-1 text-sm text-amber-700">
              <Lock className="size-4" /> Committed{plan ? ` for ${dayLabel(plan.day, today).toLowerCase()}` : ''}
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {chips.map(([label, day]) => (
                <Button key={label} size="sm" variant={current === day ? 'default' : 'outline'} onClick={() => choose(day)}>
                  {label}
                </Button>
              ))}
              <label className={cn('relative', current && current > addDays(today, 1) && 'font-semibold')}>
                <Button size="sm" variant={current && current > addDays(today, 1) ? 'default' : 'outline'} render={<span />}>
                  {current && current > addDays(today, 1) ? dayLabel(current, today, true) : 'Pick date…'}
                </Button>
                <input
                  type="date"
                  min={today}
                  className="absolute inset-0 opacity-0"
                  value={current ?? ''}
                  onChange={(e) => e.target.value && choose(e.target.value)}
                  aria-label="Pick a date"
                />
              </label>
            </div>
          )}
          {current === undefined && !locked && <p className="mt-1 text-xs text-muted-foreground">Subtasks are spread across several days.</p>}
        </Field>
      )}

      {open && (
        <Field label="Subtasks">
          {subs.length > 0 && (
            <div className="mb-2 rounded-lg border px-2">
              {subs.map((s) => (
                <TaskRow key={s.id} task={s} ctx={ctx} toggle={isLeaf(tasks, s) ? undefined : <span className="w-5" />} />
              ))}
            </div>
          )}
          {plan?.committed ? (
            <p className="text-xs text-muted-foreground">Committed tasks can't be split.</p>
          ) : (
            <QuickAdd
              ctx={ctx}
              parentId={task.id}
              // A planned leaf that gets split hands its plan to the new subtask.
              defaultDay={plan && !plan.committed ? plan.day : undefined}
              placeholder={subs.length ? 'Another subtask…' : 'Break it down…'}
            />
          )}
          {leaf && task.size === 'L' && subs.length === 0 && <p className="mt-1 text-xs text-amber-700">Big one! Splitting it makes it easier to start.</p>}
        </Field>
      )}

      {!locked && (
        <Button
          variant="destructive"
          className="self-start"
          onClick={() => {
            if (!confirm(`Delete "${task.title}"${subs.length ? ' and its subtasks' : ''}?`)) return
            actions.remove(task.id)
            onClose()
          }}
        >
          <Trash2 /> Delete
        </Button>
      )}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</h3>
      {children}
    </section>
  )
}

/**
 * Title with the same shortcuts as quick-add (applied on blur), plus the task's
 * priority / project / tags as quiet chips.
 */
function TitleEditor({ task, ctx, canPlan }: { task: Task; ctx: TreeCtx; canPlan: boolean }) {
  const { actions, today, tasks } = ctx
  const names = useNames(tasks)
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState(task.title)
  const [ignored, setIgnored] = useState<Set<string>>(new Set())
  const cap = parseCapture(text, today, ignored)

  const save = () => {
    if (!cap.title) return setText(task.title)
    if (cap.title !== task.title) actions.rename(task.id, cap.title)
    const tags = [...new Set([...task.tags, ...cap.tags])]
    if (cap.project || cap.priority || tags.length !== task.tags.length)
      actions.setMeta(task.id, { project: cap.project ?? task.project, priority: cap.priority ?? task.priority, tags })
    if (cap.size && isLeaf(tasks, task)) actions.setSize(task.id, cap.size)
    if (cap.day && canPlan) actions.plan([task.id], cap.day)
    setText(cap.title)
    setIgnored(new Set())
  }
  const insert = (sigil: '#' | '@') => {
    setText(text.replace(/\s*$/, ' ') + sigil)
    requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.setSelectionRange(1e4, 1e4)
    })
  }

  return (
    <div className="flex flex-col gap-1.5">
      <SmartInput
        inputRef={input}
        value={text}
        onChange={setText}
        tokens={cap.tokens}
        names={names}
        onEnter={() => input.current?.blur()}
        onBlur={save}
        aria-label="Title"
        className="h-11"
        textClass="text-lg font-semibold"
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="xs" variant="ghost" aria-label="Priority" className={PRIORITY_COLOR[task.priority]} />}>
            <Flag />
            {task.priority < 4 && `P${task.priority}`}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-auto">
            {([1, 2, 3, 4] as Priority[]).map((p) => (
              <DropdownMenuItem key={p} onClick={() => actions.setMeta(task.id, { priority: p })}>
                <Flag className={PRIORITY_COLOR[p]} /> {p === 4 ? 'No priority' : `Priority ${p}`}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {task.project ? (
          <Chip icon={<Hash className="size-3 text-muted-foreground" />} label={task.project} onRemove={() => actions.setMeta(task.id, { project: null })} />
        ) : (
          <Button size="xs" variant="ghost" aria-label="Project" title="Project (type #)" onClick={() => insert('#')}>
            <Hash />
          </Button>
        )}
        {task.tags.map((t) => (
          <Chip key={t} icon={<AtSign className="size-3 text-muted-foreground" />} label={t} onRemove={() => actions.setMeta(task.id, { tags: task.tags.filter((x) => x !== t) })} />
        ))}
        <Button size="xs" variant="ghost" aria-label="Tag" title="Tag (type @)" onClick={() => insert('@')}>
          <AtSign />
        </Button>
      </div>
    </div>
  )
}
