// All game numbers live here. Always read them through getRules(build) so that
// skills, stats and gear override them without touching game logic.
import { applyBuild, type Build } from './progression.ts'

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
  /** Every XP gain × this (Focus stat). */
  xpMultiplier: number
  /** Coins: base per size × priority factor × random 0.5-1.5 × coinMultiplier (at least 1). */
  coins: { size: Record<Size, number>; priority: Record<1 | 2 | 3 | 4, number>; quest: number; chestBase: number }
  coinMultiplier: number
  /** Seal chest coins = (chestBase + base coins of committed tasks) × random 0.75-1.25 × chestMultiplier × coinMultiplier. */
  chestMultiplier: number
  /** Shop prices × this. */
  priceMultiplier: number
  /** Share of the price given back when selling (experimental: full refund). */
  sellRefund: number
  /** Skill points: one per level above 1, plus this. */
  bonusPoints: number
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
  chestMultiplier: 1,
  priceMultiplier: 1,
  sellRefund: 1,
  bonusPoints: 0,
}

/** Base rules with the player's skills, stats and equipped gear folded in. */
export function getRules(build?: Build | null): Rules {
  return build ? applyBuild(structuredClone(BASE_RULES), build) : BASE_RULES
}
