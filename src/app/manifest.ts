import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Kocha',
    short_name: 'Kocha',
    description: 'A candid coach for founders, with memory you control.',
    start_url: '/chat',
    display: 'standalone',
    background_color: '#f5f6f4',
    theme_color: '#f5f6f4',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
