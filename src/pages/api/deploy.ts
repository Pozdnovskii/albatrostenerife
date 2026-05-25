export const prerender = false;

const ALLOWED_ORIGINS = new Set([
  "https://albatrostenerife.com",
  "https://www.sanity.io",
]);

function corsHeaders(origin: string | null): HeadersInit {
  const allow = origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://albatrostenerife.com";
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
  const hookUrl = import.meta.env.SANITY_DEPLOY_HOOK;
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
