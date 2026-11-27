# Albatros Tenerife — Real Estate Website

Astro 7 + Sanity + Cloudflare Workers + Tailwind v4

## Stack

- **Frontend:** Astro 7, Tailwind v4
- **CMS:** Sanity v6 via a plain `createClient` (`src/lib/sanity.ts`) — not `@sanity/astro`,
  whose mandatory peers drag the whole Studio into the site's install. Studio is a separate
  package (`studio/`), deployed independently.
- **Hosting:** Cloudflare Workers
- **Email:** Resend
- **i18n:** EN (default, no prefix), CS, PL, HU, IT, ES
- **Package manager:** pnpm (`corepack enable` once, then `pnpm install`). Node version pinned in `.node-version`.

Two independent packages: the site (repo root) and the Studio (`studio/`) — each has
its own `package.json`/lockfile so the site's install never pulls in Sanity's Studio
deps. See `build-speed-playbook.md` on Desktop for the reasoning.

## Local Development

```bash
pnpm install
pnpm dev        # Astro dev server → localhost:4321
```

To exercise the API routes (`/api/contact`, `/api/deploy`) you need the Workers runtime,
which `astro dev` isn't — build first and serve with wrangler:

```bash
pnpm build && pnpm exec wrangler dev
```

A POST without an `Origin` header gets a 403 — that's Astro's CSRF protection, not a bug.

## Secrets

Three, all read at **runtime** from the Worker's env binding
(`import { env } from "cloudflare:workers"`), never inlined into the bundle:

| | |
|---|---|
| `RESEND_API_KEY` | Resend API key — contact form |
| `TURNSTILE_SECRET_KEY` | Turnstile secret — contact form. Required: without it the form rejects every submission. Locally use Cloudflare's test secret `1x0000000000000000000000000000000AA` |
| `SANITY_DEPLOY_HOOK` | Deploy webhook URL; anyone holding it can trigger a build |

- **Locally:** put them in `.dev.vars` (gitignored). That's wrangler's file — `.env` is
  Vite's and feeds build-time `import.meta.env`, which this project no longer uses for them.
- **Production:** Cloudflare → the Worker → **Variables and secrets (runtime)**, type
  Secret. Note this is a *different screen* from Build variables.
- **Never put them in `wrangler.jsonc`** — it's committed. Cloudflare's dashboard suggests
  "update your wrangler config file to keep local dev in sync"; don't, for these.

The sender/recipient addresses aren't secret and live as constants in
`src/pages/api/contact.ts`.

## Generated types

Two unrelated generators, hence two scripts:

```bash
pnpm sanity-typegen   # Sanity schema + GROQ queries → src/lib/sanity.types.ts (committed)
pnpm cf-typegen       # wrangler → worker-configuration.d.ts (gitignored)
```

Run `sanity-typegen` after changing a schema or a query. Always via this script — a bare
`sanity schema extract` silently drops `--enforce-required-fields` and turns every field
nullable.

## Sanity Studio

Studio lives in `studio/` as its own pnpm package (own deps, own lockfile).

```bash
cd studio
pnpm install        # first time
pnpm dev             # local studio → localhost:3333
pnpm run deploy      # deploy to https://albatros-tenerife.sanity.studio/
```

## Deploy

Push to `main` → Cloudflare Workers auto-builds via GitHub integration.

Manual deploy via Cloudflare dashboard or wrangler.
