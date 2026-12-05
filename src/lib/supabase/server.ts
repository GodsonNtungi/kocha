import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

// Acts as the signed-in user, so Row Level Security applies to every query.
export async function userClient() {
  const store = await cookies()
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options))
        } catch {
          // called from a server component; the proxy refreshes cookies instead
        }
      },
    },
  })
}

export async function currentUser() {
  const supabase = await userClient()
  const { data } = await supabase.auth.getUser()
  return { supabase, user: data.user }
}
