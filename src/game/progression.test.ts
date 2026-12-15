import { describe, expect, it } from 'vitest'
import { applyEffects, buyShield, chestCoins, completeTask, playerRules, resolveReview, roll, taskCoins, uncompleteTask } from './logic.ts'
import { artifactFor } from './progression.ts'
import { BASE_RULES as r } from './rules.ts'
import type { Day, GameState, Task } from './types.ts'

const T = '2026-12-03'
const now = new Date('2026-12-03T15:00:00Z')
const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, parent_id: null, title: id, size: 'S', position: 0, done_at: null, done_day: null, notes: null, project: null, tags: [], priority: 4, ...extra })
const state = (extra: Partial<GameState> = {}): GameState => ({ tasks: [], days: [], xp: 0, coins: 0, streak: 0, seals: 0, shields: 0, ...extra })

describe('coins', () => {
  it('roll is deterministic and in [0, 1)', () => {
    expect(roll('a:1')).toBe(roll('a:1'))
    for (const s of ['x', 'y', 'chest:2026-12-03']) {
      expect(roll(s)).toBeGreaterThanOrEqual(0)
      expect(roll(s)).toBeLessThan(1)
    }
  })

  it('task coins grow with size and priority, within the random range', () => {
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
    expect(chestCoins([task('a', { size: 'L', priority: 1 }), task('b', { size: 'L' })], T, r)).toBeGreaterThan(chestCoins([task('a')], T, r))
  })

  it('completing earns coins; sealing opens the chest and counts a seal; un-completing takes coins back', () => {
    const days: Day[] = [{ day: T, status: 'committed', task_ids: ['a'], committed_ids: ['a'] }]
    const s0 = state({ tasks: [task('a', { size: 'M', priority: 1 })], days })
    const fx = completeTask(s0, 'a', T, now, r)
    const seal = fx.xp.find((e) => e.reason === 'seal')!
    expect(seal.coins).toBe(chestCoins(s0.tasks, T, r))
    const s1 = applyEffects(s0, fx)
    expect(s1.coins).toBe(fx.xp[0].coins! + seal.coins!)
    expect(s1.seals).toBe(1)
    const back = uncompleteTask(s1, 'a', { a: { xp: fx.xp[0].amount, coins: fx.xp[0].coins! } }, r)
    expect(applyEffects(s1, back).coins).toBe(seal.coins)
  })
})

describe('passive progression', () => {
  it('level perks and artifacts change the rules; base stays untouched', () => {
    expect(playerRules({ xp: 0, seals: 0 })).toEqual(r)
    const lv3 = playerRules({ xp: 300, seals: 0 }) // level 3
    expect(lv3.capacity).toBe(r.capacity + 2)
    expect(playerRules({ xp: 0, seals: 1 }).coinMultiplier).toBeCloseTo(1.1)
    expect(r.capacity).toBe(10)
  })

  it('the Nth seal drops its artifact', () => {
    expect(artifactFor(1)?.name).toBeTruthy()
    expect(artifactFor(2)).toBeUndefined()
  })
})

describe('streak shield', () => {
  const day: Day = { day: '2026-12-02', status: 'committed', task_ids: ['a'], committed_ids: ['a'] }
  const broken = (extra: Partial<GameState>, rules = r) => resolveReview(state({ tasks: [task('a')], days: [day], streak: 4, ...extra }), day, [], now, rules)

  it('a shield is used up instead of breaking the streak', () => {
    const fx = broken({ shields: 1 })
    expect(fx.streak).toBeUndefined()
    expect(fx.day?.status).toBe('broken')
    expect(applyEffects(state({ shields: 1 }), fx).shields).toBe(0)
  })
  it('without a shield the streak resets, or keeps half with the Ember', () => {
    expect(broken({}).streak).toBe(0)
    expect(broken({}, { ...r, streakKeep: 0.5 }).streak).toBe(2)
  })
  it('buying: coins and a cap', () => {
    expect(buyShield(state({ coins: 10 }), T, r)).toMatch(/more coins/)
    expect(buyShield(state({ coins: 999, shields: r.shield.max }), T, r)).toMatch(/hold/)
    const s = applyEffects(state({ coins: 200 }), buyShield(state({ coins: 200 }), T, r) as never)
    expect([s.coins, s.shields]).toEqual([200 - r.shield.price, 1])
  })
})
