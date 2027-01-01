import type { IncomingMessage, ServerResponse } from "node:http";

type VercelRequest = IncomingMessage & {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
};

type VercelResponse = ServerResponse & {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
};

const ALLOWED_ROLES = new Set([
  "patient",
  "physical_therapist",
  "clinic",
  "researcher",
  "other",
]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function parseBody(body: unknown): Record<string, unknown> {
  if (!body) return {};
  if (typeof body === "string") {
    try {
      const parsed = JSON.parse(body);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof body === "object" ? (body as Record<string, unknown>) : {};
}

async function readRawBody(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body !== undefined) return parseBody(req.body);
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    if (chunks.reduce((n, c) => n + c.length, 0) > 16_384) break;
  }
  return parseBody(Buffer.concat(chunks).toString("utf8"));
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const supabaseUrl = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

  if (req.method === "GET") {
    res.status(200).json({ configured: Boolean(supabaseUrl && serviceKey) });
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    res.status(405).json({ error: "Method not allowed." });
    return;
  }

  const body = await readRawBody(req);

  // Honeypot trap: bots that fill the hidden website field get a silent success.
  const honeypot = typeof body.website === "string" ? body.website.trim() : "";
  if (honeypot) {
    res.status(200).json({
      status: "joined",
      message: "Thanks for joining the RiHab waitlist!",
    });
    return;
  }

  const rawEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!rawEmail || rawEmail.length > 200 || !EMAIL_RE.test(rawEmail)) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }

  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  const rawRole = typeof body.role === "string" ? body.role.trim() : "patient";
  const role = ALLOWED_ROLES.has(rawRole) ? rawRole : "other";
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";

  if (!supabaseUrl || !serviceKey) {
    res.status(503).json({
      code: "NOT_CONFIGURED",
      error:
        "Waitlist storage isn't connected yet. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel project settings and run supabase/waitlist.sql.",
    });
    return;
  }

  try {
    const insertRes = await fetch(`${supabaseUrl}/rest/v1/waitlist_signups`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        email: rawEmail,
        name: name || null,
        role,
        note: note || null,
        source: "vercel_web",
      }),
    });

    if (insertRes.status === 409) {
      res.status(409).json({
        status: "already_joined",
        message: "You're already on the RiHab waitlist — we'll reach out as early access opens.",
      });
      return;
    }

    if (!insertRes.ok) {
      const errText = await insertRes.text();
      if (errText.includes("23505") || errText.toLowerCase().includes("duplicate")) {
        res.status(409).json({
          status: "already_joined",
          message: "You're already on the RiHab waitlist — we'll reach out as early access opens.",
        });
        return;
      }
      console.error("RiHab waitlist Supabase error:", insertRes.status, errText);
      res.status(502).json({ error: "Couldn't save your waitlist signup right now. Please try again." });
      return;
    }

    const rows = (await insertRes.json().catch(() => [])) as Array<{ id?: number }>;
    const position = typeof rows[0]?.id === "number" ? rows[0].id : null;

    res.status(201).json({
      status: "joined",
      position,
      message: "You're on the list! We'll email you when RiHab early-access kits and pilots open.",
    });
  } catch (err) {
    console.error("RiHab waitlist request failed:", err);
    res.status(500).json({ error: "Unexpected error saving your spot. Please try again." });
  }
}
