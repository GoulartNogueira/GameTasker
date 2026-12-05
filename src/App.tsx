import type { Session } from '@supabase/supabase-js'
import { LogOut } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ErrorScreen } from '@/components/ErrorScreen'
import { Header } from '@/components/Header'
import { Login } from '@/components/Login'
import { Review } from '@/components/Review'
import { Today } from '@/components/Today'
import { Toaster } from '@/components/ui/sonner'
import { dayToReview } from '@/game/logic'
import { useGame } from '@/hooks/useGame'
import { configError, supabase } from '@/lib/supabase'

function Game() {
  const game = useGame()
  const { state } = game
  if (game.loadError) return <ErrorScreen message={`Could not load data: ${game.loadError}. Was supabase/migrations/*.sql applied to this project?`} />
  if (!state) return <p className="p-8 text-center text-muted-foreground">Loading…</p>
  const review = dayToReview(state.days, game.today)
  return (
    <>
      <Header xp={state.xp} streak={state.streak} rules={game.rules} />
      {review ? <Review key={review.day} day={review} tasks={state.tasks} onResolve={game.actions.review} /> : <Today game={game} state={state} />}
      <button className="mx-auto mb-4 flex items-center gap-1 text-xs text-muted-foreground" onClick={() => supabase.auth.signOut()}>
        <LogOut className="size-3" /> Sign out
      </button>
    </>
  )
}

export default function App() {
  if (configError) return <ErrorScreen message={configError} />
  return <AuthGate />
}

function AuthGate() {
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
