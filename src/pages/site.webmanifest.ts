import type { APIRoute } from "astro";
import { getSiteSettings } from "emdash";

import { resolveBlogSiteIdentity } from "../utils/site-identity";

export const GET: APIRoute = async () => {
	const { siteTitle, siteTagline } = resolveBlogSiteIdentity(await getSiteSettings());

	const manifest = {
		name: siteTitle,
		short_name: siteTitle,
		description: siteTagline,
		start_url: "/",
		display: "standalone",
		background_color: "#fafaf8",
		theme_color: "#18181b",
		icons: [
			{
				src: "/favicon-192.avif",
				sizes: "192x192",
				type: "image/avif",
			},
			{
				src: "/apple-touch-icon.png",
				sizes: "180x180",
				type: "image/png",
			},
			{
				src: "/favicon.svg",
				sizes: "any",
				type: "image/svg+xml",
			},
		],
	};

	return new Response(JSON.stringify(manifest, null, 2), {
		headers: {
			"Content-Type": "application/manifest+json; charset=utf-8",
			"Cache-Control": "public, max-age=3600",
		},
	});
};
