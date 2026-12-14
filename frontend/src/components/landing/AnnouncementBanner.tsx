/** Slim announcement strip shown directly under the landing-page navbar.
 *  The gradient drifts slowly (disabled for reduced-motion users); a soft
 *  glow along the bottom edge keeps it feeling premium without competing
 *  with the hero. */
export function AnnouncementBanner() {
  return (
    <div
      role="region"
      aria-label="Announcement"
      className="relative isolate overflow-hidden border-y border-brand-500/20"
    >
      <div
        aria-hidden
        className="absolute inset-0 -z-10 animate-banner-shift motion-reduce:animate-none"
        style={{
          backgroundImage:
            "linear-gradient(90deg, rgb(var(--brand-600) / 0.28), rgb(var(--brand-400) / 0.14), rgb(var(--brand-500) / 0.30), rgb(var(--brand-400) / 0.14), rgb(var(--brand-600) / 0.28))",
          backgroundSize: "200% 100%",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-px bg-gradient-to-r from-transparent via-brand-400/70 to-transparent shadow-[0_0_14px_2px_rgb(var(--brand-500)/0.45)]"
      />
      <p className="mx-auto flex max-w-7xl items-center justify-center gap-2 px-4 py-1.5 text-center text-caption font-medium tracking-wide text-foreground sm:px-6 sm:text-label">
        <span aria-hidden>✨</span>
        <span>
          A New Look. A Better Nivro.{" "}
          <span className="text-brand-300">Something Exciting Is Coming Soon!</span>
        </span>
      </p>
    </div>
  );
}
