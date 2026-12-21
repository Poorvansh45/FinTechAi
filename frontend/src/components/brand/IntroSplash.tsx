'use client';

/* First-load brand intro: "scan" -> X -> "lab".
 *
 * Built from the real logo file cut into pieces (public/splash/*), placed on
 * their original coordinates, so the finished frame is exactly the supplied
 * logo. Plays once per browser session, can be skipped (click / any key), and is
 * hidden entirely for prefers-reduced-motion. A tiny inline script in layout.tsx
 * flags returning sessions on <html> so there is no flash before hydration.
 */
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

const KEY = 'scanxlab-intro-seen';
const SHOW_MS = 3400;
// Piece boxes as % of the full logo (1218 x 202 px composition).
const pct = (n: number, of: number) => `${(n / of) * 100}%`;
const BOX = {
  symbol: { l: 0, t: 0, w: 233, h: 202 },
  scan: { l: 279, t: 0, w: 402, h: 127 },
  x: { l: 701, t: 0, w: 120, h: 127 },
  lab: { l: 840, t: 0, w: 264, h: 127 },
  tag: { l: 283, t: 171, w: 935, h: 32 },
};
const style = (b: { l: number; t: number; w: number; h: number }) => ({
  left: pct(b.l, 1218), top: pct(b.t, 202), width: pct(b.w, 1218), height: pct(b.h, 202),
});
const ease = [0.22, 1, 0.36, 1] as const;

export function IntroSplash() {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    let seen = false;
    try { seen = !!sessionStorage.getItem(KEY); } catch { /* storage blocked */ }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (seen || reduce) { setOpen(false); return; }
    try { sessionStorage.setItem(KEY, '1'); } catch { /* ignore */ }

    const done = () => setOpen(false);
    const t = setTimeout(done, SHOW_MS);
    window.addEventListener('keydown', done, { once: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', done);
    };
  }, []);

  // Lock page scroll only while the intro is on screen, and ALWAYS release it
  // when it closes (timer, click, key, or unmount). Releasing in the effect
  // above would never run on close, leaving the page unscrollable.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          id="scanxlab-intro"
          key="intro"
          role="presentation"
          onClick={() => setOpen(false)}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.03, filter: 'blur(6px)' }}
          transition={{ duration: 0.55, ease }}
          className="fixed inset-0 z-[300] flex cursor-pointer items-center justify-center overflow-hidden bg-[#0A0B0D]"
        >
          {/* soft brand glow */}
          <motion.div
            aria-hidden
            className="absolute h-[60vmin] w-[60vmin] rounded-full"
            style={{ background: 'radial-gradient(closest-side, rgba(112,80,255,.28), rgba(51,132,255,.10) 55%, transparent)' }}
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: [0, 1, 0.7], scale: [0.6, 1, 1.15] }}
            transition={{ duration: 3, ease: 'easeOut' }}
          />

          <div className="relative w-[min(86vw,760px)]" style={{ aspectRatio: '1218 / 202' }}>
            <span className="sr-only">scanXlab, loading</span>

            {/* 1 · SCAN — the symbol is revealed top-to-bottom by a scan line */}
            <motion.img
              src="/splash/symbol.png" alt="" draggable={false}
              className="absolute select-none" style={style(BOX.symbol)}
              initial={{ clipPath: 'inset(0 0 100% 0)', opacity: 0.6 }}
              animate={{ clipPath: 'inset(0 0 0% 0)', opacity: 1 }}
              transition={{ duration: 0.9, ease: 'easeInOut' }}
            />
            <motion.div
              aria-hidden className="absolute rounded-full"
              style={{
                left: pct(-10, 1218), width: pct(253, 1218), height: 3,
                background: 'linear-gradient(90deg, transparent, #3384ff 30%, #7050ff 70%, transparent)',
                boxShadow: '0 0 18px 3px rgba(112,80,255,.7)',
              }}
              initial={{ top: '0%', opacity: 0 }}
              animate={{ top: ['0%', '97%'], opacity: [0, 1, 1, 0] }}
              transition={{ duration: 0.9, ease: 'easeInOut', times: [0, 0.1, 0.9, 1] }}
            />

            {/* word "scan" wipes in left-to-right right behind the scan line */}
            <motion.img
              src="/splash/scan.png" alt="" draggable={false}
              className="absolute select-none" style={style(BOX.scan)}
              initial={{ clipPath: 'inset(0 100% 0 0)', opacity: 0 }}
              animate={{ clipPath: 'inset(0 0% 0 0)', opacity: 1 }}
              transition={{ delay: 0.75, duration: 0.65, ease: 'easeOut' }}
            />

            {/* 2 · X — drops in large and locks into place with a glow pulse */}
            <motion.img
              src="/splash/x.png" alt="" draggable={false}
              className="absolute select-none" style={style(BOX.x)}
              initial={{ opacity: 0, scale: 2.6, filter: 'blur(10px)' }}
              animate={{
                opacity: 1, scale: 1,
                filter: ['blur(10px) drop-shadow(0 0 0 rgba(112,80,255,0))', 'blur(0px) drop-shadow(0 0 22px rgba(112,80,255,.95))', 'blur(0px) drop-shadow(0 0 8px rgba(112,80,255,.35))'],
              }}
              transition={{ delay: 1.45, duration: 0.7, ease }}
            />

            {/* 3 · lab — slides out from behind the X */}
            <motion.img
              src="/splash/lab.png" alt="" draggable={false}
              className="absolute select-none" style={style(BOX.lab)}
              initial={{ clipPath: 'inset(0 100% 0 0)', x: -24, opacity: 0 }}
              animate={{ clipPath: 'inset(0 0% 0 0)', x: 0, opacity: 1 }}
              transition={{ delay: 1.95, duration: 0.6, ease }}
            />

            <motion.img
              src="/splash/tag.png" alt="" draggable={false}
              className="absolute select-none" style={style(BOX.tag)}
              initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 2.5, duration: 0.5, ease: 'easeOut' }}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
