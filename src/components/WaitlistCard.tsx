import { useEffect, useId, useRef, useState, type FormEvent } from "react";

type RoleOption =
  | "patient"
  | "physical_therapist"
  | "clinic"
  | "researcher"
  | "other";

const COMPACT_ROLES: { value: RoleOption; label: string }[] = [
  { value: "patient", label: "Patient" },
  { value: "physical_therapist", label: "Clinician" },
  { value: "clinic", label: "Clinic" },
  { value: "other", label: "Other" },
];

const FULL_ROLES: { value: RoleOption; label: string; detail: string }[] = [
  { value: "patient", label: "Patient", detail: "Injury or surgery recovery" },
  { value: "physical_therapist", label: "Physical therapist", detail: "Guiding rehab plans" },
  { value: "clinic", label: "Clinic / provider", detail: "Pilots or clinic rollout" },
  { value: "researcher", label: "Researcher / builder", detail: "Sensors or studies" },
  { value: "other", label: "Other", detail: "Launch updates only" },
];

type SubmitState =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "success"; position?: number | null; alreadyJoined?: boolean; message: string }
  | { kind: "error"; message: string; unavailable?: boolean };

export interface WaitlistCardProps {
  compact?: boolean;
  className?: string;
}

function spokenText(node: Node): string {
  const copy = node.cloneNode(true) as HTMLElement;
  copy.querySelectorAll?.('[aria-hidden="true"]').forEach((el) => el.remove());
  copy.querySelectorAll?.('[role="img"][aria-label]').forEach((el) => {
    el.replaceWith(`${el.getAttribute("aria-label")}: `);
  });
  return (copy.textContent || "").replace(/\s+/g, " ").trim();
}

