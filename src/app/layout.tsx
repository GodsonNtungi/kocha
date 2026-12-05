import type { Metadata, Viewport } from 'next'
import { Public_Sans } from 'next/font/google'
import { ServiceWorker } from '@/components/ServiceWorker'
import './globals.css'

const body = Public_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-body' })

export const metadata: Metadata = {
  title: 'Kocha - a candid coach for founders',
  description: 'A coach for founders that remembers what you said, what you promised and what you still have not tested.',
  applicationName: 'Kocha',
  appleWebApp: { capable: true, title: 'Kocha', statusBarStyle: 'default' },
}

export const viewport: Viewport = { themeColor: '#f5f6f4', width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={body.variable}>
      <body>
        {children}
        <ServiceWorker />
      </body>
    </html>
  )
}
