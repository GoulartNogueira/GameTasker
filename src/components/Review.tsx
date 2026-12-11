import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { isOpen } from '@/game/logic'
import type { Day, Task } from '@/game/types'
import { cn } from '@/lib/utils'

/** Ask, for each unresolved committed task of a previous day, whether it got done. */
export function Review({ day, tasks, onResolve }: { day: Day; tasks: Task[]; onResolve: (doneIds: string[]) => void }) {
  const open = day.committed_ids.map((id) => tasks.find((t) => t.id === id)).filter((t): t is Task => !!t && isOpen(t))
  const [answers, setAnswers] = useState<Record<string, boolean>>({})
  const allAnswered = open.every((t) => t.id in answers)

  const date = new Date(day.day + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-4">
      <div>
        <h2 className="text-xl font-bold">Quick look back</h2>
        <p className="text-sm text-muted-foreground">Did these get done on {date}?</p>
      </div>
      {open.map((t) => (
        <div key={t.id} className="rounded-lg border p-3">
          <p className="mb-2 font-medium">{t.title}</p>
          <div className="grid grid-cols-2 gap-2">
            {[true, false].map((done) => (
              <Button
                key={String(done)}
                variant={answers[t.id] === done ? 'default' : 'outline'}
                className={cn(answers[t.id] === done && done && 'bg-emerald-600 hover:bg-emerald-600')}
                onClick={() => setAnswers((a) => ({ ...a, [t.id]: done }))}
              >
                {done ? '✅ Done' : '↩️ Not yet'}
              </Button>
            ))}
          </div>
        </div>
      ))}
      <Button size="lg" disabled={!allAnswered} onClick={() => onResolve(open.filter((t) => answers[t.id]).map((t) => t.id))}>
        Continue
      </Button>
      <p className="text-center text-xs text-muted-foreground">"Not yet" tasks move to the top of their list. No XP is lost.</p>
    </main>
  )
}
