import confetti from 'canvas-confetti'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import * as api from '@/lib/api'
import * as game from '@/game/logic'
import { getRules, type Size } from '@/game/rules'
import { localTime } from '@/game/time'
import type { Effects, GameState, Task } from '@/game/types'

const HISTORY_DAYS = 14

function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    const onFocus = () => setNow(new Date())
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(id)
      window.removeEventListener('focus', onFocus)
    }
  }, [])
  return now
}

function celebrate(fx: Effects, before: GameState, after: GameState) {
  const r = getRules()
  for (const e of fx.xp) {
    const label = e.reason === 'seal' ? '🏆 Day sealed!' : e.reason === 'quest' ? '🗺️ Quest complete!' : '⚔️'
    toast.success(`+${e.amount} XP ${label}`, { duration: 2000 })
  }
  const big = fx.day?.status === 'sealed'
  confetti({ particleCount: big ? 200 : 40, spread: big ? 120 : 60, origin: { y: big ? 0.6 : 0.8 }, disableForReducedMotion: true })
  const lvl = game.levelInfo(after.xp, r).level
  if (lvl > game.levelInfo(before.xp, r).level) {
    toast(`⬆️ Level ${lvl}!`, { duration: 4000 })
    confetti({ particleCount: 300, spread: 160, disableForReducedMotion: true })
  }
}

export function useGame() {
  const rules = getRules()
  const now = useClock()
  const { day: today, hour } = localTime(now, rules.timeZone)
  const [state, setStateRaw] = useState<GameState | null>(null)
  // Ref mirrors state synchronously so back-to-back actions see the latest data.
  const stateRef = useRef(state)
  const setState = useCallback((next: GameState) => {
    stateRef.current = next
    setStateRaw(next)
  }, [])

  const [loadError, setLoadError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    const since = new Date(now.getTime() - HISTORY_DAYS * 86_400_000)
    setState(await api.loadState(localTime(since, rules.timeZone).day))
  }, [now, rules.timeZone, setState])

  useEffect(() => {
    if (!stateRef.current) reload().catch((e: Error) => setLoadError(e.message))
  }, [reload])

  /** Optimistic update, then persist; on failure, resync from the server. */
  const run = useCallback(
    (update: (s: GameState) => GameState, persist: () => Promise<unknown>) => {
      if (stateRef.current) setState(update(stateRef.current))
      persist().catch((e: Error) => {
        toast.error(`Not saved: ${e.message}`)
        reload().catch(() => {})
      })
    },
    [reload, setState],
  )

  const applyFx = useCallback(
    (fx: Effects, feedback = true) => {
      const before = stateRef.current
      if (!before) return
      const after = game.applyEffects(before, fx)
      run(() => after, () => api.persistEffects(fx))
      if (feedback && fx.xp.length) celebrate(fx, before, after)
    },
    [run],
  )

  const patchTask = (id: string, patch: Partial<Task>) =>
    run((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }), () => api.updateTask(id, patch))

  const actions = {
    addTask(title: string, size: Size, parentId: string | null) {
      const s = stateRef.current!
      const t: Task = {
        id: crypto.randomUUID(),
        parent_id: parentId,
        title,
        size,
        position: game.edgePosition(s.tasks, parentId, 'bottom'),
        done_at: null,
        done_day: null,
      }
      run((s) => ({ ...s, tasks: [...s.tasks, t] }), () => api.insertTask(t))
    },
    rename: (id: string, title: string) => patchTask(id, { title }),
    setSize: (id: string, size: Size) => patchTask(id, { size }),
    /** Move `id` to the slot of `overId` among its siblings. */
    reorder(id: string, overId: string) {
      const s = stateRef.current!
      const t = s.tasks.find((x) => x.id === id)!
      const sibs = game.children(s.tasks, t.parent_id).filter(game.isOpen)
      const from = sibs.findIndex((x) => x.id === id)
      const to = sibs.findIndex((x) => x.id === overId)
      if (from < 0 || to < 0 || from === to) return
      const rest = sibs.filter((x) => x.id !== id)
      const prev = rest[to - 1]?.position
      const next = rest[to]?.position
      const position = prev === undefined ? next! - 1 : next === undefined ? prev + 1 : (prev + next) / 2
      patchTask(id, { position })
    },
    remove(id: string) {
      // Collect the subtree (the DB cascades the same way).
      const drop = new Set([id])
      for (let size = 0; size !== drop.size; ) {
        size = drop.size
        for (const t of stateRef.current!.tasks) if (t.parent_id && drop.has(t.parent_id)) drop.add(t.id)
      }
      run((s) => ({ ...s, tasks: s.tasks.filter((t) => !drop.has(t.id)) }), () => api.deleteTask(id))
    },
    complete: (id: string) => applyFx(game.completeTask(stateRef.current!, id, today, new Date(), rules)),
    commit(ids: string[]) {
      const err = game.commitError(stateRef.current!, ids, today, hour, rules)
      if (err) return toast.error(err)
      applyFx(game.commit(ids, today))
      toast('🔒 Committed! Done tasks earn ×' + rules.commitMultiplier)
    },
    skip: () => applyFx(game.skip(today)),
    review(doneIds: string[]) {
      const s = stateRef.current!
      const d = game.dayToReview(s.days, today)
      if (d) applyFx(game.resolveReview(s, d, doneIds, new Date(), rules))
    },
  }

  return { state, loadError, today, hour, rules, actions }
}

export type Game = ReturnType<typeof useGame>
