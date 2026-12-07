import { ChevronLeft, ChevronRight, Lock, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ancestry, canCommit, dayStats, dayTasks, heatLevel, isCommitted, isLeaf, isOpen, openLeaves, points } from '@/game/logic'
import { addDays } from '@/game/time'
import type { Day, GameState, Task } from '@/game/types'
import * as api from '@/lib/api'
import type { Game } from '@/hooks/useGame'
import { cn, dayLabel } from '@/lib/utils'
import { DayLog } from './DayLog'
import { Breadcrumb, SizeBadge, type TreeCtx } from './TaskTree'

const WEEKS = 5
/** GitHub-style green, by done points. */
const HEAT = ['', 'bg-emerald-100 dark:bg-emerald-950', 'bg-emerald-200 dark:bg-emerald-900', 'bg-emerald-400 dark:bg-emerald-700', 'bg-emerald-600 text-white dark:bg-emerald-500']

/** Union by key; later lists win. */
function mergeBy<T>(key: (x: T) => string, ...lists: T[][]): T[] {
  return [...new Map(lists.flat().map((x) => [key(x), x])).values()]
}

/** Past days and tasks fetched on demand, merged with live state (live wins). */
function useHistory(state: GameState, from: string, to: string, today: string) {
  const [hist, setHist] = useState<{ days: Day[]; tasks: Task[] }>({ days: [], tasks: [] })
  useEffect(() => {
    if (from >= today) return
    let live = true
    api
      .loadHistory(from, to < today ? to : today)
      .then((h) => live && setHist((p) => ({ days: mergeBy((d) => d.day, p.days, h.days), tasks: mergeBy((t) => t.id, p.tasks, h.tasks) })))
      .catch((e: Error) => toast.error(e.message))
    return () => {
      live = false
    }
  }, [from, to, today])
  return useMemo(() => {
    const days = mergeBy((d) => d.day, hist.days, state.days)
    const tasks = mergeBy((t) => t.id, hist.tasks, state.tasks)
    return { days, tasks }
  }, [hist, state.days, state.tasks])
}

