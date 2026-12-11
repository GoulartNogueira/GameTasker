// Progression: skill points (1 per level), stats, skill tree, coins shop and gear.
// Pure: catalog + validation. Effects are persisted by the server (`game` function).
// Experimental: everything is reversible (unlearn, respec, sell at full refund) to test balance.
import type { Rules } from './rules.ts'
import type { Effects, GameState } from './types.ts'

export type StatKey = 'focus' | 'luck' | 'grit' | 'drive'
export type Slot = 'head' | 'body' | 'weapon' | 'trinket'

export interface Build {
  /** Skill key -> rank. */
  skills: Record<string, number>
  /** Points put in each stat (gear adds on top). */
  stats: Partial<Record<StatKey, number>>
  /** Item id -> count owned. */
  owned: Record<string, number>
  equipped: Partial<Record<Slot, string>>
}

export const EMPTY_BUILD: Build = { skills: {}, stats: {}, owned: {}, equipped: {} }

/** Older profiles may miss fields. */
export const normalizeBuild = (b?: Partial<Build> | null): Build => ({ ...EMPTY_BUILD, ...b })

// ---------- Stats ----------

export const STATS: Record<StatKey, { name: string; icon: string; desc: string; max: number; apply: (r: Rules, n: number) => void }> = {
  focus: { name: 'Focus', icon: '🧠', desc: '+3% XP', max: 10, apply: (r, n) => void (r.xpMultiplier += 0.03 * n) },
  luck: { name: 'Luck', icon: '🍀', desc: '+8% coins', max: 10, apply: (r, n) => void (r.coinMultiplier += 0.08 * n) },
  grit: { name: 'Grit', icon: '🛡️', desc: '+1 daily capacity', max: 10, apply: (r, n) => void (r.capacity += n) },
  drive: { name: 'Drive', icon: '⚡', desc: '+0.1 commit multiplier', max: 10, apply: (r, n) => void (r.commitMultiplier += 0.1 * n) },
}
export const STAT_KEYS = Object.keys(STATS) as StatKey[]

// ---------- Skill tree ----------

export interface Skill {
  key: string
  branch: string
  name: string
  icon: string
  /** Per rank. */
  desc: string
  max: number
  /** Needs at least one rank in this skill. */
  requires?: string
  apply: (r: Rules, rank: number) => void
}

export const BRANCHES = [
  { key: 'oath', name: 'Oath', icon: '⛓️', desc: 'Commitment' },
  { key: 'flame', name: 'Flame', icon: '🔥', desc: 'Streak' },
  { key: 'explorer', name: 'Explorer', icon: '🗺️', desc: 'Quests & sizes' },
  { key: 'fortune', name: 'Fortune', icon: '💰', desc: 'Coins' },
] as const

export const SKILLS: Skill[] = [
  { key: 'ironOath', branch: 'oath', name: 'Iron Oath', icon: '⛓️', desc: '+0.25 commit multiplier', max: 4, apply: (r, n) => void (r.commitMultiplier += 0.25 * n) },
  { key: 'goldenSeal', branch: 'oath', name: 'Golden Seal', icon: '🏆', desc: '+10 seal XP', max: 3, requires: 'ironOath', apply: (r, n) => void (r.sealBonus += 10 * n) },
  { key: 'broadShoulders', branch: 'oath', name: 'Broad Shoulders', icon: '🎒', desc: '+2 daily capacity', max: 3, requires: 'ironOath', apply: (r, n) => void (r.capacity += 2 * n) },
  { key: 'nightOwl', branch: 'oath', name: 'Night Owl', icon: '🦉', desc: '+1 h to commit today', max: 3, requires: 'broadShoulders', apply: (r, n) => void (r.commitCutoffHour = Math.min(23, r.commitCutoffHour + n)) },

  { key: 'kindling', branch: 'flame', name: 'Kindling', icon: '🪵', desc: '+0.02 streak step', max: 3, apply: (r, n) => void (r.streakStep += 0.02 * n) },
  { key: 'bonfire', branch: 'flame', name: 'Bonfire', icon: '🔥', desc: '+0.25 streak cap', max: 4, requires: 'kindling', apply: (r, n) => void (r.streakMultiplierCap += 0.25 * n) },
  { key: 'phoenix', branch: 'flame', name: 'Phoenix', icon: '🐦‍🔥', desc: '+5% XP', max: 2, requires: 'bonfire', apply: (r, n) => void (r.xpMultiplier += 0.05 * n) },

  { key: 'cartographer', branch: 'explorer', name: 'Cartographer', icon: '🧭', desc: '+10 quest bonus XP', max: 3, apply: (r, n) => void (r.questBonus += 10 * n) },
  { key: 'smallWins', branch: 'explorer', name: 'Small Wins', icon: '🐜', desc: '+4 XP on S tasks', max: 3, requires: 'cartographer', apply: (r, n) => void (r.sizes.S.xp += 4 * n) },
  { key: 'bigGame', branch: 'explorer', name: 'Big Game', icon: '🐗', desc: '+20 XP on L tasks', max: 3, requires: 'cartographer', apply: (r, n) => void (r.sizes.L.xp += 20 * n) },

  { key: 'deepPockets', branch: 'fortune', name: 'Deep Pockets', icon: '👝', desc: '+15% coins', max: 3, apply: (r, n) => void (r.coinMultiplier += 0.15 * n) },
  { key: 'chestMaster', branch: 'fortune', name: 'Chest Master', icon: '🗝️', desc: '+50% chest coins', max: 2, requires: 'deepPockets', apply: (r, n) => void (r.chestMultiplier += 0.5 * n) },
  { key: 'haggler', branch: 'fortune', name: 'Haggler', icon: '🤝', desc: '−10% shop prices', max: 2, requires: 'deepPockets', apply: (r, n) => void (r.priceMultiplier -= 0.1 * n) },
]
export const skillByKey = new Map(SKILLS.map((s) => [s.key, s]))

