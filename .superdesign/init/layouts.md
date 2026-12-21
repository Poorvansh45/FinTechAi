# Shared layouts

Root layout supplies fonts/tokens; Providers wraps auth/theme/session + AppLayout. AppLayout switches public/auth/app navigation; (app) layout adds AuthGuard; screener layout adds scan tabs. Shared navigation lives in nav-config.ts. Public footer remains inline in app/page.tsx.

## layout — `frontend/src/app/layout.tsx`

```tsx
import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Sans, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';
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
  title: 'scanXlab — Trading research workspace',
  description:
    'Monitor markets, screen for SMC zones, and review portfolio risk in one workspace, with AI-assisted analysis when useful.',
  icons: {
    icon: '/favicon.ico',
    shortcut: '/favicon.ico',
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: 'scanXlab — Trading research workspace',
    description:
      'Monitor markets, screen for SMC zones, and review portfolio risk in one workspace, with AI-assisted analysis when useful.',
    images: ['/logo.png'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'scanXlab — Trading research workspace',
    description:
      'Monitor markets, screen for SMC zones, and review portfolio risk in one workspace, with AI-assisted analysis when useful.',
    images: ['/logo.png'],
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
      <body className="font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

```


## layout — `frontend/src/app/(app)/layout.tsx`

```tsx
import { AuthGuard } from '@/components/auth/AuthGuard';

/**
 * All routes inside (app)/ are protected.
 * AuthGuard: session required. Onboarding handled globally in SessionGate.
 */
export default function AppRouteLayout({ children }: { children: React.ReactNode }) {
  return <AuthGuard>{children}</AuthGuard>;
}

```


## layout — `frontend/src/app/screener/layout.tsx`

