import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { IntroSplash } from '@/components/brand/IntroSplash';
import { Providers } from './providers';

// IBM Plex: a grotesque UI face with a technical, "financial document" feel,
// plus a matching mono for figures. Served from the @fontsource packages in
// node_modules (latin subset) rather than fetched from Google at build time, so
// the build needs no network access and cannot fail on a Google Fonts hiccup.
const plexSans = localFont({
  src: [
    { path: '../../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: '../../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-sans',
  display: 'swap',
});

const plexMono = localFont({
  src: [
    { path: '../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2', weight: '600', style: 'normal' },
  ],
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
