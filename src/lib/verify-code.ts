import type { SupabaseClient } from '@supabase/supabase-js'

// A new user's first email is a sign-up confirmation; some Supabase versions only accept that code as type 'signup'.
export async function verifyEmailCode(client: SupabaseClient, email: string, token: string) {
  const first = await client.auth.verifyOtp({ email, token, type: 'email' })
  if (!first.error) return first
  return client.auth.verifyOtp({ email, token, type: 'signup' })
}

// Supabase codes are 6 to 10 digits depending on project settings; people paste them with spaces.
export const cleanCode = (raw: string) => raw.replace(/\D/g, '').slice(0, 10)
export const codeReady = (code: string) => code.length >= 6 && code.length <= 10
