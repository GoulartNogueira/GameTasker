const partsCache = new Map<string, Intl.DateTimeFormat>()

function fmt(timeZone: string) {
  let f = partsCache.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    })
    partsCache.set(timeZone, f)
  }
  return f
}

/** Local calendar day (YYYY-MM-DD) and hour in the given time zone. */
export function localTime(now: Date, timeZone: string): { day: string; hour: number } {
  const p = Object.fromEntries(fmt(timeZone).formatToParts(now).map((x) => [x.type, x.value]))
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) }
}

/** YYYY-MM-DD shifted by n calendar days. */
export function addDays(day: string, n: number): string {
  const d = new Date(day + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
