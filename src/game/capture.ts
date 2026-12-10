// Smart capture: Todoist-style shortcuts typed in a task title.
//   "Pagar conta de água hoje #financeiro @casa p1 grande"
// → title "Pagar conta de água", day today, project financeiro, tags [casa], priority 1, size L.
// Whole words only, order doesn't matter. Single-value kinds: last one wins (earlier ones stay text).
import type { Size } from './rules.ts'
import { addDays } from './time.ts'

export type Priority = 1 | 2 | 3 | 4
export type TokenKind = 'day' | 'size' | 'priority' | 'project' | 'tag'

export interface Token {
  kind: TokenKind
  start: number
  end: number
  /** Parsed value: YYYY-MM-DD, S/M/L, 1-4, or a project/tag name. */
  value: string
  /** Identifies the match so the user can dismiss it ("day:hoje"). */
  key: string
}

export interface Capture {
  title: string
  day?: string
  size?: Size
  priority?: Priority
  project?: string
  tags: string[]
  tokens: Token[]
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

const WEEKDAYS: Record<string, number> = {
  sunday: 0, domingo: 0,
  monday: 1, segunda: 1, 'segunda-feira': 1,
  tuesday: 2, terca: 2, 'terca-feira': 2,
  wednesday: 3, quarta: 3, 'quarta-feira': 3,
  thursday: 4, quinta: 4, 'quinta-feira': 4,
  friday: 5, sexta: 5, 'sexta-feira': 5,
  saturday: 6, sabado: 6,
}

const SIZES: Record<string, Size> = {
  small: 'S', pequeno: 'S', pequena: 'S',
  medium: 'M', medio: 'M', media: 'M',
  large: 'L', grande: 'L',
}

/** Next occurrence (strictly after today) of a weekday. */
function nextWeekday(today: string, wd: number): string {
  const cur = new Date(today + 'T00:00:00Z').getUTCDay()
  return addDays(today, ((wd - cur + 6) % 7) + 1)
}

/** dd/mm or dd/mm/yy(yy). Without a year: the next such date from today. Past dates don't match. */
function parseDayMonth(w: string, today: string): string | undefined {
  const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(w)
  if (!m) return
  const [d, mo] = [Number(m[1]), Number(m[2])]
  const thisYear = Number(today.slice(0, 4))
  const fmt = (y: number) => {
    const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const dt = new Date(iso + 'T00:00:00Z')
    return dt.getUTCMonth() + 1 === mo && dt.getUTCDate() === d ? iso : undefined
  }
  if (m[3]) {
    const iso = fmt(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]))
    return iso && iso >= today ? iso : undefined
  }
  const iso = fmt(thisYear)
  return iso && iso >= today ? iso : fmt(thisYear + 1)
}

function parseDay(w: string, today: string): string | undefined {
  if (w === 'hoje' || w === 'today') return today
  if (w === 'amanha' || w === 'tomorrow') return addDays(today, 1)
  if (w in WEEKDAYS) return nextWeekday(today, WEEKDAYS[w])
  return parseDayMonth(w, today)
}

const NAME = /^[^\s#@]+$/

function classify(word: string, today: string): Omit<Token, 'start' | 'end' | 'key'> | undefined {
  const [sigil, rest] = [word[0], word.slice(1)]
  if ((sigil === '#' || sigil === '@') && NAME.test(rest)) return { kind: sigil === '#' ? 'project' : 'tag', value: rest }
  const w = fold(word)
  if (/^p[1-4]$/.test(w)) return { kind: 'priority', value: w[1] }
  if (w in SIZES) return { kind: 'size', value: SIZES[w] }
  const day = parseDay(w, today)
  if (day) return { kind: 'day', value: day }
}

export function parseCapture(text: string, today: string, ignored: ReadonlySet<string> = new Set()): Capture {
  const found: Token[] = []
  for (const m of text.matchAll(/\S+/g)) {
    const c = classify(m[0], today)
    if (!c) continue
    const key = `${c.kind}:${fold(m[0])}`
    if (!ignored.has(key)) found.push({ ...c, start: m.index, end: m.index + m[0].length, key })
  }
  // Single-value kinds: only the last match counts. Tags: all, deduplicated.
  const last = new Map<TokenKind, Token>()
  for (const t of found) if (t.kind !== 'tag') last.set(t.kind, t)
  const tokens = found.filter((t) => t.kind === 'tag' || last.get(t.kind) === t)

  let title = ''
  let at = 0
  for (const t of tokens) {
    title += text.slice(at, t.start)
    at = t.end
  }
  title = (title + text.slice(at)).replace(/\s+/g, ' ').trim()

  const get = (k: TokenKind) => last.get(k)?.value
  return {
    title,
    day: get('day'),
    size: get('size') as Size | undefined,
    priority: get('priority') ? (Number(get('priority')) as Priority) : undefined,
    project: get('project'),
    tags: [...new Set(tokens.filter((t) => t.kind === 'tag').map((t) => t.value))],
    tokens,
  }
}

/** The #project / @tag word being typed at the caret, for autocomplete. */
export function wordAt(text: string, caret: number): { kind: 'project' | 'tag'; start: number; end: number; query: string } | null {
  const start = text.slice(0, caret).search(/\S*$/)
  const after = text.slice(caret).search(/\s|$/)
  const end = caret + after
  const word = text.slice(start, end)
  if (word[0] !== '#' && word[0] !== '@') return null
  if (word.length > 1 && !NAME.test(word.slice(1))) return null
  return { kind: word[0] === '#' ? 'project' : 'tag', start, end, query: word.slice(1) }
}
