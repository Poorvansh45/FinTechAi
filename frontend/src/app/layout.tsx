import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Sans, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';
import { IntroSplash } from '@/components/brand/IntroSplash';
import { Providers } from './providers';

// IBM Plex: a grotesque UI face with a technical, "financial document" feel,
// plus a matching mono for figures. Loaded through next/font (self-hosted at
// build time, no runtime request to Google, no layout shift).
const plexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL ||
    'http://localhost:9002'
  ),
  title: 'scanXlab — Stock market research & technical analysis',
  description:
    'scanXlab is a stock market research platform: scan and screen markets, run technical analysis, and review portfolio risk in one structured workspace.',
  icons: {
    icon: '/favicon.ico',
    shortcut: '/favicon.ico',
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: 'scanXlab — Stock market research & technical analysis',
    description:
      'scanXlab is a stock market research platform: scan and screen markets, run technical analysis, and review portfolio risk in one structured workspace.',
    images: ['/og-image.png'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'scanXlab — Stock market research & technical analysis',
    description:
      'scanXlab is a stock market research platform: scan and screen markets, run technical analysis, and review portfolio risk in one structured workspace.',
    images: ['/og-image.png'],
  },
};

// Browser chrome (mobile address bar) follows the page background. The
// ThemeProvider re-syncs this tag when the user picks a theme explicitly.
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F6F8FA' },
    { media: '(prefers-color-scheme: dark)', color: '#0A0B0D' },
  ],
  colorScheme: 'light dark',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${plexSans.variable} ${plexMono.variable}`} suppressHydrationWarning>
      <head>
        {/* Flags returning sessions so the intro never flashes (see IntroSplash). */}
        <script dangerouslySetInnerHTML={{ __html: "try{if(sessionStorage.getItem('scanxlab-intro-seen'))document.documentElement.setAttribute('data-intro-seen','1')}catch(e){}" }} />
      </head>
      <body className="font-sans antialiased">
        <IntroSplash />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
