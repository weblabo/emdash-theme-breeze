/**
 * Serialize JSON-LD safely for inline HTML <script type="application/ld+json"> tags.
 */
export function serializeJsonLd(data: unknown): string {
	return JSON.stringify(data).replace(/</g, "\\u003c");
}
