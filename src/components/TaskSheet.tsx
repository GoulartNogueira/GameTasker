import { Dialog } from '@base-ui/react/dialog'
import { ChevronLeft, Lock, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { children, isLeaf, isOpen, openLeaves, subtreePoints } from '@/game/logic'
import { addDays } from '@/game/time'
import type { Task } from '@/game/types'
import { cn, dayLabel } from '@/lib/utils'
import { AddTask, Breadcrumb, SizePicker, TaskRow, type TreeCtx } from './TaskTree'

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
  const { tasks, days, actions, rules, today, plans } = ctx
  const leaf = isLeaf(tasks, task)
  const open = isOpen(task)
  const leaves = openLeaves(tasks, task)
  const plan = leaf ? plans.get(task.id) : undefined
  const locked = leaves.some((l) => plans.get(l.id)?.status === 'committed')
  const plannedDays = new Set(leaves.map((l) => plans.get(l.id)?.day ?? null))
  const current = plannedDays.size === 1 ? [...plannedDays][0] : undefined // undefined = mixed
  const parent = tasks.find((t) => t.id === task.parent_id)
  const subs = children(tasks, task.id).filter(isOpen)
  const optional = leaves.length > 0 && leaves.every((l) => plans.get(l.id)?.status === 'optional')
  const dayRow = current ? days.find((d) => d.day === current) : undefined
  // Only a draft day can hold committable tasks; on a committed/skipped day everything is optional.
  const draftDay = !!current && (!dayRow || dayRow.status === 'planned')

  const choose = (day: string | null) => actions.plan([task.id], day, optional)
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
        <Input
          key={task.title}
          defaultValue={task.title}
          aria-label="Title"
          className="h-11 text-lg font-semibold"
          onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== task.title && actions.rename(task.id, e.target.value.trim())}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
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
          {current && !locked && (
            draftDay ? (
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4" checked={optional} onChange={() => actions.plan([task.id], current, !optional)} />
                Optional <span className="text-xs text-muted-foreground">· not committed, no harm if skipped</span>
              </label>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">Optional · {dayLabel(current, today).toLowerCase()} is already committed.</p>
            )
          )}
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
          {plan?.status === 'committed' ? (
            <p className="text-xs text-muted-foreground">Committed tasks can't be split.</p>
          ) : (
            <AddTask
              rules={rules}
              placeholder={subs.length ? 'Another subtask…' : 'Break it down…'}
              onAdd={(title, size) => {
                const id = actions.addTask(title, size, task.id)
                // A planned leaf that gets split hands its plan to the new subtask.
                if (plan && plan.status !== 'committed') actions.plan([id], plan.day, plan.status === 'optional')
              }}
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
