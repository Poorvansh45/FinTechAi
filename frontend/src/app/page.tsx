"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthProvider";
import { LightBeamButton } from "@/components/ui/light-beam-button";
import { HeroPreview } from "@/components/landing/HeroPreview";
import { AnnouncementBanner } from "@/components/landing/AnnouncementBanner";
import { BrandLogo } from "@/components/brand/BrandLogo";
import {
  ArrowRight, Sparkles, CheckCircle2,
  Globe, Briefcase, ScanLine, ChevronRight, BookOpen,
} from "lucide-react";

// Each card links to the real route it describes.
const MODULES = [
  {
    href: "/markets",
    icon: Globe,
    title: "Market Monitor",
    desc: "Market pulse, sector performance, top movers and a macro view, so you can read the broader context first.",
  },
  {
    href: "/screener",
    icon: ScanLine,
    title: "SMC Zone Screener",
    desc: "Scan for smart-money zones and fair value gaps, alongside technical, volume and watchlist scanners.",
  },
  {
    href: "/portfolio",
    icon: Briefcase,
    title: "Portfolio Analysis",
    desc: "Review holdings and risk metrics, and run the optimizer to compare alternative weightings.",
  },
  {
    href: "/ai-copilot",
    icon: Sparkles,
    title: "AI Copilot",
    desc: "Ask questions about markets, your portfolio and your trades. Answers come from Google Gemini and are meant to assist, not replace, your own judgment.",
  },
];

const STEPS = [
  {
    n: "1",
    title: "Find the setup",
    body: "Scan the market for candidate zones and gaps, or start from a watchlist you already follow.",
  },
  {
    n: "2",
    title: "Examine the context",
    body: "Check sector and market conditions, how the position fits your portfolio, and what the AI Copilot flags for a second look.",
  },
  {
    n: "3",
    title: "Record and review",
    body: "Log the trade in the journal and review your results over time against the plan you wrote.",
  },
];

const SECONDARY_BTN =
  "flex h-11 items-center justify-center gap-2 rounded-md border border-neutral-700 px-6 text-sm font-medium text-foreground transition-colors hover:bg-foreground/5";

// Christmas offer, as a discount on the list price.
const MONTHLY_DISCOUNT = 0.1;
const YEARLY_DISCOUNT = 0.15;
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Price block for a paid plan: list price struck through, offer price shown. */
function PlanPrice({ monthly, yearly }: { monthly: number; yearly: boolean }) {
  const perMonth = Math.round(monthly * (1 - (yearly ? YEARLY_DISCOUNT : MONTHLY_DISCOUNT)));
  return (
    <div>
      <div className="flex items-baseline gap-1.5">
        <span className="text-title text-foreground">{inr(perMonth)}</span>
        <span className="text-caption text-neutral-500 line-through">{inr(monthly)}</span>
        <span className="text-caption text-neutral-400">per month</span>
      </div>
      <p className="mt-1 min-h-4 text-caption text-neutral-400">
        {yearly ? `Billed ${inr(perMonth * 12)} yearly` : "Billed monthly"}
      </p>
    </div>
  );
}

