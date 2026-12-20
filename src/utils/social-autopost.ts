/**
 * Shared helpers for X and Bluesky autopost plugins.
 */

export type AutopostTarget = "x" | "bluesky";

export interface ExtractedAutopostEntry {
	entryId: string;
	slug: string;
	title: string;
	excerpt: string;
	toggleEnabled: boolean;
	customHashtags: string;
}

const TARGET_TABLES = {
	x: {
		table: "_breeze_x_posts",
		idColumn: "tweet_id",
		createSql: null as string | null,
	},
	bluesky: {
		table: "_breeze_bluesky_posts",
		idColumn: "post_uri",
		createSql:
			"CREATE TABLE IF NOT EXISTS _breeze_bluesky_posts (entry_id TEXT PRIMARY KEY, slug TEXT NOT NULL, post_uri TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')))",
	},
} as const;

export function extractAutopostEntry(
	rawContent: unknown,
	toggleField: "post_to_x" | "post_to_bluesky",
): ExtractedAutopostEntry | null {
	const entry = rawContent as {
		id?: string;
		slug?: string;
		title?: string;
		excerpt?: string | null;
		sns_hashtags?: string | null;
		data?: Record<string, unknown>;
	} & Record<string, unknown>;

	const entryId = typeof entry?.id === "string" ? entry.id : "";
	const slug = typeof entry?.slug === "string" ? entry.slug : "";
	const rawTitle = entry?.data?.title ?? entry?.title;
	const rawExcerpt = entry?.data?.excerpt ?? entry?.excerpt;
	const rawToggle = entry?.data?.[toggleField] ?? entry?.[toggleField];
	const rawCustomHashtags = entry?.data?.sns_hashtags ?? entry?.sns_hashtags;

	const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
	const excerpt = typeof rawExcerpt === "string" ? rawExcerpt.trim() : "";
	const customHashtags = typeof rawCustomHashtags === "string" ? rawCustomHashtags : "";

	if (!entryId || !slug || !title) {
		return null;
	}

	return {
		entryId,
		slug,
		title,
		excerpt,
		toggleEnabled: rawToggle === true || rawToggle === 1,
		customHashtags,
	};
}

export function resolveAutopostBaseUrl(
	settingsSiteUrl?: string,
	envSiteUrl?: string,
): string {
	return (settingsSiteUrl?.trim() || envSiteUrl?.trim() || "").replace(/\/+$/, "");
}

export function resolveMaxHashtags(raw: number | undefined, fallback: number): number {
	const value = raw ?? fallback;
	return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : fallback;
}

export function buildAutopostUrl(baseUrl: string, slug: string): string {
	return `${baseUrl}/posts/${encodeURIComponent(slug)}`;
}

export async function claimAutopostSlot(
	db: D1Database,
	target: AutopostTarget,
	entryId: string,
	slug: string,
): Promise<string | null> {
	const cfg = TARGET_TABLES[target];
	if (cfg.createSql) {
		await db.prepare(cfg.createSql).run();
	}
	const reservation = `pending:${crypto.randomUUID()}`;
	const claimed = await db
		.prepare(
			`INSERT INTO ${cfg.table} (entry_id, slug, ${cfg.idColumn}) VALUES (?1, ?2, ?3) ON CONFLICT(entry_id) DO NOTHING RETURNING entry_id`,
		)
		.bind(entryId, slug, reservation)
		.first();
	return claimed ? reservation : null;
}

export async function finalizeAutopostSlot(
	db: D1Database,
	target: AutopostTarget,
	entryId: string,
	reservation: string,
	remoteId: string,
): Promise<void> {
	const cfg = TARGET_TABLES[target];
	await db
		.prepare(`UPDATE ${cfg.table} SET ${cfg.idColumn}=?3 WHERE entry_id=?1 AND ${cfg.idColumn}=?2`)
		.bind(entryId, reservation, remoteId)
		.run();
}

export async function releaseAutopostSlot(
	db: D1Database,
	target: AutopostTarget,
	entryId: string,
	reservation: string,
): Promise<void> {
	const cfg = TARGET_TABLES[target];
	await db
		.prepare(`DELETE FROM ${cfg.table} WHERE entry_id=?1 AND ${cfg.idColumn}=?2`)
		.bind(entryId, reservation)
		.run();
}
