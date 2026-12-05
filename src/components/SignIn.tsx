'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { browserClient } from '@/lib/supabase/browser'
import { cleanCode, codeReady, verifyEmailCode } from '@/lib/verify-code'

const LINK_ERROR =
  'That sign-in link did not work. It may have expired, or been opened in a different browser. Enter the code from the email instead, or ask for a new one.'

export function SignIn({ linkFailed = false }: { linkFailed?: boolean }) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  // which action is in flight, so only that button changes its label
  const [pending, setPending] = useState<'email' | 'code' | 'guest' | null>(null)
  const busy = pending !== null
  const [error, setError] = useState(linkFailed ? LINK_ERROR : '')

  async function sendCode(e: React.FormEvent) {
    e.preventDefault()
    setPending('email')
    setError('')
    const { error } = await browserClient().auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: true, emailRedirectTo: `${window.location.origin}/auth/callback` },
    })
    setPending(null)
    if (error) setError(error.status === 429 ? 'Too many tries. Wait a minute and try again.' : 'Could not send the code. Check the address and try again.')
    else setStep('code')
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    setPending('code')
    setError('')
    const { error } = await verifyEmailCode(browserClient(), email.trim(), code.trim())
    if (error) {
      setPending(null)
      setError('That code did not work. Check it, or ask for a new one.')
      return
    }
    // a plain navigation already renders /chat with the new session; a refresh on top renders it twice
    router.replace('/chat')
  }

  async function guest() {
    setPending('guest')
    setError('')
    const { error } = await browserClient().auth.signInAnonymously()
    if (error) {
      setPending(null)
      setError('Guest sessions are paused for now. Sign in with your email instead.')
      return
    }
    router.replace('/chat')
  }

  if (step === 'code') {
    return (
      <form className="signin stack" onSubmit={verify}>
        <h2>Check your email</h2>
        <p className="muted">We sent a code to {email}. Enter it here, or open the link in the email. It expires in an hour.</p>
        <div>
          <label htmlFor="code">Code</label>
          <input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,14}"
            maxLength={14}
            required
            autoFocus
            value={code}
            onChange={(e) => setCode(cleanCode(e.target.value))}
          />
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button className="btn btn-primary" disabled={busy || !codeReady(code)}>
            {pending === 'code' ? 'Checking...' : 'Sign in'}
          </button>
          <button type="button" className="btn" onClick={() => { setStep('email'); setCode(''); setError('') }}>
            Use another email
          </button>
        </div>
      </form>
    )
  }

  return (
    <div className="signin stack">
      <form className="stack" onSubmit={sendCode}>
        <h2>Sign in or create an account</h2>
        <p className="muted">No password. We email you a one-time code.</p>
        <div>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>
          {pending === 'email' ? 'Sending...' : 'Email me a code'}
        </button>
      </form>
      <div className="guest">
        <button type="button" className="btn" disabled={busy} onClick={guest}>
          {pending === 'guest' ? 'Starting your guest session...' : 'Try as a guest'}
        </button>
        <p className="muted small">No email needed. Guest data is deleted after 24 hours.</p>
      </div>
    </div>
  )
}
