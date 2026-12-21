import { BookOpen, BarChart3, Bot, Lock, TrendingUp } from 'lucide-react';
export default function AboutPage() {
  return (
    <div className="max-w-2xl mx-auto py-10 space-y-10 animate-fadeIn">
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-semibold"
          style={{ background: "rgb(var(--brand-500) / 0.1)", border: "1px solid rgb(var(--brand-500) / 0.25)", color: "rgb(var(--brand-300))" }}>
          About scanXlab
        </div>
        <h1 className="text-3xl font-bold gradient-text">Built for Serious Traders</h1>
        <p className="text-sm text-muted-foreground leading-relaxed">
          scanXlab is a personal trading performance system designed to help traders
          build discipline, track their edge, and improve through data-driven insights.
        </p>
      </div>

      <div className="glass-card p-6 space-y-4">
        <h2 className="text-base font-bold">Why scanXlab?</h2>
        {[
          [BookOpen, "Journal Everything", "Log trades with a 9-step wizard capturing execution, psychology, session, and chart screenshots."],
          [BarChart3, "Understand Your Edge", "Real analytics: profit factor, expectancy, max drawdown, session breakdown — not just win rate."],
          [Bot, "AI-Powered Coaching", "Gemini AI analyzes your journal and gives personalized feedback on patterns and mistakes."],
          [Lock, "100% Private", "All data stored locally in your browser. Nothing is sent to any server."],
          [TrendingUp, "Growing Platform", "MT5 auto-journaling, AI trade assistant, and custom strategy builder are coming soon."],
        ].map(([Icon, title, desc]) => (
          <div key={title as string} className="flex gap-3 p-3 rounded-xl"
            style={{ background: "rgb(var(--foreground) / 0.03)", border: "1px solid rgb(var(--foreground) / 0.05)" }}>
            <Icon className="h-5 w-5 flex-shrink-0 text-brand-400" aria-hidden />
            <div>
              <div className="text-sm font-semibold">{title as string}</div>
              <div className="text-xs text-muted-foreground mt-0.5">{desc as string}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="glass-card p-6 space-y-3">
        <h2 className="text-base font-bold">Tech Stack</h2>
        <div className="grid grid-cols-2 gap-2">
          {[
            ["Next.js 15", "App Router + React"],
            ["Tailwind CSS", "Utility-first styling"],
            ["Recharts", "Interactive charts"],
            ["Lucide Icons", "Consistent iconography"],
            ["Google Gemini AI", "AI analysis engine"],
            ["Python + yfinance", "Backend data scripts"],
          ].map(([tech, desc]) => (
            <div key={tech} className="rounded-xl px-3 py-2"
              style={{ background: "rgb(var(--brand-500) / 0.06)", border: "1px solid rgb(var(--brand-500) / 0.12)" }}>
              <div className="text-xs font-bold text-brand-300">{tech}</div>
              <div className="text-[11px] text-muted-foreground">{desc}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="text-center text-xs text-muted-foreground">
        scanXlab · Built with ❤️ for retail traders · 2026
      </div>
    </div>
  );
}
