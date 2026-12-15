// Passive progression: no build to manage. Level perks unlock with level, artifacts drop from
// sealed chests (the Nth seal gives the Nth artifact). Both are derived from the XP ledger,
// so nothing is stored. The one choice is buying Streak Shields with coins.
import type { Rules } from './rules.ts'

export interface Perk {
  icon: string
  name: string
  desc: string
  apply: (r: Rules) => void
}

/** Unlocked at `level`. */
export const LEVEL_PERKS: (Perk & { level: number })[] = [
  { level: 3, icon: '🎒', name: 'Bigger pack', desc: '+2 daily capacity', apply: (r) => void (r.capacity += 2) },
  { level: 5, icon: '⛓️', name: 'Iron oath', desc: '+0.5 commit multiplier', apply: (r) => void (r.commitMultiplier += 0.5) },
  { level: 7, icon: '🔥', name: 'Bonfire', desc: '+0.5 streak cap', apply: (r) => void (r.streakMultiplierCap += 0.5) },
  { level: 10, icon: '🎒', name: 'Packhorse', desc: '+2 daily capacity', apply: (r) => void (r.capacity += 2) },
  { level: 13, icon: '🏆', name: 'Golden seal', desc: '+20 seal XP', apply: (r) => void (r.sealBonus += 20) },
  { level: 16, icon: '⛓️', name: 'Unbreakable oath', desc: '+0.5 commit multiplier', apply: (r) => void (r.commitMultiplier += 0.5) },
]

/** Dropped by the chest of the `seal`-th sealed commitment. */
export const ARTIFACTS: (Perk & { seal: number })[] = [
  { seal: 1, icon: '🪶', name: 'Lucky quill', desc: '+10% coins', apply: (r) => void (r.coinMultiplier += 0.1) },
  { seal: 3, icon: '🕯️', name: 'Ember', desc: 'A broken streak keeps half', apply: (r) => void (r.streakKeep = Math.max(r.streakKeep, 0.5)) },
  { seal: 5, icon: '🧭', name: 'Compass', desc: '+10 quest bonus XP', apply: (r) => void (r.questBonus += 10) },
  { seal: 8, icon: '🍀', name: 'Clover', desc: '+20% coins', apply: (r) => void (r.coinMultiplier += 0.2) },
  { seal: 12, icon: '🏺', name: 'Amphora', desc: '+1 h to commit today', apply: (r) => void (r.commitCutoffHour += 1) },
  { seal: 18, icon: '👑', name: 'Crown', desc: '+0.25 commit multiplier', apply: (r) => void (r.commitMultiplier += 0.25) },
  { seal: 25, icon: '🥚', name: 'Dragon egg', desc: '+10% XP', apply: (r) => void (r.xpMultiplier += 0.1) },
]

export const perksAt = (level: number) => LEVEL_PERKS.filter((p) => p.level <= level)
export const artifactsAt = (seals: number) => ARTIFACTS.filter((a) => a.seal <= seals)
/** The artifact the `seals`-th seal just unlocked, if any. */
export const artifactFor = (seals: number) => ARTIFACTS.find((a) => a.seal === seals)
