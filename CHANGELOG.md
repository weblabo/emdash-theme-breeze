# Changelog

All notable changes to **EmDash Theme — Breeze** (`emdash-theme-breeze`) are documented in this file.

## [0.2.3] - 2026-12-20

### Added
- **Optional Local CSS Override (`src/styles/local.css`)**: Auto-loads gitignored `src/styles/local.css` in `Base.astro` via `import.meta.glob` when present, keeping site-specific font/style rules out of the distributed theme.
- **Shared Utilities & Components**: Extracted `src/utils/clipboard.ts`, `src/utils/taxonomy-archive.ts`, `src/components/TaxonomyArchiveView.astro`, `src/utils/social-autopost.ts`, `src/utils/post-navigation.ts`, `src/components/HeadScripts.astro`, `src/utils/base-ui.ts`, and `src/plugins/link-checker/types.ts`.

### Changed
- **Dynamic Site Logo & OGP Monogram**:
  - Replaced the hardcoded header/footer logo SVG in `Base.astro` with EmDash `siteLogo` support and a generic Breeze SVG fallback; switched `.brand` font-family to `var(--font-logo, var(--font-heading))`.
  - Replaced the hardcoded `"W"` monogram in `src/utils/og-image.ts` with the first character of `siteTitle`.
- **Pagination & Cache Hints**:
  - Lifted the 200-post ceiling across article prev/next & related posts (`posts/[slug].astro`), monthly archives (`archive/index.astro`), and category-filtered search (`search.astro`) via cursor iteration.
  - Standardized cached SSR pages (`index.astro`, `posts/[slug].astro`, `pages/[slug].astro`, `archive/index.astro`, `search.astro`) on `WithCacheHint` helpers.
- **Refactoring & Type Hygiene**:
  - Removed unused `yoga-wasm-web` dependency, unused `getReadingTime` helper, duplicate `--color-content-link` declaration in `theme.css`, and all remaining `any` casts / `execCommand` deprecation hints (`astro check`: 0 errors, 0 warnings, 0 hints).
  - Aligned `breeze-contact` version to `0.2.0` across `index.ts` and `plugin.ts`.

## [0.2.2] - 2026-12-20

### Added
- **Local Plugin Auto-Loader (`astro.config.mjs`)**: Added automatic loading of optional gitignored site-specific native plugins from `src/plugins/local/index.mjs` (`getLocalPlugins()`), keeping site-only blocks out of the distributed theme.
- **Plugin List Metadata (`breeze-blocks`, `breeze-x-autopost`)**: Added `displayName` and concise `description` fields (including the list of bundled blocks for `breeze-blocks`) so installed plugins are clear in the EmDash Plugins UI.

### Changed
- **Generic `breeze-blocks` Scope**: Narrowed `breeze-blocks` to universal editorial blocks (`callout`, `linkCard`, `toggle`), moving site-specific blocks (`book`, `gadget`, `characterHeader`, `characterBuild`) and `affiliate.ts` out of the distributed theme and removing `AMAZON_ASSOCIATE_TAG` from `wrangler.jsonc.example`.
- **Default Brand Assets & Cleanup**:
  - Replaced `public/og-default.png` and `src/assets/default-eyecatch.webp` with generic Breeze-branded artwork.
  - Removed unused legacy logos/favicons (`public/logo.svg`, `public/site-title-removebg.png`, `public/favicon-32.avif`, `public/favicon-192.avif`) and 11 unused hero images in `public/hero/`, updating `site.webmanifest.ts` and JSON-LD publisher logo in `posts/[slug].astro` to use `favicon.png` (or custom site favicon).
  - Simplified `Base.astro` category fallback from hardcoded site categories to `categoriesResult?.data ?? []`.

## [0.2.1] - 2026-12-20

