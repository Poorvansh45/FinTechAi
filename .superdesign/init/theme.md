# Theme

## Compact design constraints

Approved: charcoal + steel-blue. Dark canvas #0A0B0D; card #101215; raised #161A1E; border #22262C; primary text/CTA #E8EAED; secondary text #9BA2AC; accent #6EA8FE; positive #34D399; negative #F26B77; warning #E5B567. Light canvas #F6F8FA, white cards, ink #181D24, accessible steel-blue #265B97. Use semantic tokens, not copied reference colours.

IBM Plex Sans body and IBM Plex Mono figures (next/font). Title 24px/32px; body 14px/22px; caption 12px. Base radius 8px, control 6px, existing cards 8–12px. Tailwind spacing scale. Breakpoints sm640/md768/lg1024/xl1280/2xl1536. Flat borders, no coloured glows. Theme storage nivro-theme; fresh visitors dark; existing system/light choices retained.

## Raw source


## tailwind.config — `frontend/tailwind.config.ts`

```ts
import type {Config} from 'tailwindcss';

/**
 * scanXlab design tokens
 * ───────────────────
 * Every colour below resolves to a CSS variable defined in `src/app/globals.css`
 * (`:root` = light, `.dark` = dark), so one class — `bg-neutral-900`,
 * `text-brand-400`, `border-border` — renders correctly in BOTH themes.
 *
 *   neutral   surfaces, borders and the text hierarchy
 *             950 page · 900 card · 850 inset/raised · 800 hairline & subtle fill
 *             700 strong border · 600 faint text · 500 subtle · 400 muted
 *             300 body · 200–50 primary text
 *   brand     the single interactive accent (links, primary actions, focus)
 *   positive  gains / success      negative  losses / errors / destructive
 *   warning   caution
 *
 * The semantic shadcn tokens (background, card, muted, border …) are aliases of
 * these same scales, so there is exactly one palette to tune.
 */

const rgb = (variable: string) => `rgb(var(--${variable}) / <alpha-value>)`;

const scale = (name: string, shades: Array<number | string>) =>
  Object.fromEntries(shades.map((s) => [String(s), rgb(`${name}-${s}`)]));

const NEUTRAL_SHADES = [50, 100, 200, 250, 300, 400, 500, 600, 650, 700, 800, 850, 900, 950];
const ACCENT_SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

const neutral = scale('neutral', NEUTRAL_SHADES);
const brand = scale('brand', ACCENT_SHADES);
const positive = scale('positive', ACCENT_SHADES);
const negative = scale('negative', ACCENT_SHADES);
const warning = scale('warning', ACCENT_SHADES);

const sans = [
  'var(--font-sans)',
  'ui-sans-serif',
  'system-ui',
  '-apple-system',
  'Segoe UI',
  'Roboto',
  'Helvetica Neue',
  'Arial',
  'sans-serif',
];
const mono = [
  'var(--font-mono)',
  'ui-monospace',
  'SFMono-Regular',
  'Menlo',
  'Consolas',
  'monospace',
];

export default {
  darkMode: ['class'],
  // Scan all of src: AuthProvider (src/context) renders the app-wide loading screen
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    container: {
      center: true,
      padding: '1rem',
      screens: {
        '2xl': '1200px',
      },
    },
    extend: {
      fontFamily: {
        sans,
        mono,
        // Legacy keys kept so any existing `font-body` / `font-code` still resolve.
        body: sans,
        headline: sans,
        code: mono,
      },
      fontSize: {
        // 11px floor for captions / badges — nothing in the UI should be smaller.
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],

        // Semantic type scale (use these in new / rewritten components).
        //   display    landing hero only
        //   title      page title (one per page)
        //   heading    section heading
        //   subheading card / panel title
        //   body       default UI text
        //   label      form labels, table headers, KPI captions (sentence case)
        //   caption    helper text, timestamps, legal / informational copy
        display: [
          'clamp(2.25rem, 1.4rem + 3vw, 3.5rem)',
          { lineHeight: '1.06', letterSpacing: '-0.03em', fontWeight: '600' },
        ],
        title: ['1.5rem', { lineHeight: '2rem', letterSpacing: '-0.02em', fontWeight: '600' }],
        heading: ['1.0625rem', { lineHeight: '1.5rem', letterSpacing: '-0.01em', fontWeight: '600' }],
        subheading: ['0.9375rem', { lineHeight: '1.375rem', letterSpacing: '-0.005em', fontWeight: '600' }],
        body: ['0.875rem', { lineHeight: '1.375rem' }],
        label: ['0.75rem', { lineHeight: '1rem', fontWeight: '500' }],
        caption: ['0.75rem', { lineHeight: '1.0625rem' }],
      },
      colors: {
        // ── Semantic scales (theme-aware) ─────────────────────────────────
        neutral,
        brand,
        positive,
        negative,
        warning,

        // ── Legacy hue names → semantic scales ────────────────────────────
        // Source has been migrated to the names above; these aliases only
        // protect classes assembled dynamically or pasted from elsewhere.
        gray: neutral,
        slate: neutral,
        zinc: neutral,
        indigo: brand,
        violet: brand,
        purple: brand,
        fuchsia: brand,
        pink: brand,
        blue: brand,
        sky: brand,
        cyan: brand,
        teal: brand,
        emerald: positive,
        green: positive,
        red: negative,
        rose: negative,
        amber: warning,
        yellow: warning,
        orange: warning,

        // ── shadcn semantic tokens ────────────────────────────────────────
        background: rgb('background'),
        foreground: rgb('foreground'),
        card: {
          DEFAULT: rgb('card'),
          foreground: rgb('card-foreground'),
        },
        popover: {
          DEFAULT: rgb('popover'),
          foreground: rgb('popover-foreground'),
        },
        primary: {
          DEFAULT: rgb('primary'),
          foreground: rgb('primary-foreground'),
        },
        secondary: {
          DEFAULT: rgb('secondary'),
          foreground: rgb('secondary-foreground'),
        },
        muted: {
          DEFAULT: rgb('muted'),
          foreground: rgb('muted-foreground'),
        },
        accent: {
          DEFAULT: rgb('accent'),
          foreground: rgb('accent-foreground'),
        },
        destructive: {
          DEFAULT: rgb('destructive'),
          foreground: rgb('destructive-foreground'),
        },
        border: rgb('border'),
        input: rgb('input'),
        ring: rgb('ring'),
        chart: {
          '1': rgb('chart-1'),
          '2': rgb('chart-2'),
          '3': rgb('chart-3'),
          '4': rgb('chart-4'),
          '5': rgb('chart-5'),
        },
        sidebar: {
          DEFAULT: rgb('sidebar-background'),
          foreground: rgb('sidebar-foreground'),
          primary: rgb('sidebar-primary'),
          'primary-foreground': rgb('sidebar-primary-foreground'),
          accent: rgb('sidebar-accent'),
          'accent-foreground': rgb('sidebar-accent-foreground'),
          border: rgb('sidebar-border'),
          ring: rgb('sidebar-ring'),
        },
      },
      borderRadius: {
        // 8px base. Cards use `xl` (12px); controls use `lg`/`md`. Pills are
        // reserved for avatars, dots and switches.
        xl: 'calc(var(--radius) + 4px)',
        '2xl': 'calc(var(--radius) + 8px)',
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      boxShadow: {
        // Elevation is expressed with borders first; shadows are deliberately
        // soft, neutral and rare — no coloured glows.
        sm: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
        DEFAULT: '0 1px 3px 0 rgb(0 0 0 / 0.08), 0 1px 2px -1px rgb(0 0 0 / 0.06)',
        md: '0 4px 10px -2px rgb(0 0 0 / 0.10), 0 2px 4px -2px rgb(0 0 0 / 0.06)',
        lg: '0 10px 24px -6px rgb(0 0 0 / 0.16), 0 4px 8px -4px rgb(0 0 0 / 0.08)',
        xl: '0 16px 36px -8px rgb(0 0 0 / 0.20), 0 6px 12px -6px rgb(0 0 0 / 0.10)',
        '2xl': '0 24px 56px -12px rgb(0 0 0 / 0.28)',
      },
      keyframes: {
        'banner-shift': {
          '0%': { backgroundPosition: '0% 50%' },
          '100%': { backgroundPosition: '200% 50%' },
        },
        'accordion-down': {
          from: {
            height: '0',
          },
          to: {
            height: 'var(--radix-accordion-content-height)',
          },
        },
        'accordion-up': {
          from: {
            height: 'var(--radix-accordion-content-height)',
          },
          to: {
            height: '0',
          },
        },
      },
      animation: {
        'banner-shift': 'banner-shift 12s linear infinite',
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
} satisfies Config;

```


