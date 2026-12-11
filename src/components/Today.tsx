import { CalendarPlus, CheckCheck, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { canCommit, dayTasks, isCommitted, isOpen, phase as getPhase, points, searchIds } from '@/game/logic'
import { addDays } from '@/game/time'
import type { Day, GameState, Task } from '@/game/types'
import type { Game } from '@/hooks/useGame'
import { cn, dayLabel } from '@/lib/utils'
import { CommitGroup, PriorityGroups, ProjectGroups, SortableList, TaskRow, type TreeCtx, useSortableRow } from './TaskTree'

/** A day's tasks: the locked commitment as its own group, then the side quests. Drag reorders within a group. */
function DayTasks({ row, ts, ctx, note }: { row?: Day; ts: Task[]; ctx: TreeCtx; note?: React.ReactNode }) {
  if (!row) return null
  const committed = ts.filter((t) => isCommitted(row, t.id))
  const rest = ts.filter((t) => !committed.includes(t))
  const move = (id: string, overId: string) => ctx.actions.reorderDay(row.day, id, overId)
  const list = (xs: Task[]) => (
    <SortableList ids={xs.map((t) => t.id)} onMove={move}>
      {xs.map((t) => (
        <DayItem key={t.id} task={t} ctx={ctx} />
      ))}
    </SortableList>
  )
  return (
    <>
      {committed.length > 0 && (
        <CommitGroup tasks={committed} sealed={row.status === 'sealed'} note={note}>
          {list(committed)}
        </CommitGroup>
      )}
      {rest.length > 0 && list(rest)}
    </>
  )
}

function DayItem({ task, ctx }: { task: Task; ctx: TreeCtx }) {
  const { li, grip } = useSortableRow(task.id)
  return (
    <li {...li}>
      <TaskRow task={task} ctx={ctx} grip={grip} showPath hidePlan />
    </li>
  )
}

export function DayCard({ day, game, state, ctx, onPlan, onCommit }: { day: string; game: Game; state: GameState; ctx: TreeCtx; onPlan: (day: string) => void; onCommit: (day: string) => void }) {
  const { today, hour, rules, actions } = game
  const row = state.days.find((d) => d.day === day)
  const ts = dayTasks(row, state.tasks)
  const isToday = day === today
  const status = isToday ? getPhase(state.days, today, hour, rules) : row?.status ?? 'none'
  const locked = row?.status === 'committed' || row?.status === 'sealed'
  const committable = canCommit(state.days, day, today, hour, rules)
  const pts = points(ts.filter(isOpen), rules)

  return (
    <section className="rounded-xl border p-3">
      <h2 className="mb-1 flex items-center gap-2 font-bold">
        {dayLabel(day, today)}
        <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">{pts > 0 && `${pts} pt left`}</span>
      </h2>

      {ts.length > 0 && (
        <div className="flex flex-col">
          <DayTasks row={row} ts={ts} ctx={ctx} note={row?.status === 'committed' && `×${rules.commitMultiplier} XP each · finish all for +${rules.sealBonus} and 🔥+1`} />
        </div>
      )}

      {isToday && status === 'free' && (
        <p className="mt-1 text-sm text-muted-foreground">
          {row?.status === 'skipped' ? 'Skipped' : `Commit window closed at ${rules.commitCutoffHour}:00`} — free day, everything is a side quest.
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" variant={ts.length ? 'outline' : 'default'} onClick={() => onPlan(day)}>
          <CalendarPlus /> {ts.length ? 'Edit plan' : `Plan ${dayLabel(day, today).toLowerCase()}`}
        </Button>
        {!locked && ts.length > 0 && committable && (
          <Button size="sm" className="ml-auto" onClick={() => onCommit(day)}>
            🔒 Commit…
          </Button>
        )}
        {!locked && ts.length > 0 && !committable && !isToday && <span className="ml-auto text-xs text-muted-foreground">Commit opens the day before</span>}
        {isToday && status === 'planning' && ts.length === 0 && (
          <Button size="sm" variant="ghost" className="ml-auto text-muted-foreground" onClick={actions.skip}>
            Skip today
          </Button>
        )}
      </div>
      {!locked && ts.length > 0 && committable && (
        <p className="mt-1 text-xs text-muted-foreground">Commit some or all for ×{rules.commitMultiplier} XP{isToday ? ` · until ${rules.commitCutoffHour}:00` : ''}.</p>
      )}
    </section>
  )
}

export function Today({ game, state, ctx, onPlan, onCommit }: { game: Game; state: GameState; ctx: TreeCtx; onPlan: (day: string) => void; onCommit: (day: string) => void }) {
  const { today, tomorrow } = game
  const later = state.days
    .filter((d) => d.day > tomorrow && dayTasks(d, state.tasks).length > 0)
    .sort((a, b) => a.day.localeCompare(b.day))
  const planned = new Set(state.days.find((d) => d.day === today)?.task_ids)
  const doneToday = state.tasks.filter((t) => t.done_day === today && !planned.has(t.id))

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 p-4 pb-24">
      <Overdue ctx={ctx} />
      <DayCard day={today} game={game} state={state} ctx={ctx} onPlan={onPlan} onCommit={onCommit} />
      <DayCard day={tomorrow} game={game} state={state} ctx={ctx} onPlan={onPlan} onCommit={onCommit} />

      {later.length > 0 && (
        <details className="rounded-xl border p-3">
          <summary className="cursor-pointer font-semibold">
            Later <span className="text-sm font-normal text-muted-foreground">({later.reduce((n, d) => n + dayTasks(d, state.tasks).length, 0)})</span>
          </summary>
          {later.map((d) => (
            <div key={d.day} className="mt-2">
              <button className="text-xs font-semibold text-muted-foreground" onClick={() => onPlan(d.day)}>
                {dayLabel(d.day, today)}
              </button>
              <DayTasks row={d} ts={dayTasks(d, state.tasks)} ctx={ctx} />
            </div>
          ))}
        </details>
      )}

      <section className="mt-2 flex flex-col gap-2">
        <NotPlanned ctx={ctx} />
        {!state.tasks.some(isOpen) && <p className="py-6 text-center text-muted-foreground">No quests yet. Tap + to add one.</p>}
      </section>

      {doneToday.length > 0 && (
        <details className="text-sm text-muted-foreground">
          <summary>Other quests done today ({doneToday.length})</summary>
          <ul className="mt-1">
            {doneToday.map((t) => (
              <li key={t.id}>
                <TaskRow task={t} ctx={ctx} showPath hidePlan />
              </li>
            ))}
          </ul>
        </details>
      )}
    </main>
  )
}

/** Overdue tasks first, nudging to give them a new day. Did it back then? Tick it on that day. */
function Overdue({ ctx }: { ctx: TreeCtx }) {
  const { today, tasks, actions } = ctx
  const late = tasks
    .filter((t) => isOpen(t) && (ctx.plans.get(t.id)?.day ?? today) < today)
    .sort((a, b) => ctx.plans.get(a.id)!.day.localeCompare(ctx.plans.get(b.id)!.day) || a.position - b.position)
  if (late.length === 0) return null
  const ids = late.map((t) => t.id)
  return (
    <section className="rounded-xl border-2 border-red-300 p-3 dark:border-red-900">
      <h2 className="flex items-center gap-2 font-bold">
        Overdue <span className="text-sm font-normal text-muted-foreground">({late.length})</span>
      </h2>
      <p className="text-xs text-muted-foreground">Give them a new day, or tap a quest for more options.</p>
      <ul className="mt-1 flex flex-col">
        {late.map((t) => {
          const day = ctx.plans.get(t.id)!.day
          return (
            <li key={t.id}>
              <TaskRow
                task={t}
                ctx={ctx}
                showPath
                extra={
                  <Button size="xs" variant="ghost" className="shrink-0 text-muted-foreground" title={`Mark done on ${dayLabel(day, today)}, the day it was planned`} onClick={() => actions.complete(t.id, day)}>
                    <CheckCheck /> Done then
                  </Button>
                }
              />
            </li>
          )
        })}
      </ul>
      <div className="mt-2 flex gap-2">
        <Button size="sm" onClick={() => actions.plan(ids, today)}>
          <CalendarPlus /> All to today
        </Button>
        <Button size="sm" variant="outline" onClick={() => actions.plan(ids, addDays(today, 1))}>
          All to tomorrow
        </Button>
      </div>
    </section>
  )
}

type GroupBy = 'project' | 'priority'

/** Unplanned work with a text filter and a project / priority grouping (remembered). */
function NotPlanned({ ctx }: { ctx: TreeCtx }) {
  const [query, setQuery] = useState('')
  const [by, setBy] = useState<GroupBy>(() => (localStorage.getItem('notPlanned.groupBy') === 'priority' ? 'priority' : 'project'))
  const pick = (v: GroupBy) => {
    setBy(v)
    localStorage.setItem('notPlanned.groupBy', v)
  }
  const match = useMemo(() => searchIds(ctx.tasks, query), [ctx.tasks, query])
  const sub = { ...ctx, unplannedOnly: true, match }
  return (
    <>
      <div className="flex items-center gap-2">
        <h2 className="font-bold">Not planned</h2>
        <div className="ml-auto flex rounded-lg border p-0.5 text-xs" role="radiogroup" aria-label="Group by">
          {(['project', 'priority'] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={by === v}
              className={cn('h-6 rounded-md px-2 font-medium capitalize', by === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}
              onClick={() => pick(v)}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter: words, #project, @tag" aria-label="Filter tasks" className="pl-8" />
      </div>
      {by === 'priority' ? <PriorityGroups ctx={sub} /> : <ProjectGroups ctx={sub} />}
      {match && match.size === 0 && <p className="py-2 text-center text-sm text-muted-foreground">No matching quests.</p>}
    </>
  )
}
