# RiHab — Web Demo, Product Site & Waitlist

Public Vercel web app for **RiHab**, an Arduino-powered physical therapy knee brace wearable that tracks joint motion (ROM), rep speed, and movement stability to deliver data-driven recovery scores for patients and providers.

Built on top of the original dashboard components from [CourtlandScales/CourtlandScales-total-health-project](https://github.com/CourtlandScales/CourtlandScales-total-health-project) **without modifying `src/App.tsx`**.

## What's included

- **Product landing page & Learn More (`/`):** Matches RiHab's exact design system (`Manrope`, `Inter`, `JetBrains Mono`, teal/mint/night tokens, light & dark mode). Includes an interactive **Recovery Score Explorer** implementing the exact formula from `backend/analysis.py` (`50% range + 25% speed + 25% smoothness`).
- **Interactive Live Demo (`#overview`, `#activity`, `#coach`, `#professionals`, `#streak`, `#devices`, `#settings`):** Runs the untouched RiHab dashboard with an in-browser 30 Hz simulated Arduino Uno brace (`src/lib/demoEngine.ts`) so anyone with the shareable link can test live tracking, knee switching, calibration, rep curves, exercise demos, check-ins, and streaks without plugged-in hardware.
- **Waitlist (`#waitlist` + `POST /api/waitlist`):** Accessible signup form backed by a Vercel Serverless Function and a private RLS-protected Supabase table (`supabase/waitlist.sql`).

## Local development

```bash
npm install
npm run dev
```

To connect to a real local Arduino + FastAPI backend instead of the browser demo, set `VITE_RIHAB_SERVER=http://localhost:8000` in `.env.local`.

## Waitlist setup (Supabase)

1. Run [`supabase/waitlist.sql`](supabase/waitlist.sql) in your Supabase project's **SQL Editor**.
2. In your Vercel project's **Settings → Environment Variables**, add:
   - `SUPABASE_URL` — your project URL (`https://<ref>.supabase.co`)
   - `SUPABASE_SERVICE_ROLE_KEY` — server-side service role key (kept private; never exposed to the browser)
3. Redeploy on Vercel. `GET /api/waitlist` returns `{ "configured": true }` once both variables are set.
