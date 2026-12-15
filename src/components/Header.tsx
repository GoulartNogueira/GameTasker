import { Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Progress } from '@/components/ui/progress'
import { levelInfo, streakMultiplier } from '@/game/logic'
import type { Rules } from '@/game/rules'
import { FLY_MS, reducedMotion, XP_LANDED } from '@/lib/fx'
import { isMuted, setMuted } from '@/lib/sfx'
import { cn } from '@/lib/utils'

/** Follows `xp` after the flying chip lands, counting up/down. */
function useShownXp(xp: number) {
  const [shown, setShown] = useState(xp)
  const from = useRef(xp)
  useEffect(() => {
    const still = reducedMotion()
    const start = from.current
    let raf = 0
    const t0 = performance.now() + (xp > start && !still ? FLY_MS : 0)
    const tick = (now: number) => {
      const k = still ? 1 : Math.min(1, Math.max(0, (now - t0) / 600))
      const v = Math.round(start + (xp - start) * (1 - (1 - k) ** 3))
      from.current = v
      setShown(v)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [xp])
  return shown
}

export function Header({ xp, streak, coins, rules, onHero, nav }: { xp: number; streak: number; coins: number; rules: Rules; onHero: () => void; nav?: React.ReactNode }) {
  const shown = useShownXp(xp)
  const { level, into, needed } = levelInfo(shown, rules)
  const mult = streakMultiplier(streak, rules)
  const [pulse, setPulse] = useState(0)
  const [muted, setM] = useState(isMuted)
  useEffect(() => {
    const on = () => setPulse((p) => p + 1)
    addEventListener(XP_LANDED, on)
    return () => removeEventListener(XP_LANDED, on)
  }, [])
  return (
    <header className="sticky top-0 z-10 border-b bg-background/95 px-4 py-2 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center gap-4">
        {nav && <nav className="hidden shrink-0 items-center gap-1 md:flex">{nav}</nav>}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between text-sm font-semibold">
            <span className="flex items-center gap-2">
              <button className="rounded-md bg-gradient-to-br from-amber-400 to-orange-500 px-1.5 text-white shadow-sm" onClick={onHero} title="Hero: skills, stats, shop">
                Lv {level}
              </button>
              <button className="text-xs tabular-nums" onClick={onHero} title="Coins: spend them in the Hero shop">
                🪙 {coins}
              </button>
              <button
                className="text-muted-foreground"
                aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
                onClick={() => {
                  setMuted(!muted)
                  setM(!muted)
                }}
              >
                {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
              </button>
            </span>
            <span key={pulse} className={cn('text-xs text-muted-foreground tabular-nums', pulse > 0 && 'xp-pop')}>
              {into}/{needed} XP
            </span>
            <span title={`XP ×${mult.toFixed(1)}`}>
              🔥 {streak}
              {mult > 1 && <span className="ml-1 text-xs text-muted-foreground">×{mult.toFixed(1)}</span>}
            </span>
          </div>
          <div id="xp-target" key={pulse} className={cn('mt-1 rounded-full', pulse > 0 && 'xp-glow')}>
            <Progress
              value={(into / needed) * 100}
              className="h-2 [&_[data-slot=progress-indicator]]:bg-gradient-to-r [&_[data-slot=progress-indicator]]:from-amber-400 [&_[data-slot=progress-indicator]]:to-orange-500 [&_[data-slot=progress-indicator]]:transition-none"
            />
          </div>
        </div>
      </div>
    </header>
  )
}
