import { useEffect, useId, useRef, useState, type FormEvent } from "react";

type RoleOption =
  | "patient"
  | "physical_therapist"
  | "clinic"
  | "researcher"
  | "other";

const ROLE_OPTIONS: { value: RoleOption; label: string; detail: string }[] = [
  { value: "patient", label: "Patient", detail: "Recovering from injury or surgery" },
  { value: "physical_therapist", label: "Physical therapist", detail: "Guiding patient rehab plans" },
  { value: "clinic", label: "Clinic / provider", detail: "Interested in pilots or rollout" },
  { value: "researcher", label: "Researcher / builder", detail: "Sensors, firmware, or clinical study" },
  { value: "other", label: "Just exploring", detail: "Updates on RiHab launches" },
];

type SubmitState =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "success"; position?: number | null; alreadyJoined?: boolean; message: string }
  | { kind: "error"; message: string };

export default function WaitlistForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const announcerRef = useRef<HTMLDivElement>(null);
  const announceTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const uid = useId();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<RoleOption>("patient");
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [state, setState] = useState<SubmitState>({ kind: "idle" });

  // Sync aria-invalid and dynamic aria-describedby with :user-invalid so screen readers
  // only announce field errors after interaction (never prematurely on page load).
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;

    const flagged = new WeakSet<Element>();
    const announced = new WeakSet<Element>();
    let announcedField: Element | null = null;

    const linkError = (el: HTMLElement, shown: boolean) => {
      const errorId = el.dataset.error;
      if (!errorId) return;
      const ids = (el.getAttribute("aria-describedby") || "")
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
      else el.removeAttribute("aria-describedby");
    };

    const announceError = (el: HTMLInputElement | HTMLTextAreaElement) => {
      const errorId = el.dataset.error;
      if (!errorId || !announcerRef.current) return;
      const errorEl = document.getElementById(errorId);
      if (!errorEl) return;
      const labelEl = el.labels?.[0];
      const labelText = labelEl ? `${labelEl.textContent?.replace(/\*/g, "").trim()}: ` : "";
      const errorText = errorEl.textContent?.trim() || "";
      clearTimeout(announceTimerRef.current);
      announcerRef.current.textContent = "";
      announcedField = el;
      announceTimerRef.current = setTimeout(() => {
        if (announcerRef.current) {
          announcerRef.current.textContent = labelText + errorText;
        }
      }, 450);
    };

    const syncAria = (target: EventTarget | null, shouldAnnounce = false) => {
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
      if (target.type === "radio" || target.name === "website") return;
      let isInvalid = false;
      try {
        isInvalid = target.matches(":user-invalid");
      } catch {
        isInvalid = !target.validity.valid && flagged.has(target);
      }

      if (isInvalid) {
        if (shouldAnnounce && !announced.has(target)) {
          announceError(target);
          announced.add(target);
        }
        target.setAttribute("aria-invalid", "true");
        linkError(target, true);
        flagged.add(target);
      } else if (flagged.has(target) || target.getAttribute("aria-invalid") !== "true") {
        target.setAttribute("aria-invalid", "false");
        linkError(target, false);
        flagged.delete(target);
        announced.delete(target);
        if (announcedField === target && announcerRef.current) {
          clearTimeout(announceTimerRef.current);
          announcerRef.current.textContent = "";
        }
      }
    };

    form.querySelectorAll("input, textarea").forEach((el) => {
      if (el instanceof HTMLInputElement && (el.type === "radio" || el.name === "website")) return;
      el.setAttribute("aria-invalid", "false");
    });

    const onBlur = (e: Event) => syncAria(e.target, true);
    const onInput = (e: Event) => {
      if (e.target instanceof HTMLElement && e.target.hasAttribute("aria-invalid")) {
        syncAria(e.target);
      }
    };
    const onInvalid = (e: Event) => {
      if (e.target instanceof Element) announced.add(e.target);
      syncAria(e.target);
    };

    form.addEventListener("blur", onBlur, true);
    form.addEventListener("input", onInput);
    form.addEventListener("invalid", onInvalid, true);
    return () => {
      clearTimeout(announceTimerRef.current);
      form.removeEventListener("blur", onBlur, true);
      form.removeEventListener("input", onInput);
      form.removeEventListener("invalid", onInvalid, true);
    };
  }, []);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = formRef.current;
    if (!form) return;

    if (!form.checkValidity()) {
      const firstInvalid = form.querySelector<HTMLElement>(":invalid");
      firstInvalid?.focus();
      return;
    }

    setState({ kind: "submitting" });
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          role,
          note: note.trim(),
          website,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
        error?: string;
        position?: number | null;
      };

      if (res.status === 409 || payload.status === "already_joined") {
        setState({
          kind: "success",
          alreadyJoined: true,
          message: payload.message || "You're already on the RiHab waitlist — we'll reach out as early-access cohorts open.",
        });
        return;
      }

      if (!res.ok) {
        setState({
          kind: "error",
          message: payload.error || "Couldn't save your spot right now. Please try again in a moment.",
        });
        return;
      }

      setState({
        kind: "success",
        position: payload.position ?? null,
        message: payload.message || "You're on the list! We'll email you when RiHab early access and pilot kits open.",
      });
      setName("");
      setEmail("");
      setNote("");
      setWebsite("");
    } catch {
      setState({
        kind: "error",
        message: "Network error — please check your connection and try again.",
      });
    }
  };

  if (state.kind === "success") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-2xl border border-edge bg-surface p-6 text-center shadow-card sm:p-8"
      >
        <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-success-soft text-success">
          <svg className="size-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m5 13 4 4L19 7" />
          </svg>
        </div>
        <h3 className="font-display text-2xl font-bold tracking-tight text-ink">
          {state.alreadyJoined ? "Already on the waitlist" : "Spot reserved"}
        </h3>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
          {state.message}
        </p>
        {state.position != null && (
          <div className="mx-auto mt-5 inline-flex items-center gap-2 rounded-full bg-brand-soft px-4 py-1.5 text-xs font-bold text-brand">
            Waitlist #{state.position}
          </div>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <a
            href="#overview"
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-brand px-5 text-sm font-semibold text-white shadow-brand transition hover:bg-brand-dark"
          >
            Try the live demo
          </a>
          <button
            type="button"
            onClick={() => setState({ kind: "idle" })}
            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-line bg-surface px-5 text-sm font-semibold text-ink transition hover:bg-canvas"
          >
            Add another email
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      action="/api/waitlist"
      method="POST"
      onSubmit={handleSubmit}
      aria-labelledby={`${uid}-heading`}
      className="rounded-2xl border border-edge bg-surface p-6 shadow-card sm:p-8"
    >
      <div ref={announcerRef} aria-live="polite" className="visually-hidden" />

      <div className="mb-6">
        <h3 id={`${uid}-heading`} className="font-display text-2xl font-bold tracking-tight text-ink">
          Join the early-access waitlist
        </h3>
        <p className="mt-1.5 text-sm leading-6 text-muted">
          Get notified when RiHab hardware kits, clinical pilot spots, and mobile tracking roll out.
        </p>
      </div>

      {/* Honeypot spam trap — hidden from users and assistive technology */}
      <div aria-hidden="true" className="visually-hidden">
        <label htmlFor={`${uid}-website`}>Leave this field empty</label>
        <input
          id={`${uid}-website`}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor={`${uid}-name`} className="mb-1.5 block text-sm font-semibold text-ink">
              Full name
            </label>
            <input
              id={`${uid}-name`}
              name="name"
              type="text"
              autoComplete="name"
              maxLength={120}
              placeholder="Alex Rivera"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rihab-input min-h-12 w-full rounded-xl border border-line bg-canvas px-4 text-base text-ink placeholder:text-muted/70 transition focus:bg-surface"
            />
          </div>

          <div>
            <label htmlFor={`${uid}-email`} className="mb-1.5 block text-sm font-semibold text-ink">
              Email address <span className="text-rose" aria-hidden="true">*</span>
            </label>
            <input
              id={`${uid}-email`}
              name="email"
              type="email"
              required
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              maxLength={200}
              placeholder="you@example.com"
              data-error={`${uid}-email-error`}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rihab-input min-h-12 w-full rounded-xl border border-line bg-canvas px-4 text-base text-ink placeholder:text-muted/70 transition focus:bg-surface"
            />
            <div id={`${uid}-email-error`} className="field-error">
              <span aria-hidden="true">!</span> Enter a valid email address like you@example.com.
            </div>
          </div>
        </div>

        <fieldset>
          <legend className="mb-2.5 block text-sm font-semibold text-ink">
            How do you plan to use RiHab?
          </legend>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {ROLE_OPTIONS.map((opt) => {
              const id = `${uid}-role-${opt.value}`;
              const selected = role === opt.value;
              return (
                <label
                  key={opt.value}
                  htmlFor={id}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition ${
                    selected
                      ? "border-brand bg-brand-soft shadow-selected"
                      : "border-line bg-canvas hover:border-muted/40 hover:bg-surface"
                  }`}
                >
                  <input
                    id={id}
                    type="radio"
                    name="role"
                    value={opt.value}
                    checked={selected}
                    onChange={() => setRole(opt.value)}
                    className="mt-1 size-4 shrink-0 accent-brand"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{opt.label}</span>
                    <span className="mt-0.5 block text-xs leading-4 text-muted">{opt.detail}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div>
          <label htmlFor={`${uid}-note`} className="mb-1.5 block text-sm font-semibold text-ink">
            Anything you&apos;d like us to know? <span className="font-normal text-muted">(optional)</span>
          </label>
          <textarea
            id={`${uid}-note`}
            name="note"
            rows={3}
            maxLength={500}
            enterKeyHint="send"
            placeholder="Recovery goal, clinic size, or sensor setup you're curious about..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="rihab-input min-h-24 w-full resize-y rounded-xl border border-line bg-canvas px-4 py-3 text-base text-ink placeholder:text-muted/70 transition focus:bg-surface"
          />
        </div>

        {state.kind === "error" && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-rose-soft px-4 py-3 text-sm font-medium text-rose"
          >
            <svg className="mt-0.5 size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5M12 16h.01" />
            </svg>
            <span>{state.message}</span>
          </div>
        )}

        <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-5 text-muted">
            No spam. Early-access invites and major hardware milestones only.
          </p>
          <button
            type="submit"
            disabled={state.kind === "submitting"}
            className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-brand transition hover:bg-brand-dark disabled:cursor-wait disabled:opacity-60"
          >
            {state.kind === "submitting" ? "Saving your spot…" : "Join waitlist"}
            {state.kind !== "submitting" && (
              <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
