import { ChevronLeft, ChevronRight, Lock, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ancestry, canCommit, dayOptional, dayTasks, isLeaf, isOpen, openLeaves, points } from '@/game/logic'
import { addDays } from '@/game/time'
import type { GameState, Task } from '@/game/types'
import type { Game } from '@/hooks/useGame'
import { cn, dayLabel } from '@/lib/utils'
import { Breadcrumb, SizeBadge, type TreeCtx } from './TaskTree'

const WEEKS = 5

/** Monday on/before `day`. */
function weekStart(day: string) {
  const dow = (new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7
  return addDays(day, -dow)
}

export function Plan({ game, state, ctx, day, setDay }: { game: Game; state: GameState; ctx: TreeCtx; day: string; setDay: (d: string) => void }) {
  const { today, rules, actions } = game
  const [start, setStart] = useState(() => weekStart(day < today ? today : day))
  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i))
  const row = state.days.find((d) => d.day === day)
  // Draft: tasks can still become a commitment. Otherwise (committed/skipped) additions are optional.
  const editable = day >= today && (!row || row.status === 'planned')
  const canAdd = day >= today
  const ts = dayTasks(row, state.tasks)
  const opt = dayOptional(row, state.tasks)

  const line = (t: Task, optional: boolean) => (
    <div key={t.id} className="flex min-h-10 items-center gap-2">
      <div className="min-w-0 flex-1">
        <Breadcrumb task={t} ctx={ctx} />
        <button className={cn('block w-full truncate text-left', !isOpen(t) && 'text-muted-foreground line-through')} onClick={() => ctx.openTask(t.id)}>
          {t.title}
        </button>
      </div>
      <SizeBadge task={t} tasks={state.tasks} rules={rules} />
      {editable && isOpen(t) && (
        <Button size="xs" variant="ghost" className="text-muted-foreground" onClick={() => actions.plan([t.id], day, !optional)}>
          {optional ? 'Commit it' : 'Optional'}
        </Button>
      )}
      {(editable || optional) && isOpen(t) && (
        <Button size="icon-sm" variant="ghost" aria-label="Unplan" onClick={() => actions.plan([t.id], null)}>
          <X />
        </Button>
      )}
    </div>
  )

  // Unplanned work, grouped by root quest.
  const roots = state.tasks.filter((t) => t.parent_id === null && isOpen(t)).sort((a, b) => a.position - b.position)
  const groups = roots
    .map((r) => ({ root: r, leaves: openLeaves(state.tasks, r).filter((l) => !ctx.plans.has(l.id)) }))
    .filter((g) => g.leaves.length > 0)

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 p-4 pb-24">
      <div className="flex items-center">
        <Button size="icon" variant="ghost" aria-label="Earlier" disabled={start <= weekStart(today)} onClick={() => setStart(addDays(start, -7 * WEEKS))}>
          <ChevronLeft />
        </Button>
        <h2 className="flex-1 text-center font-semibold">
          {new Date(cells[14] + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })}
        </h2>
        <Button size="icon" variant="ghost" aria-label="Later" onClick={() => setStart(addDays(start, 7 * WEEKS))}>
          <ChevronRight />
        </Button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {cells.slice(0, 7).map((d) => (
          <span key={d} className="text-[0.65rem] font-medium text-muted-foreground uppercase">
            {new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'narrow', timeZone: 'UTC' })}
          </span>
        ))}
        {cells.map((d) => {
          const r = state.days.find((x) => x.day === d)
          const pts = points(dayTasks(r, state.tasks).filter(isOpen), rules)
          const past = d < today
          const locked = r?.status === 'committed' || r?.status === 'sealed'
          return (
            <button
              key={d}
              disabled={past}
              onClick={() => setDay(d)}
              className={cn(
                'flex aspect-square flex-col items-center justify-center rounded-lg border text-sm',
                past && 'opacity-30',
                d === today && 'border-primary font-bold',
                d === day && 'bg-primary text-primary-foreground',
                locked && d !== day && 'bg-amber-100 dark:bg-amber-900/40',
                r?.status === 'sealed' && d !== day && 'bg-emerald-100 dark:bg-emerald-900/40',
              )}
            >
              {Number(d.slice(8))}
              <span className={cn('flex h-3 items-center text-[0.6rem] tabular-nums', pts > rules.capacity && 'font-bold text-amber-600')}>
                {locked ? <Lock className="size-2.5" /> : pts > 0 ? `${pts}pt` : ''}
              </span>
            </button>
          )
        })}
      </div>

      <section className="rounded-xl border p-3">
          <h2 className="mb-1 flex items-center gap-2 font-bold">
            {row?.status === 'committed' && <Lock className="size-4" />}
            {dayLabel(day, today)}
            <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">
              {points(dayTasks(row, state.tasks).filter(isOpen), rules)}/{rules.capacity} pt
            </span>
          </h2>
          {ts.map((t) => line(t, false))}
          {opt.length > 0 && (
            <>
              <h3 className="mt-2 text-xs font-semibold text-muted-foreground">Optional · no pressure</h3>
              {opt.map((t) => line(t, true))}
            </>
          )}
          {ts.length + opt.length === 0 && <p className="text-sm text-muted-foreground">Nothing planned yet. Add quests below.</p>}
          {editable && ts.length > 0 &&
            (canCommit(state.days, day, today, game.hour, rules) ? (
              <Button className="mt-2 w-full" disabled={points(ts, rules) > rules.capacity} onClick={() => actions.commit(day)}>
                🔒 Commit {dayLabel(day, today).toLowerCase()}
              </Button>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">
                {day === today ? `Commit window closed at ${rules.commitCutoffHour}:00.` : 'You can commit this plan from the day before.'}
              </p>
            ))}
        </section>

      {canAdd && (
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Add to {dayLabel(day, today).toLowerCase()}
            {!editable && ' (optional)'}
          </h3>
          {groups.length === 0 && <p className="text-sm text-muted-foreground">Everything is planned. 🎉</p>}
          {groups.map(({ root, leaves }) => (
            <div key={root.id} className="rounded-lg border px-2">
              {!isLeaf(state.tasks, root) && (
                <div className="flex min-h-10 items-center gap-2 border-b">
                  <span className="flex-1 truncate font-medium">{root.title}</span>
                  {leaves.length > 1 && (
                    <Button size="sm" variant="ghost" onClick={() => actions.plan(leaves.map((l) => l.id), day)}>
                      <Plus /> All {points(leaves, rules)}pt
                    </Button>
                  )}
                </div>
              )}
              {leaves.map((l) => (
                <button key={l.id} className="flex min-h-10 w-full items-center gap-2 text-left" onClick={() => actions.plan([l.id], day)}>
                  <Plus className="size-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{l.id === root.id ? l.title : [...ancestry(state.tasks, l).slice(1), l.title].join(' › ')}</span>
                  <SizeBadge task={l} tasks={state.tasks} rules={rules} />
                </button>
              ))}
            </div>
          ))}
        </section>
      )}
    </main>
  )
}
