import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const PRIVATE = ['/chat', '/memory', '/admin', '/review']

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request })
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
      },
    },
  })
  const { data } = await supabase.auth.getUser()
  const path = request.nextUrl.pathname
  if (!data.user && PRIVATE.some((p) => path === p || path.startsWith(`${p}/`))) {
    return NextResponse.redirect(new URL('/', request.url))
  }
  if (data.user && path === '/') {
    return NextResponse.redirect(new URL('/chat', request.url))
  }
  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|api|sw.js|manifest.webmanifest|icon|apple-icon|.*\\.(?:png|svg|ico)$).*)'],
}
