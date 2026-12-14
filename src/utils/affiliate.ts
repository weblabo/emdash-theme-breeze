/**
 * Helpers for safely resolving external links and appending the Amazon Associate tag.
 */

const AMAZON_HOST_RE = /(?:^|\.)amazon\.(?:co\.jp|com|co\.uk|de|fr|it|es|ca|com\.au|in|sg|com\.br|com\.mx|nl|se|pl|com\.be|ae|sa|eg)$/i;
const SAFE_TAG_RE = /^[a-z0-9-]+$/i;

/**
 * Resolve the Amazon Associate tag from environment variables.
 */
export async function getAmazonAssociateTag(): Promise<string> {
	let tag = import.meta.env.PUBLIC_AMAZON_ASSOCIATE_TAG || "";
	if (!tag) {
		try {
			const { env } = (await import("cloudflare:workers")) as unknown as {
				env: Record<string, string | undefined>;
			};
			tag = env.AMAZON_ASSOCIATE_TAG || "";
		} catch {
			// Ignore when running outside Cloudflare Workers
		}
	}
	const trimmed = tag.trim();
	return SAFE_TAG_RE.test(trimmed) ? trimmed : "";
}

/**
 * Validate that a URL is an http(s) URL or root-relative path.
 */
export function safeHref(raw: string | undefined): string | undefined {
	const v = raw?.trim();
	if (!v) return undefined;
	if (/^https?:\/\//i.test(v) || v.startsWith("/")) return v;
	return undefined;
}

/**
 * Append the configured Amazon Associate `tag` query parameter to Amazon product URLs.
 */
export function resolveAmazonHref(raw: string | undefined, associateTag: string): string | undefined {
	const safe = safeHref(raw);
	if (!safe || !associateTag || !/^https?:\/\//i.test(safe)) return safe;
	try {
		const url = new URL(safe);
		if (AMAZON_HOST_RE.test(url.hostname)) {
			url.searchParams.set("tag", associateTag);
			return url.toString();
		}
	} catch {
		// Fall back to validated URL string
	}
	return safe;
}
