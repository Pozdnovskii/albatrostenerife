export const prerender = false;

import { env } from "cloudflare:workers";

const ALLOWED_ORIGINS = new Set([
  "https://albatrostenerife.com",
  "https://www.sanity.io",
  "https://albatros-tenerife.sanity.studio",
]);

function isAllowedOrigin(origin: string): boolean {
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const { hostname, protocol } = new URL(origin);
    return protocol === "https:" && hostname.endsWith(".sanity.studio");
  } catch {
    return false;
  }
}

function corsHeaders(origin: string | null): HeadersInit {
  const allow = origin && isAllowedOrigin(origin) ? origin : "https://albatrostenerife.com";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

export const OPTIONS = async ({ request }: { request: Request }) => {
  return new Response(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
};

export const POST = async ({ request }: { request: Request }) => {
  const headers = corsHeaders(request.headers.get("origin"));
  // Runtime env, read from the Worker's env binding — same as the contact route.
  // Set under the Worker's "Variables and secrets" (runtime).
  const hookUrl = env.SANITY_DEPLOY_HOOK;
  if (!hookUrl) {
    return Response.json({ ok: false, error: "Deploy hook not configured" }, { status: 500, headers });
  }

  try {
    const res = await fetch(hookUrl, { method: "POST" });
    if (!res.ok) {
      return Response.json({ ok: false, error: `HTTP ${res.status}` }, { status: 502, headers });
    }
    return Response.json({ ok: true }, { headers });
  } catch (err) {
    return Response.json({ ok: false, error: String(err) }, { status: 502, headers });
  }
};
