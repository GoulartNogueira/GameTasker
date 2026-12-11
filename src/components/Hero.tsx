import { Minus, Plus, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { levelInfo } from '@/game/logic'
import {
  BRANCHES,
  ITEMS,
  normalizeBuild,
  pointsEarned,
  pointsSpent,
  price,
  sellPrice,
  SKILLS,
  SLOTS,
  STAT_KEYS,
  STATS,
  statTotals,
  itemById,
  type Item,
  type Skill,
  type Slot,
} from '@/game/progression'
import { BASE_RULES } from '@/game/rules'
import type { GameState } from '@/game/types'
import type { Game } from '@/hooks/useGame'
import { cn } from '@/lib/utils'

type Tab = 'hero' | 'skills' | 'shop'

/** Gamification: stats + gear, skill tree, shop. Experimental: everything can be undone. */
export function Hero({ game, state }: { game: Game; state: GameState }) {
  const [tab, setTab] = useState<Tab>('hero')
  const { rules, actions } = game
  const b = normalizeBuild(state.build)
  const level = levelInfo(state.xp, rules).level
  const free = pointsEarned(level, rules) - pointsSpent(b)
  return (
    <main className="mx-auto max-w-md space-y-4 p-4 pb-32">
      <div className="flex items-center justify-between rounded-xl border bg-gradient-to-br from-violet-500/10 to-amber-500/10 px-3 py-2 text-sm">
        <span>
          <b className={cn(free > 0 && 'text-violet-600 dark:text-violet-300')}>{free}</b> skill point{free === 1 ? '' : 's'}
        </span>
        <span className="font-semibold tabular-nums">🪙 {state.coins}</span>
      </div>
      <div className="flex rounded-lg bg-muted p-0.5 text-sm">
        {(['hero', 'skills', 'shop'] as const).map((t) => (
          <button key={t} className={cn('flex-1 rounded-md py-1 capitalize', tab === t ? 'bg-background font-semibold shadow-sm' : 'text-muted-foreground')} onClick={() => setTab(t)}>
            {t === 'hero' ? 'Hero' : t === 'skills' ? 'Skill tree' : 'Shop'}
          </button>
        ))}
      </div>
      {tab === 'hero' && <HeroTab game={game} state={state} free={free} />}
      {tab === 'skills' && <SkillsTab game={game} state={state} free={free} />}
      {tab === 'shop' && <ShopTab game={game} state={state} />}
      <p className="text-center text-xs text-muted-foreground">
        Experimental: unlearn, respec and sell (full refund) anytime.
        {pointsSpent(b) > 0 && (
          <>
            {' '}
            <button className="inline-flex items-center gap-1 underline" onClick={() => confirm('Refund every skill and stat point?') && actions.build({ action: 'respec' })}>
              <RotateCcw className="size-3" /> Respec all
            </button>
          </>
        )}
      </p>
    </main>
  )
}

function Stepper({ value, max, onMinus, onPlus, canPlus }: { value: string; max?: number; onMinus?: () => void; onPlus?: () => void; canPlus: boolean }) {
  return (
    <span className="flex shrink-0 items-center gap-1">
      <Button size="icon-xs" variant="outline" disabled={!onMinus} onClick={onMinus} aria-label="Take back">
        <Minus />
      </Button>
      <span className="w-10 text-center text-xs font-semibold tabular-nums">
        {value}
        {max !== undefined && <span className="text-muted-foreground">/{max}</span>}
      </span>
      <Button size="icon-xs" variant="outline" disabled={!canPlus} onClick={onPlus} aria-label="Add point">
        <Plus />
      </Button>
    </span>
  )
}

function HeroTab({ game, state, free }: { game: Game; state: GameState; free: number }) {
  const { rules, actions } = game
  const b = normalizeBuild(state.build)
  const totals = statTotals(b)
  const fmt = (v: number, base: number, unit = '') => (
    <span className={cn('tabular-nums', v > base && 'font-semibold text-emerald-600 dark:text-emerald-400', v < base && 'text-amber-600')}>
      {Number.isInteger(v) ? v : v.toFixed(2)}
      {unit}
    </span>
  )
  const B = BASE_RULES
  return (
    <>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Gear</h2>
        <div className="grid grid-cols-4 gap-2">
          {(Object.keys(SLOTS) as Slot[]).map((slot) => {
            const it = b.equipped[slot] ? itemById.get(b.equipped[slot]!) : undefined
            return (
              <button
                key={slot}
                className={cn('flex aspect-square flex-col items-center justify-center rounded-xl border text-center', it ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/30' : 'border-dashed text-muted-foreground')}
                title={it ? `Unequip ${it.name}` : 'Empty: buy gear in the Shop'}
                onClick={() => it && actions.build({ action: 'unequip', slot })}
              >
                <span className="text-2xl">{it?.icon ?? SLOTS[slot].icon}</span>
                <span className="mt-0.5 line-clamp-1 px-1 text-[10px]">{it?.name ?? SLOTS[slot].name}</span>
              </button>
            )
          })}
        </div>
        {(b.owned.streakShield ?? 0) > 0 && <p className="text-xs text-muted-foreground">🔰 Streak Shield ×{b.owned.streakShield} — saves your streak when a commitment breaks.</p>}
      </section>

      <section className="space-y-1">
        <h2 className="text-sm font-semibold">Stats</h2>
        {STAT_KEYS.map((k) => {
          const st = STATS[k]
          const pts = b.stats[k] ?? 0
          const gear = totals[k] - pts
          return (
            <div key={k} className="flex items-center gap-2 rounded-lg border px-2 py-1.5">
              <span className="text-xl">{st.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">
                  {st.name} <span className="tabular-nums">{totals[k]}</span>
                  {gear > 0 && <span className="ml-1 text-xs text-amber-600">(+{gear} gear)</span>}
                </span>
                <span className="block text-xs text-muted-foreground">{st.desc} per point</span>
              </span>
              <Stepper
                value={String(pts)}
                max={st.max}
                canPlus={free > 0 && pts < st.max}
                onMinus={pts > 0 ? () => actions.build({ action: 'stat', key: k, delta: -1 }) : undefined}
                onPlus={() => actions.build({ action: 'stat', key: k, delta: 1 })}
              />
            </div>
          )
        })}
      </section>

      <section className="space-y-1">
        <h2 className="text-sm font-semibold">Your rules</h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg border p-2 text-xs">
          <dt className="text-muted-foreground">Daily capacity</dt>
          <dd className="text-right">{fmt(rules.capacity, B.capacity, ' pt')}</dd>
          <dt className="text-muted-foreground">Commit multiplier</dt>
          <dd className="text-right">×{fmt(rules.commitMultiplier, B.commitMultiplier)}</dd>
          <dt className="text-muted-foreground">Commit until</dt>
          <dd className="text-right">{fmt(rules.commitCutoffHour, B.commitCutoffHour, ':00')}</dd>
          <dt className="text-muted-foreground">Seal bonus</dt>
          <dd className="text-right">{fmt(rules.sealBonus, B.sealBonus, ' XP')}</dd>
          <dt className="text-muted-foreground">Streak step / cap</dt>
          <dd className="text-right">
            +{fmt(rules.streakStep, B.streakStep)} / ×{fmt(rules.streakMultiplierCap, B.streakMultiplierCap)}
          </dd>
          <dt className="text-muted-foreground">Quest bonus</dt>
          <dd className="text-right">{fmt(rules.questBonus, B.questBonus, ' XP')}</dd>
          <dt className="text-muted-foreground">XP S / M / L</dt>
          <dd className="text-right">
            {fmt(rules.sizes.S.xp, B.sizes.S.xp)} / {fmt(rules.sizes.M.xp, B.sizes.M.xp)} / {fmt(rules.sizes.L.xp, B.sizes.L.xp)}
          </dd>
          <dt className="text-muted-foreground">XP multiplier</dt>
          <dd className="text-right">×{fmt(rules.xpMultiplier, B.xpMultiplier)}</dd>
          <dt className="text-muted-foreground">Coins / chest</dt>
          <dd className="text-right">
            ×{fmt(rules.coinMultiplier, B.coinMultiplier)} / ×{fmt(rules.chestMultiplier, B.chestMultiplier)}
          </dd>
          <dt className="text-muted-foreground">Shop prices</dt>
          <dd className={cn('text-right tabular-nums', rules.priceMultiplier < B.priceMultiplier && 'font-semibold text-emerald-600 dark:text-emerald-400')}>×{rules.priceMultiplier.toFixed(2)}</dd>
        </dl>
        <p className="text-xs text-muted-foreground">
          Coins per task: {rules.coins.size.S}/{rules.coins.size.M}/{rules.coins.size.L} (S/M/L) × priority (p1 ×{rules.coins.priority[1]}, p2 ×{rules.coins.priority[2]}, p3 ×{rules.coins.priority[3]}) × luck roll 0.5–1.5. Sealing a
          commitment opens a chest: {rules.coins.chestBase} + the committed tasks' coins, rolled 0.75–1.25.
        </p>
      </section>
    </>
  )
}

/** Depth in the tree (0 = root of its branch). */
const depth = (s: Skill): number => (s.requires ? 1 + depth(SKILLS.find((x) => x.key === s.requires)!) : 0)

function SkillsTab({ game, state, free }: { game: Game; state: GameState; free: number }) {
  const b = normalizeBuild(state.build)
  return (
    <div className="space-y-3">
      {BRANCHES.map((br) => {
        const skills = SKILLS.filter((s) => s.branch === br.key)
        // Tree order: each skill followed by the skills that require it.
        const ordered: Skill[] = []
        const walk = (parent?: string) => skills.filter((s) => s.requires === parent).forEach((s) => (ordered.push(s), walk(s.key)))
        walk(undefined)
        const ranks = skills.reduce((n, s) => n + (b.skills[s.key] ?? 0), 0)
        return (
          <section key={br.key} className="rounded-xl border p-2">
            <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold">
              <span className="text-lg">{br.icon}</span> {br.name}
              <span className="text-xs font-normal text-muted-foreground">{br.desc}</span>
              {ranks > 0 && <span className="ml-auto text-xs text-violet-600 tabular-nums dark:text-violet-300">{ranks} pt</span>}
            </h2>
            <ul className="space-y-1">
              {ordered.map((s) => {
                const rank = b.skills[s.key] ?? 0
                const locked = !!s.requires && !b.skills[s.requires]
                const d = depth(s)
                return (
                  <li key={s.key} className="relative" style={{ paddingLeft: d * 18 }}>
                    {d > 0 && <span className="absolute top-0 h-1/2 w-2.5 rounded-bl border-b border-l border-muted-foreground/40" style={{ left: d * 18 - 12 }} />}
                    <div className={cn('flex items-center gap-2 rounded-lg px-2 py-1.5', rank ? 'bg-violet-500/10' : 'bg-muted/40', locked && 'opacity-50')}>
                      <span className={cn('text-xl', !rank && 'grayscale')}>{s.icon}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{s.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {s.desc} / rank{locked && ` · needs ${SKILLS.find((x) => x.key === s.requires)!.name}`}
                        </span>
                        <span className="mt-0.5 flex gap-0.5">
                          {Array.from({ length: s.max }, (_, i) => (
                            <span key={i} className={cn('h-1.5 w-4 rounded-full', i < rank ? 'bg-violet-500' : 'bg-muted-foreground/20')} />
                          ))}
                        </span>
                      </span>
                      <Stepper
                        value={String(rank)}
                        max={s.max}
                        canPlus={!locked && free > 0 && rank < s.max}
                        onMinus={rank > 0 ? () => game.actions.build({ action: 'unlearn', key: s.key }) : undefined}
                        onPlus={() => game.actions.build({ action: 'learn', key: s.key })}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

const statLine = (it: Item) =>
  Object.entries(it.stats ?? {})
    .map(([k, v]) => `${STATS[k as keyof typeof STATS].icon} +${v}`)
    .join('  ')

function ShopTab({ game, state }: { game: Game; state: GameState }) {
  const { rules, actions } = game
  const b = normalizeBuild(state.build)
  const groups: { title: string; items: Item[] }[] = [
    ...(Object.keys(SLOTS) as Slot[]).map((slot) => ({ title: `${SLOTS[slot].icon} ${SLOTS[slot].name}`, items: ITEMS.filter((i) => i.slot === slot) })),
    { title: '🧪 Consumables', items: ITEMS.filter((i) => !i.slot) },
  ]
  return (
    <div className="space-y-3">
      {groups.map((g) => (
        <section key={g.title}>
          <h2 className="mb-1 text-sm font-semibold">{g.title}</h2>
          <ul className="space-y-1">
            {g.items.map((it) => {
              const have = b.owned[it.id] ?? 0
              const cost = price(it, rules)
              const equipped = it.slot && b.equipped[it.slot] === it.id
              const canBuy = have < (it.stack ?? 1)
              return (
                <li key={it.id} className={cn('flex items-center gap-2 rounded-lg border px-2 py-1.5', equipped && 'border-amber-400 bg-amber-50 dark:bg-amber-950/30')}>
                  <span className="text-2xl">{it.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">
                      {it.name}
                      {it.stack && have > 0 && <span className="ml-1 text-xs text-muted-foreground">×{have}</span>}
                    </span>
                    <span className="block text-xs text-muted-foreground">{it.desc ?? statLine(it)}</span>
                  </span>
                  {have > 0 && it.slot && (
                    <Button size="xs" variant={equipped ? 'secondary' : 'outline'} onClick={() => actions.build(equipped ? { action: 'unequip', slot: it.slot! } : { action: 'equip', item: it.id })}>
                      {equipped ? 'Unequip' : 'Equip'}
                    </Button>
                  )}
                  {have > 0 && (
                    <Button size="xs" variant="ghost" title="Experimental: full refund" onClick={() => actions.build({ action: 'sell', item: it.id })}>
                      Sell +{sellPrice(it, rules)}
                    </Button>
                  )}
                  {canBuy && (
                    <Button size="xs" disabled={state.coins < cost} onClick={() => actions.build({ action: 'buy', item: it.id })}>
                      🪙 {cost}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