```tsx
"use client";

import React, { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Download, Keyboard, X,
  LayoutDashboard, Rocket, Target, CandlestickChart, BarChart3, Landmark, Bookmark,
} from "lucide-react";
import { useScreenerExport } from "@/hooks/useScreenerUtils";

type ScannerTab = {
  href: string;
  label: string;
  icon: any;
  badge?: string;
};

const SCANNER_TABS: ScannerTab[] = [
  { href: "/screener",             label: "Overview",           icon: LayoutDashboard },
  { href: "/screener/launchpad",   label: "LaunchPad",          icon: Rocket },
  { href: "/screener/alpha-zone",  label: "Alpha Zone",         icon: Target },
  { href: "/screener/ipo-vintage", label: "IPO Vintage",        icon: Landmark },
  { href: "/screener/technical",   label: "Technical",          icon: CandlestickChart },
  { href: "/screener/volume",      label: "Volume",             icon: BarChart3 },
  { href: "/screener/watchlists",  label: "Watchlists",         icon: Bookmark },
];

// ── Keyboard Shortcut Help ────────────────────────────────────────────────────
const SHORTCUTS = [
  { key: "1 – 7",    desc: "Switch scanner tab" },
  { key: "R",        desc: "Refresh current page's data" },
  { key: "E",        desc: "Export CSV" },
  { key: "S",        desc: "Save current preset" },
  { key: "/",        desc: "Focus search box" },
  { key: "Esc",      desc: "Close modal / clear search" },
];

function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" className="bg-neutral-900 border border-neutral-700 rounded-xl p-6 max-w-sm w-full shadow-lg" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-foreground flex items-center gap-2"><Keyboard size={16} /> Keyboard Shortcuts</h3>
          <button onClick={onClose} aria-label="Close keyboard shortcuts" className="text-neutral-500 hover:text-foreground"><X size={16} aria-hidden /></button>
        </div>
        <div className="space-y-2">
          {SHORTCUTS.map(({ key, desc }) => (
            <div key={key} className="flex items-center justify-between py-1.5 border-b border-neutral-800 last:border-0">
              <span className="text-neutral-400 text-sm">{desc}</span>
              <kbd className="bg-neutral-800 border border-neutral-600 rounded px-2 py-0.5 text-xs text-neutral-300 font-mono">{key}</kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

import { ScannerContext } from "./context";

export default function ScreenerLayout({ children }: { children: React.ReactNode }) {
  const pathname      = usePathname();
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [scanData, setScanData]       = useState<any[]>([]);
  const refreshFnRef  = useRef<(() => void) | null>(null);
  const searchRef     = useRef<HTMLInputElement | null>(null);

  const { exportCSV } = useScreenerExport();

  // Derive scanner name from pathname
  const scannerName = SCANNER_TABS.find((t) =>
    t.href === "/screener" ? pathname === "/screener" : pathname.startsWith(t.href)
  )?.label ?? "Scanner";

  // ── Keyboard shortcuts ────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(tag);

      if (e.key === "?" || (e.key === "/" && !typing)) {
        e.preventDefault();
        if (e.key === "?") setShowShortcuts((v) => !v);
        if (e.key === "/" && searchRef.current) searchRef.current.focus();
        return;
      }
      if (e.key === "Escape") { setShowShortcuts(false); if (searchRef.current) searchRef.current.blur(); return; }
      if (typing) return;

      // Tab switching (1–7)
      if (e.key >= "1" && e.key <= "7" && !e.ctrlKey && !e.metaKey) {
        const idx = parseInt(e.key) - 1;
        if (SCANNER_TABS[idx]) window.location.href = SCANNER_TABS[idx].href;
        return;
      }
      if (e.key.toLowerCase() === "r") { refreshFnRef.current?.(); return; }
      if (e.key.toLowerCase() === "e") { exportCSV(scanData, scannerName.toLowerCase().replace(" ", "_")); return; }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [scanData, scannerName]);

  const isActive = (href: string) =>
    href === "/screener" ? pathname === "/screener" : pathname.startsWith(href);

  // Context value. Scan status/triggering now live entirely on the Overview
  // page (see ScanStepper) — this context only carries per-page data/refresh
  // registration, used for CSV export and the "R" keyboard shortcut.
  const contextValue = {
    registerData:    (rows: any[]) => setScanData(rows),
    registerRefresh: (fn: () => void) => { refreshFnRef.current = fn; },
    registerSearch:  (ref: React.RefObject<HTMLInputElement>) => { searchRef.current = ref.current; },
    scanMeta: null,
  };

  return (
    <ScannerContext.Provider value={contextValue}>
      <div className="min-h-screen bg-neutral-950 text-foreground">
        {showShortcuts && <ShortcutHelp onClose={() => setShowShortcuts(false)} />}

        {/* ── Page header + scanner tabs (one connected block) ─────── */}
        <div className="border-b border-neutral-800/70 bg-neutral-900/30">
          <div className="mx-auto max-w-[1600px] px-4 sm:px-6">
            <div className="flex items-center justify-between gap-4 pb-3 pt-4 sm:pt-5">
              <div className="min-w-0">
                <p className="text-heading text-foreground">Market Screener</p>
                <p className="mt-0.5 text-sm text-neutral-400">Discover and analyze trading setups.</p>
              </div>
              <button
                type="button"
                onClick={() => exportCSV(scanData, scannerName.toLowerCase().replace(" ", "_"))}
                disabled={scanData.length === 0}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-neutral-700 px-3 text-sm font-medium text-neutral-300 transition-colors hover:border-neutral-500 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
                title="Export CSV (E)"
              >
                <Download size={14} aria-hidden /> <span className="hidden sm:inline">Export CSV</span>
                <span className="sr-only sm:hidden">Export CSV</span>
              </button>
            </div>

            <nav aria-label="Scanners" className="-mx-4 overflow-x-auto px-4 scrollbar-none sm:mx-0 sm:px-0">
              <div className="flex min-w-max items-center gap-1">
                {SCANNER_TABS.map(({ href, label, icon: Icon, badge }) => {
                  const active = isActive(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={`group relative flex h-10 items-center gap-1.5 whitespace-nowrap rounded-t-md px-3 text-label font-medium transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full ${
                        active
                          ? "bg-brand-500/10 text-foreground after:bg-brand-500"
                          : "text-neutral-400 after:bg-transparent hover:bg-foreground/5 hover:text-foreground"
                      }`}
                    >
                      <Icon
                        size={14}
                        strokeWidth={1.75}
                        aria-hidden
                        className={active ? "text-brand-400" : "text-neutral-500 transition-colors group-hover:text-neutral-300"}
                      />
                      <span>{label}</span>
                      {badge && !active && (
                        <span className="hidden rounded border border-positive-500/30 bg-positive-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-positive-300 sm:inline">
                          {badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </nav>
          </div>
        </div>

        {/* ── Page content ─────────────────────────────────────────── */}
        <div className="mx-auto max-w-[1600px] px-4 py-4 sm:px-6 sm:py-5">
          {children}
        </div>
      </div>
    </ScannerContext.Provider>
  );
}

```


## providers — `frontend/src/app/providers.tsx`

```tsx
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

```


## app-layout — `frontend/src/components/layout/app-layout.tsx`

