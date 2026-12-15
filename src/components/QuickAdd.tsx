import { ArrowUp, AtSign, CalendarDays, Flag, Hash, Plus, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { parseCapture, wordAt, type Priority, type Token } from '@/game/capture'
import { fold } from '@/game/logic'
import type { Rules, Size } from '@/game/rules'
import { addDays } from '@/game/time'
import type { Task } from '@/game/types'
import { cn, dayLabel } from '@/lib/utils'
import type { TreeCtx } from './TaskTree'


/** Todoist colors (light / dark): P1 red, P2 yellow-orange, P3 blue, P4 gray. */
export const PRIORITY_COLOR: Record<Priority, string> = {
  1: 'text-[#d1453b] dark:text-[#ff7066]',
  2: 'text-[#eb8909] dark:text-[#ff9a14]',
  3: 'text-[#246fe0] dark:text-[#5297ff]',
  4: 'text-muted-foreground',
}
/** Todoist-style check circle: colored ring, translucent tinted center. */
export const PRIORITY_CIRCLE: Record<Priority, string> = {
  1: 'border-[#d1453b] bg-[#d1453b]/10 dark:border-[#ff7066] dark:bg-[#ff7066]/15',
  2: 'border-[#eb8909] bg-[#eb8909]/10 dark:border-[#ff9a14] dark:bg-[#ff9a14]/15',
  3: 'border-[#246fe0] bg-[#246fe0]/10 dark:border-[#5297ff] dark:bg-[#5297ff]/15',
  4: 'border-neutral-400 bg-transparent dark:border-neutral-500 dark:bg-transparent',
}

/** Existing projects and tags, most used first. */
export function useNames(tasks: Task[]) {
  return useMemo(() => {
    const count = (xs: string[]) => {
      const m = new Map<string, number>()
      for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1)
      return [...m].sort((a, b) => b[1] - a[1]).map(([k]) => k)
    }
    return { project: count(tasks.flatMap((t) => (t.project ? [t.project] : []))), tag: count(tasks.flatMap((t) => t.tags)) }
  }, [tasks])
}

export function Chip({ icon, label, className, onRemove }: { icon?: React.ReactNode; label: React.ReactNode; className?: string; onRemove?: () => void }) {
  return (
    <span className={cn('inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-xs', className)}>
      {icon}
      {label}
      {onRemove && (
        <button type="button" className="-mr-1 p-0.5 text-muted-foreground hover:text-foreground" aria-label="Remove" onClick={onRemove}>
          <X className="size-3" />
        </button>
      )}
    </span>
  )
}

/**
 * Text input that highlights recognized shortcuts (a mirror layer behind transparent marks)
 * and autocompletes the #project / @tag word under the caret.
 */
