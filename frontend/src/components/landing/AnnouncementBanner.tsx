/** Quiet announcement strip, using the same flat surface as the workspace. */
export function AnnouncementBanner() {
  return (
    <div
      role="region"
      aria-label="Announcement"
      className="border-y border-border bg-card"
    >
      <p className="mx-auto flex max-w-7xl items-center justify-center gap-2 px-4 py-1.5 text-center text-caption font-medium tracking-wide text-foreground sm:px-6 sm:text-label">
        <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
        <span>
          A New Look. A Better scanXlab.{" "}
          <span className="hidden text-neutral-400 sm:inline">Something Exciting Is Coming Soon!</span>
        </span>
      </p>
    </div>
  );
}
