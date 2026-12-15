import { Dialog } from '@base-ui/react/dialog'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { dayTasks, defaultSelection, isLeaf, pendingCommitted, points } from '@/game/logic'
import type { Game } from '@/hooks/useGame'
import { cn, dayLabel } from '@/lib/utils'
import { Breadcrumb, type TreeCtx } from './TaskTree'

/** Pick which of the day's planned tasks become the (locked) commitment. */
export function CommitSheet({ day, game, ctx, onClose }: { day: string | null; game: Game; ctx: TreeCtx; onClose: () => void }) {
  return (
    <Dialog.Root open={!!day} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/30 transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[85dvh] max-w-md overflow-y-auto rounded-t-2xl bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl transition-transform data-[ending-style]:translate-y-full data-[starting-style]:translate-y-full">
          {day && <Body key={day} day={day} game={game} ctx={ctx} onClose={onClose} />}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Body({ day, game, ctx, onClose }: { day: string; game: Game; ctx: TreeCtx; onClose: () => void }) {
  const { rules, today, actions } = game
  const ts = dayTasks(ctx.days.find((d) => d.day === day), ctx.tasks).filter((t) => isLeaf(ctx.tasks, t) && t.size)
  const [picked, setPicked] = useState(() => new Set(defaultSelection(ts, rules)))
  const pts = points(ts.filter((t) => picked.has(t.id)), rules)
  const over = pts > rules.capacity
  const unfinished = pendingCommitted(ctx.days, ctx.tasks, today)
  const toggle = (id: string) => setPicked((p) => (p.has(id) ? new Set([...p].filter((x) => x !== id)) : new Set([...p, id])))

  return (
    <div className="flex flex-col gap-3">
      <Dialog.Title className="text-lg font-bold">🔒 Commit {dayLabel(day, today).toLowerCase()}</Dialog.Title>
      <Dialog.Description className="text-sm text-muted-foreground">
        Pick what you promise to finish: ×{rules.commitMultiplier} XP each, +{rules.sealBonus} and 🔥+1 if all done. The rest stay as side quests.
      </Dialog.Description>
      {unfinished.length > 0 && (
        <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          This closes your earlier commitment as missed ({unfinished.length} unfinished, 🔥 resets). Did them? Tick "Done then" in Overdue first.
        </p>
      )}
      <div className="flex flex-col rounded-lg border px-2">
        {ts.map((t) => (
          <label key={t.id} className="flex min-h-11 items-center gap-2">
            <Checkbox className="size-5" checked={picked.has(t.id)} onCheckedChange={() => toggle(t.id)} />
            <div className="min-w-0 flex-1">
              <Breadcrumb task={t} ctx={ctx} />
              <span className="block truncate">{t.title}</span>
            </div>
            <span className="w-7 text-center text-xs font-semibold text-muted-foreground">{t.size}</span>
          </label>
        ))}
      </div>
      <p className={cn('text-sm tabular-nums', over ? 'font-bold text-amber-700' : 'text-muted-foreground')}>
        {pts}/{rules.capacity} pt{over && ' — over capacity'}
      </p>
      <Button
        size="lg"
        disabled={picked.size === 0 || over}
        onClick={() => {
          actions.commit(day, ts.filter((t) => picked.has(t.id)).map((t) => t.id))
          onClose()
        }}
      >
        Commit {picked.size} {picked.size === 1 ? 'quest' : 'quests'}
      </Button>
    </div>
  )
}