## globals — `frontend/src/app/globals.css`

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

/* ═══════════════════════════════════════════════════════════════════════════
   SCANXLAB DESIGN TOKENS
   ───────────────────────────────────────────────────────────────────────────
   Colours are stored as space-separated RGB channels so Tailwind can apply
   opacity modifiers (`bg-brand-500/10`, `border-border/60`). Two themes:

     :root  → light  ("paper": cool off-white page, white cards, ink text)
     .dark  → dark   ("ink":   charcoal page, raised surfaces, soft text)

   Both are designed independently — values are not simple inversions. The
   NEUTRAL scale is role-based (same role, different value per theme):
     950 page · 900 card · 850 inset/raised · 800 hairline + subtle fill
     700 strong border · 650 input border · 600 faint text · 500 subtle text
     400 muted text · 300 body text · 200–50 primary text
   ═══════════════════════════════════════════════════════════════════════════ */

@layer base {
  :root {
    color-scheme: light;

    /* neutral — cool paper */
    --neutral-50: 17 21 27;
    --neutral-100: 24 29 36;
    --neutral-200: 34 40 49;
    --neutral-250: 44 51 61;
    --neutral-300: 56 65 77;
    --neutral-400: 79 89 103;
    --neutral-500: 97 108 122;
    --neutral-600: 101 112 126;
    --neutral-650: 184 193 204;
    --neutral-700: 210 217 226;
    --neutral-800: 226 231 237;
    --neutral-850: 238 242 246;
    --neutral-900: 255 255 255;
    --neutral-950: 246 248 250;

    /* brand — steel blue (the single interactive accent) */
    --brand-50: 18 43 75;
    --brand-100: 22 52 90;
    --brand-200: 27 64 109;
    --brand-300: 32 78 132;
    --brand-400: 38 91 151;
    --brand-500: 49 106 174;
    --brand-600: 41 95 159;
    --brand-700: 33 78 133;
    --brand-800: 212 228 248;
    --brand-900: 231 240 252;
    --brand-950: 243 247 253;

    /* positive — gains, success */
    --positive-50: 5 58 40;
    --positive-100: 6 74 51;
    --positive-200: 7 92 63;
    --positive-300: 8 101 71;
    --positive-400: 8 108 76;
    --positive-500: 18 150 106;
    --positive-600: 10 117 82;
    --positive-700: 8 95 66;
    --positive-800: 207 239 224;
    --positive-900: 227 246 236;
    --positive-950: 240 250 245;

    /* negative — losses, errors, destructive */
    --negative-50: 74 16 13;
    --negative-100: 94 21 17;
    --negative-200: 117 27 22;
    --negative-300: 142 34 28;
    --negative-400: 166 41 35;
    --negative-500: 201 58 51;
    --negative-600: 176 47 40;
    --negative-700: 142 36 31;
    --negative-800: 248 214 211;
    --negative-900: 251 230 228;
    --negative-950: 253 241 240;

    /* warning — caution */
    --warning-50: 61 37 3;
    --warning-100: 78 47 4;
    --warning-200: 99 59 5;
    --warning-300: 122 72 7;
    --warning-400: 143 85 9;
    --warning-500: 217 142 18;
    --warning-600: 184 112 8;
    --warning-700: 143 85 9;
    --warning-800: 251 233 196;
    --warning-900: 253 241 218;
    --warning-950: 254 248 236;

    /* semantic aliases (shadcn contract) */
    --background: var(--neutral-950);
    --foreground: var(--neutral-100);
    --card: var(--neutral-900);
    --card-foreground: var(--neutral-100);
    --popover: var(--neutral-900);
    --popover-foreground: var(--neutral-100);
    --primary: var(--neutral-100);
    --primary-foreground: var(--neutral-950);
    --secondary: var(--neutral-850);
    --secondary-foreground: var(--neutral-200);
    --muted: var(--neutral-850);
    --muted-foreground: var(--neutral-400);
    --accent: var(--neutral-850);
    --accent-foreground: var(--neutral-100);
    --destructive: var(--negative-600);
    --destructive-foreground: 255 255 255;
    --border: var(--neutral-800);
    --input: var(--neutral-650);
    --ring: var(--brand-500);

    --chart-1: var(--brand-500);
    --chart-2: var(--positive-500);
    --chart-3: var(--warning-500);
    --chart-4: var(--negative-500);
    --chart-5: var(--neutral-500);

    --sidebar-background: var(--neutral-900);
    --sidebar-foreground: var(--neutral-400);
    --sidebar-primary: var(--brand-600);
    --sidebar-primary-foreground: 255 255 255;
    --sidebar-accent: var(--neutral-850);
    --sidebar-accent-foreground: var(--neutral-100);
    --sidebar-border: var(--neutral-800);
    --sidebar-ring: var(--brand-500);

    --radius: 0.5rem;
    --anchor-offset: 5rem;
  }

  .dark {
    color-scheme: dark;

    /* neutral — charcoal */
    --neutral-50: 244 245 247;
    --neutral-100: 232 234 237;
    --neutral-200: 217 221 226;
    --neutral-250: 201 207 215;
    --neutral-300: 182 190 200;
    --neutral-400: 155 162 172;
    --neutral-500: 139 147 159;
    --neutral-600: 125 134 147;
    --neutral-650: 65 73 85;
    --neutral-700: 47 54 64;
    --neutral-800: 34 38 44;
    --neutral-850: 22 26 30;
    --neutral-900: 16 18 21;
    --neutral-950: 10 11 13;

    --brand-50: 232 242 255;
    --brand-100: 214 231 254;
    --brand-200: 184 213 253;
    --brand-300: 143 187 249;
    --brand-400: 110 168 254;
    --brand-500: 88 148 227;
    --brand-600: 49 106 174;
    --brand-700: 41 88 143;
    --brand-800: 32 65 103;
    --brand-900: 23 44 68;
    --brand-950: 16 28 43;

    --positive-50: 233 251 243;
    --positive-100: 204 245 226;
    --positive-200: 157 234 202;
    --positive-300: 108 222 178;
    --positive-400: 52 211 153;
    --positive-500: 43 184 133;
    --positive-600: 22 131 94;
    --positive-700: 18 108 79;
    --positive-800: 16 86 64;
    --positive-900: 13 62 47;
    --positive-950: 9 37 29;

    --negative-50: 254 240 242;
    --negative-100: 252 219 223;
    --negative-200: 249 184 192;
    --negative-300: 246 150 162;
    --negative-400: 242 107 119;
    --negative-500: 225 81 96;
    --negative-600: 185 54 67;
    --negative-700: 150 43 54;
    --negative-800: 116 34 43;
    --negative-900: 81 25 31;
    --negative-950: 47 16 20;

    --warning-50: 253 247 234;
    --warning-100: 249 234 204;
    --warning-200: 243 215 166;
    --warning-300: 236 197 128;
    --warning-400: 229 181 103;
    --warning-500: 207 156 71;
    --warning-600: 166 118 43;
    --warning-700: 133 92 31;
    --warning-800: 101 68 24;
    --warning-900: 72 48 19;
    --warning-950: 42 28 13;

    /* In dark, floating surfaces sit one step above cards so they separate. */
    --popover: var(--neutral-850);
    --secondary-foreground: var(--neutral-100);
    --muted-foreground: var(--neutral-400);
    --accent: var(--neutral-800);
    --input: var(--neutral-650);
    --ring: var(--brand-400);
    --sidebar-accent: var(--neutral-850);
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   BASE
   ═══════════════════════════════════════════════════════════════════════════ */

@layer base {
  * {
    @apply border-border;
    box-sizing: border-box;
    scrollbar-width: thin;
    scrollbar-color: rgb(var(--neutral-650)) transparent;
  }

  html {
    scroll-behavior: smooth;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    -webkit-text-size-adjust: 100%;
    text-size-adjust: 100%;
    text-rendering: optimizeLegibility;
  }

  body {
    @apply bg-background font-sans text-foreground antialiased;
    min-height: 100vh;
    min-height: 100dvh;
    -webkit-overflow-scrolling: touch;
    /* Safe area for iPhone notch / home indicator */
    padding-bottom: env(safe-area-inset-bottom);
  }

  h1, h2, h3, h4 {
    text-wrap: balance;
  }

  ::selection {
    background: rgb(var(--brand-500) / 0.28);
  }

  /* Financial figures: tabular so columns of numbers line up. */
  .tabular-nums,
  .font-mono {
    font-variant-numeric: tabular-nums lining-nums;
    font-feature-settings: 'tnum' 1, 'lnum' 1;
  }

  /* Keyboard focus: one consistent, visible ring everywhere. */
  :where(a, button, [role='button'], [tabindex]):focus-visible {
    outline: 2px solid rgb(var(--ring));
    outline-offset: 2px;
  }
  input:focus-visible,
  select:focus-visible,
  textarea:focus-visible {
    outline: none;
    box-shadow: 0 0 0 3px rgb(var(--ring) / 0.28) !important;
    border-color: rgb(var(--ring)) !important;
  }

  /* Native form controls follow the active theme. */
  select {
    cursor: pointer;
  }
  option {
    background-color: rgb(var(--popover));
    color: rgb(var(--popover-foreground));
  }
  input[type='date'],
  input[type='time'],
  input[type='datetime-local'] {
    color: rgb(var(--foreground));
  }
  input[type='checkbox'],
  input[type='radio'],
  input[type='range'] {
    accent-color: rgb(var(--brand-600));
  }
  input:-webkit-autofill,
  input:-webkit-autofill:focus {
    -webkit-box-shadow: 0 0 0 1000px rgb(var(--card)) inset !important;
    -webkit-text-fill-color: rgb(var(--foreground)) !important;
    caret-color: rgb(var(--foreground));
  }

  ::-webkit-scrollbar {
    width: 8px;
    height: 8px;
  }
  ::-webkit-scrollbar-track {
    background: transparent;
  }
  ::-webkit-scrollbar-thumb {
    background: rgb(var(--neutral-650));
    border-radius: 99px;
    border: 2px solid transparent;
    background-clip: content-box;
  }
  ::-webkit-scrollbar-thumb:hover {
    background: rgb(var(--neutral-600));
    background-clip: content-box;
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   COMPONENT CLASSES
   Flat, token-driven replacements for the old glass / glow classes that many
   pages still reference. Same names, no blur, no glow, no lift.
   ═══════════════════════════════════════════════════════════════════════════ */

@layer components {
  .glass,
  .glass-card,
  .kpi-card {
    background: rgb(var(--card));
    border: 1px solid rgb(var(--border));
    border-radius: var(--radius);
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }
  .glass-card:hover,
  .kpi-card:hover {
    border-color: rgb(var(--neutral-700));
  }

  .terminal-row-hover {
    transition: background-color 0.12s ease;
  }
  .terminal-row-hover:hover {
    background: rgb(var(--foreground) / 0.04);
  }

  .trade-row {
    transition: background-color 0.12s ease, border-color 0.12s ease;
    border-left: 2px solid transparent;
  }
  .trade-row:hover {
    background: rgb(var(--foreground) / 0.04);
    border-left-color: rgb(var(--brand-500));
  }

  .skeleton {
    background: linear-gradient(
      90deg,
      rgb(var(--foreground) / 0.05) 0%,
      rgb(var(--foreground) / 0.1) 50%,
      rgb(var(--foreground) / 0.05) 100%
    );
    background-size: 200% 100%;
    animation: shimmer 1.6s ease-in-out infinite;
    border-radius: 6px;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    border-radius: 6px;
    font-size: 0.75rem;
    line-height: 1.125rem;
    font-weight: 500;
    background: rgb(var(--brand-500) / 0.1);
    color: rgb(var(--brand-400));
    border: 1px solid rgb(var(--brand-500) / 0.25);
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }
  .chip:hover,
  .chip.active {
    background: rgb(var(--brand-500) / 0.18);
    border-color: rgb(var(--brand-500) / 0.4);
  }

  /* Gains / losses: colour is always paired with a sign or arrow in the UI. */
  .profit {
    color: rgb(var(--positive-400));
  }
  .loss {
    color: rgb(var(--negative-400));
  }
  .profit-badge,
  .loss-badge {
    border-radius: 6px;
    padding: 1px 7px;
    font-size: 0.75rem;
    line-height: 1.125rem;
    font-weight: 600;
    border: 1px solid transparent;
  }
  .profit-badge {
    background: rgb(var(--positive-500) / 0.12);
    color: rgb(var(--positive-400));
    border-color: rgb(var(--positive-500) / 0.25);
  }
  .loss-badge {
    background: rgb(var(--negative-500) / 0.12);
    color: rgb(var(--negative-400));
    border-color: rgb(var(--negative-500) / 0.25);
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   KEYFRAMES + UTILITIES
   ═══════════════════════════════════════════════════════════════════════════ */

@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
@keyframes fadeUp {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes marquee {
  0% { transform: translateX(0); }
  100% { transform: translateX(-50%); }
}
@keyframes showcaseShift {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes drawLine {
  from { stroke-dashoffset: 600; }
  to { stroke-dashoffset: 0; }
}
@keyframes floatDot {
  0% { transform: translate(20px, 95px); }
  50% { transform: translate(140px, 85px); }
  100% { transform: translate(260px, 28px); }
}
@keyframes typeFade {
  0%, 100% { opacity: 0.3; }
  50% { opacity: 1; }
}
@keyframes pricePulse {
  0%, 100% { background-color: rgb(var(--positive-500) / 0.05); }
  50% { background-color: rgb(var(--positive-500) / 0.16); }
}
@keyframes heroFadeUp {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes heroScaleIn {
  from { opacity: 0; transform: scale(0.985) translateY(8px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}
@keyframes workspacePulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
}

@layer utilities {
  .animate-fadeUp { animation: fadeUp 0.35s ease forwards; }
  .animate-fadeIn { animation: fadeIn 0.25s ease forwards; }
  .animate-marquee {
    display: flex;
    width: max-content;
    animation: marquee 40s linear infinite;
  }
  .animate-marquee:hover { animation-play-state: paused; }
  .animate-showcaseShift { animation: showcaseShift 320ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }
  .animate-draw {
    stroke-dasharray: 600;
    animation: drawLine 6s cubic-bezier(0.16, 1, 0.3, 1) infinite alternate;
  }
  .animate-dot { animation: floatDot 6s cubic-bezier(0.16, 1, 0.3, 1) infinite alternate; }
  .animate-typeFade { animation: typeFade 3s ease-in-out infinite; }
  .animate-pulseGreen { animation: pricePulse 2s infinite ease-in-out; }
  .animate-workspace-pulse { animation: workspacePulse 2s infinite ease-in-out; }

  .animate-hero-headline { animation: heroFadeUp 0.7s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
  .animate-hero-subheadline {
    opacity: 0;
    animation: heroFadeUp 0.7s cubic-bezier(0.16, 1, 0.3, 1) 0.12s forwards;
  }
  .animate-hero-ctas {
    opacity: 0;
    animation: heroFadeUp 0.7s cubic-bezier(0.16, 1, 0.3, 1) 0.24s forwards;
  }
  .animate-hero-preview {
    opacity: 0;
    animation: heroScaleIn 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.36s forwards;
  }

  /* Brand accent text. Previously a violet→blue gradient; now a flat colour. */
  .gradient-text {
    color: rgb(var(--brand-400));
  }

  .glow-active {
    box-shadow: 0 0 0 1px rgb(var(--brand-500) / 0.5);
  }

  .scrollbar-none {
    scrollbar-width: none;
    -ms-overflow-style: none;
  }
  .scrollbar-none::-webkit-scrollbar { display: none; }

  .anchor-offset { scroll-margin-top: var(--anchor-offset); }
}

/* ═══════════════════════════════════════════════════════════════════════════
   MOBILE
   ═══════════════════════════════════════════════════════════════════════════ */

/* Horizontal scroll container for wide tables on small screens. */
.mobile-table-scroll {
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.mobile-table-scroll::-webkit-scrollbar { display: none; }

/* Bottom navigation spacer + safe area (iPhone home indicator). */
.mobile-bottom-spacer {
  height: calc(4rem + env(safe-area-inset-bottom));
}
.mobile-bottom-nav {
  padding-bottom: max(0.375rem, env(safe-area-inset-bottom));
}

/* Comfortable touch targets on very small screens (Apple HIG ≥ 44px is the
   goal for primary actions; 36px floor for dense controls). Zero specificity so
   any explicit sizing still wins. */
@media (max-width: 480px) {
  :where(button, [role='button']) {
    min-height: 36px;
  }
}

/* Charts: never clip axis labels / tooltips. */
.recharts-wrapper,
.recharts-surface {
  overflow: visible;
}

/* Legend labels take the series colour from Recharts' inline style, which is often too faint as text
   (the swatch keeps the series colour). Labels use the secondary text colour in both themes. */
.recharts-legend-item-text {
  color: rgb(var(--neutral-300)) !important;
}

/* ═══════════════════════════════════════════════════════════════════════════
   REDUCED MOTION
   ═══════════════════════════════════════════════════════════════════════════ */

@media (prefers-reduced-motion: reduce) {
  html {
    scroll-behavior: auto;
  }
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .animate-hero-subheadline,
  .animate-hero-ctas,
  .animate-hero-preview {
    opacity: 1;
  }
}

```


## theme-provider — `frontend/src/components/theme-provider.tsx`

```tsx
"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";

type ThemeProviderProps = React.ComponentProps<typeof NextThemesProvider>;

// Page-background colours, kept in sync with --neutral-950 in globals.css.
const THEME_COLOR = { light: "#F6F8FA", dark: "#0A0B0D" } as const;

/**
 * Keeps <meta name="theme-color"> matching the *effective* theme. The static
 * `viewport.themeColor` in layout.tsx only follows the OS setting, so without
 * this a user who picks "Light" on a dark-mode phone would keep a dark browser
 * bar around a light page.
 */
function ThemeColorSync() {
  const { resolvedTheme } = useTheme();

  React.useEffect(() => {
    if (resolvedTheme !== "light" && resolvedTheme !== "dark") return;
    const color = THEME_COLOR[resolvedTheme];
    document
      .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
      .forEach((m) => m.setAttribute("content", color));
  }, [resolvedTheme]);

  return null;
}

export function ThemeProvider({ children, ...props }: ThemeProviderProps) {
  return (
    <NextThemesProvider {...props}>
      <ThemeColorSync />
      {children}
    </NextThemesProvider>
  );
}

```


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
