// Celebration queue (overlays shown one at a time) and the "+XP flies to the bar" effect.
import type { Priority } from '@/game/capture'
import type { Perk } from '@/game/progression'
import type { Size } from '@/game/rules'

export interface Loot {
  label: string
  amount: number
}
export type Celebration =
  | { kind: 'commit'; keys: { size: Size | null; priority: Priority }[]; maxXp: number; tomorrow: boolean }
  | { kind: 'seal'; loot: Loot[]; streak: number; coins: number; artifact?: Pick<Perk, 'icon' | 'name' | 'desc'> }
  | { kind: 'level'; level: number }

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// ---- queue (useSyncExternalStore) ----
let queue: (Celebration & { id: number })[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
export const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))
export const current = () => queue[0] ?? null
export function celebrate(c: Celebration) {
  queue = [...queue, { ...c, id: nextId++ }]
  emit()
}
export function dismiss() {
  queue = queue.slice(1)
  emit()
}

// ---- +XP fly ----
/** Last tap position: where the "+XP" chip starts. */
const pointer = { x: innerWidth / 2, y: innerHeight / 2 }
addEventListener('pointerdown', (e) => Object.assign(pointer, { x: e.clientX, y: e.clientY }), { capture: true, passive: true })

export const FLY_MS = 750
/** The header bar listens for this to pulse when the chip lands. */
export const XP_LANDED = 'xp-landed'

export function flyXp(amount: number, label = '') {
  const target = document.getElementById('xp-target')?.getBoundingClientRect()
  const el = document.createElement('div')
  el.className = 'xp-chip'
  el.textContent = `+${amount} XP${label ? ' ' + label : ''}`
  el.style.left = `${pointer.x}px`
  el.style.top = `${pointer.y}px`
  document.body.appendChild(el)
  if (!target || reducedMotion()) {
    el.animate([{ opacity: 1 }, { opacity: 0, transform: 'translate(-50%, -150%)' }], { duration: 900, easing: 'ease-out' }).finished.then(() => el.remove())
    return
  }
  const dx = target.left + target.width / 2 - pointer.x
  const dy = target.top + target.height / 2 - pointer.y
  el.animate(
    [
      { transform: 'translate(-50%, -50%) scale(.6)', opacity: 0, easing: 'cubic-bezier(.2,1.4,.5,1)' },
      { transform: 'translate(-50%, -160%) scale(1.25)', opacity: 1, offset: 0.3, easing: 'cubic-bezier(.6,0,.9,.4)' },
      { transform: `translate(calc(${dx}px - 50%), calc(${dy}px - 50%)) scale(.5)`, opacity: 0.9 },
    ],
    { duration: FLY_MS },
  ).finished.then(() => {
    el.remove()
    dispatchEvent(new Event(XP_LANDED))
  })
}
