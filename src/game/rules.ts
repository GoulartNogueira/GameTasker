// All game numbers live here. Always read them through getRules(progress) so that
// level perks and artifacts change them without touching game logic.
import { artifactsAt, perksAt } from './progression.ts'

export type Size = 'S' | 'M' | 'L'

export interface Rules {
  timeZone: string
  sizes: Record<Size, { label: string; points: number; xp: number }>
  questBonus: number
  capacity: number
  /** Local hour (0-23) before which today's commitment can be made. Tomorrow's can be made any time today. */
  commitCutoffHour: number
  commitMultiplier: number
  sealBonus: number
  streakStep: number
  streakMultiplierCap: number
  /** Level n -> n+1 costs levelBase * n XP. */
  levelBase: number
  /** Every XP gain × this. */
  xpMultiplier: number
  /** Coins: base per size × priority factor × random 0.5-1.5 × coinMultiplier (at least 1). */
  coins: { size: Record<Size, number>; priority: Record<1 | 2 | 3 | 4, number>; quest: number; chestBase: number }
  coinMultiplier: number
  /** Share of the streak kept when a commitment breaks (rounded down). */
  streakKeep: number
  /** A Streak Shield is used up instead of breaking the streak. */
  shield: { price: number; max: number }
}

export const BASE_RULES: Rules = {
  timeZone: 'America/Sao_Paulo',
  sizes: {
    S: { label: '≤15 min', points: 1, xp: 10 },
    M: { label: '≤1 h', points: 3, xp: 30 },
    L: { label: '>1 h', points: 8, xp: 80 },
  },
  questBonus: 20,
  capacity: 10,
  commitCutoffHour: 12,
  commitMultiplier: 2,
  sealBonus: 20,
  streakStep: 0.1,
  streakMultiplierCap: 2,
  levelBase: 100,
  xpMultiplier: 1,
  coins: { size: { S: 2, M: 5, L: 12 }, priority: { 1: 2, 2: 1.5, 3: 1.25, 4: 1 }, quest: 5, chestBase: 10 },
  coinMultiplier: 1,
  streakKeep: 0,
  shield: { price: 150, max: 3 },
}

/** Base rules with the perks of `level` and the artifacts of `seals` sealed chests. */
export function getRules(progress?: { level: number; seals: number }): Rules {
  if (!progress) return BASE_RULES
  const r = structuredClone(BASE_RULES)
  for (const p of [...perksAt(progress.level), ...artifactsAt(progress.seals)]) p.apply(r)
  return r
}
