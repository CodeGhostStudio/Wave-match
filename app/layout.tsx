import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, DM_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { ServiceWorkerRegister } from '@/components/ServiceWorkerRegister';
import { OfflineIndicator } from '@/components/OfflineIndicator';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-jakarta',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-dm-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains',
});

export const viewport: Viewport = {
  themeColor: '#0d0e11',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'WavDrop',
  description:
    'Installable audio sample generator and waveform trimmer built for FL Studio and modern DAWs.',
  openGraph: {
    title: 'WavDrop',
    description:
      'Installable audio sample generator and waveform trimmer built for FL Studio and modern DAWs.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'WavDrop',
    description:
      'Installable audio sample generator and waveform trimmer built for FL Studio and modern DAWs.',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'WavDrop',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${jakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <body suppressHydrationWarning className="min-h-screen bg-background text-foreground">
        <ServiceWorkerRegister />
        {children}
        <OfflineIndicator />
      </body>
    </html>
  );
}