export function SmartInput({
  value,
  onChange,
  tokens,
  names,
  onEnter,
  onEscape,
  inputRef,
  className,
  textClass,
  ...rest
}: {
  value: string
  onChange: (v: string) => void
  tokens: Token[]
  names: { project: string[]; tag: string[] }
  onEnter: () => void
  onEscape?: () => void
  inputRef?: React.RefObject<HTMLInputElement | null>
  /** Font classes, applied to the input and its highlight mirror alike. */
  textClass?: string
} & Omit<React.ComponentProps<'input'>, 'value' | 'onChange' | 'ref'>) {
  const ownRef = useRef<HTMLInputElement>(null)
  const ref = inputRef ?? ownRef
  const mirror = useRef<HTMLDivElement>(null)
  const [caret, setCaret] = useState<number | null>(null)
  const [hi, setHi] = useState(0)
  const [closed, setClosed] = useState(false)

  const word = caret === null || closed ? null : wordAt(value, caret)
  const options = (() => {
    if (!word) return []
    const q = fold(word.query)
    const used = new Set(tokens.filter((t) => t.kind === word.kind && t.start !== word.start).map((t) => t.value))
    const found = names[word.kind].filter((n) => !used.has(n) && fold(n).includes(q)).slice(0, 6)
    const create = word.query && !names[word.kind].some((n) => fold(n) === q)
    return [...found.map((n) => ({ name: n, create: false })), ...(create ? [{ name: word.query, create: true }] : [])]
  })()

  const scroll = () => {
    if (ref.current && mirror.current) mirror.current.style.transform = `translateX(${-ref.current.scrollLeft}px)`
  }
  const sync = () => {
    const el = ref.current
    if (el) setCaret(el.selectionStart === el.selectionEnd ? el.selectionStart : null)
    scroll()
  }
  // Caret to restore after a programmatic edit; applied before paint so fast typing can't race it.
  const pendingCaret = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (pendingCaret.current !== null) ref.current?.setSelectionRange(pendingCaret.current, pendingCaret.current)
    pendingCaret.current = null
    scroll()
  }, [value])

  const pick = (name: string) => {
    if (!word) return
    const sigil = word.kind === 'project' ? '#' : '@'
    const after = value.slice(word.end).replace(/^\s*/, ' ')
    const next = value.slice(0, word.start) + sigil + name + after
    onChange(next)
    const pos = word.start + sigil.length + name.length + 1
    pendingCaret.current = pos
  }

  // Mirror: same text, transparent; only the marks' backgrounds show.
  const parts: React.ReactNode[] = []
  let at = 0
  for (const t of tokens) {
    parts.push(value.slice(at, t.start), <mark key={t.start} className="rounded-sm bg-primary/15 text-transparent">{value.slice(t.start, t.end)}</mark>)
    at = t.end
  }
  parts.push(value.slice(at))

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="relative">
        <Input
          ref={ref}
          value={value}
          className={cn('h-9', className, textClass)}
          enterKeyHint="done"
          autoComplete="off"
          {...rest}
          onChange={(e) => {
            setClosed(false)
            setHi(0)
            onChange(e.target.value)
          }}
          onSelect={sync}
          onScroll={scroll}
          onBlur={(e) => {
            setCaret(null)
            rest.onBlur?.(e)
          }}
          onKeyDown={(e) => {
            if (options.length) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length)
                return
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault()
                pick(options[Math.min(hi, options.length - 1)].name)
                return
              }
              if (e.key === 'Escape') {
                e.preventDefault()
                setClosed(true)
                return
              }
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              onEnter()
            } else if (e.key === 'Escape') onEscape?.()
          }}
        />
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg border border-transparent px-2.5 text-base md:text-sm">
          <div ref={mirror} className={cn('flex h-full items-center whitespace-pre', textClass, 'text-transparent')}>
            {parts}
          </div>
        </div>
      </div>
      {options.length > 0 && (
        <ul role="listbox" className="rounded-lg border bg-popover p-1 text-sm shadow-sm">
          {options.map((o, i) => (
            <li key={o.name + o.create}>
              <button
                type="button"
                role="option"
                aria-selected={i === hi}
                className={cn('flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left', i === hi && 'bg-accent')}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => pick(o.name)}
              >
                {o.create ? <Plus className="size-3.5" /> : word?.kind === 'project' ? <Hash className="size-3.5 text-muted-foreground" /> : <AtSign className="size-3.5 text-muted-foreground" />}
                {o.create ? (
                  <span>
                    Create <b>{o.name}</b>
                  </span>
                ) : (
                  o.name
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function cut(text: string, t: Token) {
  return (text.slice(0, t.start) + text.slice(t.end)).replace(/\s{2,}/g, ' ').trim()
}

type Picks = { day?: string | null; size?: Size; priority?: Priority; project?: string | null }

/**
 * Collapsed: a single quiet input. Focused: shortcuts get highlighted and a row of
 * details (date, size, priority, project, tags) appears. Typed shortcuts win over picks.
 */
export function QuickAdd({
  ctx,
  parentId = null,
  defaultDay,
  defaultProject,
  defaultPriority,
  placeholder = 'New quest…',
  autoFocus,
  onCancel,
}: {
  ctx: TreeCtx
  parentId?: string | null
  /** Day the new task is planned for unless the user says otherwise. */
  defaultDay?: string
  /** Traits of the block this input sits in; typed shortcuts and picks override them. */
  defaultProject?: string | null
  defaultPriority?: Priority
  placeholder?: string
  autoFocus?: boolean
  /** Called when the user leaves the empty input. */
  onCancel?: () => void
}) {
  const { rules, today, actions } = ctx
  const names = useNames(ctx.tasks)
  const root = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const datePicker = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [ignored, setIgnored] = useState<Set<string>>(new Set())
  const [picks, setPicks] = useState<Picks>({})
  const [open, setOpen] = useState(!!autoFocus)
  const cap = parseCapture(text, today, ignored)
  const token = (k: Token['kind']) => cap.tokens.find((t) => t.kind === k)

  const day = cap.day ?? (picks.day !== undefined ? picks.day : defaultDay) ?? null
  const size = cap.size ?? picks.size ?? 'M'
  const priority = cap.priority ?? picks.priority ?? defaultPriority ?? 4
  const project = cap.project ?? (picks.project !== undefined ? picks.project : defaultProject) ?? undefined

  // Collapse when the user taps elsewhere with nothing typed (menus live in portals).
  // On click, not pointerdown: the tapped element gets its click before the layout shifts.
  useEffect(() => {
    if (!open) return
    // Ignore the click that opened us (it is still bubbling when this effect runs).
    const since = performance.now()
    const on = (e: MouseEvent) => {
      if (e.timeStamp < since) return
      const el = e.target as Element
      if (root.current?.contains(el) || el.closest?.('[data-slot=dropdown-menu-content]')) return
      if (!input.current?.value) {
        setOpen(false)
        setPicks({})
        onCancel?.()
      }
    }
    document.addEventListener('click', on)
    return () => document.removeEventListener('click', on)
  }, [open, onCancel])

  const focusEnd = () =>
    requestAnimationFrame(() => {
      const el = input.current
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    })
  const dismiss = (t: Token) => setIgnored(new Set([...ignored, t.key]))
  /** A menu pick replaces the typed shortcut of the same kind. */
  const choose = (k: 'day' | 'size' | 'priority', v: Picks[typeof k]) => {
    const t = token(k)
    if (t) setText(cut(text, t))
    setPicks({ ...picks, [k]: v })
  }
  const insert = (sigil: '#' | '@') => {
    const t = sigil === '#' ? token('project') : undefined
    if (sigil === '#') setPicks({ ...picks, project: null })
    setText((t ? cut(text, t) : text).replace(/\s*$/, text ? ' ' : '') + sigil)
    focusEnd()
  }
  const submit = () => {
    if (!cap.title) return
    const id = actions.addTask({ title: cap.title, size, priority, project, tags: cap.tags }, parentId)
    if (day) actions.plan([id], day)
    setText('')
    setIgnored(new Set())
    setPicks({})
    focusEnd()
  }

  const dayToken = token('day')
  const prioToken = token('priority')
  const projToken = token('project')
  const tagTokens = cap.tokens.filter((t) => t.kind === 'tag')

  return (
    <form
      ref={root}
      className={cn('relative flex flex-col gap-2', open && 'rounded-xl border p-2')}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      {!open && <Plus className="pointer-events-none absolute top-2.5 left-0 size-4 text-muted-foreground" />}
      <SmartInput
        inputRef={input}
        value={text}
        onChange={setText}
        tokens={cap.tokens}
        names={names}
        onEnter={submit}
        onEscape={() => {
          input.current?.blur()
          if (!text) {
            setOpen(false)
            onCancel?.()
          }
        }}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        aria-label={placeholder}
        // Collapsed: a quiet "+ New quest…" line. Open: the card's border is the frame.
        className={cn('border-transparent bg-transparent focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent', !open && 'pl-6 placeholder:text-muted-foreground')}
      />

      {open && (
        <div className="flex flex-wrap items-center gap-1.5">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button type="button" size="xs" variant="outline" className={cn(day && 'text-emerald-600')} />}>
              <CalendarDays />
              {day ? dayLabel(day, today, true) : 'Date'}
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-auto">
              <DropdownMenuItem onClick={() => choose('day', today)}>Today</DropdownMenuItem>
              <DropdownMenuItem onClick={() => choose('day', addDays(today, 1))}>Tomorrow</DropdownMenuItem>
              <DropdownMenuItem onClick={() => datePicker.current?.showPicker()}>Pick date…</DropdownMenuItem>
              {day && <DropdownMenuItem onClick={() => (dayToken ? dismiss(dayToken) : setPicks({ ...picks, day: null }))}>No date</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
          <input ref={datePicker} type="date" min={today} tabIndex={-1} aria-hidden className="sr-only" onChange={(e) => e.target.value && choose('day', e.target.value)} />

          <SizeMenu value={size} rules={rules} onChange={(s) => choose('size', s)} />

          <DropdownMenu>
            <DropdownMenuTrigger render={<Button type="button" size="xs" variant="outline" aria-label="Priority" className={PRIORITY_COLOR[priority]} />}>
              <Flag />
              {priority < 4 && `P${priority}`}
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-auto">
              {([1, 2, 3, 4] as Priority[]).map((p) => (
                <DropdownMenuItem key={p} onClick={() => (p === 4 && prioToken ? dismiss(prioToken) : choose('priority', p))}>
                  <Flag className={PRIORITY_COLOR[p]} /> {`Priority ${p}`}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {project ? (
            <Chip icon={<Hash className="size-3 text-muted-foreground" />} label={project} onRemove={() => (projToken ? dismiss(projToken) : setPicks({ ...picks, project: null }))} />
          ) : (
            <Button type="button" size="xs" variant="outline" aria-label="Project" title="Project (type #)" onClick={() => insert('#')}>
              <Hash />
            </Button>
          )}
          {tagTokens.map((t) => (
            <Chip key={t.key} icon={<AtSign className="size-3 text-muted-foreground" />} label={t.value} onRemove={() => dismiss(t)} />
          ))}
          <Button type="button" size="xs" variant="outline" aria-label="Tag" title="Tag (type @)" onClick={() => insert('@')}>
            <AtSign />
          </Button>

          <Button type="submit" size="icon-sm" className="ml-auto" aria-label="Add" disabled={!cap.title}>
            <ArrowUp />
          </Button>
        </div>
      )}
    </form>
  )
}

export function SizeMenu({ value, rules, onChange }: { value: Size | null; rules: Rules; onChange: (s: Size) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" size="xs" variant="outline" aria-label="Size" />}>{value ?? 'Size'}</DropdownMenuTrigger>
      <DropdownMenuContent className="w-auto">
        {(['S', 'M', 'L'] as Size[]).map((s) => (
          <DropdownMenuItem key={s} onClick={() => onChange(s)}>
            <b className="w-4">{s}</b>
            <span className="text-muted-foreground">
              {rules.sizes[s].label} · {rules.sizes[s].points} pt
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
