import 'server-only'
import { createClient } from '@supabase/supabase-js'

// Service role: bypasses RLS. Only for usage logging, caps, admin metrics and account deletion.
export function adminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
