import type { APIRoute } from "astro";
import { decodeSlug, getEmDashEntry, getSiteSettings } from "emdash";
import { generateOgPng } from "../../utils/og-image";
import { resolveBlogSiteIdentity } from "../../utils/site-identity";

export const GET: APIRoute = async ({ params, url }) => {
	const slug = decodeSlug(params.slug);
	if (!slug) {
		return new Response("Not Found", { status: 404 });
	}

	const cacheKey = new Request(url.toString(), { method: "GET" });
	try {
		const cache = (caches as unknown as { default?: Cache }).default;
		if (cache) {
			const cached = await cache.match(cacheKey);
			if (cached) {
				return cached;
			}
		}
	} catch {
		// Cache API unavailable in local dev
	}

	const { entry: post } = await getEmDashEntry("posts", slug);
	const { entry: page } = post ? { entry: null } : await getEmDashEntry("pages", slug);
	const target = post ?? page;

	if (!target) {
		return new Response("Not Found", { status: 404 });
	}

	const { siteTitle } = resolveBlogSiteIdentity(await getSiteSettings());
	const category = post?.data.terms?.category?.[0]?.label ?? "";
	const publishedAt = post?.data.publishedAt ?? target.data.updatedAt;
	const dateText = publishedAt ? publishedAt.toISOString().slice(0, 10) : "";

	const png = await generateOgPng({
		title: target.data.title || siteTitle,
		siteTitle,
		category,
		dateText,
		domainText: url.hostname,
	});

	const response = new Response(new Uint8Array(png), {
		status: 200,
		headers: {
			"Content-Type": "image/png",
			"Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
		},
	});

	try {
		const cache = (caches as unknown as { default?: Cache }).default;
		if (cache) {
			await cache.put(cacheKey, response.clone());
		}
	} catch {
		// Ignore cache write failures
	}

	return response;
};
