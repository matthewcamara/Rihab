import { useEffect, useState } from "react";
import WaitlistForm from "./WaitlistForm";

type Theme = "light" | "dark";

const THEME_KEY = "rihab-theme";

function readTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function RiHabMark() {
  return (
    <span className="relative block h-6 w-3 text-white" aria-hidden="true">
      <span className="absolute bottom-0 left-1/2 h-4 w-1.5 -translate-x-1/2 rounded-full bg-current" />
      <span className="absolute left-1/2 top-0 size-2 -translate-x-1/2 rounded-full border-2 border-current" />
    </span>
  );
}

// Exact formula from backend/analysis.py
const HEALTHY_ROM = 125;
const HEALTHY_TIME = 2.4;
const HEALTHY_FLUX = 112;

function scoreRecovery(injuredRom: number, injuredTime: number, injuredFlux: number) {
  const anglePct = (injuredRom / HEALTHY_ROM) * 100;
  const speedPct = ((injuredTime - HEALTHY_TIME) / HEALTHY_TIME) * 100;
  const fluxPct = ((injuredFlux - HEALTHY_FLUX) / HEALTHY_FLUX) * 100;

  const romPart = Math.min(100, anglePct);
  const speedPart = Math.min(100, (HEALTHY_TIME / injuredTime) * 100);
  const smoothPart = Math.min(100, (HEALTHY_FLUX / injuredFlux) * 100);
  const score = Math.round(0.5 * romPart + 0.25 * speedPart + 0.25 * smoothPart);

  const status =
    score >= 90
      ? "Near symmetric"
      : score >= 75
        ? "Progressing"
        : score >= 50
          ? "Early recovery"
          : "Getting started";

  const parts = [`Reaches ${anglePct.toFixed(0)}% of healthy range`];
  if (Math.abs(speedPct) < 5) parts.push("about the same speed");
  else parts.push(`${Math.abs(speedPct).toFixed(0)}% ${speedPct > 0 ? "slower" : "faster"} per rep`);

  const ratio = 1 + fluxPct / 100;
  if (Math.abs(fluxPct) < 10) parts.push("about as smooth");
  else if (ratio >= 1) parts.push(`${ratio.toFixed(1)}x shakier`);
  else parts.push(`${Math.abs(fluxPct).toFixed(0)}% smoother`);

  return {
    score,
    status,
    anglePct: Math.round(anglePct),
    speedPct: Math.round(speedPct),
    fluxPct: Math.round(fluxPct),
    summary: parts.join(", ") + ".",
  };
}

const signed = (v: number, suffix = "%") => `${v > 0 ? "+" : ""}${v}${suffix}`;

