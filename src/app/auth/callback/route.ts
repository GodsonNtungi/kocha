import type { EmailOtpType } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { userClient } from '@/lib/supabase/server'

const TYPES: EmailOtpType[] = ['email', 'magiclink', 'signup', 'email_change', 'invite', 'recovery']

// Handles both email styles: PKCE links (?code=) and token links (?token_hash=&type=).
export async function GET(request: Request) {
  const url = new URL(request.url)
  const code = url.searchParams.get('code')
  const tokenHash = url.searchParams.get('token_hash')
  const type = url.searchParams.get('type') as EmailOtpType | null
  const supabase = await userClient()

  let ok = false
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error
  } else if (tokenHash && type && TYPES.includes(type)) {
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error
  }
  return NextResponse.redirect(new URL(ok ? '/chat' : '/?link=failed', url.origin))
}
