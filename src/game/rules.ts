// All game numbers live here. Always read them through getRules() so that
// upgrades/classes (post-MVP) can override them without touching game logic.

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
}

export function getRules(): Rules {
  return BASE_RULES
}
