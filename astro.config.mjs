import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import cloudflare from "@astrojs/cloudflare";
import { cacheCloudflare } from "@astrojs/cloudflare/cache";
import react from "@astrojs/react";
import { d1, r2, sandbox } from "@emdash-cms/cloudflare";
import { defineConfig } from "astro/config";
import emdash from "emdash/astro";
import { Features } from "lightningcss";
import { breezeBlocksPlugin } from "./src/plugins/blocks/index.ts";
import { breezeContactPlugin } from "./src/plugins/contact-form/index.ts";
import { previewAuditPlugin } from "./src/plugins/preview-audit/index.ts";
import { breezeLinkCheckerPlugin } from "./src/plugins/link-checker/index.ts";
import { breezeXAutopostPlugin } from "./src/plugins/x-autopost/index.ts";
import { breezeBlueskyAutopostPlugin } from "./src/plugins/bluesky-autopost/index.ts";
import { breezeDashboardSummaryPlugin } from "./src/plugins/dashboard-summary/index.ts";

const localPluginsEntry = new URL("./src/plugins/local/index.mjs", import.meta.url);
const localPlugins = fs.existsSync(localPluginsEntry)
	? ((await import(/* @vite-ignore */ pathToFileURL(fileURLToPath(localPluginsEntry)).href)).getLocalPlugins?.() ?? [])
	: [];

export default defineConfig({
	output: "server",
	adapter: cloudflare(),
	cache: {
		provider: cacheCloudflare(),
	},
	i18n: {
		defaultLocale: "ja",
		locales: ["ja"],
	},
	prefetch: {
		prefetchAll: true,
		defaultStrategy: "hover",
	},
	build: {
		inlineStylesheets: "always",
	},
	image: {
		layout: "constrained",
		responsiveStyles: true,
		domains: (process.env.SITE_DOMAINS || "")
			.split(",")
			.map((d) => d.trim())
			.filter(Boolean),
	},
	vite: {
		css: {
			// Keep light-dark() native so the footer theme switcher works in
			// production. For older browsers, Lightning CSS otherwise rewrites
			// it into variables that follow only prefers-color-scheme, which the
			// :root.light / :root.dark color-scheme rules in Base.astro can't
			// reach. Browsers without light-dark() get the light fallback in
			// tokens.css.
			lightningcss: { exclude: Features.LightDark },
		},
	},
	integrations: [
		react(),
		emdash({
			database: d1({ binding: "DB", session: "auto", coalesce: true }),
			storage: r2({ binding: "MEDIA" }),
			sandboxRunner: sandbox(),
			registry: "https://registry.emdashcms.com",
			toolbar: "client",
			plugins: [
				breezeBlocksPlugin(),
				breezeXAutopostPlugin(),
				breezeBlueskyAutopostPlugin(),
				breezeContactPlugin(),
				breezeLinkCheckerPlugin(),
				previewAuditPlugin(),
				breezeDashboardSummaryPlugin(),
				...localPlugins,
			],
		}),
	],
	devToolbar: { enabled: false },
});
