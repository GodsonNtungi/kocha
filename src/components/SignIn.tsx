'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { browserClient } from '@/lib/supabase/browser'

export function SignIn() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function sendCode(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await browserClient().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } })
    setBusy(false)
    if (error) setError(error.status === 429 ? 'Too many tries. Wait a minute and try again.' : 'Could not send the code. Check the address and try again.')
    else setStep('code')
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await browserClient().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' })
    if (error) {
      setBusy(false)
      setError('That code did not work. Check it, or ask for a new one.')
      return
    }
    router.replace('/chat')
    router.refresh()
  }

  if (step === 'code') {
    return (
      <form className="signin stack" onSubmit={verify}>
        <h2>Check your email</h2>
        <p className="muted">We sent a 6-digit code to {email}. It works once and expires in an hour.</p>
        <div>
          <label htmlFor="code">Code</label>
          <input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button className="btn btn-primary" disabled={busy || code.length !== 6}>
            {busy ? 'Checking...' : 'Sign in'}
          </button>
          <button type="button" className="btn" onClick={() => { setStep('email'); setCode(''); setError('') }}>
            Use another email
          </button>
        </div>
      </form>
    )
  }

  return (
    <form className="signin stack" onSubmit={sendCode}>
      <h2>Sign in or create an account</h2>
      <p className="muted">No password. We email you a one-time code.</p>
      <div>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-primary" disabled={busy}>
        {busy ? 'Sending...' : 'Email me a code'}
      </button>
    </form>
  )
}
