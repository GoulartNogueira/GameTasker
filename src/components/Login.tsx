import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { supabase } from '@/lib/supabase'

/** Email one-time code login (no magic-link redirect, works in installed PWAs). */
export function Login() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = sent
      ? await supabase.auth.verifyOtp({ email, token: code.trim(), type: 'email' })
      : await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })
    setBusy(false)
    if (error) return toast.error(error.message)
    if (!sent) setSent(true)
  }

  return (
    <form onSubmit={submit} className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-3 p-6">
      <h1 className="text-2xl font-bold">⚔️ QuestGuide</h1>
      {!sent ? (
        <Input type="email" required autoFocus placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Sent to {email}. Type the code, or just tap the link in the email.</p>
          <Input
            required
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="Code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </>
      )}
      <Button type="submit" disabled={busy}>
        {sent ? 'Sign in' : 'Send code'}
      </Button>
      {sent && (
        <Button type="button" variant="ghost" onClick={() => setSent(false)}>
          Use another email
        </Button>
      )}
    </form>
  )
}
