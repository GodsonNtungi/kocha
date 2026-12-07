import type { Metadata, Viewport } from 'next'
import { Anton, Public_Sans } from 'next/font/google'
import { ServiceWorker } from '@/components/ServiceWorker'
import './globals.css'

const body = Public_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], variable: '--font-body' })
const display = Anton({ subsets: ['latin'], weight: '400', variable: '--font-display' })

export const metadata: Metadata = {
  title: 'Kocha - a candid coach for founders',
  description: 'A coach for founders that remembers what you said, what you promised and what you still have not tested.',
  applicationName: 'Kocha',
  appleWebApp: { capable: true, title: 'Kocha', statusBarStyle: 'default' },
}

export const viewport: Viewport = { themeColor: '#ff8fcf', width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable}`}>
      <body>
        {children}
        <ServiceWorker />
      </body>
    </html>
  )
}