```tsx
'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useRef } from 'react';
import { Bell, ChevronDown, Home, LogOut, Menu } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { useAuth } from '@/context/AuthProvider';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { ThemeSegmented, ThemeToggle } from '@/components/theme-toggle';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import {
  MOBILE_TABS,
  NAV_BADGE_FALLBACK,
  NAV_BADGE_TONE,
  NAV_MODULES,
  groupBySection,
  type NavModule,
} from './nav-config';
import { ProfileAvatar, UserMenu } from './UserMenu';
import { MarketSelector } from './MarketSelector';

// ── Navigation model ─────────────────────────────────────────────────────────

/** Which routes make each top-level module "active". */
const MODULE_MATCH: Record<string, (p: string) => boolean> = {
  markets: (p) => p.startsWith('/markets'),
  screener: (p) => p.startsWith('/screener'),
  'sector-xpert': (p) => p.startsWith('/sector'),
  portfolio: (p) => p.startsWith('/portfolio'),
  workspace: (p) => p.startsWith('/journal') || p.startsWith('/workspace') || p.startsWith('/analytics'),
  'ai-copilot': (p) => p.startsWith('/ai-'),
};

/** Modules that open a menu; every other module is a direct link. */
const MENU_MODULES = new Set(['markets', 'workspace']);

const LANDING_LINKS = [
  { href: '#product', label: 'Product' },
  { href: '#platform', label: 'Platform' },
  { href: '#pricing', label: 'Pricing' },
];

const isActivePath = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(href + '/');

// ── Small shared pieces ─────────────────────────────────────────────────────

function NavBadge({ children, className }: { children: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex flex-shrink-0 items-center rounded border px-1.5 py-px text-2xs font-medium leading-4',
        NAV_BADGE_TONE[children] ?? NAV_BADGE_FALLBACK,
        className
      )}
    >
      {children}
    </span>
  );
}

const ICON_BUTTON =
  'inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors ' +
  'hover:bg-foreground/[0.06] hover:text-foreground data-[state=open]:bg-foreground/[0.06] data-[state=open]:text-foreground';

// Top-bar items are full header height so the active underline sits on the
// bottom border — the same pattern as a tab strip, no filled pills.
const NAV_ITEM =
  'group relative inline-flex h-14 items-center gap-1.5 px-3 text-body font-medium transition-colors xl:px-4';
const NAV_INACTIVE = 'text-muted-foreground hover:text-foreground data-[state=open]:text-foreground';
const NAV_ACTIVE =
  'text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-brand-500 xl:after:inset-x-4';

function NavMenu({ mod, active }: { mod: NavModule; active: boolean }) {
  const pathname = usePathname();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={cn(NAV_ITEM, active ? NAV_ACTIVE : NAV_INACTIVE)}>
          {mod.label}
          <ChevronDown
            aria-hidden
            className="h-3.5 w-3.5 opacity-60 transition-transform group-data-[state=open]:rotate-180"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={4} className="w-[340px] p-1.5">
        {groupBySection(mod.items ?? []).map(({ section, items }, gi) => (
          <div key={section ?? '_flat'}>
            {gi > 0 && <DropdownMenuSeparator className="bg-border" />}
            {section && (
              <DropdownMenuLabel className="px-2 pb-1 pt-1.5 text-label text-muted-foreground">
                {section}
              </DropdownMenuLabel>
            )}
            {items.map((item) => {
              const selected = isActivePath(pathname, item.href);
              return (
                <DropdownMenuItem key={item.href} asChild className="rounded-md p-0">
                  <Link
                    href={item.href}
                    aria-current={selected ? 'page' : undefined}
                    className={cn('flex items-start gap-3 rounded-md px-2 py-2', selected && 'bg-accent')}
                  >
                    <span
                      className={cn(
                        'mt-px flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md border border-border bg-muted',
                        selected ? 'text-brand-400' : 'text-muted-foreground'
                      )}
                    >
                      <item.icon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-body font-medium text-foreground">{item.label}</span>
                        {item.badge && <NavBadge>{item.badge}</NavBadge>}
                      </span>
                      <span className="block truncate text-caption text-muted-foreground">{item.desc}</span>
                    </span>
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NotificationsButton() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Notifications" className={ICON_BUTTON}>
          <Bell className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        <div className="border-b border-border px-4 py-3 text-subheading text-foreground">Notifications</div>
        <p className="px-4 py-6 text-center text-body text-muted-foreground">You&apos;re all caught up.</p>
      </PopoverContent>
    </Popover>
  );
}

// ── Mobile drawer ────────────────────────────────────────────────────────────

function MobileNav({
  open,
  onOpenChange,
  returnFocusRef,
  isLandingPage,
  onAuthNavigate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The button that opened the drawer; focus goes back to it on close (the Sheet has no Trigger of its own). */
  returnFocusRef: React.RefObject<HTMLButtonElement>;
  isLandingPage: boolean;
  onAuthNavigate: (url: string) => (e: React.MouseEvent) => void;
}) {
  const { user, isAuthenticated, logout } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const pathname = usePathname();
  const name = user?.username ?? 'Account';
  const close = () => onOpenChange(false);

  const handleLogout = async () => {
    close();
    await logout();
    toast({ title: 'Signed out', description: 'See you next time.' });
    router.replace('/');
  };

  const row =
    'flex items-center gap-3 rounded-lg px-3 py-2.5 text-body font-medium transition-colors';

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="flex w-[300px] flex-col gap-0 overflow-y-auto p-0 sm:max-w-[300px]"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          returnFocusRef.current?.focus();
        }}
      >
        <div className="flex h-14 flex-shrink-0 items-center gap-2.5 border-b border-border px-4">
          <img src="/logo.png" alt="" className="h-7 w-7 rounded-md" />
          <SheetTitle className="text-subheading font-semibold text-foreground">scanXlab</SheetTitle>
          <SheetDescription className="sr-only">Site navigation</SheetDescription>
        </div>

        <div className="flex-1 space-y-1 px-3 py-3">
          {isLandingPage ? (
            <>
              {LANDING_LINKS.map((l) => (
                <Link key={l.href} href={l.href} onClick={close} className={cn(row, 'text-muted-foreground hover:bg-accent hover:text-foreground')}>
                  {l.label}
                </Link>
              ))}
              <div className="my-3 h-px bg-border" />
              {isAuthenticated ? (
                <Link href="/home" onClick={close} className={cn(row, 'border border-border text-foreground')}>
                  Dashboard
                </Link>
              ) : (
                <div className="space-y-2">
                  <Link
                    href="/auth?mode=signin"
                    onClick={(e) => { close(); onAuthNavigate('/auth?mode=signin')(e); }}
                    className={cn(row, 'justify-center text-muted-foreground hover:bg-accent hover:text-foreground')}
                  >
                    Log in
                  </Link>
                  <Link
                    href="/auth?mode=signin"
                    onClick={(e) => { close(); onAuthNavigate('/auth?mode=signin')(e); }}
                    className={cn(row, 'justify-center bg-primary text-primary-foreground hover:bg-primary/90')}
                  >
                    Sign in
                  </Link>
                </div>
              )}
            </>
          ) : (
            <>
              {isAuthenticated && user && (
                <div className="mb-2 flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-3">
                  <ProfileAvatar name={name} size={32} />
                  <div className="min-w-0">
                    <div className="truncate text-body font-semibold text-foreground">@{name}</div>
                    <div className="truncate text-caption text-muted-foreground">{user.email}</div>
                  </div>
                </div>
              )}

              <Link
                href={isAuthenticated ? '/home' : '/'}
                onClick={close}
                aria-current={pathname === '/home' || pathname === '/' ? 'page' : undefined}
                className={cn(row, pathname === '/home' || pathname === '/' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}
              >
                <Home className="h-4 w-4" aria-hidden /> Home
              </Link>

              {NAV_MODULES.map((mod) => (
                <div key={mod.id} className="pt-3">
                  <div className="px-3 pb-1 text-label text-muted-foreground">{mod.label}</div>
                  {mod.items?.map(({ href, label, icon: Icon, badge }) => {
                    const active = isActivePath(pathname, href);
                    return (
                      <Link
                        key={href}
                        href={href}
                        onClick={close}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          row,
                          'py-2',
                          active ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                        )}
                      >
                        <Icon className={cn('h-4 w-4 flex-shrink-0', active && 'text-brand-400')} aria-hidden />
                        <span className="flex-1">{label}</span>
                        {badge && <NavBadge>{badge}</NavBadge>}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </>
          )}
        </div>

        <div className="flex-shrink-0 space-y-3 border-t border-border px-3 py-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-label text-muted-foreground">Theme</span>
            <ThemeSegmented />
          </div>
          {isAuthenticated && !isLandingPage && (
            <button
              type="button"
              onClick={handleLogout}
              className={cn(row, 'w-full text-negative-400 hover:bg-negative-500/10')}
            >
              <LogOut className="h-4 w-4" aria-hidden /> Sign out
            </button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ── Main layout ──────────────────────────────────────────────────────────────

export function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const reduceMotion = useReducedMotion();
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [scrolled, setScrolled] = useState(false);

  const isAuthPage = pathname === '/auth' || pathname === '/login' || pathname === '/onboarding';
  const isLandingPage = pathname === '/';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => { setMobileOpen(false); }, [pathname]);

  // Sign-in navigation plays the landing page's exit animation first.
  const handleAuthNavigation = (targetUrl: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    setTimeout(() => {
      if (isLandingPage) window.dispatchEvent(new Event('premium-auth-exit'));
      setTimeout(() => router.push(targetUrl), 150);
    }, 120);
  };

  const solidHeader = scrolled || !isLandingPage;

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only fixed left-3 top-3 z-[100] rounded-md bg-primary px-3 py-2 text-body font-medium text-primary-foreground focus:not-sr-only"
      >
        Skip to content
      </a>

      {/* ══ HEADER ═════════════════════════════════════════════════════════ */}
      <header
        className={cn(
          'sticky top-0 z-40 w-full border-b transition-colors duration-200',
          solidHeader ? 'border-border bg-background/90 backdrop-blur' : 'border-transparent bg-transparent'
        )}
      >
        <div
          className={cn(
            'mx-auto flex w-full items-center gap-4 px-4 sm:px-6',
            isLandingPage ? 'h-16 max-w-7xl' : 'h-14 max-w-[1600px] gap-6'
          )}
        >
          {/* Brand */}
          <Link href="/" aria-label="scanXlab home" className="flex flex-shrink-0 items-center gap-2.5 rounded-md">
            <img src="/logo.png" alt="" className="h-8 w-8 rounded-lg" />
            <span className="hidden flex-col sm:flex">
              <span className="text-subheading font-semibold leading-5 tracking-tight text-foreground">scanXlab</span>
              <span className="mt-0.5 text-2xs font-medium leading-4 text-muted-foreground">Markets &amp; Wealth</span>
            </span>
          </Link>

          {/* Primary navigation */}
          {!isAuthPage && isLandingPage && (
            <nav aria-label="Primary" className="ml-6 hidden items-center gap-8 lg:flex">
              {LANDING_LINKS.map((l) => (
                <Link key={l.href} href={l.href} className="text-body font-medium text-muted-foreground transition-colors hover:text-foreground">
                  {l.label}
                </Link>
              ))}
            </nav>
          )}

          {!isAuthPage && !isLandingPage && (
            <nav aria-label="Primary" className="ml-6 hidden items-center lg:flex xl:ml-10">
              {NAV_MODULES.map((mod) => {
                const active = MODULE_MATCH[mod.id]?.(pathname) ?? false;
                if (MENU_MODULES.has(mod.id)) return <NavMenu key={mod.id} mod={mod} active={active} />;
                return (
                  <Link
                    key={mod.id}
                    href={mod.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(NAV_ITEM, active ? NAV_ACTIVE : NAV_INACTIVE)}
                  >
                    {mod.label}
                    {mod.badge && <NavBadge>{mod.badge}</NavBadge>}
                  </Link>
                );
              })}
            </nav>
          )}

          <div className="flex-1" />

          {/* Right cluster */}
          <div className="flex items-center gap-1">
            {!isAuthPage && !isLandingPage && <MarketSelector className="mr-1" />}
            <ThemeToggle />

            {!isAuthPage && isLandingPage && (
              <div className="ml-3 flex items-center gap-2">
                {isAuthenticated ? (
                  <Link
                    href="/home"
                    className="inline-flex h-9 items-center rounded-lg border border-border bg-card px-3.5 text-body font-medium text-foreground transition-colors hover:bg-accent"
                  >
                    Dashboard
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/auth?mode=signin"
                      onClick={handleAuthNavigation('/auth?mode=signin')}
                      className="hidden h-9 items-center rounded-lg px-3 text-body font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
                    >
                      Log in
                    </Link>
                    <Link
                      href="/auth?mode=signin"
                      onClick={handleAuthNavigation('/auth?mode=signin')}
                      className="inline-flex h-9 items-center rounded-lg bg-primary px-3.5 text-body font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                    >
                      Sign in
                    </Link>
                  </>
                )}
              </div>
            )}

            {!isAuthPage && !isLandingPage && (
              <>
                <NotificationsButton />
                <span aria-hidden className="mx-1 hidden h-5 w-px bg-border sm:block" />
                <UserMenu />
              </>
            )}

            {!isAuthPage && (
              <button
                ref={menuButtonRef}
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className={cn(ICON_BUTTON, 'ml-0.5 lg:hidden')}
              >
                <Menu className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden />
              </button>
            )}
          </div>
        </div>
      </header>

      {!isAuthPage && (
        <MobileNav
          open={mobileOpen}
          onOpenChange={setMobileOpen}
          returnFocusRef={menuButtonRef}
          isLandingPage={isLandingPage}
          onAuthNavigate={handleAuthNavigation}
        />
      )}

      {/* ══ CONTENT ════════════════════════════════════════════════════════ */}
      <main id="main-content" tabIndex={-1} className="relative flex flex-1 flex-col outline-none">
        <motion.div
          key={pathname}
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="flex flex-1 flex-col"
        >
          {children}
        </motion.div>
      </main>

      {/* ══ MOBILE TAB BAR ═════════════════════════════════════════════════ */}
      {!isLandingPage && !isAuthPage && (
        <>
          <nav
            aria-label="Primary mobile"
            className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-border bg-background/95 px-2 pt-1.5 backdrop-blur lg:hidden"
          >
            {MOBILE_TABS.map(({ href, icon: Icon, label }) => {
              const active = pathname === href || (href !== '/' && pathname.startsWith(href));
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative flex min-w-[48px] flex-col items-center gap-0.5 rounded-lg px-3 py-1.5 transition-colors',
                    active ? 'text-brand-400' : 'text-muted-foreground'
                  )}
                >
                  {active && <span aria-hidden className="absolute -top-1.5 h-0.5 w-8 rounded-full bg-brand-500" />}
                  <Icon className="h-5 w-5" strokeWidth={active ? 2 : 1.75} aria-hidden />
                  <span className="text-[11px] font-medium leading-none">{label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="mobile-bottom-spacer lg:hidden" />
        </>
      )}
    </div>
  );
}

```


