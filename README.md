# EmDash Theme — Breeze (`emdash-theme-breeze`)

An editorial blog theme (**Breeze**) for [EmDash](https://github.com/emdash-cms/emdash), built on Astro (`output: "server"`) and Cloudflare Workers (D1, R2, KV, AI Search, Turnstile).

## Features

- **Editorial Layout & Design Tokens**: Hairline frame rails (`.frame`), full-width `.band` sections, and `light-dark()` theme tokens with light/dark mode toggle
- **Blog Essentials**: Featured post hero carousel, numbered/cursor pagination, table of contents (TOC), related posts, popular posts (`_breeze_post_views`), category & tag archives, full-text search, RSS feed, Breadcrumb + JSON-LD, and dynamic OGP image generation
- **AI Search Chatbot Widget**: Site-wide floating assistant powered by Cloudflare AI Search (`env.AI_SEARCH`), 40-char query limit, rate limiting, citation deduplication, and expandable panel
- **Bundled Native Plugins** (`src/plugins/`):
  - `breeze-blocks`: Callout, Link Card (OGP via `HTMLRewriter`), Gadget Card, Toggle block, Code block with Prism highlighting
  - `breeze-contact`: Contact form builder with Cloudflare Turnstile verification and SMTP auto-reply
  - `breeze-link-checker`: Broken-link scanner & publish gate with whitelist and media cleanup
  - `breeze-x-autopost`: Automatic X (Twitter) posting via OAuth 2.0 PKCE on post publish

> Optional plugins can be enabled or removed in `astro.config.mjs`.

## Infrastructure

- **Runtime:** Cloudflare Workers (`@astrojs/cloudflare`)
- **Database:** Cloudflare D1
- **Storage:** Cloudflare R2
- **Sessions:** Cloudflare KV
- **Optional Bindings:** Cloudflare AI Search (`AI_SEARCH`), Browser Run (`BROWSER`), Images (`IMAGES`), Rate Limiting

## Local Development

```bash
cp wrangler.jsonc.example wrangler.jsonc
# Edit wrangler.jsonc with your own D1/KV/R2 IDs, SITE_URL, and optional service settings
npm install
npm run dev
```

Open `http://localhost:4321/_emdash/admin` and complete the setup wizard.

## Deploying to Cloudflare

```bash
npx wrangler login
npm run deploy
```

Set sensitive credentials (such as `EMAIL_SMTP_PASS`, `TURNSTILE_SECRET_KEY`, `X_CLIENT_SECRET`) with `npx wrangler secret put <KEY>`.
