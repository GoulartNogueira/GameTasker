import { describe, expect, it } from 'vitest'
import { BASE_RULES as r } from './rules'
import { localTime } from './time'
import type { Day, GameState, Task } from './types'
import {
  applyEffects,
  commit,
  commitError,
  completeTask,
  dayToReview,
  levelInfo,
  phase,
  planIndex,
  planTasks,
  subtreePoints,
  resolveReview,
  streakMultiplier,
} from './logic'

const now = new Date('2026-12-03T15:00:00Z')
const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id,
  parent_id: null,
  title: id,
  size: 'S',
  position: 0,
  done_at: null,
  done_day: null,
  notes: null,
  ...extra,
})
const state = (tasks: Task[], days: Day[] = [], streak = 0): GameState => ({ tasks, days, xp: 0, streak })
const total = (fx: { xp: { amount: number }[] }) => fx.xp.reduce((s, e) => s + e.amount, 0)

describe('streak & level', () => {
  it('streak multiplier grows 0.1 per day and caps', () => {
    expect(streakMultiplier(0, r)).toBe(1)
    expect(streakMultiplier(3, r)).toBeCloseTo(1.3)
    expect(streakMultiplier(50, r)).toBe(r.streakMultiplierCap)
  })

  it('level n -> n+1 costs 100n', () => {
    expect(levelInfo(0, r)).toEqual({ level: 1, into: 0, needed: 100 })
    expect(levelInfo(99, r).level).toBe(1)
    expect(levelInfo(100, r)).toEqual({ level: 2, into: 0, needed: 200 })
    expect(levelInfo(350, r)).toEqual({ level: 3, into: 50, needed: 300 })
  })
})

describe('time', () => {
  it('uses Sao Paulo day boundaries (UTC-3)', () => {
    expect(localTime(new Date('2026-12-04T02:59:00Z'), r.timeZone)).toEqual({ day: '2026-12-03', hour: 23 })
    expect(localTime(new Date('2026-12-04T03:00:00Z'), r.timeZone)).toEqual({ day: '2026-12-04', hour: 0 })
  })
})

describe('day phase', () => {
  const T = '2026-12-03'
  it('plans before cutoff, free after', () => {
    expect(phase([], T, 9, r)).toBe('planning')
    expect(phase([], T, 11, r)).toBe('planning')
    expect(phase([], T, 12, r)).toBe('free')
    expect(phase([{ day: T, status: 'planned', task_ids: ['a'] }], T, 9, r)).toBe('planning')
  })
  it('review wins when a previous commitment is unresolved', () => {
    const days: Day[] = [{ day: '2026-12-01', status: 'committed', task_ids: ['a'] }]
    expect(phase(days, T, 8, r)).toBe('review')
    expect(dayToReview(days, T)?.day).toBe('2026-12-01')
  })
  it('reflects today status', () => {
    expect(phase([{ day: T, status: 'committed', task_ids: [] }], T, 20, r)).toBe('committed')
    expect(phase([{ day: T, status: 'sealed', task_ids: [] }], T, 20, r)).toBe('sealed')
    expect(phase([{ day: T, status: 'skipped', task_ids: [] }], T, 8, r)).toBe('free')
  })
})

describe('commit', () => {
  const T = '2026-12-03'
  it('enforces capacity, leaves and cutoff', () => {
    const s = state([task('a', { size: 'L' }), task('b', { size: 'M' }), task('p'), task('c', { parent_id: 'p' })])
    expect(commitError(s, ['a'], T, T, 8, r)).toBeNull()
    expect(commitError(s, ['a', 'b'], T, T, 8, r)).toMatch(/capacity/)
    expect(commitError(s, ['p'], T, T, 8, r)).toMatch(/subtasks/)
    expect(commitError(s, ['a'], T, T, 12, r)).toMatch(/closed/)
    expect(commitError(s, [], T, T, 8, r)).toMatch(/at least/)
  })
  it('window: from the day before until cutoff of the day itself', () => {
    const s = state([task('a')])
    expect(commitError(s, ['a'], '2026-12-04', T, 23, r)).toBeNull()
    expect(commitError(s, ['a'], '2026-12-05', T, 8, r)).toMatch(/early/)
    expect(commitError(s, ['a'], '2026-12-02', T, 8, r)).toMatch(/closed/)
  })
})

describe('completion XP', () => {
  const T = '2026-12-03'
  it('side quest earns base XP × streak', () => {
    expect(total(completeTask(state([task('a', { size: 'M' })]), 'a', T, now, r))).toBe(30)
    expect(total(completeTask(state([task('a', { size: 'M' })], [], 5), 'a', T, now, r))).toBe(45)
  })

  it('committed task earns ×2; last one seals day (+bonus, streak+1)', () => {
    const days: Day[] = [{ day: T, status: 'committed', task_ids: ['a', 'b'] }]
    let s = state([task('a'), task('b', { size: 'M' })], days, 2)
    const fx1 = completeTask(s, 'a', T, now, r)
    expect(total(fx1)).toBe(Math.round(10 * 2 * 1.2))
    expect(fx1.day).toBeUndefined()
    s = applyEffects(s, fx1)
    const fx2 = completeTask(s, 'b', T, now, r)
    expect(fx2.xp.map((e) => [e.reason, e.amount])).toEqual([
      ['task', 72],
      ['seal', 24],
    ])
    expect(fx2.day?.status).toBe('sealed')
    expect(fx2.streak).toBe(3)
  })

  it('parent auto-completes (cascading) with quest bonus', () => {
    const tasks = [task('g', { size: null }), task('p', { parent_id: 'g', size: null }), task('c', { parent_id: 'p' })]
    const fx = completeTask(state(tasks), 'c', T, now, r)
    expect(fx.xp.map((e) => [e.reason, e.task_id, e.amount])).toEqual([
      ['task', 'c', 10],
      ['quest', 'p', 20],
      ['quest', 'g', 20],
    ])
    expect(applyEffects(state(tasks), fx).tasks.every((t) => t.done_day === T)).toBe(true)
  })

  it('parent stays open while a child is open; non-leaves cannot be completed', () => {
    const tasks = [task('p'), task('a', { parent_id: 'p' }), task('b', { parent_id: 'p' })]
    expect(completeTask(state(tasks), 'a', T, now, r).taskPatches.map((p) => p.id)).toEqual(['a'])
    expect(completeTask(state(tasks), 'p', T, now, r).xp).toEqual([])
  })
})

