import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'WavDrop',
    short_name: 'WavDrop',
    description: 'Installable audio sample generator and waveform trimmer built for FL Studio and modern DAWs.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0d0e11',
    theme_color: '#0d0e11',
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
