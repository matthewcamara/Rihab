// demoEngine.ts — In-browser simulated Arduino brace + FastAPI backend for the public Vercel demo.
// Implements the exact rep comparison and recovery scoring formulas from backend/analysis.py so
// visitors can explore every screen of the untouched RiHab dashboard without hardware plugged in.

import type {
  Comparison,
  Feed,
  Knee,
  LogEntry,
  Measurement,
  ProgressRow,
  Sample,
  SampleTrace,
  ServerState,
  Workout,
} from "./rihab";

const STORAGE_KEY = "rihab-demo-workouts-v1";
const SAMPLE_HISTORY = 30 * 20; // ~20 s window matching rihab.ts
const LOG_HISTORY = 50;
const DEMO_HZ = 30;
const DEMO_INTERVAL_MS = Math.round(1000 / DEMO_HZ);

// Matches rihab.ts bit flags
const FLAG_ANGLE_CAL = 0x01;

// Exact constants from backend/analysis.py
const COMPARE_LAST_N = 5;
const WEIGHT_ROM = 0.5;
const WEIGHT_SPEED = 0.25;
const WEIGHT_SMOOTH = 0.25;
const STATUS_LEVELS: [number, string][] = [
  [90, "Near symmetric"],
  [75, "Progressing"],
  [50, "Early recovery"],
];
const STATUS_LOWEST = "Getting started";

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function medianLast(values: (number | null | undefined)[], n = COMPARE_LAST_N): number | null {
  const valid = values.filter((v): v is number => v != null && Number.isFinite(v));
  return median(valid.slice(-n));
}

function statusFor(score: number): string {
  for (const [threshold, label] of STATUS_LEVELS) {
    if (score >= threshold) return label;
  }
  return STATUS_LOWEST;
}

function summarize(anglePct: number, speedPct: number, fluxPct: number | null): string {
  const parts = [`Reaches ${anglePct.toFixed(0)}% of healthy range`];
  if (Math.abs(speedPct) < 5) {
    parts.push("about the same speed");
  } else {
    parts.push(`${Math.abs(speedPct).toFixed(0)}% ${speedPct > 0 ? "slower" : "faster"} per rep`);
  }
  if (fluxPct != null) {
    const ratio = 1 + fluxPct / 100;
    if (Math.abs(fluxPct) < 10) {
      parts.push("about as smooth");
    } else if (ratio >= 1) {
      parts.push(`${ratio.toFixed(1)}x shakier`);
    } else {
      parts.push(`${Math.abs(fluxPct).toFixed(0)}% smoother`);
    }
  }
  return parts.join(", ") + ".";
}

function computeComparison(
  workoutId: number,
  healthy: Measurement[],
  injured: Measurement[],
  baselineFrom: string | null = null,
): Comparison | null {
  const hRom = medianLast(healthy.map((r) => r.rom_deg));
  const iRom = medianLast(injured.map((r) => r.rom_deg));
  const hT = medianLast(healthy.map((r) => r.duration_s));
  const iT = medianLast(injured.map((r) => r.duration_s));
  if (!hRom || iRom == null || !hT || !iT) return null;

  const hFlux = medianLast(healthy.map((r) => r.flux));
  const iFlux = medianLast(injured.map((r) => r.flux));

  const anglePct = (iRom / hRom) * 100;
  const speedPct = ((iT - hT) / hT) * 100;
  const romPart = Math.min(100, anglePct);
  const speedPart = Math.min(100, (hT / iT) * 100);

  let fluxPct: number | null = null;
  let score: number;
  if (hFlux && iFlux != null) {
    fluxPct = ((iFlux - hFlux) / hFlux) * 100;
    const smoothPart = iFlux === 0 ? 100 : Math.min(100, (hFlux / iFlux) * 100);
    score = WEIGHT_ROM * romPart + WEIGHT_SPEED * speedPart + WEIGHT_SMOOTH * smoothPart;
  } else {
    score = (WEIGHT_ROM * romPart + WEIGHT_SPEED * speedPart) / (WEIGHT_ROM + WEIGHT_SPEED);
  }

  return {
    workout_id: workoutId,
    healthy_rom_deg: Math.round(hRom * 10) / 10,
    injured_rom_deg: Math.round(iRom * 10) / 10,
    healthy_time_s: Math.round(hT * 100) / 100,
    injured_time_s: Math.round(iT * 100) / 100,
    healthy_flux: hFlux == null ? null : Math.round(hFlux * 100) / 100,
    injured_flux: iFlux == null ? null : Math.round(iFlux * 100) / 100,
    angle_pct: Math.round(anglePct * 10) / 10,
    speed_pct: Math.round(speedPct * 10) / 10,
    flux_pct: fluxPct == null ? null : Math.round(fluxPct * 10) / 10,
    score: Math.round(score * 10) / 10,
    status: statusFor(score),
    summary: summarize(anglePct, speedPct, fluxPct),
    healthy_reps_used: Math.min(healthy.length, COMPARE_LAST_N),
    injured_reps_used: Math.min(injured.length, COMPARE_LAST_N),
    baseline_from: baselineFrom,
  };
}

