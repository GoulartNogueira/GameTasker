import { endOfMonth, endOfWeek, format, parseISO, startOfMonth, startOfWeek } from 'date-fns'
import { Lock, Plus, X } from 'lucide-react'
import { createContext, Fragment, useContext, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Calendar, CalendarDayButton } from '@/components/ui/calendar'
import { ancestry, canCommit, dayStats, dayTasks, groupByProject, heatLevel, isCommitted, isLeaf, isOpen, openLeaves, points } from '@/game/logic'
import type { Day, GameState, Task } from '@/game/types'
import * as api from '@/lib/api'
import type { Game } from '@/hooks/useGame'
import { cn, dayLabel } from '@/lib/utils'
import { Block, Page } from './Block'
import { QuickAdd } from './QuickAdd'
import { DayLog } from './DayLog'
import { Breadcrumb, CommitGroup, SizeBadge, type TreeCtx } from './TaskTree'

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

type Cell = { label?: React.ReactNode; className?: string; title?: string }
/** Lets the day-picker's DayButton read per-day info without being re-created each render. */
const CellCtx = createContext<(day: string) => Cell>(() => ({}))

function DayCell(props: React.ComponentProps<typeof CalendarDayButton>) {
  const c = useContext(CellCtx)(format(props.day.date, 'yyyy-MM-dd'))
  return (
    <CalendarDayButton {...props} title={c.title} className={cn(props.className, c.className)}>
      {props.children}
      <span className="flex h-3 items-center text-[0.6rem] font-semibold tabular-nums">{c.label}</span>
    </CalendarDayButton>
  )
}

const ymd = (d: Date) => format(d, 'yyyy-MM-dd')

export function Plan({ game, state, ctx, day, setDay, onCommit }: { game: Game; state: GameState; ctx: TreeCtx; day: string; setDay: (d: string) => void; onCommit: (day: string) => void }) {
  const { today, rules, actions } = game
  const [month, setMonth] = useState(() => parseISO(day))
  const from = ymd(startOfWeek(startOfMonth(month), { weekStartsOn: 1 }))
  const to = ymd(endOfWeek(endOfMonth(month), { weekStartsOn: 1 }))
  const hist = useHistory(state, from, to, today)
  const stats = useMemo(() => dayStats(hist.days, hist.tasks, rules), [hist, rules])
  const monthKey = format(month, 'yyyy-MM')
  const shown = [...stats].filter(([d]) => d < today && d.startsWith(monthKey)).map(([, s]) => s)
  const sum = (k: 'committed' | 'committedDone' | 'done') => shown.reduce((n, s) => n + s[k], 0)
  const sealed = shown.filter((s) => s.status === 'sealed').length

  const cell = (d: string): Cell => {
    if (d < today) {
      const s = stats.get(d)
      if (!s) return {}
      return {
        className: s.done ? HEAT[heatLevel(s.done, rules)] : undefined,
        title: `${s.done} pt done${s.committed ? ` · committed ${s.committedDone}/${s.committed}` : ''}`,
        label: s.status === 'sealed' ? '🏆' : s.committed ? `${s.committedDone}/${s.committed}` : s.done ? `${s.done}pt` : null,
      }
    }
    const r = state.days.find((x) => x.day === d)
    const pts = points(dayTasks(r, state.tasks).filter(isOpen), rules)
    const locked = r?.status === 'committed' || r?.status === 'sealed'
    return {
      className: cn(locked && 'bg-amber-100 dark:bg-amber-900/40', r?.status === 'sealed' && 'bg-emerald-100 dark:bg-emerald-900/40'),
      label: locked ? <Lock className="size-2.5" /> : pts > 0 ? <span className={cn(pts > rules.capacity && 'text-amber-600')}>{pts}pt</span> : null,
    }
  }
  const row = state.days.find((d) => d.day === day)
  const canEdit = day >= today
  const locked = row?.status === 'committed' || row?.status === 'sealed'
  const ts = dayTasks(row, state.tasks)
  const committedTs = row ? ts.filter((t) => isCommitted(row, t.id)) : []
  const planRow = (t: Task) => (
    <div key={t.id} className="flex min-h-10 items-center gap-2">
      <div className="min-w-0 flex-1">
        <Breadcrumb task={t} ctx={ctx} />
        <button className={cn('flex w-full min-w-0 items-center gap-1 text-left', !isOpen(t) && 'text-muted-foreground line-through')} onClick={() => ctx.openTask(t.id)}>
          <span className="truncate">{t.title}</span>
        </button>
      </div>
      <SizeBadge task={t} tasks={state.tasks} rules={rules} />
      {canEdit && isOpen(t) && !committedTs.includes(t) && (
        <Button size="icon-sm" variant="ghost" aria-label="Unplan" onClick={() => actions.plan([t.id], null)}>
          <X />
        </Button>
      )}
    </div>
  )

  const roots = state.tasks.filter((t) => t.parent_id === null && isOpen(t)).sort((a, b) => a.position - b.position)
  const groups = roots.map((r) => ({ root: r, project: r.project, leaves: openLeaves(state.tasks, r).filter((l) => (ctx.plans.get(l.id)?.day ?? '') < today) })).filter((g) => g.leaves.length > 0)
  const byProject = groupByProject(groups)

  return (
    <Page
      main={
        <>
          <CellCtx value={cell}>
            <Calendar
              mode="single"
              required
              weekStartsOn={1}
              fixedWeeks
              month={month}
              onMonthChange={setMonth}
              selected={parseISO(day)}
              onSelect={(d) => setDay(ymd(d))}
              components={{ DayButton: DayCell }}
              className="w-full p-0 [--cell-size:--spacing(11)]"
              classNames={{ root: 'w-full' }}
            />
          </CellCtx>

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
        </>
      }
      side={
        <>
          {day < today ? (
            <DayLog day={day} row={hist.days.find((d) => d.day === day)} stats={stats.get(day)} tasks={hist.tasks} ctx={ctx} />
          ) : (
            <Block title={dayLabel(day, today)} aside={`${points(ts.filter(isOpen), rules)} pt left`}>
              {committedTs.length > 0 && (
                <CommitGroup tasks={committedTs} sealed={row?.status === 'sealed'}>
                  {committedTs.map(planRow)}
                </CommitGroup>
              )}
              {ts.filter((t) => !committedTs.includes(t)).map(planRow)}
              {ts.length === 0 && <p className="text-sm text-muted-foreground">Nothing planned yet. Add quests below.</p>}
              {canEdit && <QuickAdd ctx={ctx} defaultDay={day} placeholder={`Quest for ${dayLabel(day, today).toLowerCase()}…`} />}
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
            </Block>
          )}

          {canEdit && (
            <Block title={`Add to ${dayLabel(day, today).toLowerCase()}`} hint="Not planned and overdue quests. Tap to plan.">
              {groups.length === 0 && <p className="text-sm text-muted-foreground">Everything is planned. 🎉</p>}
              {byProject.map(({ project, items }) => (
                <Fragment key={project ?? ''}>
                  {byProject.length > 1 && <h4 className="mt-1 text-xs font-semibold text-muted-foreground">{project ? `#${project}` : 'No project'}</h4>}
                  {items.map(({ root, leaves }) => (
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
                </Fragment>
              ))}
            </Block>
          )}
        </>
      }
    />
  )
}
