import { Lock } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { isLeaf, isOpen, phase as getPhase, points } from '@/game/logic'
import type { GameState, Task } from '@/game/types'
import type { Game } from '@/hooks/useGame'
import { AddTask, TaskList, type TreeCtx } from './TaskTree'

export function Today({ game, state }: { game: Game; state: GameState }) {
  const { today, hour, rules, actions } = game
  const phase = getPhase(state.days, today, hour, rules)
  const todayRow = state.days.find((d) => d.day === today)
  const committedIds = todayRow?.status === 'committed' || todayRow?.status === 'sealed' ? todayRow.task_ids : []
  const [selected, setSelected] = useState<Set<string>>(new Set())

  // Drop selections that are no longer committable (completed, split, deleted).
  const picked = [...selected].map((id) => state.tasks.find((t) => t.id === id)).filter((t): t is Task => !!t && isLeaf(state.tasks, t))
  const pts = points(picked, rules)
  const toggleSelect = (id: string) =>
    setSelected((s) => {
      const n = new Set(s)
      if (!n.delete(id)) n.add(id)
      return n
    })

  const ctx: TreeCtx = { tasks: state.tasks, phase, committed: new Set(committedIds), selected, toggleSelect, actions }
  const committedTasks = committedIds.map((id) => state.tasks.find((t) => t.id === id)).filter((t): t is Task => !!t)
  const doneToday = state.tasks.filter((t) => t.done_day === today && !committedIds.includes(t.id))

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-4 pb-28">
      {(phase === 'committed' || phase === 'sealed') && (
        <section className="rounded-xl border-2 border-amber-400 bg-amber-50 p-3 dark:bg-amber-950/30">
          <h2 className="mb-2 flex items-center gap-2 font-bold">
            {phase === 'sealed' ? '🏆 Day sealed!' : <><Lock className="size-4" /> Today's commitment</>}
            <span className="ml-auto text-sm font-normal text-muted-foreground">
              {committedTasks.filter((t) => !isOpen(t)).length}/{committedTasks.length}
            </span>
          </h2>
          <ul className="flex flex-col gap-1">
            {committedTasks.map((t) => (
              <li key={t.id} className="flex min-h-10 items-center gap-2">
                <Checkbox
                  className="size-5"
                  checked={!isOpen(t)}
                  disabled={!isOpen(t) || !isLeaf(state.tasks, t)}
                  onCheckedChange={() => actions.complete(t.id)}
                />
                <span className={!isOpen(t) ? 'text-muted-foreground line-through' : ''}>{t.title}</span>
                <span className="ml-auto text-xs font-semibold text-muted-foreground">{t.size}</span>
              </li>
            ))}
          </ul>
          {phase === 'committed' && <p className="mt-2 text-xs text-muted-foreground">×{rules.commitMultiplier} XP each · finish all for +{rules.sealBonus} and 🔥+1</p>}
        </section>
      )}

      {phase === 'planning' && (
        <section className="rounded-xl border bg-muted/40 p-3 text-sm">
          <p className="font-semibold">🌅 Plan your day</p>
          <p className="text-muted-foreground">
            Tap <b>+ Today</b> on up to {rules.capacity} points (S=1 M=3 L=8) before {rules.commitCutoffHour}:00. Committed quests earn ×{rules.commitMultiplier} XP.
          </p>
        </section>
      )}

      {phase === 'free' && <p className="text-center text-sm text-muted-foreground">Free day — every quest is a side quest. Have fun.</p>}

      <AddTask onAdd={(title, size) => actions.addTask(title, size, null)} />

      <section>
        <TaskList parentId={null} ctx={ctx} />
        {!state.tasks.some(isOpen) && <p className="py-8 text-center text-muted-foreground">No quests yet. Add one above ☝️</p>}
      </section>

      {doneToday.length > 0 && (
        <details className="text-sm text-muted-foreground">
          <summary>Done today ({doneToday.length})</summary>
          <ul className="mt-1 ml-4 list-disc">
            {doneToday.map((t) => (
              <li key={t.id} className="line-through">
                {t.title}
              </li>
            ))}
          </ul>
        </details>
      )}

      {phase === 'planning' && (
        <div className="fixed inset-x-0 bottom-0 border-t bg-background/95 p-3 backdrop-blur">
          <div className="mx-auto flex max-w-md items-center gap-2">
            <span className={pts > rules.capacity ? 'font-bold text-amber-700' : 'font-semibold'}>
              {pts}/{rules.capacity} pts
            </span>
            <Button variant="ghost" className="ml-auto" onClick={actions.skip}>
              Skip today
            </Button>
            <Button disabled={picked.length === 0 || pts > rules.capacity} onClick={() => actions.commit(picked.map((t) => t.id))}>
              🔒 Commit
            </Button>
          </div>
        </div>
      )}
    </main>
  )
}
