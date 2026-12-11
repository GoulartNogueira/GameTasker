import { CalendarDays, Check, Inbox, Lock, Sunrise } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import type { Leftover } from '@/game/logic'
import { addDays } from '@/game/time'
import { cn, dayLabel } from '@/lib/utils'

/** What happens to a loose end: done back then, planned for a day, or back to Not planned. */
type Choice = { kind: 'done' } | { kind: 'plan'; day: string } | { kind: 'someday' }

/**
 * Sort out what was planned on past days and didn't get checked off (committed or not).
 * Pick some (all are picked at first), apply an action; repeat until every one has an answer.
 */
export function LookBack({ items, today, commitment, onResolve }: { items: Leftover[]; today: string; commitment: boolean; onResolve: (done: Leftover[], replan: { id: string; day: string }[]) => void }) {
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [picked, setPicked] = useState<Set<string>>(() => new Set(items.map((l) => l.task.id)))
  const dateRef = useRef<HTMLInputElement>(null)
  const sel = items.filter((l) => picked.has(l.task.id))
  const left = items.filter((l) => !choices[l.task.id])
  const days = new Set(items.map((l) => l.day))
  const when = days.size === 1 ? dayLabel([...days][0], today) : 'the last few days'

  const apply = (c: Choice) => {
    const next = { ...choices, ...Object.fromEntries(sel.map((l) => [l.task.id, c])) }
    setChoices(next)
    // Move on to whatever is still unanswered.
    setPicked(new Set(items.filter((l) => !next[l.task.id]).map((l) => l.task.id)))
  }
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p)
      if (!n.delete(id)) n.add(id)
      return n
    })
  const pickDay = () => {
    const el = dateRef.current
    if (!el) return
    try {
      el.showPicker()
    } catch {
      el.click()
    }
  }
  const finish = () =>
    onResolve(
      items.filter((l) => choices[l.task.id]?.kind === 'done'),
      items.flatMap((l) => {
        const c = choices[l.task.id]
        return c?.kind === 'plan' ? [{ id: l.task.id, day: c.day }] : []
      }),
    )

  const actions = [
    { label: 'Did it', icon: Check, run: () => apply({ kind: 'done' }) },
    { label: 'Tomorrow', icon: Sunrise, run: () => apply({ kind: 'plan', day: addDays(today, 1) }) },
    { label: 'Pick day', icon: CalendarDays, run: pickDay },
    { label: 'Someday', icon: Inbox, run: () => apply({ kind: 'someday' }) },
  ]

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 p-4 pb-64">
      <div>
        <h2 className="text-xl font-bold">Loose ends</h2>
        <p className="text-sm text-muted-foreground">
          {items.length === 0
            ? `Everything from ${when.toLowerCase()} is wrapped up.`
            : `${items.length === 1 ? 'This quest' : `These ${items.length} quests`} from ${when.toLowerCase()} didn't get checked off. Where do they go?`}
        </p>
      </div>

      {items.length > 1 && (
        <label className="flex items-center gap-2 px-2 text-sm text-muted-foreground">
          <Checkbox checked={sel.length === items.length} indeterminate={sel.length > 0 && sel.length < items.length} onCheckedChange={(v) => setPicked(new Set(v ? items.map((l) => l.task.id) : []))} />
          Select all
          <span className="ml-auto tabular-nums">{sel.length} selected</span>
        </label>
      )}

      <ul className="flex flex-col divide-y rounded-lg border">
        {items.map((l) => (
          <li key={l.task.id}>
            <label className={cn('flex min-h-12 cursor-pointer items-center gap-2 px-2 py-1.5', picked.has(l.task.id) && 'bg-muted/60')}>
              <Checkbox checked={picked.has(l.task.id)} onCheckedChange={() => toggle(l.task.id)} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{l.task.title}</span>
                {(l.committed || days.size > 1) && (
                  <span className="flex items-center gap-1 text-[0.7rem] text-muted-foreground">
                    {l.committed && <Lock className="size-3" />}
                    {[l.committed && 'Committed', dayLabel(l.day, today)].filter(Boolean).join(' · ')}
                  </span>
                )}
              </span>
              <ChoiceChip choice={choices[l.task.id]} today={today} />
            </label>
          </li>
        ))}
      </ul>

      <p className="text-center text-xs text-muted-foreground">
        Someday = back to Not planned. No XP is lost{commitment ? ', but an unfinished commitment resets the 🔥 streak' : ''}.
      </p>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-md flex-col gap-2 p-3">
          {items.length > 0 && (
            <>
              <p className="text-xs text-muted-foreground">{sel.length ? `${sel.length} selected:` : 'Select quests to sort them.'}</p>
              <div className="grid grid-cols-4 gap-2">
                {actions.map((a) => (
                  <Button key={a.label} variant="outline" className="h-auto flex-col gap-1 py-2 text-xs" disabled={sel.length === 0} onClick={a.run}>
                    <a.icon className="size-5" />
                    {a.label}
                  </Button>
                ))}
              </div>
              <input
                ref={dateRef}
                type="date"
                min={today}
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(e) => {
                  if (e.target.value >= today) apply({ kind: 'plan', day: e.target.value })
                  e.target.value = ''
                }}
              />
            </>
          )}
          <Button size="lg" disabled={left.length > 0} onClick={finish}>
            {left.length > 0 ? `${left.length} left to sort` : 'Continue'}
          </Button>
        </div>
      </div>
    </main>
  )
}

function ChoiceChip({ choice, today }: { choice?: Choice; today: string }) {
  if (!choice) return null
  const [text, cls] =
    choice.kind === 'done'
      ? ['✓ Did it', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200']
      : choice.kind === 'plan'
        ? [`→ ${dayLabel(choice.day, today, true)}`, 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200']
        : ['Someday', 'bg-muted text-muted-foreground']
  return <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-medium', cls)}>{text}</span>
}