describe('review', () => {
  const D = '2026-12-02'
  const day: Day = { day: D, status: 'committed', task_ids: ['a', 'b'] }

  it('all done → completed on that day with committed XP, sealed', () => {
    const fx = resolveReview(state([task('a'), task('b')], [day], 1), day, ['a', 'b'], now, r)
    expect(fx.xp.map((e) => [e.reason, e.day, e.amount])).toEqual([
      ['task', D, 22],
      ['task', D, 22],
      ['seal', D, 22],
    ])
    expect(fx.day?.status).toBe('sealed')
    expect(fx.streak).toBe(2)
  })

  it('any not done → broken, streak 0, undone task moves to top, no XP loss', () => {
    const tasks = [task('x', { position: 0 }), task('a', { position: 5 }), task('b', { position: 6 })]
    const s = { ...state(tasks, [day], 4), xp: 500 }
    const fx = resolveReview(s, day, ['a'], now, r)
    expect(fx.day?.status).toBe('broken')
    expect(fx.streak).toBe(0)
    const next = applyEffects(s, fx)
    expect(next.xp).toBeGreaterThan(500)
    expect(next.tasks.find((t) => t.id === 'b')!.position).toBeLessThan(0)
    expect(next.tasks.find((t) => t.id === 'a')!.done_day).toBe(D)
  })
})

describe('planning', () => {
  const T = '2026-12-03'
  it('moves tasks between plans, never touches committed days', () => {
    const days: Day[] = [
      { day: '2026-12-04', status: 'planned', task_ids: ['a', 'b'] },
      { day: T, status: 'committed', task_ids: ['c'] },
    ]
    const ch = planTasks(days, ['a'], '2026-12-08', T)
    expect(ch).toEqual([
      { day: '2026-12-04', status: 'planned', task_ids: ['b'], optional_ids: [] },
      { day: '2026-12-08', status: 'planned', task_ids: ['a'], optional_ids: [] },
    ])
    expect(planTasks(days, ['b'], null, T)).toEqual([{ day: '2026-12-04', status: 'planned', task_ids: ['a'], optional_ids: [] }])
    expect(planTasks(days, ['c'], '2026-12-04', T)).toEqual([]) // committed never moves
    expect(planIndex(days, T).get('c')?.status).toBe('committed')
    expect(planIndex(days, '2026-12-05').size).toBe(0)
  })
  it('adds to a committed day as optional, without touching the commitment', () => {
    const days: Day[] = [
      { day: '2026-12-04', status: 'planned', task_ids: ['a', 'b'] },
      { day: T, status: 'committed', task_ids: ['c'] },
    ]
    const ch = planTasks(days, ['a'], T, T)
    expect(ch).toEqual([
      { day: '2026-12-04', status: 'planned', task_ids: ['b'], optional_ids: [] },
      { day: T, status: 'committed', task_ids: ['c'], optional_ids: ['a'] },
    ])
    const next = [ch[0], ch[1]]
    expect(planIndex(next, T).get('a')).toEqual({ day: T, status: 'optional' })
    // Unplanning an optional task from a committed day works.
    expect(planTasks(next, ['a'], null, T)).toEqual([{ day: T, status: 'committed', task_ids: ['c'], optional_ids: [] }])
  })
  it('toggles a draft task between committable and optional; commit keeps optional ones out', () => {
    const days: Day[] = [{ day: T, status: 'planned', task_ids: ['a', 'b'] }]
    const [d] = planTasks(days, ['b'], T, T, true)
    expect(d).toEqual({ day: T, status: 'planned', task_ids: ['a'], optional_ids: ['b'] })
    expect(planTasks([d], ['b'], T, T)[0]).toEqual({ day: T, status: 'planned', task_ids: ['a', 'b'], optional_ids: [] })
    const ts = [task('a'), task('b')]
    const s = applyEffects(state(ts, [d]), commit(d.task_ids, T, d.optional_ids))
    // Completing the optional task earns base XP and doesn't seal; the committed one seals.
    const fx = completeTask(s, 'b', T, now, r)
    expect(fx.xp[0].amount).toBe(r.sizes.S.xp)
    expect(fx.day).toBeUndefined()
    expect(completeTask(s, 'a', T, now, r).day?.status).toBe('sealed')
  })
  it('parent points = sum of open leaves', () => {
    const ts = [task('p', { size: 'L' }), task('a', { parent_id: 'p', size: 'M' }), task('b', { parent_id: 'p' }), task('c', { parent_id: 'p', done_at: 'x' })]
    expect(subtreePoints(ts, ts[0], r)).toBe(4)
  })
})
