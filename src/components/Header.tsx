import Link from 'next/link'
import { isAdmin } from '@/lib/config'
import { SignOut } from './SignOut'

export function Header({ email, current }: { email?: string | null; current: 'chat' | 'memory' | 'admin' | 'review' }) {
  const link = (href: string, name: typeof current, label: string) => (
    <Link href={href} aria-current={current === name ? 'page' : undefined}>
      {label}
    </Link>
  )
  return (
    <header className="header">
      <div className="header-inner">
        <Link href="/chat" className="wordmark">
          Kocha
        </Link>
        <nav className="nav" aria-label="Main">
          {link('/chat', 'chat', 'Coach')}
          {link('/memory', 'memory', 'Memory')}
          {isAdmin(email) && link('/admin', 'admin', 'Admin')}
          <SignOut />
        </nav>
      </div>
    </header>
  )
}