/** Deterministic pseudo-random helper so seeded demos stay consistent across reloads. */
function seededNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function buildTraceFromReps(workoutId: number, performedAt: string, reps: Measurement[]): SampleTrace {
  const startMs = new Date(performedAt).getTime();
  const sorted = [...reps].sort(
    (a, b) => new Date(a.measured_at).getTime() - new Date(b.measured_at).getTime(),
  );
  const offset_s: number[] = [];
  const knee: Knee[] = [];
  const angle: number[] = [];
  const dt = 0.08; // ~12.5 Hz stored trace, crisp and lightweight
  let prevEnd = 0;

  for (const rep of sorted) {
    const rawEnd = (new Date(rep.measured_at).getTime() - startMs) / 1000;
    const repStart = Math.max(prevEnd, rawEnd - rep.duration_s);
    const endOffset = repStart + rep.duration_s;
    const steps = Math.max(8, Math.round(rep.duration_s / dt));
    const jitterScale = rep.knee === "injured" ? Math.min(3.5, (rep.flux ?? 150) / 85) : 0.7;

    for (let i = 0; i <= steps; i++) {
      const p = i / steps;
      const t = repStart + p * rep.duration_s;
      const shape = Math.sin(Math.PI * p);
      const wave = shape * shape * (1 - 0.14 * Math.cos(2 * Math.PI * p));
      const tremor = seededNoise(rep.id * 97 + i * 1.7) * jitterScale * Math.sin(Math.PI * p);
      const val = Math.max(0, Math.min(145, 2 + wave * rep.rom_deg + tremor));
      offset_s.push(Math.round(t * 100) / 100);
      knee.push(rep.knee);
      angle.push(Math.round(val * 10) / 10);
    }
    // Small rest gap at 0°
    prevEnd = endOffset + 0.35;
    offset_s.push(Math.round(prevEnd * 100) / 100);
    knee.push(rep.knee);
    angle.push(1.2);
  }

  return { workout_id: workoutId, total: offset_s.length * 2, offset_s, knee, angle };
}

function isoDaysAgo(daysAgo: number, hour = 17, minute = 30): string {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString();
}

interface SeedSpec {
  id: number;
  daysAgo: number;
  healthyReps: number;
  injuredReps: number;
  injuredRom: number;
  injuredTime: number;
  injuredFlux: number;
  feeling: number | null;
  patient?: string;
  injury?: string;
}

const DEFAULT_PATIENT = "Alex Rivera";
const DEFAULT_INJURY = "Right ACL recovery";
const DEMO_PATIENTS = [
  { id: 1, name: "Alex Rivera", injury: "Right ACL recovery" },
  { id: 2, name: "Jordan Lee", injury: "Left meniscus rehab" },
];

