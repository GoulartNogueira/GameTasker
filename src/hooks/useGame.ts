import { arrayMove } from '@dnd-kit/sortable'
import confetti from 'canvas-confetti'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import * as fxq from '@/lib/fx'
import { sfx } from '@/lib/sfx'
import * as api from '@/lib/api'
import * as game from '@/game/logic'
import type { Priority } from '@/game/capture'
import { artifactFor } from '@/game/progression'
import { getRules, type Rules, type Size } from '@/game/rules'
import { addDays, localTime } from '@/game/time'
import type { Effects, GameState, Task } from '@/game/types'

const HISTORY_DAYS = 14
/** Plans older than this no longer show as overdue. */
const OVERDUE_DAYS = 90
/** Pull from Todoist when the app regains focus, at most this often. */
const TODOIST_PULL_EVERY = 30_000
/** Push to Todoist this long after the last local write. */
const TODOIST_PUSH_DELAY = 2_000

export interface Draft {
  title: string
  size: Size
  priority?: Priority
  project?: string
  tags?: string[]
}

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

/** Immediate feedback for XP gains: chip flies to the bar; seal opens the chest; level-up follows. */
function celebrate(fx: Effects, before: GameState, after: GameState, r: Rules) {
  const sealed = fx.day?.status === 'sealed' ? fx.day : undefined
  if (sealed) {
    // Loot = what the whole commitment earned (tasks finished earlier included) + bonuses from this action.
    const gained = new Map(fx.xp.filter((e) => e.task_id).map((e) => [e.task_id!, e.amount]))
    const loot = sealed.committed_ids.flatMap((id) => {
      const t = after.tasks.find((x) => x.id === id)
      if (!t) return []
      const amount = gained.get(id) ?? game.withStreak((t.size ? r.sizes[t.size].xp : 0) * r.commitMultiplier, before.streak, r)
      return [{ label: t.title, amount }]
    })
    const coins = fx.xp.reduce((sum, e) => sum + (e.coins ?? 0), 0)
    for (const e of fx.xp) {
      if (e.reason === 'quest') loot.push({ label: `🗺️ ${after.tasks.find((t) => t.id === e.task_id)?.title ?? 'Quest'}`, amount: e.amount })
      if (e.reason === 'seal') loot.push({ label: '🏆 Seal bonus', amount: e.amount })
    }
    fxq.celebrate({ kind: 'seal', loot, streak: after.streak, coins, artifact: artifactFor(after.seals) })
  } else {
    const quest = fx.xp.some((e) => e.reason === 'quest')
    const total = fx.xp.reduce((sum, e) => sum + e.amount, 0)
    const coins = fx.xp.reduce((sum, e) => sum + (e.coins ?? 0), 0)
    if (total > 0) fxq.flyXp(total, `${quest ? '🗺️ ' : ''}${coins > 0 ? `+${coins} 🪙` : ''}`.trim())
    if (quest) sfx.quest()
    else sfx.coin()
    confetti({ particleCount: quest ? 60 : 25, spread: 60, startVelocity: 25, origin: { y: 0.8 }, disableForReducedMotion: true })
  }
  if (fx.xp.some((e) => e.reason === 'shield')) toast('🔰 A Streak Shield saved your streak.')
  const lvl = game.levelInfo(after.xp, r).level
  // After the bar has filled (or the chest is dismissed: the queue shows one at a time).
  if (lvl > game.levelInfo(before.xp, r).level) setTimeout(() => fxq.celebrate({ kind: 'level', level: lvl }), sealed ? 0 : fxq.FLY_MS + 700)
}

