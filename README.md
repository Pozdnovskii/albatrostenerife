# Albatros Tenerife — Real Estate Website

Astro 7 + Sanity + Cloudflare Workers + Tailwind v4

## Stack

- **Frontend:** Astro 7, Tailwind v4
- **CMS:** Sanity v6, Studio is a separate package (`studio/`), deployed independently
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

## Environment Variables

Copy `.env.example` to `.env` and fill in:

```
RESEND_API_KEY=
RESEND_FROM=
RESEND_TO=
TURNSTILE_SECRET_KEY=
PUBLIC_TURNSTILE_SITE_KEY=
SANITY_DEPLOY_HOOK=
```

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