function createSeededWorkouts(): Workout[] {
  const baselineDate = isoDaysAgo(38, 10, 15);
  const specs: SeedSpec[] = [
    { id: 101, daysAgo: 38, healthyReps: 6, injuredReps: 5, injuredRom: 76, injuredTime: 3.9, injuredFlux: 265, feeling: 4 },
    { id: 102, daysAgo: 33, healthyReps: 5, injuredReps: 6, injuredRom: 82, injuredTime: 3.6, injuredFlux: 242, feeling: 5 },
    { id: 103, daysAgo: 28, healthyReps: 5, injuredReps: 6, injuredRom: 88, injuredTime: 3.4, injuredFlux: 224, feeling: 5 },
    { id: 104, daysAgo: 23, healthyReps: 5, injuredReps: 7, injuredRom: 92, injuredTime: 3.25, injuredFlux: 206, feeling: 6 },
    { id: 105, daysAgo: 19, healthyReps: 5, injuredReps: 8, injuredRom: 96, injuredTime: 3.1, injuredFlux: 194, feeling: 6 },
    { id: 106, daysAgo: 15, healthyReps: 5, injuredReps: 8, injuredRom: 100, injuredTime: 2.95, injuredFlux: 180, feeling: 7 },
    { id: 107, daysAgo: 11, healthyReps: 5, injuredReps: 9, injuredRom: 103, injuredTime: 2.85, injuredFlux: 168, feeling: 7 },
    { id: 108, daysAgo: 8, healthyReps: 5, injuredReps: 9, injuredRom: 106, injuredTime: 2.75, injuredFlux: 159, feeling: 8 },
    { id: 109, daysAgo: 5, healthyReps: 5, injuredReps: 10, injuredRom: 108, injuredTime: 2.7, injuredFlux: 152, feeling: 8 },
    { id: 110, daysAgo: 4, healthyReps: 5, injuredReps: 10, injuredRom: 110, injuredTime: 2.66, injuredFlux: 148, feeling: 8 },
    { id: 111, daysAgo: 3, healthyReps: 5, injuredReps: 10, injuredRom: 111, injuredTime: 2.62, injuredFlux: 145, feeling: 8 },
    { id: 112, daysAgo: 2, healthyReps: 5, injuredReps: 11, injuredRom: 112, injuredTime: 2.58, injuredFlux: 142, feeling: 9 },
    { id: 113, daysAgo: 1, healthyReps: 5, injuredReps: 11, injuredRom: 113, injuredTime: 2.54, injuredFlux: 138, feeling: 9 },
    { id: 114, daysAgo: 0, healthyReps: 5, injuredReps: 8, injuredRom: 114, injuredTime: 2.5, injuredFlux: 134, feeling: 8 },
  ];

  let nextRepId = 1000;
  const workouts: Workout[] = specs.map((spec) => {
    const performedAt =
      spec.daysAgo === 0
        ? new Date(Date.now() - 10 * 60 * 1000).toISOString()
        : isoDaysAgo(spec.daysAgo, 17, 30);
    const startMs = new Date(performedAt).getTime();
    let cursorS = 1.5;
    const measurements: Measurement[] = [];

    for (let i = 0; i < spec.healthyReps; i++) {
      const dur = Math.round((2.4 + seededNoise(spec.id * 11 + i) * 0.14) * 100) / 100;
      const rom = Math.round((125 + seededNoise(spec.id * 13 + i) * 3.5) * 10) / 10;
      const flux = Math.round((112 + seededNoise(spec.id * 17 + i) * 10) * 10) / 10;
      cursorS += dur;
      measurements.push({
        id: nextRepId++,
        workout_id: spec.id,
        measured_at: new Date(startMs + cursorS * 1000).toISOString(),
        knee: "healthy",
        rom_deg: rom,
        duration_s: dur,
        flux,
        vision_rom_deg: null,
        source: "device",
      });
      cursorS += 1.2;
    }

    cursorS += 5; // switch brace to injured knee
    for (let i = 0; i < spec.injuredReps; i++) {
      const dur = Math.round((spec.injuredTime + seededNoise(spec.id * 23 + i) * 0.18) * 100) / 100;
      const rom = Math.round((spec.injuredRom + seededNoise(spec.id * 29 + i) * 4.0) * 10) / 10;
      const flux = Math.round((spec.injuredFlux + seededNoise(spec.id * 31 + i) * 14) * 10) / 10;
      cursorS += dur;
      measurements.push({
        id: nextRepId++,
        workout_id: spec.id,
        measured_at: new Date(startMs + cursorS * 1000).toISOString(),
        knee: "injured",
        rom_deg: rom,
        duration_s: dur,
        flux,
        vision_rom_deg: null,
        source: "device",
      });
      cursorS += 1.2;
    }

    const healthy = measurements.filter((m) => m.knee === "healthy");
    const injured = measurements.filter((m) => m.knee === "injured");
    const cmp = computeComparison(spec.id, healthy, injured, spec.daysAgo === 38 ? null : baselineDate);

    return {
      id: spec.id,
      patient: spec.patient ?? DEFAULT_PATIENT,
      patient_id: 1,
      injury: spec.injury ?? DEFAULT_INJURY,
      performed_at: performedAt,
      recorded_at: performedAt,
      is_backdated: false,
      healthy_reps: healthy.length,
      injured_reps: injured.length,
      angle_pct: cmp?.angle_pct ?? null,
      speed_pct: cmp?.speed_pct ?? null,
      flux_pct: cmp?.flux_pct ?? null,
      score: cmp?.score ?? null,
      status: cmp?.status ?? null,
      summary: cmp?.summary ?? null,
      baseline_from: cmp?.baseline_from ?? null,
      feeling: spec.feeling,
      sample_count: Math.round(cursorS * DEMO_HZ),
      measurements,
    };
  });

  // Return newest first matching backend/rihab_server.py
  return workouts.reverse();
}

