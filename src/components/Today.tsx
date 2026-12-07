import { CalendarPlus, Lock, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { canCommit, dayOptional, dayTasks, isOpen, phase as getPhase, points } from '@/game/logic'
import type { GameState } from '@/game/types'
import type { Game } from '@/hooks/useGame'
import { cn, dayLabel } from '@/lib/utils'
import { AddTask, TaskList, TaskRow, type TreeCtx } from './TaskTree'

export function DayCard({ day, game, state, ctx, onPlan }: { day: string; game: Game; state: GameState; ctx: TreeCtx; onPlan: (day: string) => void }) {
  const { today, hour, rules, actions } = game
  const row = state.days.find((d) => d.day === day)
  const ts = dayTasks(row, state.tasks)
  const opt = dayOptional(row, state.tasks)
  const [adding, setAdding] = useState(false)
  const isToday = day === today
  const status = isToday ? getPhase(state.days, today, hour, rules) : row?.status ?? 'none'
  const locked = row?.status === 'committed' || row?.status === 'sealed'
  const committable = canCommit(state.days, day, today, hour, rules)
  const pts = points(ts.filter(isOpen), rules)
  const over = pts > rules.capacity
  const doneCount = ts.filter((t) => !isOpen(t)).length

  return (
    <section
      className={cn(
        'rounded-xl border p-3',
        locked && 'border-2 border-amber-400 bg-amber-50 dark:bg-amber-950/30',
        row?.status === 'sealed' && 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30',
      )}
    >
      <h2 className="mb-1 flex items-center gap-2 font-bold">
        {row?.status === 'sealed' ? '🏆' : locked ? <Lock className="size-4" /> : null}
        {dayLabel(day, today)}
        <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">
          {locked ? `${doneCount}/${ts.length} done` : ts.length > 0 && <span className={cn(over && 'font-bold text-amber-700')}>{pts}/{rules.capacity} pt</span>}
        </span>
      </h2>

      {ts.length > 0 && (
        <div className="flex flex-col">
          {ts.map((t) => (
            <TaskRow key={t.id} task={t} ctx={ctx} showPath hidePlan />
          ))}
        </div>
      )}

      {opt.length > 0 && (
        <div className="mt-1 flex flex-col">
          <h3 className="text-xs font-semibold text-muted-foreground">Optional · no pressure</h3>
          {opt.map((t) => (
            <TaskRow key={t.id} task={t} ctx={ctx} showPath hidePlan />
          ))}
        </div>
      )}

      {adding ? (
        <div className="mt-2">
          <AddTask
            rules={rules}
            autoFocus
            placeholder={locked ? 'Optional quest…' : `Quest for ${dayLabel(day, today).toLowerCase()}…`}
            onAdd={(title, size) => actions.plan([actions.addTask(title, size, null)], day)}
          />
        </div>
      ) : (
        locked && (
          <div className="mt-1 flex gap-2">
            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setAdding(true)}>
              <Plus /> Add optional
            </Button>
            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => onPlan(day)}>
              <CalendarPlus /> Pick existing
            </Button>
          </div>
        )
      )}

      {row?.status === 'committed' && <p className="mt-1 text-xs text-muted-foreground">×{rules.commitMultiplier} XP each · finish all for +{rules.sealBonus} and 🔥+1</p>}

      {!locked && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {isToday && status === 'free' ? (
            <>
              <p className="flex-1 text-sm text-muted-foreground">{row?.status === 'skipped' ? 'Skipped' : `Commit window closed at ${rules.commitCutoffHour}:00`} — free day, everything is a side quest.</p>
              {!adding && (
                <Button size="icon-sm" variant="ghost" aria-label="New quest for today" onClick={() => setAdding(true)}>
                  <Plus />
                </Button>
              )}
            </>
          ) : (
            <>
              <Button size="sm" variant={ts.length ? 'outline' : 'default'} onClick={() => onPlan(day)}>
                <CalendarPlus /> {ts.length ? 'Edit plan' : `Plan ${dayLabel(day, today).toLowerCase()}`}
              </Button>
              {!adding && (
                <Button size="icon-sm" variant="ghost" aria-label="New quest for this day" onClick={() => setAdding(true)}>
                  <Plus />
                </Button>
              )}
              {ts.length > 0 &&
                (committable ? (
                  <Button size="sm" className="ml-auto" disabled={over} onClick={() => actions.commit(day)}>
                    🔒 Commit
                  </Button>
                ) : (
                  <span className="ml-auto text-xs text-muted-foreground">Commit opens the day before</span>
                ))}
              {isToday && ts.length === 0 && (
                <Button size="sm" variant="ghost" className="ml-auto text-muted-foreground" onClick={actions.skip}>
                  Skip today
                </Button>
              )}
            </>
          )}
        </div>
      )}
      {!locked && ts.length > 0 && committable && (
        <p className="mt-1 text-xs text-muted-foreground">
          {over ? `Over capacity — max ${rules.capacity} pt.` : `Commit for ×${rules.commitMultiplier} XP${isToday ? ` · until ${rules.commitCutoffHour}:00` : ''}.`}
        </p>
      )}
    </section>
  )
}