// ---------- Items ----------

export interface Item {
  id: string
  name: string
  icon: string
  price: number
  /** Gear goes in a slot and adds stats while equipped; consumables stack and are used up. */
  slot?: Slot
  stats?: Partial<Record<StatKey, number>>
  desc?: string
  /** Max stack (consumables). */
  stack?: number
}

export const SLOTS: Record<Slot, { name: string; icon: string }> = {
  head: { name: 'Head', icon: '🪖' },
  body: { name: 'Body', icon: '👕' },
  weapon: { name: 'Weapon', icon: '🗡️' },
  trinket: { name: 'Trinket', icon: '💍' },
}

export const ITEMS: Item[] = [
  { id: 'thinkingCap', name: 'Thinking Cap', icon: '🧢', price: 60, slot: 'head', stats: { focus: 1 } },
  { id: 'ironHelm', name: 'Iron Helm', icon: '⛑️', price: 180, slot: 'head', stats: { grit: 2 } },
  { id: 'crownOfPlans', name: 'Crown of Plans', icon: '👑', price: 500, slot: 'head', stats: { focus: 2, drive: 2 } },
  { id: 'linenTunic', name: 'Linen Tunic', icon: '👕', price: 50, slot: 'body', stats: { grit: 1 } },
  { id: 'monkRobe', name: 'Monk Robe', icon: '🥋', price: 220, slot: 'body', stats: { focus: 2, grit: 1 } },
  { id: 'dragonMail', name: 'Dragon Mail', icon: '🦺', price: 600, slot: 'body', stats: { grit: 3, drive: 1 } },
  { id: 'trustyPencil', name: 'Trusty Pencil', icon: '✏️', price: 40, slot: 'weapon', stats: { drive: 1 } },
  { id: 'deadlineDagger', name: 'Deadline Dagger', icon: '🗡️', price: 250, slot: 'weapon', stats: { drive: 2, luck: 1 } },
  { id: 'wandOfFocus', name: 'Wand of Focus', icon: '🪄', price: 550, slot: 'weapon', stats: { focus: 3 } },
  { id: 'luckyClover', name: 'Lucky Clover', icon: '🍀', price: 80, slot: 'trinket', stats: { luck: 2 } },
  { id: 'compass', name: 'Brass Compass', icon: '🧭', price: 200, slot: 'trinket', stats: { focus: 1, luck: 1 } },
  { id: 'dragonEgg', name: 'Dragon Egg', icon: '🥚', price: 800, slot: 'trinket', stats: { focus: 1, luck: 1, grit: 1, drive: 1 } },
  { id: 'streakShield', name: 'Streak Shield', icon: '🔰', price: 150, stack: 3, desc: 'Used up when a commitment breaks: the streak stays.' },
]
export const itemById = new Map(ITEMS.map((i) => [i.id, i]))

// ---------- Derived ----------

/** Stat totals: points + equipped gear. */
export function statTotals(b: Build): Record<StatKey, number> {
  const out = Object.fromEntries(STAT_KEYS.map((k) => [k, b.stats[k] ?? 0])) as Record<StatKey, number>
  for (const id of Object.values(b.equipped)) for (const [k, v] of Object.entries(itemById.get(id!)?.stats ?? {})) out[k as StatKey] += v
  return out
}