## MarketSelector — `frontend/src/components/layout/MarketSelector.tsx`

```tsx
'use client';

import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

/**
 * Header market selector.
 *
 * Presentation only: India is the single supported market and is always the
 * selected one. US Markets is listed as planned and cannot be selected, so
 * nothing here touches routes, data fetching or any application state.
 */

// Windows has no flag emoji (they render as "IN"/"US" letters), so the flags
// are drawn as small inline SVGs.
function IndiaFlag({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 14" className={cn('h-3.5 w-5 shrink-0 rounded-[3px]', className)} aria-hidden>
      <rect width="20" height="14" fill="#fff" />
      <rect width="20" height="4.67" fill="#FF9933" />
      <rect y="9.33" width="20" height="4.67" fill="#138808" />
      <circle cx="10" cy="7" r="1.6" fill="none" stroke="#000080" strokeWidth="0.6" />
      <rect x="0.25" y="0.25" width="19.5" height="13.5" rx="2.5" fill="none" stroke="rgb(0 0 0 / 0.15)" strokeWidth="0.5" />
    </svg>
  );
}

function UsFlag({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 14" className={cn('h-3.5 w-5 shrink-0 rounded-[3px]', className)} aria-hidden>
      <rect width="20" height="14" fill="#fff" />
      {[0, 2, 4, 6, 8, 10, 12].map((y) => (
        <rect key={y} y={y} width="20" height="1" fill="#B22234" />
      ))}
      <rect width="9" height="7" fill="#3C3B6E" />
      <rect x="0.25" y="0.25" width="19.5" height="13.5" rx="2.5" fill="none" stroke="rgb(0 0 0 / 0.15)" strokeWidth="0.5" />
    </svg>
  );
}

export function MarketSelector({ className }: { className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Market: Indian Markets"
          className={cn(
            'group inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 text-body font-medium text-foreground transition-colors',
            'hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent',
            className
          )}
        >
          <IndiaFlag />
          <span className="hidden whitespace-nowrap xl:inline">Indian Markets</span>
          <ChevronDown
            aria-hidden
            className="h-3.5 w-3.5 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
          />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" sideOffset={6} className="w-64 p-1.5">
        <DropdownMenuLabel className="px-2 pb-1 pt-1.5 text-label text-muted-foreground">Market</DropdownMenuLabel>

        <DropdownMenuItem className="gap-2.5 rounded-md px-2 py-2 bg-accent" aria-current="true">
          <IndiaFlag />
          <span className="flex-1 text-body font-medium text-foreground">Indian Markets</span>
          <Check className="h-4 w-4 text-brand-400" aria-hidden />
        </DropdownMenuItem>

        <DropdownMenuItem
          disabled
          onSelect={(e) => e.preventDefault()}
          className="gap-2.5 rounded-md px-2 py-2 data-[disabled]:opacity-100"
        >
          <UsFlag className="opacity-60" />
          <span className="flex-1 text-body text-muted-foreground">US Markets</span>
          <span className="rounded border border-border px-1.5 py-0.5 text-caption text-muted-foreground">
            Coming Soon
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

```