export function Today({ game, state, ctx, onPlan }: { game: Game; state: GameState; ctx: TreeCtx; onPlan: (day: string) => void }) {
  const { today, tomorrow, actions, rules } = game
  const later = state.days
    .filter((d) => d.day > tomorrow && dayTasks(d, state.tasks).length + dayOptional(d, state.tasks).length > 0)
    .sort((a, b) => a.day.localeCompare(b.day))
  const todayRow = state.days.find((d) => d.day === today)
  const shown = new Set([...(todayRow?.task_ids ?? []), ...(todayRow?.optional_ids ?? [])])
  const doneToday = state.tasks.filter((t) => t.done_day === today && !shown.has(t.id))

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 p-4 pb-24">
      <DayCard day={today} game={game} state={state} ctx={ctx} onPlan={onPlan} />
      <DayCard day={tomorrow} game={game} state={state} ctx={ctx} onPlan={onPlan} />

      {later.length > 0 && (
        <details className="rounded-xl border p-3">
          <summary className="cursor-pointer font-semibold">
            Later <span className="text-sm font-normal text-muted-foreground">({later.reduce((n, d) => n + dayTasks(d, state.tasks).length + dayOptional(d, state.tasks).length, 0)})</span>
          </summary>
          {later.map((d) => (
            <div key={d.day} className="mt-2">
              <button className="text-xs font-semibold text-muted-foreground" onClick={() => onPlan(d.day)}>
                {dayLabel(d.day, today)} {d.status === 'committed' && '🔒'}
              </button>
              {[...dayTasks(d, state.tasks), ...dayOptional(d, state.tasks)].map((t) => (
                <TaskRow key={t.id} task={t} ctx={ctx} showPath />
              ))}
            </div>
          ))}
        </details>
      )}

      <section className="mt-2 flex flex-col gap-2">
        <h2 className="font-bold">Not planned</h2>
        <AddTask rules={rules} onAdd={(title, size) => actions.addTask(title, size, null)} />
        <TaskList parentId={null} ctx={{ ...ctx, unplannedOnly: true }} />
        {!state.tasks.some(isOpen) && <p className="py-6 text-center text-muted-foreground">No quests yet. Add one above ☝️</p>}
      </section>

      {doneToday.length > 0 && (
        <details className="text-sm text-muted-foreground">
          <summary>Side quests done today ({doneToday.length})</summary>
          <ul className="mt-1 ml-4 list-disc">
            {doneToday.map((t) => (
              <li key={t.id} className="line-through">
                {t.title}
              </li>
            ))}
          </ul>
        </details>
      )}
    </main>
  )
}
