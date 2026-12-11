import { describe, expect, it } from 'vitest'
import { applyEffects, chestCoins, completeTask, resolveReview, roll, taskCoins, uncompleteTask } from './logic.ts'
import { buildAction, EMPTY_BUILD, type Build, type BuildAction } from './progression.ts'
import { BASE_RULES, getRules } from './rules.ts'
import type { Day, Effects, GameState, Task } from './types.ts'

const T = '2026-12-03'
const now = new Date('2026-12-03T15:00:00Z')
const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, parent_id: null, title: id, size: 'S', position: 0, done_at: null, done_day: null, notes: null, project: null, tags: [], priority: 4, ...extra })
const state = (extra: Partial<GameState> = {}): GameState => ({ tasks: [], days: [], xp: 0, coins: 0, streak: 0, build: EMPTY_BUILD, ...extra })
const ok = (fx: Effects | string) => {
  if (typeof fx === 'string') throw new Error(fx)
  return fx
}

describe('coins', () => {
  it('roll is deterministic and in [0, 1)', () => {
    expect(roll('a:1')).toBe(roll('a:1'))
    for (const s of ['x', 'y', 'chest:2026-12-03']) {
      expect(roll(s)).toBeGreaterThanOrEqual(0)
      expect(roll(s)).toBeLessThan(1)
    }
  })

  it('task coins grow with size and priority, within the random range', () => {
    const r = BASE_RULES
    for (const size of ['S', 'M', 'L'] as const)
      for (const priority of [1, 2, 3, 4] as const) {
        const c = taskCoins(task(`t${size}${priority}`, { size, priority }), T, r)
        const base = r.coins.size[size] * r.coins.priority[priority]
        expect(c).toBeGreaterThanOrEqual(Math.max(1, Math.round(base * 0.5)))
        expect(c).toBeLessThanOrEqual(Math.round(base * 1.5))
      }
    expect(taskCoins(task('n', { size: null }), T, r)).toBe(0)
  })

  it('chest coins grow with the committed tasks', () => {
    const small = chestCoins([task('a')], T, BASE_RULES)
    const big = chestCoins([task('a', { size: 'L', priority: 1 }), task('b', { size: 'L' })], T, BASE_RULES)
    expect(big).toBeGreaterThan(small)
  })

  it('completing earns coins; sealing opens the chest; un-completing takes coins back', () => {
    const days: Day[] = [{ day: T, status: 'committed', task_ids: ['a'], committed_ids: ['a'] }]
    const s0 = state({ tasks: [task('a', { size: 'M', priority: 1 })], days })
    const fx = completeTask(s0, 'a', T, now, BASE_RULES)
    const seal = fx.xp.find((e) => e.reason === 'seal')!
    expect(fx.xp[0].coins).toBeGreaterThan(0)
    expect(seal.coins).toBe(chestCoins(s0.tasks, T, BASE_RULES))
    const s1 = applyEffects(s0, fx)
    expect(s1.coins).toBe(fx.xp[0].coins! + seal.coins!)
    const back = uncompleteTask(s1, 'a', { a: { xp: fx.xp[0].amount, coins: fx.xp[0].coins! } }, BASE_RULES)
    expect(applyEffects(s1, back).coins).toBe(seal.coins)
  })
})

describe('streak shield', () => {
  const day: Day = { day: '2026-12-02', status: 'committed', task_ids: ['a'], committed_ids: ['a'] }
  it('a broken commitment uses a shield instead of resetting the streak', () => {
    const s = state({ tasks: [task('a')], days: [day], streak: 4, build: { ...EMPTY_BUILD, owned: { streakShield: 1 } } })
    const fx = resolveReview(s, day, [], now, BASE_RULES)
    expect(fx.streak).toBeUndefined()
    expect(fx.build?.owned.streakShield).toBeUndefined()
    expect(fx.day?.status).toBe('broken')
  })
  it('without a shield the streak resets', () => {
    expect(resolveReview(state({ tasks: [task('a')], days: [day], streak: 4 }), day, [], now, BASE_RULES).streak).toBe(0)
  })
})

describe('build', () => {
  const run = (s: GameState, a: BuildAction, level = 5) => buildAction(s, a, level, getRules(s.build), T)
  const withBuild = (b: Partial<Build>, extra: Partial<GameState> = {}) => state({ build: { ...EMPTY_BUILD, ...b }, ...extra })

  it('one skill point per level; learning respects prerequisites and points', () => {
    expect(run(state(), { action: 'learn', key: 'ironOath' }, 1)).toMatch(/No skill points/)
    expect(run(state(), { action: 'learn', key: 'goldenSeal' })).toMatch(/Needs Iron Oath/)
    const fx = ok(run(state(), { action: 'learn', key: 'ironOath' }))
    expect(fx.build!.skills).toEqual({ ironOath: 1 })
    expect(getRules(fx.build).commitMultiplier).toBe(BASE_RULES.commitMultiplier + 0.25)
    expect(run(withBuild({ skills: { ironOath: 4 } }), { action: 'stat', key: 'focus', delta: 1 })).toMatch(/No skill points/)
  })

  it('unlearn and respec give points back; a required skill stays while its child is learned', () => {
    const s = withBuild({ skills: { ironOath: 1, goldenSeal: 1 }, stats: { grit: 2 } })
    expect(run(s, { action: 'unlearn', key: 'ironOath' })).toMatch(/depends/)
    expect(ok(run(s, { action: 'unlearn', key: 'goldenSeal' })).build!.skills).toEqual({ ironOath: 1 })
    expect(ok(run(s, { action: 'respec' })).build).toMatchObject({ skills: {}, stats: {} })
  })

  it('stats and equipped gear change the rules', () => {
    const r = getRules({ ...EMPTY_BUILD, stats: { grit: 2 }, owned: { ironHelm: 1 }, equipped: { head: 'ironHelm' } })
    expect(r.capacity).toBe(BASE_RULES.capacity + 4)
    expect(BASE_RULES.capacity).toBe(10) // base untouched
  })

  it('buy, equip, sell (full refund, unequips)', () => {
    expect(run(state({ coins: 10 }), { action: 'buy', item: 'ironHelm' })).toMatch(/more coins/)
    const s0 = state({ coins: 200 })
    const s1 = applyEffects(s0, ok(run(s0, { action: 'buy', item: 'ironHelm' })))
    expect(s1.coins).toBe(20)
    expect(run(s1, { action: 'buy', item: 'ironHelm' })).toMatch(/Already owned/)
    const s2 = applyEffects(s1, ok(run(s1, { action: 'equip', item: 'ironHelm' })))
    expect(s2.build.equipped.head).toBe('ironHelm')
    const s3 = applyEffects(s2, ok(run(s2, { action: 'sell', item: 'ironHelm' })))
    expect(s3.coins).toBe(200)
    expect(s3.build).toEqual(EMPTY_BUILD)
  })

  it('haggler lowers prices; consumables stack', () => {
    const s = withBuild({ skills: { deepPockets: 1, haggler: 2 } }, { coins: 1000 })
    const fx = ok(run(s, { action: 'buy', item: 'streakShield' }))
    expect(fx.xp[0].coins).toBe(-120)
    const full = withBuild({ owned: { streakShield: 3 } }, { coins: 1000 })
    expect(run(full, { action: 'buy', item: 'streakShield' })).toMatch(/Stack is full/)
  })
})