## UserMenu — `frontend/src/components/layout/UserMenu.tsx`

```tsx
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, LineChart, BookOpen, Settings, LogOut, Home, LayoutDashboard } from 'lucide-react';
import { useAuth } from '@/context/AuthProvider';
import { useToast } from '@/hooks/use-toast';
import { profileInitial } from '@/lib/auth/types';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const USER_LINKS = [
  { href: '/home',       icon: Home,            label: 'Home'      },
  { href: '/markets',    icon: LayoutDashboard, label: 'Markets'   },
  { href: '/journal',    icon: BookOpen,        label: 'Journal'   },
  { href: '/analytics',  icon: LineChart,       label: 'Analytics' },
  { href: '/settings',   icon: Settings,        label: 'Settings'  },
];

export function ProfileAvatar({ name, size = 28 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className="inline-flex flex-shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
    >
      {profileInitial(name)}
    </span>
  );
}

export function UserMenu() {
  const { user, isAuthenticated, logout } = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  if (!isAuthenticated || !user) {
    // Private beta: no "Get Started" — there is nothing to sign up for.
    return (
      <Link
        href="/auth?mode=signin"
        className="inline-flex h-9 items-center rounded-lg bg-primary px-3.5 text-body font-medium text-primary-foreground transition-colors hover:bg-primary/90"
      >
        Sign in
      </Link>
    );
  }

  const name = user.username ?? 'Account';

  const handleLogout = async () => {
    await logout();
    toast({ title: 'Signed out', description: 'See you next time.' });
    router.replace('/');
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Account menu for ${name}`}
          className="group inline-flex h-9 items-center gap-2 rounded-lg pl-1 pr-2 transition-colors hover:bg-foreground/[0.06] data-[state=open]:bg-foreground/[0.06]"
        >
          <ProfileAvatar name={name} />
          <span className="hidden max-w-[110px] truncate text-body font-medium text-foreground xl:block">
            {name}
          </span>
          <ChevronDown
            aria-hidden
            className="h-3.5 w-3.5 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
          />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-60 p-1.5">
        <DropdownMenuLabel className="flex items-center gap-3 px-2 py-2">
          <ProfileAvatar name={name} size={32} />
          <span className="min-w-0">
            <span className="block truncate text-body font-semibold text-foreground">@{name}</span>
            <span className="block truncate text-caption font-normal text-muted-foreground">{user.email}</span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-border" />
        {USER_LINKS.map(({ href, icon: Icon, label }) => (
          <DropdownMenuItem key={href} asChild className="gap-2.5 rounded-md px-2 py-2 text-body">
            <Link href={href}>
              <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
              {label}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator className="bg-border" />
        <DropdownMenuItem
          onSelect={handleLogout}
          className="gap-2.5 rounded-md px-2 py-2 text-body text-negative-400 focus:bg-negative-500/10 focus:text-negative-400"
        >
          <LogOut className="h-4 w-4" aria-hidden />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

```


## nav-config — `frontend/src/components/layout/nav-config.ts`

```ts
import {
  LayoutDashboard, Activity, Globe, TrendingUp, ScanLine, Filter, Waves, BookMarked, Layers,
  RotateCcw, PieChart, BookOpen, History, LineChart, Brain, Landmark, Sparkles, Briefcase, Radar,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: any;
  desc: string;
  badge?: string;
  /** Optional group heading rendered above this item (e.g. "Live Overview").
   * Items sharing a section value are grouped together; items without one
   * render as a single flat list — same component, two layouts. */
  section?: string;
}

export interface NavModule {
  id: string;
  label: string;
  href: string;
  /** Small status tag shown beside the label in the top bar (e.g. "Beta"). */
  badge?: string;
  items?: NavItem[];
}

export const NAV_MODULES: NavModule[] = [
  {
    id: 'markets',
    label: 'Markets',
    href: '/markets',
    items: [
      { href: '/markets',          label: 'Mission Control', icon: Radar,          desc: 'Institutional market overview', badge: 'Live', section: 'Live Overview' },
      { href: '/markets/pulse',    label: 'Market Pulse',    icon: Activity,       desc: 'AI narrative and sentiment engine', section: 'Live Overview' },
      { href: '/markets/movers',   label: 'Top Movers Pro',  icon: TrendingUp,     desc: 'Momentum, volume and opportunities', badge: 'Popular', section: 'Discovery' },
      { href: '/markets/sectors',  label: 'Sector Rotation', icon: RotateCcw,      desc: 'Capital flow and sector leadership', section: 'Discovery' },
      { href: '/markets/macro',    label: 'Macro Intel',     icon: Globe,          desc: 'Geopolitics, central banks and risk events', section: 'Macro Intelligence' },
    ],
  },
  {
    id: 'screener',
    label: 'Screener',
    href: '/screener',
    items: [
      { href: '/screener',              label: 'Technical Screener', icon: Filter,     desc: 'RSI, EMA %, MACD distance'     },
      { href: '/screener/smc',          label: 'SMC Scanner',        icon: Layers,     desc: 'BOS, CHoCH, demand zones'      },
      { href: '/screener/volume',       label: 'Volume Surge',       icon: Waves,      desc: 'Per-surge history & stats'     },
      { href: '/screener/fvg',          label: 'FVG Scanner',        icon: ScanLine,   desc: 'ICT fair value gaps scored'    },
      { href: '/screener/watchlists',   label: 'Smart Watchlists',   icon: BookMarked, desc: 'Track picks across scanners'   },
    ],
  },
  {
    id: 'sector-xpert',
    label: 'Sector Xpert',
    href: '/sector-xpert',
    badge: 'Beta',
    items: [
      { href: '/sector-xpert', label: 'Sector Xpert', icon: PieChart, desc: 'Explore India\'s market sectors & leadership', badge: 'Beta' },
    ],
  },
  {
    id: 'portfolio',
    label: 'Portfolio',
    href: '/portfolio',
    items: [
      { href: '/portfolio', label: 'Portfolio Optimizer', icon: Briefcase, desc: 'Analyze or build your portfolio', badge: 'New' },
    ],
  },
  {
    id: 'workspace',
    label: 'Workspace',
    href: '/workspace',
    items: [
      { href: '/journal',             label: 'Trading Journal',       icon: BookOpen,  desc: 'Log and review all trades'       },
      { href: '/journal/equity',      label: 'Equity Journal',        icon: Landmark,  desc: 'Long-term holdings, IPOs & notes' },
      { href: '/workspace/history',   label: 'Trade History',         icon: History,   desc: 'Full trade history & filters'    },
      { href: '/analytics',           label: 'Performance Analytics', icon: LineChart, desc: 'PnL, win rate & deep stats'      },
    ],
  },
  {
    id: 'ai-copilot',
    label: 'scanXlab Copilot',
    href: '/ai-copilot',
    items: [
      { href: '/ai-copilot', label: 'scanXlab Copilot', icon: Brain, desc: 'Your all-in-one AI financial analyst', badge: 'AI' }
    ],
  },
];

export const MOBILE_TABS = [
  { href: '/home',        label: 'Home',      icon: LayoutDashboard },
  { href: '/markets',     label: 'Markets',   icon: Activity        },
  { href: '/screener',    label: 'Screener',  icon: ScanLine        },
  { href: '/ai-copilot',  label: 'AI',        icon: Sparkles        },
  { href: '/journal',     label: 'Journal',   icon: BookOpen        },
];

/** Groups items by `section`, preserving first-seen order for both the
 * sections themselves and the items inside each. Items without a `section`
 * collect under a single unlabeled group, so a module with 1-2 flat items
 * renders as a plain list — grouping is opt-in per item. */
export function groupBySection(items: NavItem[]): { section: string | null; items: NavItem[] }[] {
  const order: (string | null)[] = [];
  const buckets = new Map<string | null, NavItem[]>();
  for (const item of items) {
    const key = item.section ?? null;
    if (!buckets.has(key)) { buckets.set(key, []); order.push(key); }
    buckets.get(key)!.push(item);
  }
  return order.map((section) => ({ section, items: buckets.get(section)! }));
}

/** Tone for each nav badge, keyed by what the badge MEANS — "Live" is green
 * everywhere and nothing else competes with it. */
export const NAV_BADGE_TONE: Record<string, string> = {
  Live:    'border-positive-500/30 bg-positive-500/10 text-positive-400',
  New:     'border-brand-500/30 bg-brand-500/10 text-brand-400',
  AI:      'border-brand-500/30 bg-brand-500/10 text-brand-400',
  Beta:    'border-border bg-muted text-muted-foreground',
  Popular: 'border-warning-500/30 bg-warning-500/10 text-warning-400',
};
export const NAV_BADGE_FALLBACK = 'border-border bg-muted text-muted-foreground';

```


## AuthGuard — `frontend/src/components/auth/AuthGuard.tsx`

```tsx
'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthProvider';

interface AuthGuardProps {
  children: React.ReactNode;
}

/** Protects routes — redirects unauthenticated users to sign in */
export function AuthGuard({ children }: AuthGuardProps) {
  const { isAuthenticated, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!isAuthenticated) {
      router.replace('/auth?mode=signin');
    }
  }, [isAuthenticated, loading, router]);

  if (loading) return null;
  if (!isAuthenticated) return null;

  return <>{children}</>;
}

```


## SessionGate — `frontend/src/components/auth/SessionGate.tsx`

```tsx
'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthProvider';

/**
 * Global session gate:
 * - Redirects authenticated users away from auth pages → /home
 * - Redirects authenticated users from landing / → /home
 */
export function SessionGate({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const isAuthRoute =
    pathname === '/auth' ||
    pathname === '/login' ||
    pathname === '/onboarding' ||
    pathname.startsWith('/auth');

  // Redirect authenticated users away from auth pages
  useEffect(() => {
    if (loading) return;
    if (!isAuthenticated) return;
    if (isAuthRoute) {
      router.replace('/');
    }
  }, [isAuthenticated, loading, isAuthRoute, router]);

  return <>{children}</>;
}

```