/** Folds a build into (a copy of) the rules. */
export function applyBuild(r: Rules, b: Build): Rules {
  b = normalizeBuild(b)
  for (const [k, rank] of Object.entries(b.skills)) skillByKey.get(k)?.apply(r, rank)
  for (const [k, n] of Object.entries(statTotals(b))) STATS[k as StatKey].apply(r, n)
  r.priceMultiplier = Math.max(0.5, r.priceMultiplier)
  return r
}

export const pointsSpent = (b: Build) => Object.values(b.skills).reduce((s, n) => s + n, 0) + Object.values(b.stats).reduce((s, n) => s + (n ?? 0), 0)
export const pointsEarned = (level: number, r: Rules) => level - 1 + r.bonusPoints
export const price = (item: Item, r: Rules) => Math.round(item.price * r.priceMultiplier)
export const sellPrice = (item: Item, r: Rules) => Math.floor(price(item, r) * r.sellRefund)

// ---------- Actions ----------

export type BuildAction =
  | { action: 'learn'; key: string }
  | { action: 'unlearn'; key: string }
  | { action: 'stat'; key: StatKey; delta: 1 | -1 }
  | { action: 'respec' }
  | { action: 'buy'; item: string }
  | { action: 'sell'; item: string }
  | { action: 'equip'; item: string }
  | { action: 'unequip'; slot: Slot }

/**
 * Validates and applies a build action. `level` = current level; `r` = the rules of the current build
 * (prices). Returns the effects (new build, coin ledger rows) or an error message.
 */
export function buildAction(s: GameState, a: BuildAction, level: number, r: Rules, today: string): Effects | string {
  const b = normalizeBuild(s.build)
  const next: Build = { skills: { ...b.skills }, stats: { ...b.stats }, owned: { ...b.owned }, equipped: { ...b.equipped } }
  const free = pointsEarned(level, r) - pointsSpent(b)
  const fx = (coins = 0, reason: 'buy' | 'sell' = 'buy'): Effects => ({
    taskPatches: [],
    xp: coins ? [{ day: today, amount: 0, coins, reason, task_id: null }] : [],
    build: next,
  })

  switch (a.action) {
    case 'learn': {
      const sk = skillByKey.get(a.key)
      if (!sk) return 'Unknown skill.'
      const rank = b.skills[a.key] ?? 0
      if (rank >= sk.max) return 'Already maxed.'
      if (sk.requires && !b.skills[sk.requires]) return `Needs ${skillByKey.get(sk.requires)!.name} first.`
      if (free < 1) return 'No skill points left. Level up!'
      next.skills[a.key] = rank + 1
      return fx()
    }
    case 'unlearn': {
      const rank = b.skills[a.key] ?? 0
      if (!rank) return 'Not learned.'
      if (rank === 1) {
        const child = SKILLS.find((x) => x.requires === a.key && b.skills[x.key])
        if (child) return `${child.name} depends on it.`
        delete next.skills[a.key]
      } else next.skills[a.key] = rank - 1
      return fx()
    }
    case 'stat': {
      const st = STATS[a.key]
      if (!st) return 'Unknown stat.'
      const n = (b.stats[a.key] ?? 0) + a.delta
      if (n < 0) return 'Nothing to take back.'
      if (n > st.max) return 'Stat maxed.'
      if (a.delta > 0 && free < 1) return 'No skill points left. Level up!'
      next.stats[a.key] = n
      return fx()
    }
    case 'respec':
      next.skills = {}
      next.stats = {}
      return fx()
    case 'buy': {
      const it = itemById.get(a.item)
      if (!it) return 'Unknown item.'
      const have = b.owned[a.item] ?? 0
      if (have >= (it.stack ?? 1)) return it.stack ? 'Stack is full.' : 'Already owned.'
      const cost = price(it, r)
      if (s.coins < cost) return `Needs ${cost - s.coins} more coins.`
      next.owned[a.item] = have + 1
      return fx(-cost, 'buy')
    }
    case 'sell': {
      const it = itemById.get(a.item)
      const have = b.owned[a.item] ?? 0
      if (!it || !have) return 'Not owned.'
      if (have === 1) delete next.owned[a.item]
      else next.owned[a.item] = have - 1
      if (it.slot && next.equipped[it.slot] === it.id && !next.owned[a.item]) delete next.equipped[it.slot]
      return fx(sellPrice(it, r), 'sell')
    }
    case 'equip': {
      const it = itemById.get(a.item)
      if (!it?.slot) return 'Not wearable.'
      if (!b.owned[a.item]) return 'Not owned.'
      next.equipped[it.slot] = it.id
      return fx()
    }
    case 'unequip':
      delete next.equipped[a.slot]
      return fx()
  }
}

export const BUILD_ACTIONS: BuildAction['action'][] = ['learn', 'unlearn', 'stat', 'respec', 'buy', 'sell', 'equip', 'unequip']
