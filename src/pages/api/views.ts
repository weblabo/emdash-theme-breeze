import { readBody } from "../../utils/bounded-body";
import type { APIRoute } from "astro";
import { getEmDashEntry } from "emdash";

const BOT_UA_RE = /bot|crawl|spider|slurp|lighthouse|pagespeed|headless|preview|facebookexternalhit|twitterbot|discordbot/i;
const VALID_SLUG_RE = /^[a-zA-Z0-9_-]{1,200}$/;

export const POST: APIRoute = async ({ request, locals }) => {
	// Skip counting for logged-in editors/admins
	if (locals.user) {
		return new Response(null, { status: 204 });
	}

	const ua = request.headers.get("user-agent") ?? "";
	if (!ua || BOT_UA_RE.test(ua)) {
		return new Response(null, { status: 204 });
	}

	let slug = "";
	try {
		const raw = new TextDecoder().decode(await readBody(request.body, 1024));
		if (raw) {
			const parsed = JSON.parse(raw) as { slug?: unknown };
			if (typeof parsed.slug === "string") {
				slug = parsed.slug.trim();
			}
		}
	} catch {
		return new Response(null, { status: 400 });
	}

	if (!VALID_SLUG_RE.test(slug)) {
		return new Response(null, { status: 400 });
	}

	const { env: rateEnv } = await import("cloudflare:workers");
	const client = request.headers.get("CF-Connecting-IP") || "unknown";
	if (rateEnv.VIEW_LIMIT && !(await rateEnv.VIEW_LIMIT.limit({ key: `${client}/${slug}` })).success) {
		return new Response(null, { status: 204 });
	}
 const { entry } = await getEmDashEntry("posts", slug);
	if (!entry) {
		return new Response(null, { status: 404 });
	}

	try {
		const { env } = (await import("cloudflare:workers")) as {
			env: { DB?: D1Database };
		};
		if (env.DB) {
			await env.DB.prepare(
				`INSERT INTO _breeze_post_views (slug, views, updated_at)
				 VALUES (?1, 1, CURRENT_TIMESTAMP)
				 ON CONFLICT(slug) DO UPDATE SET
				   views = views + 1,
				   updated_at = CURRENT_TIMESTAMP`,
			)
				.bind(slug)
				.run();
		}
	} catch {
		// Fail silently for analytics endpoint
	}

	return new Response(null, {
		status: 204,
		headers: {
			"Cache-Control": "no-store",
		},
	});
};