export function useGame() {
  const now = useClock()
  const { day: today, hour } = localTime(now, getRules().timeZone)
  const [state, setStateRaw] = useState<GameState | null>(null)
  // Level perks and artifacts change the rules.
  const level = state ? game.levelInfo(state.xp, getRules()).level : 1
  const rules = useMemo(() => game.playerRules({ xp: state?.xp ?? 0, seals: state?.seals ?? 0 }), [level, state?.seals]) // eslint-disable-line react-hooks/exhaustive-deps
  // Ref mirrors state synchronously so back-to-back actions see the latest data.
  const stateRef = useRef(state)
  const setState = useCallback((next: GameState) => {
    stateRef.current = next
    setStateRaw(next)
  }, [])

  const reload = useCallback(async () => {
    const today = localTime(now, getRules().timeZone).day
    setState(await api.loadState(addDays(today, -HISTORY_DAYS), addDays(today, -OVERDUE_DAYS)))
  }, [now, setState])

  // ---- Todoist: pull on load/focus (then push what's pending); push shortly after local writes ----
  const [todoist, setTodoist] = useState<boolean | null>(null) // null = unknown yet
  const todoistRef = useRef({ connected: false, lastPull: 0, pushTimer: 0 })

  const syncTodoist = useCallback(async () => {
    const t = todoistRef.current
    t.lastPull = Date.now()
    const r = await api.todoist('pull')
    t.connected = !!r.connected
    setTodoist(t.connected)
    if (!t.connected) return
    // Webhooks may already have applied changes, so refresh even when this pull found nothing.
    await reload()
    await api.todoist('push')
  }, [reload])

  const schedulePush = useCallback(() => {
    const t = todoistRef.current
    if (!t.connected) return
    clearTimeout(t.pushTimer)
    t.pushTimer = setTimeout(() => api.todoist('push').catch((e) => console.warn('Todoist push', e)), TODOIST_PUSH_DELAY)
  }, [])

  useEffect(() => {
    if (stateRef.current) return
    reload()
      .then(() => syncTodoist().catch((e) => console.warn('Todoist sync', e)))
      .catch((e) => toast.error(e.message))
  }, [reload, syncTodoist])

  useEffect(() => {
    const onFocus = () => {
      if (stateRef.current && Date.now() - todoistRef.current.lastPull > TODOIST_PULL_EVERY) syncTodoist().catch((e) => console.warn('Todoist sync', e))
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [syncTodoist])

  /** Optimistic update, then persist; on failure, resync from the server. */
  const run = useCallback(
    (update: (s: GameState) => GameState, persist: () => Promise<unknown>) => {
      if (stateRef.current) setState(update(stateRef.current))
      persist()
        .then(schedulePush)
        .catch((e: Error) => {
          toast.error(`Not saved: ${e.message}`)
          reload().catch(() => {})
        })
    },
    [reload, setState, schedulePush],
  )

  /** XP and streak come back from the server, which recomputes the action with the same rules. */
  const serverAction = useCallback(
    (a: api.GameAction) => () =>
      api.gameAction(a).then((totals) => {
        if (stateRef.current) setState({ ...stateRef.current, ...totals })
      }),
    [setState],
  )

  const applyFx = useCallback(
    (fx: Effects, persist: () => Promise<unknown> = () => api.persistEffects(fx), feedback = true) => {
      const before = stateRef.current
      if (!before) return
      const after = game.applyEffects(before, fx)
      run(() => after, persist)
      if (feedback && fx.xp.length) celebrate(fx, before, after, game.playerRules(before))
    },
    [run],
  )

  const patchTask = (id: string, patch: Partial<Task>) =>
    run((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }), () => api.updateTask(id, patch))

  const actions = {
    addTask(d: Draft, parentId: string | null): string {
      const s = stateRef.current!
      const parent = s.tasks.find((x) => x.id === parentId)
      const t: Task = {
        id: crypto.randomUUID(),
        parent_id: parentId,
        title: d.title,
        size: d.size,
        position: game.edgePosition(s.tasks, parentId, 'bottom'),
        done_at: null,
        done_day: null,
        notes: null,
        // Subtasks live in their parent's project unless told otherwise.
        project: d.project ?? parent?.project ?? null,
        tags: d.tags ?? [],
        priority: d.priority ?? 4,
      }
      run((s) => ({ ...s, tasks: [...s.tasks, t] }), () => api.insertTask(t))
      return t.id
    },
    rename: (id: string, title: string) => patchTask(id, { title }),
    setSize: (id: string, size: Size) => patchTask(id, { size }),
    setNotes: (id: string, notes: string) => patchTask(id, { notes: notes.trim() || null }),
    setMeta: (id: string, patch: Partial<Pick<Task, 'project' | 'tags' | 'priority'>>) => patchTask(id, patch),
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
    /** Complete today, or on `day` (an overdue task done back then, on the past day it was planned for). */
    complete: (id: string, day?: string) => applyFx(game.completeTask(stateRef.current!, id, day ?? today, new Date(), rules), serverAction({ action: 'complete', id, day })),
    /** Reopen a done task; the server takes back the XP it earned. */
    uncomplete: (id: string) => applyFx(game.uncompleteTask(stateRef.current!, id, {}, rules), serverAction({ action: 'uncomplete', id }), false),
    /** Commit the picked subset of `day`'s plan; the rest stay as side quests. Closes past commitments first. */
    commit(day: string, ids: string[]) {
      closePast()
      const s = stateRef.current!
      const err = game.commitError(s, ids, day, today, hour, rules)
      if (err) return toast.error(err)
      applyFx(game.commit(ids, day, s.days.find((d) => d.day === day)?.task_ids))
      const keys = s.tasks.filter((t) => ids.includes(t.id))
      const maxXp = keys.reduce((sum, t) => sum + game.withStreak((t.size ? rules.sizes[t.size].xp : 0) * rules.commitMultiplier, s.streak, rules), 0) + game.withStreak(rules.sealBonus, s.streak, rules)
      fxq.celebrate({ kind: 'commit', keys: keys.map((t) => ({ size: t.size, priority: t.priority })), maxXp, tomorrow: day !== today })
    },
    /** Plan tasks (a parent plans all its open leaves) for `day`, or unplan with null. */
    plan(ids: string[], day: string | null) {
      const s = stateRef.current!
      const leafIds = ids.flatMap((id) => {
        const t = s.tasks.find((x) => x.id === id)
        return t ? game.openLeaves(s.tasks, t).map((l) => l.id) : []
      })
      if (leafIds.length === 0) return
      const changed = game.planTasks(s.days, leafIds, day, today)
      if (changed.length === 0) return toast.error("Committed tasks can't be moved.")
      run(
        (s) => ({ ...s, days: [...s.days.filter((d) => !changed.some((c) => c.day === d.day)), ...changed] }),
        () => api.upsertDays(changed),
      )
    },
    skip: () => applyFx(game.skip(today, stateRef.current!.days.find((d) => d.day === today))),
    reorderDay(day: string, id: string, overId: string) {
      const d = stateRef.current!.days.find((x) => x.day === day)
      const from = d?.task_ids.indexOf(id) ?? -1
      const to = d?.task_ids.indexOf(overId) ?? -1
      if (!d || from < 0 || to < 0 || from === to) return
      const next = { ...d, task_ids: arrayMove(d.task_ids, from, to) }
      run((s) => ({ ...s, days: s.days.map((x) => (x.day === day ? next : x)) }), () => api.upsertDays([next]))
    },
    buyShield() {
      const fx = game.buyShield(stateRef.current!, today, rules)
      if (typeof fx === 'string') return toast.error(fx)
      applyFx(fx, serverAction({ action: 'buyShield' }), false)
      sfx.coin()
    },
  }

  /** Resolve past commitments still open, oldest first: unfinished = broken (streak 0, tasks to the top of their list). */
  function closePast() {
    let s = stateRef.current!
    let n = 0
    for (let d = game.dayToReview(s.days, today); d; d = game.dayToReview(s.days, today), n++) s = game.applyEffects(s, game.resolveReview(s, d, [], new Date(), rules))
    if (n === 0) return
    const next = s
    // The server resolves the oldest open day per call.
    run(
      () => next,
      async () => {
        for (let i = 0; i < n; i++) await serverAction({ action: 'review', doneIds: [] })()
      },
    )
  }

  const todoistActions = {
    connected: todoist,
    connect: () => api.todoist('authorize').then((r) => location.assign(r.url!)).catch((e) => toast.error(e.message)),
    disconnect: () =>
      api
        .todoist('disconnect')
        .then(() => {
          todoistRef.current.connected = false
          setTodoist(false)
        })
        .catch((e) => toast.error(e.message)),
  }

  return { state, today, tomorrow: addDays(today, 1), hour, rules, actions, todoist: todoistActions }
}

export type Game = ReturnType<typeof useGame>
