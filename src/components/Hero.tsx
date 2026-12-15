import { Button } from '@/components/ui/button'
import { levelInfo } from '@/game/logic'
import { ARTIFACTS, LEVEL_PERKS, type Perk } from '@/game/progression'
import { BASE_RULES } from '@/game/rules'
import type { GameState } from '@/game/types'
import type { Game } from '@/hooks/useGame'
import { cn } from '@/lib/utils'

/** Passive progression at a glance. The one choice here: buying Streak Shields. */
export function Hero({ game, state }: { game: Game; state: GameState }) {
  const { rules, actions } = game
  const level = levelInfo(state.xp, BASE_RULES).level
  const shield = rules.shield
  return (
    <main className="mx-auto max-w-md space-y-5 p-4 pb-32">
      <section className="flex items-center gap-3 rounded-xl border bg-gradient-to-br from-sky-500/10 to-violet-500/10 p-3">
        <span className="text-3xl">🔰</span>
        <span className="min-w-0 flex-1 text-sm">
          <b>Streak Shields: {state.shields}</b>/{shield.max}
          <span className="block text-xs text-muted-foreground">Used up automatically when a commitment breaks: the streak stays.</span>
        </span>
        <Button size="sm" disabled={state.shields >= shield.max || state.coins < shield.price} onClick={actions.buyShield}>
          🪙 {shield.price}
        </Button>
      </section>

      <Track title="Level perks" hint={`Level ${level}`} items={LEVEL_PERKS.map((p) => ({ ...p, owned: p.level <= level, at: `Lv ${p.level}` }))} />
      <Track
        title="Artifacts"
        hint={`${state.seals} chest${state.seals === 1 ? '' : 's'} opened`}
        items={ARTIFACTS.map((a) => ({ ...a, owned: a.seal <= state.seals, at: `Chest ${a.seal}` }))}
      />
      <p className="text-center text-xs text-muted-foreground">
        Perks come with levels; artifacts drop from sealed commitments. All of them stack.
      </p>
    </main>
  )
}

function Track({ title, hint, items }: { title: string; hint: string; items: (Perk & { owned: boolean; at: string })[] }) {
  return (
    <section>
      <h2 className="mb-1 flex items-baseline justify-between text-sm font-semibold">
        {title} <span className="text-xs font-normal text-muted-foreground">{hint}</span>
      </h2>
      <ul className="space-y-1">
        {items.map((p) => (
          <li key={p.name} className={cn('flex items-center gap-2 rounded-lg border px-2 py-1.5', p.owned ? 'border-amber-300 bg-amber-50 dark:bg-amber-950/30' : 'opacity-50')}>
            <span className={cn('text-xl', !p.owned && 'grayscale')}>{p.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{p.name}</span>
              <span className="block text-xs text-muted-foreground">{p.desc}</span>
            </span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{p.owned ? '✓' : p.at}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
