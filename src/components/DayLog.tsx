import { Check, Lock } from 'lucide-react'
import type { Rules } from '@/game/rules'
import type { Day, DayStats, Task } from '@/game/types'
import { cn, dayLabel } from '@/lib/utils'
import type { TreeCtx } from './TaskTree'

/** Read-only record of a past day: what was committed (and when it got done), plus everything else done that day. */
export function DayLog({ day, row, stats, tasks, ctx }: { day: string; row?: Day; stats?: DayStats; tasks: Task[]; ctx: TreeCtx }) {
  const { today, rules } = ctx
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const parents = new Set(tasks.map((t) => t.parent_id))
  const committedIds = new Set(row?.committed_ids)
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((t): t is Task => !!t)
  const committed = pick(row?.committed_ids ?? [])
  const done = tasks.filter((t) => t.done_day === day && !committedIds.has(t.id))
  const missed = pick(row?.task_ids ?? []).filter((t) => !committedIds.has(t.id) && t.done_day !== day)

  return (
    <section className="flex flex-col gap-3 rounded-xl border p-3">
      <h2 className="flex items-center gap-2 font-bold">
        {row?.status === 'sealed' && '🏆'}
        {dayLabel(day, today)}
        <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">
          {stats?.committed ? `${stats.committedDone}/${stats.committed} committed · ` : ''}
          {stats?.done ?? 0} pt done
        </span>
      </h2>
      {row?.status === 'skipped' && <p className="text-xs text-muted-foreground">No commitment (skipped).</p>}
      {committed.length > 0 && (
        <Group title="Committed">
          {committed.map((t) => (
            <Row key={t.id} task={t} day={day} ctx={ctx} rules={rules} leaf committed />
          ))}
        </Group>
      )}
      {done.length > 0 && (
        <Group title="Also done">
          {done.map((t) => (
            <Row key={t.id} task={t} day={day} ctx={ctx} rules={rules} leaf={!parents.has(t.id)} />
          ))}
        </Group>
      )}
      {missed.length > 0 && (
        <Group title="Planned, not done that day">
          {missed.map((t) => (
            <Row key={t.id} task={t} day={day} ctx={ctx} rules={rules} leaf />
          ))}
        </Group>
      )}
      {!committed.length && !done.length && !missed.length && <p className="text-sm text-muted-foreground">Nothing logged.</p>}
    </section>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </div>
  )
}

function Row({ task, day, ctx, rules, leaf, committed }: { task: Task; day: string; ctx: TreeCtx; rules: Rules; leaf: boolean; committed?: boolean }) {
  const onTime = !!task.done_day && task.done_day <= day
  const status = onTime ? null : task.done_day ? `done ${dayLabel(task.done_day, ctx.today, true)}` : task.deleted_at ? 'deleted' : 'open'
  const live = ctx.tasks.some((t) => t.id === task.id)
  return (
    <div className="flex min-h-9 items-center gap-2">
      <span className="flex size-5 shrink-0 items-center justify-center">
        {onTime ? <Check className="size-4 text-emerald-600" /> : <span className="size-3 rounded-full border-2 border-muted-foreground/40" />}
      </span>
      <button className={cn('flex min-w-0 flex-1 items-center gap-1 text-left', !onTime && 'text-muted-foreground')} disabled={!live} onClick={() => ctx.openTask(task.id)}>
        {!leaf && '🗺️'}
        <span className="truncate">{task.title}</span>
        {committed && <Lock className="size-3 shrink-0 text-amber-600" aria-label="Committed" />}
      </button>
      {status && <span className="shrink-0 text-xs text-muted-foreground">{status}</span>}
      {leaf && task.size && <span className="w-9 shrink-0 text-right text-xs font-semibold text-muted-foreground tabular-nums">{rules.sizes[task.size].points}pt</span>}
    </div>
  )
}
