import type { IncomingMessage, ServerResponse } from "node:http";

type VercelRequest = IncomingMessage & {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
};

const ALLOWED_ROLES = new Set([
  "patient",
  "physical_therapist",
  "clinic",
  "researcher",
  "other",
]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function sendJson(res: ServerResponse, statusCode: number, body: unknown) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function stripQuotes(val: string): string {
  const t = val.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1).trim();
  }
  return t;
}

function getSupabaseConfig() {
  const url = stripQuotes(
    process.env.SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      "",
  ).replace(/\/+$/, "");

  const key = stripQuotes(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      "",
  );

  return { url, key };
}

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
  let total = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    chunks.push(buf);
    total += buf.length;
    if (total > 16_384) break;
  }
  return parseBody(Buffer.concat(chunks).toString("utf8"));
}

export default async function handler(req: VercelRequest, res: ServerResponse) {
  const { url: supabaseUrl, key: supabaseKey } = getSupabaseConfig();

  if (req.method === "GET") {
    sendJson(res, 200, {
      configured: Boolean(supabaseUrl && supabaseKey),
      hasUrl: Boolean(supabaseUrl),
      hasKey: Boolean(supabaseKey),
      keyFormat: !supabaseKey
        ? "none"
        : supabaseKey.startsWith("eyJ")
          ? "jwt"
          : supabaseKey.startsWith("sb_secret_")
            ? "sb_secret"
            : "other",
    });
    return;
  }

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Allow", "GET, POST, OPTIONS");
    res.end();
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, OPTIONS");
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  const body = await readRawBody(req);

  // Honeypot trap: bots that fill the hidden website field get a silent success.
  const honeypot = typeof body.website === "string" ? body.website.trim() : "";
  if (honeypot) {
    sendJson(res, 200, {
      status: "joined",
      message: "You're on the RiHab waitlist.",
    });
    return;
  }

  const rawEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!rawEmail || rawEmail.length > 200 || !EMAIL_RE.test(rawEmail)) {
    sendJson(res, 400, { error: "Please enter a valid email address." });
    return;
  }

  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  const rawRole = typeof body.role === "string" ? body.role.trim() : "patient";
  const role = ALLOWED_ROLES.has(rawRole) ? rawRole : "other";
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";

  if (!supabaseUrl || !supabaseKey) {
    sendJson(res, 503, {
      code: "NOT_CONFIGURED",
      error: "Waitlist signup is temporarily unavailable. Please try again soon.",
    });
    return;
  }

  try {
    const supabaseHeaders: Record<string, string> = {
      apikey: supabaseKey,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    };
    // Only send Authorization: Bearer for JWT-formatted keys; new sb_secret_ keys
    // are rejected by PostgREST if passed in Authorization: Bearer.
    if (supabaseKey.startsWith("eyJ")) {
      supabaseHeaders.Authorization = `Bearer ${supabaseKey}`;
    }

    let insertRes = await fetch(`${supabaseUrl}/rest/v1/waitlist_signups`, {
      method: "POST",
      headers: supabaseHeaders,
      body: JSON.stringify({
        email: rawEmail,
        name: name || null,
        role,
        note: note || null,
        source: "vercel_web",
      }),
    });

    // If return=representation is blocked by insert-only RLS, retry with return=minimal.
    if (insertRes.status === 403 || insertRes.status === 401) {
      const retryRes = await fetch(`${supabaseUrl}/rest/v1/waitlist_signups`, {
        method: "POST",
        headers: { ...supabaseHeaders, Prefer: "return=minimal" },
        body: JSON.stringify({
          email: rawEmail,
          name: name || null,
          role,
          note: note || null,
          source: "vercel_web",
        }),
      });
      if (retryRes.ok || retryRes.status === 409) {
        insertRes = retryRes;
      }
    }

    if (insertRes.status === 409) {
      sendJson(res, 409, {
        status: "already_joined",
        message: "You're already on the RiHab waitlist.",
      });
      return;
    }

    if (!insertRes.ok) {
      const errText = await insertRes.text();
      const lower = errText.toLowerCase();

      if (errText.includes("23505") || lower.includes("duplicate key")) {
        sendJson(res, 409, {
          status: "already_joined",
          message: "You're already on the RiHab waitlist.",
        });
        return;
      }

      if (
        errText.includes("PGRST205") ||
        errText.includes("42P01") ||
        lower.includes("could not find the table") ||
        lower.includes("does not exist")
      ) {
        console.error("RiHab waitlist table missing:", insertRes.status, errText);
        sendJson(res, 503, {
          code: "TABLE_MISSING",
          error:
            "The waitlist table has not been set up in Supabase yet. Run supabase/waitlist.sql in your SQL Editor and try again.",
        });
        return;
      }

      if (insertRes.status === 401 || insertRes.status === 403) {
        let upstreamMessage = "";
        let upstreamCode = "";
        try {
          const parsedErr = JSON.parse(errText) as { message?: string; code?: string; hint?: string };
          upstreamMessage = parsedErr.message || "";
          upstreamCode = parsedErr.code || "";
        } catch {
          upstreamMessage = errText.slice(0, 160);
        }
        console.error("RiHab waitlist auth error:", insertRes.status, errText);
        const isPermDenied = upstreamCode === "42501" || upstreamMessage.toLowerCase().includes("permission denied");
        sendJson(res, 502, {
          code: "AUTH_ERROR",
          upstreamStatus: insertRes.status,
          upstreamCode: upstreamCode || undefined,
          upstreamMessage: upstreamMessage || undefined,
          error: isPermDenied
            ? "Database permission denied for waitlist_signups. Re-run supabase/waitlist.sql in your Supabase SQL Editor to grant table access."
            : "Database rejected the signup request. Verify your Supabase service role key in Vercel environment variables.",
        });
        return;
      }

      console.error("RiHab waitlist Supabase error:", insertRes.status, errText);
      sendJson(res, 502, {
        error: "Couldn't save your spot right now. Please try again in a moment.",
      });
      return;
    }

    const rows = (await insertRes.json().catch(() => [])) as Array<{ id?: number }>;
    const position = typeof rows[0]?.id === "number" ? rows[0].id : null;

    sendJson(res, 201, {
      status: "joined",
      position,
      message: "You're on the list! We'll reach out when early access opens.",
    });
  } catch (err) {
    console.error("RiHab waitlist request failed:", err);
    sendJson(res, 500, {
      error: "Unexpected error saving your spot. Please try again.",
    });
  }
}
