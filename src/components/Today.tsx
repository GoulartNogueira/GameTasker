import { CalendarPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { canCommit, dayTasks, isCommitted, isOpen, phase as getPhase, points } from '@/game/logic'
import type { Day, GameState, Task } from '@/game/types'
import type { Game } from '@/hooks/useGame'
import { dayLabel } from '@/lib/utils'
import { CommitGroup, ProjectGroups, TaskRow, type TreeCtx } from './TaskTree'

/** A day's tasks: the locked commitment as its own group, then the side quests. */
function DayTasks({ row, ts, ctx, note }: { row?: Day; ts: Task[]; ctx: TreeCtx; note?: React.ReactNode }) {
  const committed = row ? ts.filter((t) => isCommitted(row, t.id)) : []
  const rest = ts.filter((t) => !committed.includes(t))
  return (
    <>
      {committed.length > 0 && (
        <CommitGroup tasks={committed} sealed={row?.status === 'sealed'} note={note}>
          {committed.map((t) => (
            <TaskRow key={t.id} task={t} ctx={ctx} showPath hidePlan />
          ))}
        </CommitGroup>
      )}
      {rest.map((t) => (
        <TaskRow key={t.id} task={t} ctx={ctx} showPath hidePlan />
      ))}
    </>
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
        <h2 className="font-bold">Not planned</h2>
        <ProjectGroups ctx={{ ...ctx, unplannedOnly: true }} />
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
