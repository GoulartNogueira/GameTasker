import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

const TONE = {
  default: 'border',
  danger: 'border-2 border-red-300 dark:border-red-900',
  muted: 'border border-dashed text-muted-foreground',
}

/**
 * A titled card: the building block of every list section (Overdue, a day, Later, Not planned…).
 * `aside` sits at the right of the title; `hint` under it. Collapsible blocks use <details> (no `aside`:
 * controls inside a <summary> would toggle it).
 */
export function Block({
  title,
  count,
  aside,
  hint,
  tone = 'default',
  collapsible,
  defaultOpen = true,
  className,
  children,
}: {
  title: React.ReactNode
  count?: number
  aside?: React.ReactNode
  hint?: React.ReactNode
  tone?: keyof typeof TONE
  collapsible?: boolean
  defaultOpen?: boolean
  className?: string
  children?: React.ReactNode
}) {
  const heading = (
    <>
      {collapsible && <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />}
      <span className="flex min-w-0 items-center gap-2">{title}</span>
      {count !== undefined && <span className="text-sm font-normal text-muted-foreground tabular-nums">({count})</span>}
      {aside && <span className="ml-auto flex items-center gap-2 text-xs font-normal text-muted-foreground tabular-nums">{aside}</span>}
    </>
  )
  const box = cn('flex flex-col gap-1 rounded-xl p-3', TONE[tone], className)
  if (collapsible)
    return (
      <details open={defaultOpen} className={cn('group', box)}>
        <summary className="flex cursor-pointer list-none items-center gap-1.5 font-bold [&::-webkit-details-marker]:hidden">{heading}</summary>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        {children}
      </details>
    )
  return (
    <section className={box}>
      <h2 className="flex items-center gap-2 font-bold">{heading}</h2>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {children}
    </section>
  )
}

/** Page shell: one column on phones; two (main + side) from tablet width up, so desktop isn't a thin strip. */
export function Page({ main, side }: { main: React.ReactNode; side?: React.ReactNode }) {
  return (
    <main className="mx-auto grid w-full max-w-md gap-3 p-4 pb-24 md:max-w-5xl md:grid-cols-2 md:items-start md:gap-4 md:pb-8">
      <div className="flex min-w-0 flex-col gap-3">{main}</div>
      {side && <div className="flex min-w-0 flex-col gap-3">{side}</div>}
    </main>
  )
}
