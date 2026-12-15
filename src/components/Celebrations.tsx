import confetti from 'canvas-confetti'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { LEVEL_PERKS } from '@/game/progression'
import { current, dismiss, subscribe, type Celebration } from '@/lib/fx'
import { sfx } from '@/lib/sfx'
import { cn } from '@/lib/utils'

/** How long each overlay stays if not tapped away. */
const AUTO_MS: Record<Celebration['kind'], number> = { commit: 3500, seal: 7000, level: 4500 }

/** Treasure chest. `open` lifts the lid, drops the padlock and lets the light out. */
function Chest({ open, slam }: { open: boolean; slam?: boolean }) {
  return (
    <svg viewBox="0 0 120 100" className={cn('chest w-44 overflow-visible drop-shadow-xl', open && 'open')}>
      <defs>
        <linearGradient id="wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b8733a" />
          <stop offset="1" stopColor="#7a4321" />
        </linearGradient>
        <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe27a" />
          <stop offset="1" stopColor="#d99a1e" />
        </linearGradient>
        <radialGradient id="shine">
          <stop offset="0" stopColor="#fff6c2" />
          <stop offset="1" stopColor="#ffd34d" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* light from inside */}
      <ellipse className="chest-light" cx="60" cy="40" rx="55" ry="40" fill="url(#shine)" />
      <rect x="14" y="40" width="92" height="12" rx="3" fill="#2b1608" />
      {/* body */}
      <rect x="10" y="46" width="100" height="50" rx="6" fill="url(#wood)" stroke="#4a2810" strokeWidth="2" />
      <rect x="22" y="46" width="9" height="50" fill="url(#gold)" />
      <rect x="89" y="46" width="9" height="50" fill="url(#gold)" />
      <rect x="10" y="86" width="100" height="6" fill="#4a2810" opacity=".35" />
      {/* lid */}
      <g className="chest-lid">
        <path d="M10 48 V36 Q10 14 60 14 Q110 14 110 36 V48 Z" fill="url(#wood)" stroke="#4a2810" strokeWidth="2" />
        <path d="M22 48 V30 Q24 18 31 16.5 V48 Z M89 16.5 Q96 18 98 30 V48 H89 Z" fill="url(#gold)" />
        <rect x="10" y="44" width="100" height="5" fill="url(#gold)" />
      </g>
      {/* padlock */}
      <g className={cn('padlock', slam && 'lock-slam')}>
        <path d="M53 52 V45 a7 7 0 0 1 14 0 V52" fill="none" stroke="#9a9a9a" strokeWidth="3.5" />
        <rect x="49" y="51" width="22" height="18" rx="3" fill="url(#gold)" stroke="#8a5a10" strokeWidth="1.5" />
        <circle cx="60" cy="58" r="2.6" fill="#3a2208" />
        <rect x="59" y="59" width="2" height="5" fill="#3a2208" />
      </g>
    </svg>
  )
}

function useCountUp(to: number, delay: number, ms = 1200) {
  const [v, setV] = useState(0)
  useEffect(() => {
    let raf = 0
    const t0 = performance.now() + delay
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / ms))
      setV(Math.round(to * (1 - (1 - k) ** 3)))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, delay, ms])
  return v
}

const Rays = ({ className }: { className?: string }) => <div className={cn('rays pointer-events-none absolute left-1/2 top-1/2 size-[140vmax]', className)} />

function CommitView({ c }: { c: Extract<Celebration, { kind: 'commit' }> }) {
  useEffect(() => {
    const id = setTimeout(sfx.lock, 380)
    return () => clearTimeout(id)
  }, [])
  return (
    <>
      <div className="chest-drop">
        <Chest open={false} slam />
      </div>
      <p className="rise mt-4 text-2xl font-extrabold" style={{ animationDelay: '500ms' }}>
        Locked 🔒
      </p>
      <p className="rise text-amber-200" style={{ animationDelay: '650ms' }}>
        Up to <b className="text-amber-300">{c.maxXp} XP</b> inside
      </p>
      <p className="rise text-sm text-white/70" style={{ animationDelay: '800ms' }}>
        Finish all {c.keys.length} {c.tomorrow ? 'tomorrow' : 'today'} to open it
      </p>
    </>
  )
}