function loadWorkouts(): Workout[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Workout[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Ignore corrupt/restricted storage
  }
  return createSeededWorkouts();
}

function saveWorkouts(workouts: Workout[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(workouts));
  } catch {
    // Ignore quota/privacy errors
  }
}

function toProgressRows(workouts: Workout[]): ProgressRow[] {
  return [...workouts]
    .reverse()
    .filter((w) => w.score != null)
    .map((w) => ({
      id: w.id,
      performed_at: w.performed_at,
      is_backdated: w.is_backdated,
      angle_pct: w.angle_pct,
      speed_pct: w.speed_pct,
      flux_pct: w.flux_pct,
      score: w.score,
      status: w.status,
      injured_reps: w.injured_reps,
      baseline_from: w.baseline_from,
      feeling: w.feeling,
    }));
}

interface DemoSnapshot {
  state: ServerState;
  workout: Workout | null;
  reps: Measurement[];
  comparison: Comparison | null;
  progress: ProgressRow[];
  history: Workout[];
  logs: LogEntry[];
  samples: Sample[];
  angle: number | null;
  feed: Feed;
}

class DemoController {
  private workouts: Workout[];
  private activeWorkoutId: number;
  private patient: string = DEFAULT_PATIENT;
  private knee: Knee = "injured";
  private tracking = true;
  private logs: LogEntry[] = [];
  private samples: Sample[] = [];
  private angle: number | null = 18;
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private startMs = Date.now();
  private repStartMs = Date.now();
  private calibratedOffset = 0;
  private nextRepId = 5000;
  private snapshotCache: DemoSnapshot | null = null;

  constructor() {
    this.workouts = loadWorkouts();
    this.activeWorkoutId = this.workouts[0]?.id ?? 114;
    const now = Date.now();
    this.logs = [
      { level: "info", text: "RiHab brace booting (simulated Arduino Uno · demo mode)", at: new Date(now - 90000).toISOString() },
      { level: "info", text: "Accelerometer: MMA7660 active (±1.5g, 30 Hz stream)", at: new Date(now - 84000).toISOString() },
      { level: "info", text: "Calibrated straight-leg baseline at 0°", at: new Date(now - 72000).toISOString() },
      { level: "info", text: "Tracking injured knee — bend past 15° and return below 10° to log a rep", at: new Date(now - 45000).toISOString() },
    ];
    // Pre-fill 6 seconds of realistic live waveform so the trace is immediately rich on first paint
    for (let i = 180; i >= 1; i--) {
      const tMs = now - i * DEMO_INTERVAL_MS;
      const sample = this.makeSample(tMs);
      this.samples.push(sample);
      this.angle = Math.round(sample.angle);
    }
  }

  private getActiveWorkout(): Workout | null {
    return this.workouts.find((w) => w.id === this.activeWorkoutId) ?? null;
  }

  private getComparison(): Comparison | null {
    const active = this.getActiveWorkout();
    if (!active) return null;
    const reps = active.measurements ?? [];
    const healthy = reps.filter((r) => r.knee === "healthy");
    const injured = reps.filter((r) => r.knee === "injured");
    return computeComparison(active.id, healthy, injured, active.baseline_from);
  }

  private makeSample(tMs: number): Sample {
    const elapsedS = (tMs - this.repStartMs) / 1000;
    const periodS = this.knee === "healthy" ? 2.8 : 3.2;
    const phase = ((elapsedS % periodS) + periodS) % periodS / periodS;
    const peak = this.knee === "healthy" ? 126 : 114;
    const wave = phase < 0.78 ? Math.pow(Math.sin((Math.PI * phase) / 0.78), 1.6) : 0;
    const shimmer = this.tracking
      ? seededNoise(tMs / 37) * (this.knee === "injured" ? 1.8 : 0.7)
      : seededNoise(tMs / 100) * 0.35;
    const rawAngle = this.tracking ? Math.max(0, wave * peak + shimmer - this.calibratedOffset) : Math.max(0, 2.5 + shimmer);
    const roundedAngle = Math.round(rawAngle * 10) / 10;

    return {
      t: Math.round(((tMs - this.startMs) / 1000) * 100) / 100,
      angle: roundedAngle,
      ax: Math.round(Math.sin((rawAngle * Math.PI) / 180) * 1000) / 1000,
      ay: Math.round(Math.cos((rawAngle * Math.PI) / 180) * 1000) / 1000,
      az: Math.round(seededNoise(tMs / 23) * (this.knee === "injured" ? 0.08 : 0.03) * 1000) / 1000,
      emg: null,
      temp: null,
      battery: 92,
      flags: FLAG_ANGLE_CAL,
      knee: this.knee,
      tracking: this.tracking,
    };
  }