/** Monday on/before `day`. */
function weekStart(day: string) {
  const dow = (new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7
  return addDays(day, -dow)
}

export function Plan({ game, state, ctx, day, setDay, onCommit }: { game: Game; state: GameState; ctx: TreeCtx; day: string; setDay: (d: string) => void; onCommit: (day: string) => void }) {
  const { today, rules, actions } = game
  // Two weeks of history above the selected week.
  const [start, setStart] = useState(() => weekStart(addDays(day, -14)))
  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i))
  const hist = useHistory(state, cells[0], cells[cells.length - 1], today)
  const stats = useMemo(() => dayStats(hist.days, hist.tasks, rules), [hist, rules])
  const shown = cells.filter((d) => d < today).map((d) => stats.get(d))
  const sum = (k: 'committed' | 'committedDone' | 'done') => shown.reduce((n, s) => n + (s?.[k] ?? 0), 0)
  const sealed = shown.filter((s) => s?.status === 'sealed').length
  const row = state.days.find((d) => d.day === day)
  const canEdit = day >= today
  const locked = row?.status === 'committed' || row?.status === 'sealed'
  const ts = dayTasks(row, state.tasks)

  // Unplanned work, grouped by root quest.
  const roots = state.tasks.filter((t) => t.parent_id === null && isOpen(t)).sort((a, b) => a.position - b.position)
  const groups = roots.map((r) => ({ root: r, leaves: openLeaves(state.tasks, r).filter((l) => !ctx.plans.has(l.id)) })).filter((g) => g.leaves.length > 0)

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 p-4 pb-24">
      <div className="flex items-center">
        <Button size="icon" variant="ghost" aria-label="Earlier" onClick={() => setStart(addDays(start, -7 * WEEKS))}>
          <ChevronLeft />
        </Button>
        <h2 className="flex-1 text-center font-semibold">{new Date(cells[17] + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h2>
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
          const locked = r?.status === 'committed' || r?.status === 'sealed'
          if (d < today) {
            const s = stats.get(d)
            return (
              <button
                key={d}
                onClick={() => setDay(d)}
                title={s ? `${s.done} pt done${s.committed ? ` · committed ${s.committedDone}/${s.committed}` : ''}` : undefined}
                className={cn(
                  'flex aspect-square flex-col items-center justify-center rounded-lg text-sm text-muted-foreground',
                  s?.done ? HEAT[heatLevel(s.done, rules)] : 'bg-muted/40',
                  d === day && 'ring-2 ring-primary',
                )}
              >
                {Number(d.slice(8))}
                <span className="flex h-3 items-center text-[0.6rem] font-semibold tabular-nums">
                  {s?.status === 'sealed' ? '🏆' : s?.committed ? `${s.committedDone}/${s.committed}` : s?.done ? `${s.done}pt` : ''}
                </span>
              </button>
            )
          }
          return (
            <button
              key={d}
              onClick={() => setDay(d)}
              className={cn(
                'flex aspect-square flex-col items-center justify-center rounded-lg border text-sm',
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

      {shown.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
          <span>
            Kept{' '}
            <b className="text-foreground">
              {sum('committedDone')}/{sum('committed')}
            </b>{' '}
            committed pt
            {sum('committed') > 0 && ` (${Math.round((100 * sum('committedDone')) / sum('committed'))}%)`}
          </span>
          <span>
            <b className="text-foreground">{sum('done')}</b> pt done
          </span>
          {sealed > 0 && <span>🏆 {sealed}</span>}
          <span className="ml-auto flex items-center gap-0.5" aria-hidden>
            less
            {HEAT.map((c, i) => (
              <span key={i} className={cn('size-2.5 rounded-sm', c || 'bg-muted/40')} />
            ))}
            more
          </span>
        </div>
      )}

      {day < today ? (
        <DayLog day={day} row={hist.days.find((d) => d.day === day)} stats={stats.get(day)} tasks={hist.tasks} ctx={ctx} />
      ) : (
        <section className="rounded-xl border p-3">
          <h2 className="mb-1 flex items-center gap-2 font-bold">
            {locked && <Lock className="size-4" />}
            {dayLabel(day, today)}
            <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">{points(ts.filter(isOpen), rules)} pt</span>
          </h2>
          {ts.map((t) => {
            const committed = !!row && isCommitted(row, t.id)
            return (
              <div key={t.id} className="flex min-h-10 items-center gap-2">
                <div className="min-w-0 flex-1">
                  <Breadcrumb task={t} ctx={ctx} />
                  <button className={cn('flex w-full min-w-0 items-center gap-1 text-left', !isOpen(t) && 'text-muted-foreground line-through')} onClick={() => ctx.openTask(t.id)}>
                    <span className="truncate">{t.title}</span>
                    {committed && <Lock className="size-3 shrink-0 text-amber-600" aria-label="Committed" />}
                  </button>
                </div>
                <SizeBadge task={t} tasks={state.tasks} rules={rules} />
                {canEdit && isOpen(t) && !committed && (
                  <Button size="icon-sm" variant="ghost" aria-label="Unplan" onClick={() => actions.plan([t.id], null)}>
                    <X />
                  </Button>
                )}
              </div>
            )
          })}
          {ts.length === 0 && <p className="text-sm text-muted-foreground">Nothing planned yet. Add quests below.</p>}
          {!locked &&
            ts.length > 0 &&
            (canCommit(state.days, day, today, game.hour, rules) ? (
              <Button className="mt-2 w-full" onClick={() => onCommit(day)}>
                🔒 Commit {dayLabel(day, today).toLowerCase()}…
              </Button>
            ) : (
              canEdit && (
                <p className="mt-1 text-xs text-muted-foreground">{day === today ? `Commit window closed at ${rules.commitCutoffHour}:00.` : 'You can commit this plan from the day before.'}</p>
              )
            ))}
        </section>
      )}

      {canEdit && (
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Add to {dayLabel(day, today).toLowerCase()}</h3>
          {groups.length === 0 && <p className="text-sm text-muted-foreground">Everything is planned. 🎉</p>}
          {groups.map(({ root, leaves }) => (
            <div key={root.id} className="rounded-lg border px-2">
              {!isLeaf(state.tasks, root) && (
                <div className="flex min-h-10 items-center gap-2 border-b">
                  <span className="flex-1 truncate font-medium">{root.title}</span>
                  {leaves.length > 1 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        actions.plan(
                          leaves.map((l) => l.id),
                          day,
                        )
                      }
                    >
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