export default function HomePage() {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const [isExiting, setIsExiting] = useState(false);
  const [yearly, setYearly] = useState(false);

  useEffect(() => {
    router.prefetch("/auth");

    const handleExit = () => setIsExiting(true);
    window.addEventListener("premium-auth-exit", handleExit);
    return () => window.removeEventListener("premium-auth-exit", handleExit);
  }, [router]);

  const handleAuthNavigation = (targetUrl: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    setTimeout(() => {
      setIsExiting(true);
      setTimeout(() => {
        router.push(targetUrl);
      }, 150);
    }, 120);
  };

  return (
    <>
    <AnnouncementBanner />
    <div className="space-y-16 pb-28 sm:space-y-24 sm:pb-20 overflow-x-hidden">

      {/* ── HERO ── */}
      <motion.section
        animate={{ opacity: isExiting ? 0 : 1 }}
        transition={{ duration: 0.25, ease: "easeInOut" }}
        className="mx-auto grid max-w-7xl gap-10 px-4 pt-6 sm:px-6 sm:pt-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-12 lg:pb-12 lg:pt-10"
      >
        <div className="max-w-xl space-y-6 lg:max-w-none">
          <p className="font-mono text-label text-neutral-400">
            A setup is not a decision.
          </p>

          <h1 className="text-display text-foreground">
            Scan the market.
            <br />
            Examine the <span className="text-neutral-400">setup.</span>
          </h1>

          <p className="max-w-lg text-body leading-relaxed text-neutral-300 sm:text-lg">
            Monitor markets, screen for SMC zones, and review portfolio risk in one workspace, with
            AI-assisted analysis when useful.
          </p>

          <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center [&>*]:w-full sm:[&>*]:w-auto">
            {isAuthenticated ? (
              <>
                <LightBeamButton href="/home">
                  Launch platform <ArrowRight className="h-4 w-4" />
                </LightBeamButton>
                <Link href="#product" className={SECONDARY_BTN}>See ecosystem</Link>
              </>
            ) : (
              <>
                <LightBeamButton href="/auth?mode=signin" onClick={handleAuthNavigation("/auth?mode=signin")}>
                  Sign in <ArrowRight className="h-4 w-4" />
                </LightBeamButton>
                <Link href="#product" className={SECONDARY_BTN}>See ecosystem</Link>
              </>
            )}
          </div>

          <ul className="hidden flex-wrap items-center gap-x-2 gap-y-1 text-sm text-neutral-300 sm:flex" aria-label="Capabilities">
            {["Market Monitor", "SMC Zone Screener", "Portfolio Analysis", "AI Copilot"].map((item, i) => (
              <li key={item} className="flex items-center gap-2">
                {i > 0 && <span className="text-neutral-600" aria-hidden>·</span>}
                {item}
              </li>
            ))}
          </ul>

          <dl className="grid grid-cols-3 gap-4 border-t border-neutral-800 pt-6">
            {[
              ["2,400+", "NSE stocks in the scan universe"],
              ["Daily", "End-of-day scan after market close"],
              ["Rule-based", "Setups you can verify, not black-box signals"],
            ].map(([value, label]) => (
              <div key={value} className="space-y-1">
                <dt className="text-subheading font-medium text-foreground">{value}</dt>
                <dd className="text-caption leading-snug text-neutral-400">{label}</dd>
              </div>
            ))}
          </dl>
        </div>

        <HeroPreview />
      </motion.section>

      {/* ── MODULES ── */}
      <section id="product" className="anchor-offset mx-auto max-w-7xl space-y-8 px-4 sm:px-6">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-title text-foreground">One workspace for the research process</h2>
          <p className="text-body text-neutral-400">
            Each module opens the real tool. Use them separately or together.
          </p>
        </div>

        <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:snap-none sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4 [&::-webkit-scrollbar]:hidden">
          {MODULES.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              className="group flex w-[78%] shrink-0 snap-start flex-col gap-3 rounded-lg border border-neutral-800 bg-neutral-900 p-5 transition-colors hover:border-neutral-700 sm:w-auto sm:shrink"
            >
              <m.icon className="h-5 w-5 text-neutral-400" aria-hidden />
              <h3 className="text-subheading text-foreground">{m.title}</h3>
              <p className="flex-1 text-sm leading-relaxed text-neutral-400">{m.desc}</p>
              <span className="inline-flex items-center gap-1 text-sm font-medium text-brand-400">
                Open <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>

        <p className="flex items-center gap-2 text-sm text-neutral-400">
          <BookOpen className="h-4 w-4 shrink-0" />
          A trade journal with performance analytics is included for recording and reviewing what you do.
        </p>
      </section>

      {/* ── PROCESS ── */}
      <section id="platform" className="anchor-offset mx-auto max-w-7xl space-y-8 px-4 sm:px-6">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-title text-foreground">Finding a setup is where research starts</h2>
          <p className="text-body text-neutral-400">
            scanXlab is built around checking an idea before acting on it.
          </p>
        </div>

        <ol className="grid gap-3 md:grid-cols-3 md:gap-4">
          {STEPS.map((s) => (
            <li key={s.n} className="flex gap-4 rounded-lg border border-neutral-800 p-4 md:block md:p-5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-neutral-700 font-mono text-caption text-neutral-300">
                {s.n}
              </span>
              <div className="min-w-0">
                <h3 className="text-subheading text-foreground md:mt-3">{s.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-neutral-400">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* ── PRICING ── */}
      <section id="pricing" className="anchor-offset mx-auto max-w-7xl space-y-8 px-4 sm:px-6">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-title text-foreground">Plans</h2>
          <p className="text-body text-neutral-400">
            Draft plans. Pricing and plan contents may change before launch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div role="radiogroup" aria-label="Billing period" className="inline-flex rounded-lg border border-neutral-800 bg-neutral-900 p-0.5">
            {[
              { v: false, label: "Monthly" },
              { v: true, label: "Yearly" },
            ].map(({ v, label }) => (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={yearly === v}
                onClick={() => setYearly(v)}
                className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
                  yearly === v ? "bg-foreground text-background" : "text-neutral-400 hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-brand-500/40 bg-brand-500/10 px-2.5 py-1 text-caption font-medium text-brand-300">
            Christmas offer: {Math.round(MONTHLY_DISCOUNT * 100)}% off monthly, {Math.round(YEARLY_DISCOUNT * 100)}% off yearly
          </span>
        </div>

        <div className="-mx-4 flex snap-x snap-mandatory items-stretch gap-3 overflow-x-auto scroll-px-4 px-4 pb-2 [scrollbar-width:none] md:mx-0 md:grid md:snap-none md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden">
          {/* Starter */}
          <div className="flex w-[86%] shrink-0 snap-start flex-col justify-between rounded-lg border border-neutral-800 bg-neutral-900 p-6 md:w-auto md:shrink">
            <div className="space-y-5">
              <div>
                <h3 className="text-subheading text-foreground">Starter</h3>
                <p className="mt-1 text-sm text-neutral-400">Journal your trades and start with the core scanners.</p>
              </div>
              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-title text-foreground">₹0</span>
                  <span className="text-caption text-neutral-400">per month</span>
                </div>
                <p className="mt-1 min-h-4 text-caption text-neutral-400">Free to start</p>
              </div>
              <ul className="space-y-2.5">
                {[
                  { t: "9-step trade journal with basic analytics" },
                  { t: "LaunchPad, Technical and Volume scanners" },
                  { t: "Manual trade entry" },
                ].map((b) => (
                  <li key={b.t} className="flex items-start gap-2.5 text-sm text-neutral-300">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500" />
                    <span>{b.t}</span>
                  </li>
                ))}
              </ul>
            </div>
            <Link
              href="/auth?mode=signin"
              onClick={handleAuthNavigation("/auth?mode=signin")}
              className={`${SECONDARY_BTN} mt-6 w-full`}
            >
              Get started
            </Link>
          </div>

          {/* Pro */}
          <div className="flex w-[86%] shrink-0 snap-start flex-col justify-between rounded-lg border border-brand-500/40 bg-neutral-900 p-6 md:w-auto md:shrink">
            <div className="space-y-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-subheading text-foreground">Pro</h3>
                  <span className="rounded border border-brand-500/40 px-1.5 py-0.5 text-caption text-brand-300">
                    Suggested
                  </span>
                </div>
                <p className="mt-1 text-sm text-neutral-400">For active traders who want more scanners, sector research and guidance.</p>
              </div>
              <PlanPrice monthly={999} yearly={yearly} />
              <ul className="space-y-2.5">
                {[
                  { t: "Everything in Starter" },
                  { t: "Sector Xpert: sector performance, charts and constituents" },
                  { t: "More scanners: Alpha Zone and Vintage" },
                  { t: "Market Monitor and AI Copilot trade review" },
                  { t: "1-1 guidance" },
                ].map((b) => (
                  <li key={b.t} className="flex items-start gap-2.5 text-sm text-neutral-300">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-400" />
                    <span>{b.t}</span>
                  </li>
                ))}
              </ul>
            </div>
            <LightBeamButton
              href="/auth?mode=signin"
              onClick={handleAuthNavigation("/auth?mode=signin")}
              className="mt-6 w-full"
            >
              Get started
            </LightBeamButton>
          </div>

          {/* Elite */}
          <div className="flex w-[86%] shrink-0 snap-start flex-col justify-between rounded-lg border border-neutral-800 bg-neutral-900 p-6 md:w-auto md:shrink">
            <div className="space-y-5">
              <div>
                <h3 className="text-subheading text-foreground">Elite</h3>
                <p className="mt-1 text-sm text-neutral-400">For systematic traders who want automation, alerts and a mentor.</p>
              </div>
              <PlanPrice monthly={1499} yearly={yearly} />
              <ul className="space-y-2.5">
                {[
                  { t: "Everything in Pro" },
                  { t: "Portfolio optimizer" },
                  { t: "API integration", soon: true },
                  { t: "Full trade automation", soon: true },
                  { t: "Updates on WhatsApp", soon: true },
                  { t: "1-1 mentorship" },
                ].map((b) => (
                  <li key={b.t} className="flex items-start gap-2.5 text-sm text-neutral-300">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500" />
                    <span>
                      {b.t}
                      {b.soon && (
                        <span className="ml-2 rounded border border-neutral-700 px-1.5 py-0.5 text-[11px] text-neutral-400">
                          Coming soon
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <Link
              href="/auth?mode=signin"
              onClick={handleAuthNavigation("/auth?mode=signin")}
              className={`${SECONDARY_BTN} mt-6 w-full`}
            >
              Get started
            </Link>
          </div>
        </div>
      </section>

      {/* ── FINAL CTA ── */}
      <section className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="rounded-lg border border-neutral-800 bg-neutral-900 p-8 text-center sm:p-12">
          <h2 className="mx-auto max-w-xl text-title text-foreground">
            Start with the research, then decide.
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-body text-neutral-400">
            Sign in to open the screener, the market monitor and your portfolio in one place.
          </p>
          <div className="mt-6 flex justify-center">
            {isAuthenticated ? (
              <LightBeamButton href="/home">
                Launch platform <ArrowRight className="h-4 w-4" />
              </LightBeamButton>
            ) : (
              <LightBeamButton href="/auth?mode=signin" onClick={handleAuthNavigation("/auth?mode=signin")}>
                Sign in <ArrowRight className="h-4 w-4" />
              </LightBeamButton>
            )}
          </div>
        </div>
      </section>

      {/* ── Sticky mobile CTA (phones only) ── */}
      {!isAuthenticated && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/90 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur md:hidden">
          <Link
            href="/auth?mode=signin"
            onClick={handleAuthNavigation("/auth?mode=signin")}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Get started <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}

      {/* ── FOOTER ── */}
      <footer className="border-t border-neutral-800 pb-2 pt-10 text-sm text-neutral-400">
        <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6">
          <div className="flex flex-col items-start justify-between gap-4 md:flex-row md:items-center">
            <BrandLogo variant="lockup" className="h-6" />
            <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <Link href="#product" className="transition-colors hover:text-foreground">Product</Link>
              <Link href="#platform" className="transition-colors hover:text-foreground">Platform</Link>
              <Link href="#pricing" className="transition-colors hover:text-foreground">Pricing</Link>
            </nav>
          </div>
          <p className="text-caption leading-normal text-neutral-400">
            Risk warning: trading financial instruments involves substantial risk of loss and is not
            suitable for every investor. scanXlab provides research tools and AI-assisted analysis. Nothing
            here is investment advice, and a scanner result is a candidate to investigate, not a signal.
          </p>
          <p className="text-caption text-neutral-500">&copy; {new Date().getFullYear()} scanXlab. All rights reserved.</p>
        </div>
      </footer>

    </div>
    </>
  );
}
