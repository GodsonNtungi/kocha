import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { cleanCode, codeReady, verifyEmailCode } from '@/lib/verify-code'

function fakeClient(accepts: string[]) {
  const calls: string[] = []
  const client = {
    auth: {
      async verifyOtp({ type }: { type: string }) {
        calls.push(type)
        return accepts.includes(type) ? { data: { session: {} }, error: null } : { data: {}, error: { message: 'Token has expired or is invalid' } }
      },
    },
  } as unknown as SupabaseClient
  return { client, calls }
}

describe('verifyEmailCode', () => {
  it('signs in a returning user with an email code in one call', async () => {
    const { client, calls } = fakeClient(['email'])
    expect((await verifyEmailCode(client, 'a@b.c', '123456')).error).toBeNull()
    expect(calls).toEqual(['email'])
  })

  it('falls back to a sign-up confirmation code for a brand-new user', async () => {
    const { client, calls } = fakeClient(['signup'])
    expect((await verifyEmailCode(client, 'a@b.c', '123456')).error).toBeNull()
    expect(calls).toEqual(['email', 'signup'])
  })

  it('still fails for a wrong code', async () => {
    const { client } = fakeClient([])
    expect((await verifyEmailCode(client, 'a@b.c', '000000')).error).not.toBeNull()
  })
})

describe('code input', () => {
  it('accepts 6 to 10 digits and strips spaces and dashes', () => {
    expect(cleanCode(' 123 456 ')).toBe('123456')
    expect(cleanCode('1234-5678')).toBe('12345678')
    expect(cleanCode('123456789012')).toBe('1234567890')
    expect(codeReady('12345')).toBe(false)
    expect(codeReady('123456')).toBe(true)
    expect(codeReady('12345678')).toBe(true)
    expect(codeReady('1234567890')).toBe(true)
  })
})
