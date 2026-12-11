import { describe, expect, it } from 'vitest'
import { BASE_RULES as r } from './rules.ts'
import { localTime } from './time.ts'
import type { Day, GameState, Task } from './types.ts'
import {
  applyEffects,
  commit,
  defaultSelection,
  commitError,
  dayStats,
  groupByProject,
  heatLevel,
  completeTask,
  dayToReview,
  levelInfo,
  phase,
  planIndex,
  planTasks,
  subtreePoints,
  resolveReview,
  leftovers,
  searchIds,
  streakMultiplier,
  uncompleteTask,
} from './logic.ts'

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
  project: null,
  tags: [],
  priority: 4,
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
    expect(phase([{ day: T, status: 'planned', task_ids: ['a'], committed_ids: [] }], T, 9, r)).toBe('planning')
  })
  it('review wins when a previous commitment is unresolved', () => {
    const days: Day[] = [{ day: '2026-12-01', status: 'committed', task_ids: ['a'], committed_ids: ['a'] }]
    expect(phase(days, T, 8, r)).toBe('review')
    expect(dayToReview(days, T)?.day).toBe('2026-12-01')
  })
  it('reflects today status', () => {
    expect(phase([{ day: T, status: 'committed', task_ids: [], committed_ids: [] }], T, 20, r)).toBe('committed')
    expect(phase([{ day: T, status: 'sealed', task_ids: [], committed_ids: [] }], T, 20, r)).toBe('sealed')
    expect(phase([{ day: T, status: 'skipped', task_ids: [], committed_ids: [] }], T, 8, r)).toBe('free')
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
    const days: Day[] = [{ day: T, status: 'committed', task_ids: ['a', 'b'], committed_ids: ['a', 'b'] }]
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

describe('uncomplete', () => {
  const T = '2026-12-03'
  it('reopens the task and its auto-completed parents, taking back their XP', () => {
    const tasks = [task('p', { size: null }), task('c', { parent_id: 'p' })]
    const s = applyEffects(state(tasks), completeTask(state(tasks), 'c', T, now, r))
    const fx = uncompleteTask(s, 'c', { c: 10, p: 20 }, r)
    expect(fx.xp.map((e) => [e.reason, e.task_id, e.amount, e.day])).toEqual([
      ['uncomplete', 'c', -10, T],
      ['uncomplete', 'p', -20, T],
    ])
    expect(applyEffects(s, fx).tasks.every((t) => t.done_at === null && t.done_day === null)).toBe(true)
    expect(fx.day).toBeUndefined()
    expect(fx.streak).toBeUndefined()
  })

  it('open tasks and already-refunded XP are no-ops', () => {
    expect(uncompleteTask(state([task('a')]), 'a', { a: 10 }, r)).toEqual({ taskPatches: [], xp: [] })
    const done = state([task('a', { done_at: now.toISOString(), done_day: T })])
    expect(uncompleteTask(done, 'a', { a: 0 }, r).xp).toEqual([])
  })
})

describe('review', () => {
  const D = '2026-12-02'
  const day: Day = { day: D, status: 'committed', task_ids: ['a', 'b'], committed_ids: ['a', 'b'] }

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

describe('loose ends', () => {
  const T = '2026-12-03'
  const tasks = [task('a'), task('b'), task('c'), task('d', { done_at: now.toISOString(), done_day: '2026-12-02' }), task('e')]

  it('lists open tasks of unreviewed past days that are not planned again; latest day wins', () => {
    const days: Day[] = [
      { day: '2026-12-01', status: 'planned', task_ids: ['a', 'b'], committed_ids: [] },
      { day: '2026-12-02', status: 'skipped', task_ids: ['a', 'c', 'd'], committed_ids: [] },
      { day: '2026-11-30', status: 'planned', task_ids: ['e'], committed_ids: [], reviewed: true },
      { day: T, status: 'planned', task_ids: ['c'], committed_ids: [] },
    ]
    expect(leftovers(days, tasks, T).map((l) => [l.task.id, l.day])).toEqual([
      ['b', '2026-12-01'],
      ['a', '2026-12-02'],
    ])
  })

  it('the unresolved commitment always shows, flagged', () => {
    const days: Day[] = [
      { day: '2026-12-02', status: 'committed', task_ids: ['a', 'b'], committed_ids: ['a'], reviewed: true },
      { day: T, status: 'planned', task_ids: ['a'], committed_ids: [] },
    ]
    expect(leftovers(days, tasks, T).map((l) => [l.task.id, l.committed])).toEqual([['a', true]])
  })

  it('other leftovers complete as side quests on their own day', () => {
    const D = '2026-12-02'
    const fx = resolveReview(state([task('a'), task('b')]), undefined, [], now, r, [{ id: 'b', day: D }])
    expect(fx.xp.map((e) => [e.reason, e.day, e.task_id])).toEqual([['task', D, 'b']])
    expect(fx.day).toBeUndefined()
  })
})

describe('planning', () => {
  const T = '2026-12-03'
  it('moves tasks between plans; committed tasks never move', () => {
    const days: Day[] = [
      { day: '2026-12-04', status: 'planned', task_ids: ['a', 'b'], committed_ids: [] },
      { day: T, status: 'committed', task_ids: ['c'], committed_ids: ['c'] },
    ]
    expect(planTasks(days, ['a'], '2026-12-08', T)).toEqual([
      { day: '2026-12-04', status: 'planned', task_ids: ['b'], committed_ids: [] },
      { day: '2026-12-08', status: 'planned', task_ids: ['a'], committed_ids: [] },
    ])
    expect(planTasks(days, ['b'], null, T)).toEqual([{ day: '2026-12-04', status: 'planned', task_ids: ['a'], committed_ids: [] }])
    expect(planTasks(days, ['c'], '2026-12-04', T)).toEqual([])
    expect(planIndex(days, T).get('c')).toEqual({ day: T, committed: true })
    expect(planIndex(days, '2026-12-05').size).toBe(0)
  })
  it('a committed day still accepts and releases uncommitted tasks', () => {
    const days: Day[] = [
      { day: '2026-12-04', status: 'planned', task_ids: ['a'], committed_ids: [] },
      { day: T, status: 'committed', task_ids: ['c'], committed_ids: ['c'] },
    ]
    const ch = planTasks(days, ['a'], T, T)
    expect(ch[1]).toEqual({ day: T, status: 'committed', task_ids: ['c', 'a'], committed_ids: ['c'] })
    expect(planIndex(ch, T).get('a')).toEqual({ day: T, committed: false })
    expect(planTasks([ch[1]], ['a'], null, T)).toEqual([{ day: T, status: 'committed', task_ids: ['c'], committed_ids: ['c'] }])
  })
  it('commits a subset; the rest are side quests', () => {
    const ts = [task('a', { size: 'L' }), task('b', { size: 'L' }), task('c', { size: 'S' })]
    expect(defaultSelection(ts, r)).toEqual(['a', 'c']) // b would exceed capacity 10
    const plan: Day = { day: T, status: 'planned', task_ids: ['a', 'b', 'c'], committed_ids: [] }
    const s = applyEffects(state(ts, [plan]), commit(['a', 'c'], T, plan.task_ids))
    expect(s.days[0]).toEqual({ day: T, status: 'committed', task_ids: ['a', 'b', 'c'], committed_ids: ['a', 'c'] })
    const fx = completeTask(s, 'b', T, now, r)
    expect(fx.xp[0].amount).toBe(r.sizes.L.xp) // side quest: base XP
    expect(fx.day).toBeUndefined()
    const s2 = applyEffects(s, completeTask(s, 'a', T, now, r))
    expect(completeTask(s2, 'c', T, now, r).day?.status).toBe('sealed')
  })
  it('parent points = sum of open leaves', () => {
    const ts = [task('p', { size: 'L' }), task('a', { parent_id: 'p', size: 'M' }), task('b', { parent_id: 'p' }), task('c', { parent_id: 'p', done_at: 'x' })]
    expect(subtreePoints(ts, ts[0], r)).toBe(4)
  })
})

describe('history', () => {
  const D1 = '2026-12-01'
  const D2 = '2026-12-02'
  it('day 1: commit A,B,C, do A,B; day 2: do C and D — all logged', () => {
    const ts = [
      task('A', { size: 'M', done_day: D1, done_at: 'x' }),
      task('B', { size: 'S', done_day: D1, done_at: 'x' }),
      task('C', { size: 'M', done_day: D2, done_at: 'x' }),
      task('D', { size: 'L', done_day: D2, done_at: 'x' }),
    ]
    const days: Day[] = [{ day: D1, status: 'broken', task_ids: ['A', 'B', 'C'], committed_ids: ['A', 'B', 'C'] }]
    const m = dayStats(days, ts, r)
    expect(m.get(D1)).toEqual({ committed: 7, committedDone: 4, done: 4, status: 'broken' })
    expect(m.get(D2)).toEqual({ committed: 0, committedDone: 0, done: 11, status: null })
  })
  it('auto-completed parents are not counted twice', () => {
    const ts = [task('p', { size: 'L', done_day: D1, done_at: 'x' }), task('c', { parent_id: 'p', size: 'S', done_day: D1, done_at: 'x' })]
    expect(dayStats([], ts, r).get(D1)?.done).toBe(1)
  })
  it('heat level scales with capacity', () => {
    expect([0, 1, 3, 6, 10, 20].map((p) => heatLevel(p, r))).toEqual([0, 1, 2, 3, 4, 4])
  })
})

describe('groupByProject', () => {
  it('clusters by project, no project first then A-Z, keeping order inside', () => {
    const xs = [
      { id: 1, project: 'work' },
      { id: 2, project: null },
      { id: 3, project: 'home' },
      { id: 4, project: 'work' },
    ]
    expect(groupByProject(xs).map((g) => [g.project, g.items.map((x) => x.id)])).toEqual([
      [null, [2]],
      ['home', [3]],
      ['work', [1, 4]],
    ])
  })
})

describe('searchIds', () => {
  const ts = [task('root', { title: 'Casa' }), task('kid', { parent_id: 'root', title: 'Pagar água', project: 'financeiro' }), task('grand', { parent_id: 'kid', title: 'x' }), task('other', { tags: ['work'] })]
  it('is null for an empty query', () => expect(searchIds(ts, '  ')).toBeNull())
  it('keeps ancestors and descendants of hits, ignoring accents and case', () => expect([...searchIds(ts, 'AGUA')!].sort()).toEqual(['grand', 'kid', 'root']))
  it('matches #project and @tag, all words required', () => {
    expect([...searchIds(ts, '@work')!]).toEqual(['other'])
    expect([...searchIds(ts, '#fin pagar')!].sort()).toEqual(['grand', 'kid', 'root'])
    expect(searchIds(ts, 'pagar work')!.size).toBe(0)
  })
})
