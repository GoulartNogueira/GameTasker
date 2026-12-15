import type { Session } from '@supabase/supabase-js'
import { CalendarDays, ListTodo, LogOut, Swords } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AddShortcut } from '@/components/AddSheet'
import { Celebrations } from '@/components/Celebrations'
import { CommitSheet } from '@/components/CommitSheet'
import { Plan } from '@/components/Plan'
import { TaskSheet } from '@/components/TaskSheet'
import type { TreeCtx } from '@/components/TaskTree'
import { Header } from '@/components/Header'
import { Hero } from '@/components/Hero'
import { Login } from '@/components/Login'
import { Today } from '@/components/Today'
import { Toaster } from '@/components/ui/sonner'
import { overdue, planIndex } from '@/game/logic'
import { useGame } from '@/hooks/useGame'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

/** Tiny hash router so the Android back button works: #plan or #plan/2026-12-24. */
function useHash() {
  const [hash, setHash] = useState(() => location.hash.slice(1))
  useEffect(() => {
    const on = () => setHash(location.hash.slice(1))
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const go = (h: string) => (location.hash = h)
  const replace = (h: string) => {
    history.replaceState(null, '', '#' + h)
    setHash(h)
  }
  return [hash, go, replace] as const
}

function Game() {
  const game = useGame()
  const { state, today } = game
  const [hash, go, replace] = useHash()
  const [openId, setOpenId] = useState<string | null>(null)
  const [commitDay, setCommitDay] = useState<string | null>(null)
  if (!state) return <p className="p-8 text-center text-muted-foreground">Loading…</p>
  // Overdue tasks count as planned (on their past day) until done, planned again or unplanned.
  // Committed = promised on a day not yet closed: "Done then" still earns the commitment.
  const pending = (id: string, day: string) => state.days.some((d) => d.day === day && d.status === 'committed' && d.committed_ids.includes(id))
  const plans = new Map([...[...overdue(state.days, state.tasks, today)].map(([id, day]) => [id, { day, committed: pending(id, day) }] as const), ...planIndex(state.days, today)])
  const ctx: TreeCtx = { tasks: state.tasks, rules: game.rules, today, days: state.days, plans, openTask: setOpenId, actions: game.actions }
  const [page, param] = hash.split('/')
  const planDay = /^\d{4}-\d{2}-\d{2}$/.test(param ?? '') ? param : today
  const tabs = [
    { id: '', label: 'Quests', icon: ListTodo },
    { id: 'plan', label: 'Plan', icon: CalendarDays },
    { id: 'hero', label: 'Hero', icon: Swords },
  ]
  const tabButtons = (className: string) =>
    tabs.map((t) => (
      <button key={t.id} className={cn(className, (page || '') === t.id ? 'font-semibold text-foreground' : 'text-muted-foreground')} onClick={() => go(t.id)}>
        <t.icon className="size-5" />
        {t.label}
      </button>
    ))
  return (
    <>
      <Header xp={state.xp} streak={state.streak} coins={state.coins} rules={game.rules} onHero={() => go('hero')} nav={tabButtons('flex items-center gap-1.5 rounded-md px-2 py-1 text-sm hover:bg-muted')} />
      {page === 'hero' ? (
        <Hero game={game} state={state} />
      ) : page === 'plan' ? (
        <Plan game={game} state={state} ctx={ctx} day={planDay} setDay={(d) => replace(`plan/${d}`)} onCommit={setCommitDay} />
      ) : (
        <Today game={game} state={state} ctx={ctx} onPlan={(d) => go(`plan/${d}`)} onCommit={setCommitDay} />
      )}
      <div className="mx-auto mb-20 flex md:mb-6 items-center justify-center gap-4 text-xs text-muted-foreground">
        {game.todoist.connected === false && <button onClick={game.todoist.connect}>Connect Todoist</button>}
        {game.todoist.connected && <button onClick={() => confirm('Stop syncing with Todoist? Tasks stay in both apps.') && game.todoist.disconnect()}>Todoist ✓ · Disconnect</button>}
        <button className="flex items-center gap-1" onClick={() => supabase.auth.signOut()}>
          <LogOut className="size-3" /> Sign out
        </button>
      </div>
      {page !== 'hero' && <AddShortcut ctx={ctx} defaultDay={page === 'plan' && planDay >= today ? planDay : undefined} />}
      <nav className="fixed inset-x-0 bottom-0 z-10 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-md">{tabButtons('flex flex-1 flex-col items-center gap-0.5 py-2 text-xs')}</div>
      </nav>
      <TaskSheet id={openId} ctx={ctx} onClose={() => setOpenId(null)} />
      <CommitSheet day={commitDay} game={game} ctx={ctx} onClose={() => setCommitDay(null)} />
      <Celebrations />
    </>
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  return (
    <>
      {session === undefined ? null : session ? <Game key={session.user.id} /> : <Login />}
      <Toaster position="bottom-center" />
    </>
  )
}
