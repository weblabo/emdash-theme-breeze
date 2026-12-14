# Changelog

All notable changes to **EmDash Theme — Breeze** (`emdash-theme-breeze`) are documented in this file.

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
