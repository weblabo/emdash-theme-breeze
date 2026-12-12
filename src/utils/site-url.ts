/**
 * Shared site URL and host normalization helpers.
 */

export const SITE_CONTENT_PATH_RE = /^\/(?:posts|pages|category|tag|archive|contact)(?:\/|$)/;

/** Normalize a hostname by lowercasing and stripping a leading `www.` prefix. */
export function stripWww(host: string): string {
	return host.toLowerCase().replace(/^www\./, "");
}

/** Compare two hostnames while ignoring case and leading `www.`. */
export function isSameSiteHost(hostA: string, hostB: string): boolean {
	return stripWww(hostA) === stripWww(hostB);
}
