import Link from 'next/link'
import { isAdmin } from '@/lib/config'
import { GuestBanner } from './GuestBanner'
import { SignOut } from './SignOut'

type Page = 'chat' | 'ledger' | 'weekly' | 'memory' | 'admin'

const TABS: [string, Page, string][] = [
  ['/chat', 'chat', 'Talk'],
  ['/ledger', 'ledger', 'Ledger'],
  ['/weekly', 'weekly', 'Review'],
  ['/memory', 'memory', 'Memory'],
]

export function Header({ email, current, guest = false }: { email?: string | null; current: Page; guest?: boolean }) {
  const links = TABS.map(([href, name, label]) => (
    <Link key={href} href={href} aria-current={current === name ? 'page' : undefined}>
      {label}
    </Link>
  ))
  return (
    <>
      <header className="header">
        <div className="header-inner">
          <Link href="/chat" className="wordmark">
            Kocha
          </Link>
          <nav className="nav nav-wide" aria-label="Main">
            {links}
          </nav>
          <div className="header-end">
            {isAdmin(email) && (
              <Link href="/admin" className="nav-admin" aria-current={current === 'admin' ? 'page' : undefined}>
                Admin
              </Link>
            )}
            <SignOut />
          </div>
        </div>
        {guest && <GuestBanner />}
      </header>
      <nav className="tabbar" aria-label="Main">
        {links}
      </nav>
    </>
  )
}
