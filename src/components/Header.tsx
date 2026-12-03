import { Progress } from '@/components/ui/progress'
import { levelInfo, streakMultiplier } from '@/game/logic'
import type { Rules } from '@/game/rules'

export function Header({ xp, streak, rules }: { xp: number; streak: number; rules: Rules }) {
  const { level, into, needed } = levelInfo(xp, rules)
  const mult = streakMultiplier(streak, rules)
  return (
    <header className="sticky top-0 z-10 border-b bg-background/95 px-4 py-2 backdrop-blur">
      <div className="flex items-center justify-between text-sm font-semibold">
        <span>Lv {level}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {into}/{needed} XP
        </span>
        <span title={`XP ×${mult.toFixed(1)}`}>
          🔥 {streak}
          {mult > 1 && <span className="ml-1 text-xs text-muted-foreground">×{mult.toFixed(1)}</span>}
        </span>
      </div>
      <Progress value={(into / needed) * 100} className="mt-1 h-2" />
    </header>
  )
}
