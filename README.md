# RiHab

Interactive web demo and waitlist for **RiHab**, a wearable knee brace designed to make physical therapy measurable and motivating.

## What's included

- **Live demo (`/`)** — The original RiHab dashboard preloaded with realistic simulated brace data (30 readings/s live angle trace, recovery score, rep history, exercise coach, streak calendar, and device log).
- **Interactive 3D knee brace** — Drag-to-rotate 360° 3D model (`src/components/Brace3DViewer.tsx`) that bends live with the simulated knee angle.
- **Waitlist (`#waitlist`)** — Native Sidebar page and compact Overview card (`src/components/WaitlistCard.tsx`) backed by `POST /api/waitlist` (`api/waitlist.ts`).

## Local development

```bash
npm install
npm run dev
```

To connect to a live local RiHab server instead of the built-in browser demo, set `VITE_RIHAB_SERVER` in `.env.local`.

## Waitlist setup (Supabase + Vercel)

1. Paste and run [`supabase/waitlist.sql`](supabase/waitlist.sql) in your Supabase **SQL Editor**.
2. Ensure these environment variables are set in Vercel **Settings → Environment Variables**:
   - `SUPABASE_URL` (also reads `NEXT_PUBLIC_SUPABASE_URL` / `VITE_SUPABASE_URL`)
   - `SUPABASE_SERVICE_ROLE_KEY` (server-side only; never exposed to the browser)
3. Redeploy on Vercel. Check `GET /api/waitlist` — it returns `{"configured":true,"hasUrl":true,"hasKey":true}` when both variables are detected.