### Changed
- **Dynamic `security.txt` (`src/worker.ts`)**: Replaced the static `public/.well-known/security.txt` with a dynamic Worker response resolving `Contact` and `Canonical` from `env.SITE_URL` (falling back to `url.origin`).
- **Dynamic `site.webmanifest` (`src/pages/site.webmanifest.ts`)**: Replaced the static `public/site.webmanifest` with a dynamic Astro endpoint populated from EmDash `getSiteSettings()` (`title` / `tagline`).
- **Theme Distribution Cleanup**:
  - Removed site-specific eyecatch generation script and assets (`scripts/eyecatch-generator.mjs`, `scripts/eyecatch-assets/`) from the distributed theme repository.
  - Removed site-specific MCP server entries from `.cursor/mcp.json` and `.vscode/mcp.json`, leaving only `emdash-docs`.
  - Removed the stale `.claude/skills` symlink, added `public/google*.html` to `.gitignore` (untracking local verification HTML), and cleaned up site-specific references in `AGENTS.md` and `src/styles/theme.css`.

## [0.2.0] - 2026-12-19

### Added
- **Bluesky Autopost Plugin (`breeze-bluesky-autopost`)**: Added automatic Bluesky posting on post publish with rich-text link/hashtag facets, OGP card thumbnail upload, and D1 duplicate prevention (`_breeze_bluesky_posts`).
- **Bluesky Footer Link (`Base.astro`)**: Added a Bluesky social link in the site footer resolved from `PUBLIC_BLUESKY_HANDLE`, plugin settings, or `BLUESKY_HANDLE`.
- **Priority Hashtags & Editor Preview/Override Widget**:
  - Added shared social hashtag resolution (`src/utils/social-hashtags.ts`) and admin priority hashtag configuration pages (`src/plugins/priority-hashtags-admin.tsx`) for X and Bluesky.
  - Added the `breeze-x-autopost:snsHashtags` custom field widget (`src/plugins/x-autopost/admin.tsx`) to preview computed hashtags and override them per post in the editor.

### Changed
- **EmDash v1.8.0**: Upgraded `emdash` and `@emdash-cms/cloudflare` to `^1.8.0` and synced `wrangler.jsonc.example` with Durable Objects (`EMDASH_ROOMS`), Worker Loader (`LOADER`), Cron trigger, and observability settings.
- **X Autopost Defaults**: Changed the default post prefix in `breeze-x-autopost` from `"【新着記事】"` to `""`.
- **Repository Cleanup**: Removed `.agents/skills` from the repository to match the global skill setup.

## [0.1.1] - 2026-12-14

### Added
- **Dashboard Summary Widget (`breeze-dashboard-summary`)**: Added an admin dashboard widget displaying Drafts, Link Check summary, Accessibility Audit summary, and Contact Inquiries, with plugin settings to toggle each section and configure draft count (`draftLimit`).
- **Content List Preview Column (`breeze-preview-audit`)**: Added a quick preview button column in the admin `posts` and `pages` list views.
- **Analytics & Monetization Env Support**:
  - Added `GA_MEASUREMENT_ID` (Google Analytics 4), `CLARITY_PROJECT_ID` (Microsoft Clarity), and `ADSENSE_CLIENT_ID` (Google AdSense) environment variable support in `Base.astro` and `wrangler.jsonc.example`.
  - Added `AMAZON_ASSOCIATE_TAG` support for `GadgetBlock.astro` and `BookBlock.astro`.
- **Branding & Setup Docs**: Added the Breeze logo (`docs/images/breeze-logo.png`), default favicons (`public/favicon.svg`, `public/favicon.png`, `public/apple-touch-icon.png`), and post-install configuration checklist in `README.md`.

### Changed / Fixed
- **Favicon Priority**: Prioritized custom site favicons over defaults when configured.
- **TableBlock (`TableBlock.astro`)**: Preserved cell `markDefs` so inline links and annotations render properly inside table cells, and applied `table-layout: fixed` when `columnWidths` is specified.
- **Footer Fallback**: Added the Web Accessibility Policy (`/pages/accessibility`) fallback item in `Base.astro`.

## [0.1.0] - 2026-12-12

### Added
- Initial release of EmDash Theme — Breeze (`emdash-theme-breeze`) built on Astro and Cloudflare Workers (D1, R2, KV, AI Search, Turnstile).
- Editorial layout with `.frame` hairline rails, `.band` sections, `light-dark()` theme tokens, and light/dark mode toggle.
- Bundled plugins: `breeze-blocks`, `breeze-contact`, `breeze-link-checker`, `breeze-preview-audit`, and `breeze-x-autopost`.
