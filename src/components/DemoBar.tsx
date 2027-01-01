import { demoController, isDemoMode } from "../lib/demoEngine";

export default function DemoBar({
  onBackHome,
  onJoinWaitlist,
}: {
  onBackHome: () => void;
  onJoinWaitlist: () => void;
}) {
  const demo = isDemoMode();

  return (
    <div className="relative z-30 border-b border-white/10 bg-night text-white">
      <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold text-white/85 transition hover:bg-white/10 hover:text-white"
          >
            <svg className="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
            Back to RiHab
          </button>
          <span className="hidden h-3.5 w-px bg-white/15 sm:block" />
          <span className="flex items-center gap-1.5 truncate text-white/75">
            <span className={`size-1.5 shrink-0 rounded-full ${demo ? "bg-mint glow-live" : "bg-success"}`} />
            {demo ? "Interactive demo · Simulated Arduino Uno brace (30 Hz)" : "Live hardware connected"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {demo && (
            <button
              type="button"
              onClick={() => demoController.resetDemo()}
              className="rounded-lg border border-white/15 px-2.5 py-1 font-medium text-white/80 transition hover:bg-white/10 hover:text-white"
            >
              Reset demo
            </button>
          )}
          <button
            type="button"
            onClick={onJoinWaitlist}
            className="rounded-lg bg-mint px-3 py-1 font-bold text-ink transition hover:opacity-90"
          >
            Join waitlist
          </button>
        </div>
      </div>
    </div>
  );
}
