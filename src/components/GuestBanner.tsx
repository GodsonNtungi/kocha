'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { browserClient } from '@/lib/supabase/browser'
import { cleanCode, codeReady } from '@/lib/verify-code'

// Turns a guest session into an email account: same user id, so all memory is kept.
export function GuestBanner() {
  const router = useRouter()
  const [step, setStep] = useState<'idle' | 'email' | 'code'>('idle')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function sendCode(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { data, error } = await browserClient().auth.updateUser({ email: email.trim() })
    setBusy(false)
    if (error) return setError(/already/i.test(error.message) ? 'That email already has an account. Sign out and sign in with it.' : 'Could not send a code. Try again.')
    // projects without email confirmation apply the change at once
    if (data.user?.email === email.trim().toLowerCase()) router.refresh()
    else setStep('code')
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await browserClient().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email_change' })
    setBusy(false)
    if (error) return setError('That code did not work.')
    router.refresh()
  }

  return (
    <div className="guest-banner" role="region" aria-label="Guest session">
      <div className="guest-banner-inner">
        <span className="wide-only">Guest session: your data is deleted after 24 hours.</span>
        <span className="narrow-only">Guest: deleted after 24 hours.</span>
        {step === 'idle' && (
          <button className="btn btn-small" onClick={() => setStep('email')}>
            Keep it: add email
          </button>
        )}
        {step === 'email' && (
          <form onSubmit={sendCode}>
            <label htmlFor="guest-email" className="sr-only">Email</label>
            <input id="guest-email" type="email" required autoFocus placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button className="btn btn-small" disabled={busy}>Send code</button>
          </form>
        )}
        {step === 'code' && (
          <form onSubmit={verify}>
            <label htmlFor="guest-code" className="sr-only">Code from the email</label>
            <input id="guest-code" inputMode="numeric" autoComplete="one-time-code" maxLength={14} required autoFocus placeholder="Code from the email"
              value={code} onChange={(e) => setCode(cleanCode(e.target.value))} />
            <button className="btn btn-small" disabled={busy || !codeReady(code)}>Confirm</button>
          </form>
        )}
        {error && <span role="alert">{error}</span>}
      </div>
    </div>
  )
}