export default function LandingPage({
  onLaunchDemo,
}: {
  onLaunchDemo: (view?: "overview" | "activity" | "coach" | "professionals" | "streak" | "devices") => void;
}) {
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [injuredRom, setInjuredRom] = useState(114);
  const [injuredTime, setInjuredTime] = useState(2.5);
  const [injuredFlux, setInjuredFlux] = useState(134);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const toggleTheme = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Ignore private browsing storage restrictions
    }
    setTheme(next);
  };

  const sim = scoreRecovery(injuredRom, injuredTime, injuredFlux);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-line bg-canvas/90 backdrop-blur-xl">
        <div className="mx-auto flex h-20 max-w-screen-xl items-center justify-between gap-4 px-5 sm:px-8">
          <a href="#top" className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-night text-white shadow-brand">
              <RiHabMark />
            </div>
            <span className="font-display text-xl font-bold tracking-tight text-ink">RiHab</span>
          </a>

          <nav className="hidden items-center gap-7 text-sm font-semibold text-muted md:flex" aria-label="Page sections">
            <a href="#how-it-works" className="transition hover:text-ink">How it works</a>
            <a href="#recovery-score" className="transition hover:text-ink">Recovery score</a>
            <a href="#hardware" className="transition hover:text-ink">Hardware</a>
            <a href="#waitlist" className="transition hover:text-ink">Waitlist</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="flex size-10 items-center justify-center rounded-xl border border-line bg-surface text-muted transition hover:text-ink"
            >
              {theme === "dark" ? (
                <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                </svg>
              ) : (
                <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3 6.5 6.5 0 0 0 21 12.8Z" />
                </svg>
              )}
            </button>
            <button
              type="button"
              onClick={() => onLaunchDemo("overview")}
              className="inline-flex h-10 items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white shadow-brand transition hover:bg-brand-dark"
            >
              Try live demo
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="mx-auto max-w-screen-xl px-5 pb-16 pt-12 sm:px-8 sm:pt-16 lg:pb-24 lg:pt-20">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-14">
            <div>
              <h1 className="font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-[3.5rem]">
                Physical therapy, measured rep by rep.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-7 text-muted sm:text-lg sm:leading-8">
                RiHab is an Arduino-powered knee brace wearable designed to gamify rehabilitation.
                By tracking joint motion, rep speed, and movement stability, it turns repetitive home
                exercises into clear recovery scores for both patients and providers.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onLaunchDemo("overview")}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-brand transition hover:bg-brand-dark"
                >
                  <svg className="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M7 4.5v15l12-7.5-12-7.5Z" />
                  </svg>
                  Launch interactive demo
                </button>
                <a
                  href="#waitlist"
                  className="inline-flex min-h-12 items-center justify-center rounded-xl border border-line bg-surface px-6 text-sm font-semibold text-ink shadow-soft transition hover:bg-canvas"
                >
                  Join waitlist
                </a>
              </div>

              <dl className="mt-10 grid max-w-lg grid-cols-3 gap-6 border-t border-line pt-6">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-muted">Sample rate</dt>
                  <dd className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-ink">30 Hz</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-muted">Core metrics</dt>
                  <dd className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-ink">3 axes</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-muted">Comparison</dt>
                  <dd className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-ink">L vs R</dd>
                </div>
              </dl>
            </div>

            {/* Hardware product visual */}
            <div className="relative">
              <div className="overflow-hidden rounded-3xl border border-edge bg-surface shadow-card">
                <img
                  src="/rihab-brace.jpg"
                  alt="RiHab smart physical therapy knee brace wearable with compact matte white and teal Arduino sensor pod strapped at the hinge"
                  className="aspect-[4/3] w-full object-cover"
                />
                <div className="bg-night px-5 py-4 text-white sm:px-6">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                      <span className="size-2 rounded-full bg-mint glow-live" />
                      <span className="text-xs font-semibold uppercase tracking-wider text-white/70">
                        Live prototype telemetry
                      </span>
                    </div>
                    <span className="font-mono text-xs font-bold text-mint">Score 90 / 100</span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-3 border-t border-white/10 pt-3">
                    <div>
                      <div className="text-[11px] text-white/55">Flexion</div>
                      <div className="font-mono text-base font-bold tabular-nums">114°</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-white/55">Pace</div>
                      <div className="font-mono text-base font-bold tabular-nums">2.5 s/rep</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-white/55">Stability</div>
                      <div className="font-mono text-base font-bold tabular-nums">134 mg</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Three Core Signals */}
        <section id="how-it-works" className="border-t border-line bg-surface/60 py-16 lg:py-24">
          <div className="mx-auto max-w-screen-xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-wider text-brand">How it works</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
                Objective feedback where rehab feels guesswork.
              </h2>
              <p className="mt-3 text-base leading-7 text-muted">
                Every patient&apos;s healthy knee sets the baseline. Each completed rep on the injured
                side is automatically detected and scored across three physical signals.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
              <article className="rounded-2xl border border-edge bg-surface p-6 shadow-soft transition hover:-translate-y-0.5 hover:shadow-card">
                <div className="mb-5 flex size-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M7 3v5.5a3.5 3.5 0 0 0 3.5 3.5H14a3 3 0 0 1 3 3v6" />
                    <circle cx="12" cy="12" r="2.5" />
                  </svg>
                </div>
                <h3 className="font-display text-lg font-bold text-ink">Joint motion (ROM)</h3>
                <p className="mt-2 text-sm leading-6 text-muted">
                  Captures continuous knee angle from straight-leg calibration at 0° through deepest
                  flexion, comparing your injured range directly against your healthy leg.
                </p>
                <div className="mt-4 text-xs font-bold uppercase tracking-wider text-brand">50% of recovery score</div>
              </article>

              <article className="rounded-2xl border border-edge bg-surface p-6 shadow-soft transition hover:-translate-y-0.5 hover:shadow-card">
                <div className="mb-5 flex size-11 items-center justify-center rounded-xl bg-orange-soft text-orange">
                  <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 12h4l2.2-7 4.4 14 2.2-7H21" />
                  </svg>
                </div>
                <h3 className="font-display text-lg font-bold text-ink">Rep speed &amp; pacing</h3>
                <p className="mt-2 text-sm leading-6 text-muted">
                  Automatic rep segmentation times every full bend-and-straighten cycle so rushed or
                  hesitant movements are spotted immediately across sessions.
                </p>
                <div className="mt-4 text-xs font-bold uppercase tracking-wider text-orange">25% of recovery score</div>
              </article>

              <article className="rounded-2xl border border-edge bg-surface p-6 shadow-soft transition hover:-translate-y-0.5 hover:shadow-card">
                <div className="mb-5 flex size-11 items-center justify-center rounded-xl bg-violet-soft text-violet">
                  <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="8" />
                    <circle cx="12" cy="12" r="2.5" />
                    <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                  </svg>
                </div>
                <h3 className="font-display text-lg font-bold text-ink">Movement stability</h3>
                <p className="mt-2 text-sm leading-6 text-muted">
                  3-axis accelerometer RMS flux (in milli-g) quantifies trembling and jerky control so
                  clinicians can track neuromuscular stability alongside bend depth.
                </p>
                <div className="mt-4 text-xs font-bold uppercase tracking-wider text-violet">25% of recovery score</div>
              </article>
            </div>
          </div>
        </section>

        {/* Interactive Recovery Score Explorer */}
        <section id="recovery-score" className="mx-auto max-w-screen-xl px-5 py-16 sm:px-8 lg:py-24">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-14">
            {/* Live Replica of RiHab Recovery Score Card */}
            <article className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand to-brand-dark p-7 text-white shadow-brand sm:p-8">
              <div className="absolute -right-12 -top-12 size-44 rounded-full border border-white/10" aria-hidden="true" />
              <div className="absolute -right-2 -top-2 size-24 rounded-full border border-white/10" aria-hidden="true" />
              <div className="relative">
                <div className="mb-6 flex items-center justify-between">
                  <div className="flex size-11 items-center justify-center rounded-xl bg-white/15">
                    <svg className="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
                    </svg>
                  </div>
                  <span className="rounded-full bg-mint px-3 py-1 text-xs font-bold text-ink">
                    {sim.status}
                  </span>
                </div>

                <p className="text-xs font-semibold uppercase tracking-wide text-white/65">Recovery score</p>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-mono text-6xl font-extrabold tabular-nums tracking-tight">{sim.score}</span>
                  <span className="text-sm text-white/65">/ 100</span>
                </div>
                <p className="mt-2.5 text-sm leading-6 text-white/85">{sim.summary}</p>

                <div className="mt-6 grid grid-cols-3 divide-x divide-white/15 border-t border-white/15 pt-4 text-center">
                  <div>
                    <div className="font-display text-lg font-bold tabular-nums">{sim.anglePct}%</div>
                    <div className="mt-0.5 text-xs text-white/65">of healthy range</div>
                  </div>
                  <div>
                    <div className="font-display text-lg font-bold tabular-nums">{signed(sim.speedPct)}</div>
                    <div className="mt-0.5 text-xs text-white/65">time per rep</div>
                  </div>
                  <div>
                    <div className="font-display text-lg font-bold tabular-nums">{signed(sim.fluxPct)}</div>
                    <div className="mt-0.5 text-xs text-white/65">shakiness</div>
                  </div>
                </div>

                <div className="mt-6 space-y-3.5 border-t border-white/15 pt-5">
                  <div>
                    <div className="mb-1 flex justify-between text-xs font-medium text-white/80">
                      <label htmlFor="sim-rom">Injured knee bend (healthy: {HEALTHY_ROM}°)</label>
                      <span className="font-mono tabular-nums">{injuredRom}°</span>
                    </div>
                    <input
                      id="sim-rom"
                      type="range"
                      min="40"
                      max="130"
                      step="1"
                      value={injuredRom}
                      onChange={(e) => setInjuredRom(Number(e.target.value))}
                      className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/20 accent-mint"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs font-medium text-white/80">
                      <label htmlFor="sim-speed">Time per rep (healthy: {HEALTHY_TIME.toFixed(1)} s)</label>
                      <span className="font-mono tabular-nums">{injuredTime.toFixed(1)} s</span>
                    </div>
                    <input
                      id="sim-speed"
                      type="range"
                      min="2.0"
                      max="5.0"
                      step="0.1"
                      value={injuredTime}
                      onChange={(e) => setInjuredTime(Number(e.target.value))}
                      className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/20 accent-mint"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs font-medium text-white/80">
                      <label htmlFor="sim-flux">Shakiness / flux (healthy: {HEALTHY_FLUX} mg)</label>
                      <span className="font-mono tabular-nums">{injuredFlux} mg</span>
                    </div>
                    <input
                      id="sim-flux"
                      type="range"
                      min="90"
                      max="340"
                      step="2"
                      value={injuredFlux}
                      onChange={(e) => setInjuredFlux(Number(e.target.value))}
                      className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/20 accent-mint"
                    />
                  </div>
                </div>
              </div>
            </article>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-brand">For patients &amp; providers</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
                Built to keep rehab motivating between clinic visits.
              </h2>
              <p className="mt-3 text-base leading-7 text-muted">
                Drag the sliders on the card to try the exact scoring formula from RiHab&apos;s
                analysis engine. Patients get clear daily targets and streaks; clinicians get
                structured rep curves instead of vague recall.
              </p>

              <ul className="mt-7 space-y-4">
                {[
                  {
                    title: "Gamified consistency & streaks",
                    body: "Daily workout logs and an 8-week recovery heatmap reward steady effort—not just pushing harder.",
                  },
                  {
                    title: "Guided exercise & stretch coach",
                    body: "Recommends range of motion, control, or strength drills from your latest recovery gap with animated demos.",
                  },
                  {
                    title: "Appointment-ready summaries",
                    body: "One-click progress summaries pair quantitative scores with post-workout pain and feel check-ins (1–10).",
                  },
                ].map((item) => (
                  <li key={item.title} className="flex items-start gap-3.5">
                    <span className="mt-1 flex size-6 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
                      <svg className="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m5 13 4 4L19 7" />
                      </svg>
                    </span>
                    <div>
                      <div className="text-sm font-bold text-ink">{item.title}</div>
                      <p className="mt-0.5 text-sm leading-6 text-muted">{item.body}</p>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="mt-8 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => onLaunchDemo("overview")}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink shadow-soft transition hover:border-brand hover:text-brand"
                >
                  Open Live Overview
                </button>
                <button
                  type="button"
                  onClick={() => onLaunchDemo("activity")}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink shadow-soft transition hover:border-brand hover:text-brand"
                >
                  Inspect Rep Curves
                </button>
                <button
                  type="button"
                  onClick={() => onLaunchDemo("coach")}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink shadow-soft transition hover:border-brand hover:text-brand"
                >
                  Try Exercise Coach
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Hardware & Pipeline */}
        <section id="hardware" className="border-t border-line bg-surface/60 py-16 lg:py-24">
          <div className="mx-auto max-w-screen-xl px-5 sm:px-8">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-2xl">
                <p className="text-xs font-bold uppercase tracking-wider text-brand">Open prototype stack</p>
                <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
                  From sensor pod to recovery dashboard.
                </h2>
              </div>
              <a
                href="https://github.com/CourtlandScales/CourtlandScales-total-health-project"
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-2 self-start rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink shadow-soft transition hover:bg-canvas sm:self-auto"
              >
                View source repo
                <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M7 17 17 7M8 7h9v9" />
                </svg>
              </a>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
              {[
                {
                  step: "01",
                  title: "Arduino Uno wearable",
                  desc: "Grove rotary angle sensor (A0) paired with an I²C MMA7660 3-axis accelerometer (±1.5g) and hardware button (D2) streaming serial packets at 115200 baud.",
                },
                {
                  step: "02",
                  title: "FastAPI analysis engine",
                  desc: "Filters jitter, segments every bend-and-straighten rep automatically, computes RMS flux stability, and scores the injured knee against your healthy baseline.",
                },
                {
                  step: "03",
                  title: "Patient & provider web app",
                  desc: "Streams live waveforms over WebSocket with workout history, side-by-side rep overlays, guided stretches, clinic lookup, and post-session check-ins.",
                },
              ].map((item) => (
                <article key={item.step} className="rounded-2xl border border-edge bg-surface p-6 shadow-soft">
                  <span className="font-mono text-xs font-extrabold tracking-widest text-brand">
                    STEP {item.step}
                  </span>
                  <h3 className="mt-2 font-display text-lg font-bold text-ink">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted">{item.desc}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Waitlist */}
        <section id="waitlist" className="mx-auto max-w-screen-xl px-5 py-16 sm:px-8 lg:py-24">
          <div className="mx-auto max-w-3xl">
            <div className="mb-8 text-center">
              <p className="text-xs font-bold uppercase tracking-wider text-brand">Early access</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
                Be first to try RiHab.
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-base leading-7 text-muted">
                Whether you&apos;re recovering from a knee injury, running a PT clinic, or building
                connected rehab hardware, drop your email for pilot invites and release updates.
              </p>
            </div>
            <WaitlistForm />
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex max-w-screen-xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-night text-white">
              <RiHabMark />
            </div>
            <div>
              <div className="font-display text-sm font-bold text-ink">RiHab</div>
              <p className="mt-0.5 text-xs text-muted">
                General wellness &amp; hardware research prototype — not a medical device or diagnosis.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-semibold text-muted">
            <button type="button" onClick={() => onLaunchDemo("overview")} className="transition hover:text-ink">
              Live Demo
            </button>
            <a href="#how-it-works" className="transition hover:text-ink">How it works</a>
            <a href="#waitlist" className="transition hover:text-ink">Waitlist</a>
            <a
              href="https://github.com/CourtlandScales/CourtlandScales-total-health-project"
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-ink"
            >
              Source Repo
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