  private pushLog(level: LogEntry["level"], text: string) {
    this.logs = [...this.logs.slice(-(LOG_HISTORY - 1)), { level, text, at: new Date().toISOString() }];
  }

  private notify() {
    this.snapshotCache = null;
    for (const listener of this.listeners) listener();
  }

  private tick = () => {
    const now = Date.now();
    const currPeriod = this.knee === "healthy" ? 2.8 : 3.2;
    const elapsedMs = now - this.repStartMs;
    const prevPhase = (((elapsedMs - DEMO_INTERVAL_MS) / 1000) % currPeriod) / currPeriod;
    const currPhase = ((elapsedMs / 1000) % currPeriod) / currPeriod;
    const sample = this.makeSample(now);
    this.samples = [...this.samples.slice(-(SAMPLE_HISTORY - 1)), sample];
    this.angle = Math.round(sample.angle);

    // Log a real rep every time a full cycle completes while tracking in an open workout
    if (this.tracking && this.activeWorkoutId && elapsedMs >= currPeriod * 1000 && currPhase < prevPhase) {
      const active = this.getActiveWorkout();
      if (active) {
        const isHealthy = this.knee === "healthy";
        const duration_s = Math.round((isHealthy ? 2.4 + seededNoise(now / 3) * 0.12 : 2.5 + seededNoise(now / 3) * 0.15) * 100) / 100;
        const prevReps = active.measurements ?? [];
        const lastRepMs = prevReps.length
          ? Math.max(...prevReps.map((r) => new Date(r.measured_at).getTime()))
          : new Date(active.performed_at).getTime();
        const measuredAtMs = Math.max(now, lastRepMs + Math.round((duration_s + 0.6) * 1000));
        const newRep: Measurement = {
          id: this.nextRepId++,
          workout_id: active.id,
          measured_at: new Date(measuredAtMs).toISOString(),
          knee: this.knee,
          rom_deg: Math.round((isHealthy ? 125 + seededNoise(now) * 3 : 114 + seededNoise(now) * 3.5) * 10) / 10,
          duration_s,
          flux: Math.round((isHealthy ? 112 + seededNoise(now / 7) * 9 : 134 + seededNoise(now / 7) * 11) * 10) / 10,
          vision_rom_deg: null,
          source: "device",
        };
        const updatedReps = [...prevReps, newRep];
        const healthy = updatedReps.filter((r) => r.knee === "healthy");
        const injured = updatedReps.filter((r) => r.knee === "injured");
        const cmp = computeComparison(active.id, healthy, injured, active.baseline_from);

        this.workouts = this.workouts.map((w) =>
          w.id === active.id
            ? {
                ...w,
                measurements: updatedReps,
                healthy_reps: healthy.length,
                injured_reps: injured.length,
                sample_count: w.sample_count + Math.round(currPeriod * DEMO_HZ),
                angle_pct: cmp?.angle_pct ?? w.angle_pct,
                speed_pct: cmp?.speed_pct ?? w.speed_pct,
                flux_pct: cmp?.flux_pct ?? w.flux_pct,
                score: cmp?.score ?? w.score,
                status: cmp?.status ?? w.status,
                summary: cmp?.summary ?? w.summary,
              }
            : w,
        );
        saveWorkouts(this.workouts);
        this.pushLog(
          "info",
          `Rep logged (${isHealthy ? "healthy" : "injured"} knee): ${newRep.rom_deg.toFixed(0)}° in ${newRep.duration_s.toFixed(1)} s`,
        );
      }
    }

    this.notify();
  };

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    if (!this.timer) {
      this.timer = setInterval(this.tick, DEMO_INTERVAL_MS);
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0 && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    };
  }

  getSnapshot(): DemoSnapshot {
    if (this.snapshotCache) return this.snapshotCache;
    const active = this.getActiveWorkout();
    const state: ServerState = {
      source: "serial",
      connected: true,
      port: "Demo",
      patient: this.patient,
      workout_id: active?.id ?? null,
      performed_at: active?.performed_at ?? null,
      knee: this.knee,
      tracking: this.tracking,
      rep_mode: "device",
    };
    this.snapshotCache = {
      state,
      workout: active,
      reps: active?.measurements ?? [],
      comparison: this.getComparison(),
      progress: toProgressRows(this.workouts),
      history: this.workouts,
      logs: this.logs,
      samples: this.samples,
      angle: this.angle,
      feed: { hz: DEMO_HZ, lastAt: Date.now() },
    };
    return this.snapshotCache;
  }

  setKnee(knee: Knee) {
    this.knee = knee;
    this.repStartMs = Date.now();
    this.pushLog("info", `Switched active knee to ${knee}`);
    this.notify();
  }

  start() {
    if (!this.activeWorkoutId) {
      this.startWorkout(this.patient);
    }
    this.tracking = true;
    this.repStartMs = Date.now();
    this.pushLog("info", `Started tracking ${this.knee} knee`);
    this.notify();
  }

  stop() {
    this.tracking = false;
    this.pushLog("info", "Paused tracking");
    this.notify();
  }

  calibrate() {
    this.calibratedOffset = 0;
    this.pushLog("info", "Calibrated: straight leg set to 0°");
    this.notify();
  }

  startWorkout(patient: string, injury?: string, performedAt?: string) {
    const nextId = Math.max(100, ...this.workouts.map((w) => w.id)) + 1;
    const iso = performedAt ? new Date(performedAt).toISOString() : new Date().toISOString();
    const baselineFrom = this.workouts.find((w) => w.healthy_reps > 0)?.performed_at ?? null;
    const created: Workout = {
      id: nextId,
      patient: patient || DEFAULT_PATIENT,
      patient_id: 1,
      injury: injury ?? DEFAULT_INJURY,
      performed_at: iso,
      recorded_at: new Date().toISOString(),
      is_backdated: Boolean(performedAt),
      healthy_reps: 0,
      injured_reps: 0,
      angle_pct: null,
      speed_pct: null,
      flux_pct: null,
      score: null,
      status: null,
      summary: null,
      baseline_from: baselineFrom,
      feeling: null,
      sample_count: 0,
      measurements: [],
    };
    this.patient = created.patient;
    this.activeWorkoutId = created.id;
    this.workouts = [created, ...this.workouts];
    saveWorkouts(this.workouts);
    this.pushLog("info", `Opened workout #${created.id} for ${created.patient}`);
    this.notify();
  }

  endWorkout() {
    if (!this.activeWorkoutId) return;
    this.pushLog("info", `Closed workout #${this.activeWorkoutId}`);
    this.tracking = false;
    this.activeWorkoutId = 0;
    this.notify();
  }

  getWorkout(id: number): Workout {
    const found = this.workouts.find((w) => w.id === id);
    if (!found) throw new Error(`Workout #${id} not found`);
    return found;
  }

  getSamples(id: number): SampleTrace {
    const w = this.getWorkout(id);
    return buildTraceFromReps(w.id, w.performed_at, w.measurements ?? []);
  }

  setCheckin(id: number, score: number): Workout {
    let updated: Workout | null = null;
    this.workouts = this.workouts.map((w) => {
      if (w.id !== id) return w;
      updated = { ...w, feeling: score };
      return updated;
    });
    if (!updated) throw new Error(`Workout #${id} not found`);
    saveWorkouts(this.workouts);
    this.pushLog("info", `Saved post-workout check-in (${score}/10) for workout #${id}`);
    this.notify();
    return updated;
  }

  deleteWorkout(id: number) {
    this.workouts = this.workouts.filter((w) => w.id !== id);
    if (this.activeWorkoutId === id) {
      this.activeWorkoutId = this.workouts[0]?.id ?? 0;
    }
    saveWorkouts(this.workouts);
    this.pushLog("warn", `Deleted workout #${id}`);
    this.notify();
  }

  getPatients() {
    return DEMO_PATIENTS;
  }

  resetDemo() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    this.workouts = createSeededWorkouts();
    this.activeWorkoutId = this.workouts[0]?.id ?? 114;
    this.patient = DEFAULT_PATIENT;
    this.knee = "injured";
    this.tracking = true;
    this.repStartMs = Date.now();
    this.pushLog("info", "Demo reset to sample recovery history");
    this.notify();
  }
}

export const demoController = new DemoController();

export function isDemoMode(): boolean {
  return !import.meta.env.VITE_RIHAB_SERVER;
}