export default function WaitlistCard({ compact = false, className = "" }: WaitlistCardProps) {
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

  const isSuccess = state.kind === "success";
  const roles = compact ? COMPACT_ROLES : FULL_ROLES;

  // Keep aria-invalid and dynamic aria-describedby aligned with :user-invalid so
  // screen readers only hear field errors after interaction (never on load).
  useEffect(() => {
    if (isSuccess) return;
    const form = formRef.current;
    if (!form) return;

    const supportsUserInvalid =
      typeof CSS !== "undefined" && typeof CSS.supports === "function"
        ? CSS.supports("selector(:user-invalid)")
        : false;
    const dirtyFallback = new WeakMap<Element, { interacted: boolean; blurred: boolean }>();
    const flagged = new WeakSet<Element>();
    const announced = new WeakSet<Element>();
    let announcedField: Element | null = null;

    const isTextField = (
      target: EventTarget | null,
    ): target is HTMLInputElement | HTMLTextAreaElement => {
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
        return false;
      }
      return target.type !== "radio" && target.name !== "website";
    };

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
      const labelText = labelEl ? `${spokenText(labelEl)}: ` : "";
      const errorText = spokenText(errorEl);
      if (!errorText) return;
      clearTimeout(announceTimerRef.current);
      announcerRef.current.textContent = "";
      announcedField = el;
      announceTimerRef.current = setTimeout(() => {
        if (announcerRef.current) {
          announcerRef.current.textContent = labelText + errorText;
        }
      }, 450);
    };

    const checkUserInvalid = (el: HTMLInputElement | HTMLTextAreaElement): boolean => {
      if (supportsUserInvalid) {
        try {
          return el.matches(":user-invalid");
        } catch {
          // Fall through to WeakMap fallback below.
        }
      }
      const meta = dirtyFallback.get(el);
      const isInvalid = Boolean(meta?.interacted && meta?.blurred && !el.validity.valid);
      el.classList.toggle("user-invalid-fallback", isInvalid);
      return isInvalid;
    };

    const syncAria = (target: EventTarget | null, shouldAnnounce = false) => {
      if (!isTextField(target)) return;
      const isInvalid = checkUserInvalid(target);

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
      if (isTextField(el)) {
        el.setAttribute("aria-invalid", "false");
        linkError(el, false);
      }
    });

    const onBlur = (e: Event) => {
      if (!supportsUserInvalid && isTextField(e.target)) {
        const meta = dirtyFallback.get(e.target) || { interacted: false, blurred: false };
        meta.blurred = true;
        dirtyFallback.set(e.target, meta);
      }
      syncAria(e.target, true);
    };

    const onInput = (e: Event) => {
      if (!supportsUserInvalid && isTextField(e.target)) {
        const meta = dirtyFallback.get(e.target) || { interacted: false, blurred: false };
        meta.interacted = true;
        dirtyFallback.set(e.target, meta);
      }
      if (e.target instanceof HTMLElement && e.target.hasAttribute("aria-invalid")) {
        syncAria(e.target);
      }
    };

    const onInvalid = (e: Event) => {
      if (isTextField(e.target)) {
        if (!supportsUserInvalid) {
          dirtyFallback.set(e.target, { interacted: true, blurred: true });
        }
        announced.add(e.target);
      }
      syncAria(e.target);
    };

    const onReset = () => {
      setTimeout(() => {
        form.querySelectorAll("input, textarea").forEach((el) => {
          if (!isTextField(el)) return;
          dirtyFallback.delete(el);
          el.classList.remove("user-invalid-fallback");
          el.setAttribute("aria-invalid", "false");
          linkError(el, false);
          flagged.delete(el);
          announced.delete(el);
        });
      });
    };

    form.addEventListener("blur", onBlur, true);
    form.addEventListener("input", onInput);
    form.addEventListener("invalid", onInvalid, true);
    form.addEventListener("reset", onReset, true);
    return () => {
      clearTimeout(announceTimerRef.current);
      form.removeEventListener("blur", onBlur, true);
      form.removeEventListener("input", onInput);
      form.removeEventListener("invalid", onInvalid, true);
      form.removeEventListener("reset", onReset, true);
    };
  }, [isSuccess, compact]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (state.kind === "submitting") return;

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
          note: compact ? "" : note.trim(),
          website,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        status?: string;
        code?: string;
        message?: string;
        error?: string;
        position?: number | null;
      };

      if (res.status === 409 || payload.status === "already_joined") {
        setState({
          kind: "success",
          alreadyJoined: true,
          message:
            payload.message || "You're already on the list. We'll reach out as early access opens.",
        });
        return;
      }

      if (res.status === 503 || payload.code === "NOT_CONFIGURED") {
        setState({
          kind: "error",
          unavailable: true,
          message: "Waitlist signups aren't connected yet. Check back soon once storage is enabled.",
        });
        return;
      }

      if (!res.ok) {
        setState({
          kind: "error",
          message: payload.error || "Couldn't save your spot right now. Please try again.",
        });
        return;
      }

      setState({
        kind: "success",
        position: payload.position ?? null,
        message:
          payload.message || "We'll email you when RiHab kits and pilot spots open.",
      });
      setName("");
      setEmail("");
      setNote("");
      setWebsite("");
    } catch {
      setState({
        kind: "error",
        message: "Connection error — please check your network and try again.",
      });
    }
  };

  const cardShell = `flex flex-col rounded-2xl border border-edge bg-surface shadow-soft transition-shadow hover:shadow-card ${
    compact ? "p-5 sm:p-6" : "p-6 sm:p-7"
  } ${className}`.trim();

  if (state.kind === "success") {
    return (
      <div role="status" aria-live="polite" className={cardShell}>
        <div className="flex flex-1 flex-col items-center justify-center py-4 text-center">
          <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-success-soft text-success">
            <svg
              className="size-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m5 13 4 4L19 7" />
            </svg>
          </div>
          <h3 className="font-display text-lg font-bold tracking-tight text-ink">
            {state.alreadyJoined ? "Already on the waitlist" : "Spot reserved"}
          </h3>
          <p className="mt-1.5 max-w-xs text-sm leading-5 text-muted">
            {state.message}
          </p>
          {state.position != null && (
            <div className="mt-4 inline-flex items-center rounded-full bg-brand-soft px-3.5 py-1 font-mono text-xs font-bold tabular-nums text-brand">
              Waitlist #{state.position}
            </div>
          )}
          <button
            type="button"
            onClick={() => setState({ kind: "idle" })}
            className="mt-5 inline-flex min-h-10 items-center justify-center rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink transition hover:bg-canvas"
          >
            Add another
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
      className={cardShell}
    >
      <div ref={announcerRef} aria-live="polite" className="visually-hidden" />

      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <svg
            className="size-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="5" width="18" height="14" rx="3" />
            <path d="m4 7 8 6 8-6" />
          </svg>
        </div>
        <div className="min-w-0">
          <h3
            id={`${uid}-heading`}
            className="font-display text-lg font-bold leading-snug tracking-tight text-ink"
          >
            Early access waitlist
          </h3>
          <p className="mt-0.5 text-sm leading-5 text-muted">
            Get notified when RiHab kits &amp; pilots open.
          </p>
        </div>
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

      <div className={`flex flex-1 flex-col ${compact ? "mt-5 gap-3.5" : "mt-6 gap-5"}`}>
        <div className={compact ? "space-y-3.5" : "grid grid-cols-1 gap-4 sm:grid-cols-2"}>
          <div>
            <label
              htmlFor={`${uid}-email`}
              className="mb-1.5 block text-xs font-semibold text-ink"
            >
              Email <span className="text-rose" aria-hidden="true">*</span>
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
              className={`rihab-input w-full rounded-xl border border-line bg-canvas px-3.5 text-base text-ink placeholder:text-muted/70 transition focus:bg-surface sm:text-sm ${
                compact ? "min-h-10" : "min-h-11"
              }`}
            />
            <div id={`${uid}-email-error`} className="field-error">
              <span
                role="img"
                aria-label="Error"
                className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-rose/15 text-[10px] font-bold leading-none"
              >
                !
              </span>
              Enter a valid email address like you@example.com.
            </div>
          </div>

          <div>
            <label
              htmlFor={`${uid}-name`}
              className="mb-1.5 block text-xs font-semibold text-ink"
            >
              Name <span className="font-normal text-muted">(optional)</span>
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
              className={`rihab-input w-full rounded-xl border border-line bg-canvas px-3.5 text-base text-ink placeholder:text-muted/70 transition focus:bg-surface sm:text-sm ${
                compact ? "min-h-10" : "min-h-11"
              }`}
            />
          </div>
        </div>

        <fieldset>
          <legend className="mb-1.5 block text-xs font-semibold text-ink">
            {compact ? "Role" : "How will you use RiHab?"}
          </legend>
          {compact ? (
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-line bg-canvas p-1">
              {roles.map((opt) => {
                const id = `${uid}-role-${opt.value}`;
                const selected = role === opt.value;
                return (
                  <label
                    key={opt.value}
                    htmlFor={id}
                    className={`relative flex cursor-pointer items-center justify-center rounded-lg px-1.5 py-2 text-center text-xs font-semibold transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-brand ${
                      selected
                        ? "bg-surface text-brand shadow-selected"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    <input
                      id={id}
                      type="radio"
                      name="role"
                      value={opt.value}
                      checked={selected}
                      onChange={() => setRole(opt.value)}
                      className="sr-only"
                    />
                    <span className="truncate">{opt.label}</span>
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {FULL_ROLES.map((opt) => {
                const id = `${uid}-role-${opt.value}`;
                const selected = role === opt.value;
                return (
                  <label
                    key={opt.value}
                    htmlFor={id}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3.5 py-3 transition ${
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
                      className="mt-0.5 size-4 shrink-0 accent-brand"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-ink">{opt.label}</span>
                      <span className="mt-0.5 block text-xs leading-4 text-muted">{opt.detail}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </fieldset>

        {!compact && (
          <div>
            <label
              htmlFor={`${uid}-note`}
              className="mb-1.5 block text-xs font-semibold text-ink"
            >
              Note <span className="font-normal text-muted">(optional)</span>
            </label>
            <textarea
              id={`${uid}-note`}
              name="note"
              rows={3}
              maxLength={500}
              enterKeyHint="send"
              placeholder="Recovery goal, clinic size, or pilot interest..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="rihab-input min-h-24 w-full resize-y rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-base text-ink placeholder:text-muted/70 transition focus:bg-surface sm:text-sm"
            />
          </div>
        )}

        {state.kind === "error" && (
          <div
            role={state.unavailable ? "status" : "alert"}
            className={`flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium leading-5 ${
              state.unavailable
                ? "bg-orange-soft text-orange"
                : "bg-rose-soft text-rose"
            }`}
          >
            <svg
              className="mt-0.5 size-4 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5M12 16h.01" />
            </svg>
            <span>{state.message}</span>
          </div>
        )}

        <div
          className={`mt-auto ${
            compact
              ? "pt-1"
              : "flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between"
          }`}
        >
          {!compact && (
            <p className="text-xs text-muted">
              No spam. Early-access invites and milestones only.
            </p>
          )}
          <button
            type="submit"
            disabled={state.kind === "submitting"}
            className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white shadow-brand transition hover:bg-brand-dark disabled:cursor-wait disabled:opacity-60 ${
              compact ? "min-h-11 w-full" : "min-h-11"
            }`}
          >
            {state.kind === "submitting" ? "Joining…" : "Join waitlist"}
            {state.kind !== "submitting" && (
              <svg
                className="size-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
