/* scanXlab logo: the supplied S mark + the original wordmark (never redrawn).
 *
 * The artwork is light-on-dark, so a light page gets the `-light` files: same
 * shapes with the mark, wordmark and tagline in dark navy (the purple X is
 * unchanged). The theme class picks one.
 *
 *   lockup : symbol + wordmark          (navbar, sidebar, footer)
 *   full   : lockup + tagline           (login, large placements)
 *   symbol : icon only                  (compact spots)
 */
import { cn } from '@/lib/utils';

const ASSETS = {
  lockup: { dark: '/scanxlab-lockup.png', light: '/scanxlab-lockup-light.png', w: 1067, h: 170 },
  full: { dark: '/scanxlab-logo.png', light: '/scanxlab-logo-light.png', w: 1218, h: 202 },
  symbol: { dark: '/scanxlab-symbol.png', light: '/scanxlab-symbol-light.png', w: 512, h: 443 },
} as const;

export function BrandLogo({
  variant = 'lockup',
  className,
  priority = false,
}: {
  variant?: keyof typeof ASSETS;
  /** Set the height (e.g. `h-7`); width follows the original aspect ratio. */
  className?: string;
  priority?: boolean;
}) {
  const a = ASSETS[variant];
  const common = {
    width: a.w,
    height: a.h,
    alt: '',
    draggable: false,
    decoding: 'async' as const,
    loading: priority ? ('eager' as const) : ('lazy' as const),
  };
  return (
    <span className="inline-flex shrink-0" role="img" aria-label="scanXlab">
      <img src={a.light} {...common} className={cn('w-auto select-none dark:hidden', className)} />
      <img src={a.dark} {...common} className={cn('hidden w-auto select-none dark:block', className)} />
    </span>
  );
}
