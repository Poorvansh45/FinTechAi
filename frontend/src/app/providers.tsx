'use client';

import dynamic from 'next/dynamic';
import { ThemeProvider } from '@/components/theme-provider';
import { AuthProvider } from '@/context/AuthProvider';
import { SessionGate } from '@/components/auth/SessionGate';
import { Toaster } from '@/components/ui/toaster';
import { OfflineBanner } from '@/components/common/OfflineBanner';

const AppLayout = dynamic(
  () => import('@/components/layout/app-layout').then((mod) => mod.AppLayout),
  { ssr: false }
);

export function Providers({ children }: { children: React.ReactNode }) {
  // Start new visitors in the approved charcoal theme. Existing light/dark/
  // system preferences remain persisted under the same key, and next-themes
  // applies the chosen class before first paint.
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem
      storageKey="nivro-theme"
      disableTransitionOnChange
    >
      <AuthProvider>
        <SessionGate>
          <AppLayout>{children}</AppLayout>
        </SessionGate>
        <Toaster />
        <OfflineBanner />
      </AuthProvider>
    </ThemeProvider>
  );
}