function SealView({ c }: { c: Extract<Celebration, { kind: 'seal' }> }) {
  const total = c.loot.reduce((s, l) => s + l.amount, 0)
  const [open, setOpen] = useState(false)
  const shown = useCountUp(total, 900, 1400)
  const coinsShown = useCountUp(c.coins, 1100, 1400)
  useEffect(() => {
    const a = setTimeout(() => {
      setOpen(true)
      sfx.chest()
      confetti({ particleCount: 160, spread: 100, startVelocity: 45, origin: { y: 0.5 }, colors: ['#ffd34d', '#ffb02e', '#fff3b0', '#f97316'], disableForReducedMotion: true, zIndex: 70 })
    }, 650)
    return () => clearTimeout(a)
  }, [])
  return (
    <>
      {open && <Rays />}
      <div className={cn('relative', !open && 'chest-shake')}>
        <Chest open={open} />
        {open &&
          Array.from({ length: 14 }, (_, i) => {
            const a = -Math.PI / 2 + ((i / 13) - 0.5) * 2.4
            const r = 90 + (i % 3) * 30
            return (
              <span key={i} className="coin" style={{ '--dx': `${Math.cos(a) * r}px`, '--dy': `${Math.sin(a) * r}px`, animationDelay: `${(i % 4) * 40}ms` } as React.CSSProperties}>
                🪙
              </span>
            )
          })}
      </div>
      <p className="relative mt-4 text-4xl font-black text-amber-300 tabular-nums drop-shadow">+{shown} XP</p>
      {c.coins > 0 && <p className="rise relative text-xl font-bold text-yellow-200 tabular-nums" style={{ animationDelay: '900ms' }}>+{coinsShown} 🪙</p>}
      <p className="rise relative text-sm text-white/80" style={{ animationDelay: '1000ms' }}>
        Day sealed · 🔥 {c.streak}
      </p>
      {c.artifact && (
        <p className="rise relative mt-2 rounded-lg bg-violet-500/30 px-3 py-1 text-sm" style={{ animationDelay: '1200ms' }}>
          <span className="text-lg">{c.artifact.icon}</span> New artifact: <b>{c.artifact.name}</b> · {c.artifact.desc}
        </p>
      )}
      <ul className="relative mt-3 w-full max-w-xs space-y-1 text-sm">
        {c.loot.map((l, i) => (
          <li key={i} className="rise flex justify-between gap-3 rounded-md bg-white/10 px-2 py-1" style={{ animationDelay: `${1000 + i * 120}ms` }}>
            <span className="truncate">{l.label}</span>
            <span className="shrink-0 font-semibold text-amber-300 tabular-nums">+{l.amount}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

function LevelView({ c }: { c: Extract<Celebration, { kind: 'level' }> }) {
  const perk = LEVEL_PERKS.find((p) => p.level === c.level)
  useEffect(() => {
    sfx.level()
    const opts = { particleCount: 40, spread: 70, startVelocity: 45, shapes: ['star' as const], colors: ['#ffd34d', '#a78bfa', '#38bdf8'], disableForReducedMotion: true, zIndex: 70 }
    const ids = [0, 250].map((ms) =>
      setTimeout(() => {
        confetti({ ...opts, angle: 60, origin: { x: 0, y: 0.75 } })
        confetti({ ...opts, angle: 120, origin: { x: 1, y: 0.75 } })
      }, ms),
    )
    return () => ids.forEach(clearTimeout)
  }, [])
  return (
    <>
      <Rays className="rays-violet" />
      <p className="pop-in relative text-sm font-bold tracking-[0.4em] text-violet-200 uppercase">Level up</p>
      <div className="pop-in level-badge relative my-3 grid size-36 place-items-center rounded-full text-7xl font-black" style={{ animationDelay: '120ms' }}>
        {c.level}
      </div>
      <p className="rise relative text-white/80" style={{ animationDelay: '500ms' }}>
        You reached level {c.level}!
      </p>
      {perk && (
        <p className="rise relative mt-2 rounded-lg bg-violet-500/30 px-3 py-1 text-sm" style={{ animationDelay: '800ms' }}>
          <span className="text-lg">{perk.icon}</span> <b>{perk.name}</b> · {perk.desc}
        </p>
      )}
    </>
  )
}

/** Full-screen celebration overlay. Any tap dismisses it; it also goes away by itself. */
export function Celebrations() {
  const c = useSyncExternalStore(subscribe, current)
  useEffect(() => {
    if (!c) return
    const id = setTimeout(dismiss, AUTO_MS[c.kind])
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && dismiss()
    addEventListener('keydown', onKey)
    return () => {
      clearTimeout(id)
      removeEventListener('keydown', onKey)
    }
  }, [c])
  if (!c) return null
  return (
    <div
      key={c.id}
      role="dialog"
      aria-live="polite"
      className="celebration fade-in fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-black/75 px-6 text-center text-white backdrop-blur-sm select-none"
      onClick={dismiss}
    >
      {c.kind === 'commit' && <CommitView c={c} />}
      {c.kind === 'seal' && <SealView c={c} />}
      {c.kind === 'level' && <LevelView c={c} />}
      <p className="absolute bottom-[calc(env(safe-area-inset-bottom)+1.5rem)] text-xs text-white/50">Tap to continue</p>
    </div>
  )
}
