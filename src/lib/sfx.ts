// Synthesized sound effects (ZzFX: no audio files). Muting is remembered per device.
import { zzfx } from 'zzfx'

const KEY = 'questguide.muted'
let muted = localStorage.getItem(KEY) === '1'
export const isMuted = () => muted
export function setMuted(m: boolean) {
  muted = m
  localStorage.setItem(KEY, m ? '1' : '0')
}

type Params = (number | undefined)[]
/** ZzFX default for a parameter. */
const _ = undefined
const play = (p: Params) => {
  if (muted) return
  try {
    zzfx(...p)
  } catch {
    // Audio blocked (no user gesture yet) — sounds are optional.
  }
}
/** Short tone: frequency, sustain, shape (0 sin, 1 triangle, 2 saw, 3 tan, 4 noise). */
const note = (f: number, len = 0.08, shape = 1, vol = 0.4) => play([vol, 0, f, 0.01, len, 0.12, shape])
const seq = (fs: number[], gap: number, len?: number, shape?: number) => fs.forEach((f, i) => setTimeout(() => note(f, len, shape), i * gap))

// Equal-tempered notes used below.
const C5 = 523, E5 = 659, G5 = 784, C6 = 1047, E6 = 1319, G4 = 392

export const sfx = {
  /** Task done: classic pickup. */
  coin: () => play([0.5, 0, 1675, _, 0.06, 0.24, 1, 1.82, _, _, 837, 0.06]),
  /** Quest (parent) done: two coins. */
  quest: () => seq([E5, G5, C6], 70, 0.05),
  /** Commitment locked: thud + latch click. */
  lock: () => {
    play([0.7, 0, 110, 0.005, 0.04, 0.18, 2, 1, -4, _, _, _, _, 1.5])
    setTimeout(() => play([0.4, 0, 1800, 0, 0.01, 0.04, 4]), 140)
  },
  /** Chest opens: rattle, then a rising arpeggio and sparkles. */
  chest: () => {
    play([0.5, 0, 1200, 0, 0.02, 0.05, 4])
    seq([C5, E5, G5, C6, E6], 90, 0.07)
    for (let i = 0; i < 6; i++) setTimeout(() => play([0.25, 0.1, 2000 + i * 150, _, 0.03, 0.1, 1, 1.8, _, _, 600, 0.03]), 550 + i * 110)
  },
  /** Level up: fanfare. */
  level: () => {
    seq([G4, C5, E5, G5], 110, 0.08, 2)
    setTimeout(() => note(C6, 0.35, 2, 0.45), 480)
  },
}
