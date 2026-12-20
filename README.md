<p align="center">
  <img src="docs/images/breeze-logo.png" alt="EmDash Theme Breeze" width="380" />
</p>

# EmDash Theme — Breeze (`emdash-theme-breeze`)

An editorial blog theme (**Breeze**) for [EmDash](https://github.com/emdash-cms/emdash), built on Astro (`output: "server"`) and Cloudflare Workers (D1, R2, KV, AI Search, Turnstile).

## Features

- **Editorial Layout & Design Tokens**: Hairline frame rails (`.frame`), full-width `.band` sections, and `light-dark()` theme tokens with light/dark mode toggle
- **Blog Essentials**: Featured post hero carousel, numbered/cursor pagination, table of contents (TOC), related posts, popular posts (`_breeze_post_views`), category & tag archives, full-text search, RSS feed, Breadcrumb + JSON-LD, and dynamic OGP image generation
- **AI Search Chatbot Widget**: Site-wide floating assistant powered by Cloudflare AI Search (`env.AI_SEARCH`), 40-char query limit, rate limiting, citation deduplication, and expandable panel
- **Bundled Native Plugins** (`src/plugins/`):
  - `breeze-blocks`: Callout, Link Card (OGP via `HTMLRewriter`), Toggle block, Code block with Prism highlighting
  - `breeze-contact`: Contact form builder with Cloudflare Turnstile verification and SMTP auto-reply
  - `breeze-link-checker`: Broken-link scanner & publish gate with whitelist and media cleanup
  - `breeze-preview-audit`: Batch accessibility audit (`axe-core`) and content list preview button column
  - `breeze-dashboard-summary`: Admin dashboard summary widget (drafts, link check, a11y audit, contact inquiries) with toggleable settings
  - `breeze-x-autopost`: Automatic X (Twitter) posting via OAuth 2.0 PKCE on post publish, with priority hashtag settings and the `snsHashtags` editor preview/override widget
  - `breeze-bluesky-autopost`: Automatic Bluesky posting on post publish with rich-text facets, OGP card thumbnails, and priority hashtags

> Optional plugins can be enabled or removed in `astro.config.mjs`. Site-specific native plugins can be placed in gitignored `src/plugins/local/index.mjs` (exporting `getLocalPlugins()`) and are loaded automatically when present. See [CHANGELOG.md](CHANGELOG.md) for release notes.

## Infrastructure

- **Runtime:** Cloudflare Workers (`@astrojs/cloudflare`)
- **Database:** Cloudflare D1
- **Storage:** Cloudflare R2
- **Sessions:** Cloudflare KV
- **Optional Bindings:** Cloudflare AI Search (`AI_SEARCH`), Browser Run (`BROWSER`), Images (`IMAGES`), Durable Objects (`EMDASH_ROOMS`), Worker Loader (`LOADER`), Cron Triggers, Rate Limiting

## Local Development

```bash
cp wrangler.jsonc.example wrangler.jsonc
# Edit wrangler.jsonc with your own D1/KV/R2 IDs, SITE_URL, and optional service settings
npm install
npm run dev
```

Open `http://localhost:4321/_emdash/admin` and complete the setup wizard.

## Post-Install Configuration Checklist

After installing Breeze, customize the following items for your site:

- **Site Identity & Menus** (EmDash Admin): Set site title, tagline, `primary` / `footer` menus, and social links.
- **Favicon & App Icons** (`public/`): Replace the default Breeze icons (`public/favicon.svg`, `public/favicon.png`, `public/apple-touch-icon.png`) with your own site icons.
- **Site URL & Bindings** (`wrangler.jsonc`): Set `SITE_URL`, D1 `database_id`, KV `id`, and R2 `bucket_name`.
- **Contact Form & Turnstile** (`wrangler.jsonc` & Secrets): Set `CONTACT_TO_EMAIL`, `EMAIL_SMTP_*`, `TURNSTILE_SITE_KEY`, and run `npx wrangler secret put EMAIL_SMTP_PASS` / `TURNSTILE_SECRET_KEY`.
- **AI Search Chatbot** (`wrangler.jsonc`): Create an AI Search instance in Cloudflare Dashboard and set `AI_SEARCH_INSTANCE`.
- **X Autopost** (Secrets & OAuth): Set `X_CLIENT_ID` / `X_CLIENT_SECRET` via `wrangler secret put` and authorize once at `/api/x-oauth/start`.
- **Bluesky Autopost** (Secrets & Fields): Configure the handle in plugin settings (or `BLUESKY_HANDLE`), set `BLUESKY_APP_PASSWORD` via `wrangler secret put`, and optionally add `post_to_bluesky` / `sns_hashtags` fields to `posts`.
- **Theme Styling & Plugins**: Override CSS variables in `src/styles/theme.css` (without editing `tokens.css`), place optional gitignored site-specific CSS in `src/styles/local.css`, and remove unused plugins in `astro.config.mjs`.

## Deploying to Cloudflare

```bash
npx wrangler login
npm run deploy
```
