import { getTermsForEntries } from "emdash";

const INTERNAL_TAGS = new Set(["pickup", "ピックアップ"]);

export function formatHashtag(raw: string): string | null {
	const cleaned = raw
		.trim()
		.replace(/^[#＃]+/, "")
		.replace(/[\s・/／\-.,!?()（）「」『』]+/g, "");
	if (!cleaned) return null;
	return `#${cleaned}`;
}

export interface RegisteredTagOption {
	slug: string;
	label: string;
	hashtag: string;
}

/**
 * List registered tags ordered by admin `sort_order ASC, label ASC`, excluding internal tags.
 */
export async function listRegisteredTags(db: D1Database): Promise<RegisteredTagOption[]> {
	const rows = await db
		.prepare(
			"SELECT slug, label FROM taxonomies WHERE name = 'tag' ORDER BY sort_order ASC, label ASC",
		)
		.all<{ slug: string; label: string }>();

	const seen = new Set<string>();
	const options: RegisteredTagOption[] = [];
	for (const row of rows.results ?? []) {
		const slugKey = row.slug.toLowerCase();
		const hashtag = formatHashtag(row.label);
		if (!hashtag) continue;
		const key = hashtag.toLowerCase();
		if (INTERNAL_TAGS.has(slugKey) || INTERNAL_TAGS.has(key.slice(1))) continue;
		if (seen.has(slugKey)) continue;
		seen.add(slugKey);
		options.push({ slug: row.slug, label: row.label, hashtag });
	}
	return options;
}

export interface ResolveSocialHashtagsOptions {
	db?: D1Database;
	entryId: string;
	maxHashtags: number;
	includeTags?: boolean;
	priorityHashtags?: string;
	fixedHashtags?: string;
	onWarn?: (message: string, detail?: Record<string, unknown>) => void;
}

/**
 * Resolve hashtags for social auto-posting:
 * 1. Tags attached to the post that match `priorityHashtags` (in priority order)
 * 2. Remaining tags attached to the post ordered by `taxonomies.sort_order ASC, label ASC`
 * 3. Fixed `hashtags` from plugin settings
 */
export async function resolveSocialHashtags(
	options: ResolveSocialHashtagsOptions,
): Promise<string[]> {
	const {
		db,
		entryId,
		maxHashtags,
		includeTags = true,
		priorityHashtags = "",
		fixedHashtags = "",
		onWarn,
	} = options;

	if (maxHashtags <= 0) return [];

	const orderedPostTags: Array<{ slugKey: string; hashtag: string; key: string }> = [];
	const seenPostKeys = new Set<string>();

	if (includeTags) {
		try {
			const orderMap = new Map<string, number>();
			if (db) {
				try {
					const rows = await db
						.prepare(
							"SELECT slug FROM taxonomies WHERE name = 'tag' ORDER BY sort_order ASC, label ASC",
						)
						.all<{ slug: string }>();
					(rows.results ?? []).forEach((row, idx) => {
						const k = row.slug.toLowerCase();
						if (!orderMap.has(k)) orderMap.set(k, idx);
					});
				} catch (err) {
					onWarn?.("Failed to load tag sort_order from D1", {
						error: err instanceof Error ? err.message : String(err),
					});
				}
			}

			const tagMap = await getTermsForEntries("posts", [entryId], "tag");
			const postTags = tagMap.get(entryId) ?? [];

			const sorted = [...postTags].sort((a, b) => {
				const oa = orderMap.get(a.slug.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
				const ob = orderMap.get(b.slug.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
				if (oa !== ob) return oa - ob;
				return a.label.localeCompare(b.label, "ja");
			});

			for (const t of sorted) {
				const formatted = formatHashtag(t.label);
				if (!formatted) continue;
				const key = formatted.toLowerCase();
				const slugKey = t.slug.toLowerCase();
				if (INTERNAL_TAGS.has(slugKey) || INTERNAL_TAGS.has(key.slice(1))) continue;
				if (seenPostKeys.has(key)) continue;
				seenPostKeys.add(key);
				orderedPostTags.push({ slugKey, hashtag: formatted, key });
			}
		} catch (err) {
			onWarn?.("Failed to fetch post tags for hashtags", {
				error: err instanceof Error ? err.message : String(err),
			});
		}
	}

	const result = new Map<string, string>();

	// 1. Priority hashtags (only if present on the article)
	if (priorityHashtags.trim() && orderedPostTags.length > 0) {
		for (const part of priorityHashtags.trim().split(/[\s,、]+/)) {
			const formatted = formatHashtag(part);
			if (!formatted) continue;
			const pKey = formatted.toLowerCase();
			const pSlug = part.trim().replace(/^[#＃]+/, "").toLowerCase();
			const matched = orderedPostTags.find(
				(item) => item.key === pKey || item.slugKey === pSlug,
			);
			if (matched && !result.has(matched.key)) {
				result.set(matched.key, matched.hashtag);
			}
		}
	}

	// 2. Remaining article tags in admin sort_order
	for (const item of orderedPostTags) {
		if (!result.has(item.key)) {
			result.set(item.key, item.hashtag);
		}
	}

	// 3. Fixed hashtags from settings
	if (fixedHashtags.trim()) {
		for (const part of fixedHashtags.trim().split(/[\s,、]+/)) {
			const formatted = formatHashtag(part);
			if (formatted && !result.has(formatted.toLowerCase())) {
				result.set(formatted.toLowerCase(), formatted);
			}
		}
	}

	return Array.from(result.values()).slice(0, maxHashtags);
}

/**
 * Parse user-entered hashtags (space / comma / Japanese comma separated) into normalized `#tag` strings.
 */
export function parseCustomHashtags(raw: string): string[] {
	if (!raw.trim()) return [];
	const seen = new Set<string>();
	const tags: string[] = [];
	for (const part of raw.trim().split(/[\s,、]+/)) {
		const formatted = formatHashtag(part);
		if (!formatted) continue;
		const key = formatted.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		tags.push(formatted);
	}
	return tags;
}

/**
 * Resolve hashtags for a post, preferring explicit `customHashtags` when non-empty.
 */
export async function resolvePostSocialHashtags(
	options: ResolveSocialHashtagsOptions & { customHashtags?: string | null },
): Promise<string[]> {
	const custom = parseCustomHashtags(options.customHashtags ?? "");
	if (custom.length > 0) return custom;
	return resolveSocialHashtags(options);
}

export async function handlePreviewHashtagsRoute(
	routeCtx: {
		request: Request;
		settings: {
			get<T>(key: string): Promise<T | null>;
		};
	},
	defaultMaxHashtags = 2,
) {
	const url = new URL(routeCtx.request.url);
	const entryId = (url.searchParams.get("entryId") ?? "").trim();
	if (!entryId) {
		return { hashtags: [] as string[], maxHashtags: defaultMaxHashtags };
	}

	let db: D1Database | undefined;
	try {
		const mod = (await import("cloudflare:workers")) as { env?: { DB?: D1Database } };
		db = mod.env?.DB;
	} catch {
		db = undefined;
	}

	const rawMax = await routeCtx.settings.get<number>("maxHashtags");
	const maxHashtags =
		typeof rawMax === "number" && Number.isFinite(rawMax)
			? Math.max(0, Math.floor(rawMax))
			: defaultMaxHashtags;
	const includeTags = (await routeCtx.settings.get<boolean>("includeTags")) !== false;
	const priorityHashtags = (await routeCtx.settings.get<string>("priorityHashtags")) ?? "";
	const fixedHashtags = (await routeCtx.settings.get<string>("hashtags")) ?? "";

	const hashtags = await resolveSocialHashtags({
		db,
		entryId,
		maxHashtags,
		includeTags,
		priorityHashtags,
		fixedHashtags,
	});

	return { hashtags, maxHashtags };
}

export async function handlePriorityTagsRoute(
	routeCtx: {
		request: Request;
		input?: unknown;
		settings: {
			get<T>(key: string): Promise<T | null>;
			set(key: string, value: unknown): Promise<void>;
		};
	},
	defaultMaxHashtags = 2,
) {
	let db: D1Database | undefined;
	try {
		const mod = (await import("cloudflare:workers")) as { env?: { DB?: D1Database } };
		db = mod.env?.DB;
	} catch {
		db = undefined;
	}

	if (routeCtx.request.method === "POST") {
		const body = (
			routeCtx.input && typeof routeCtx.input === "object" ? routeCtx.input : {}
		) as {
			priorityHashtags?: unknown;
		};
		const list = Array.isArray(body.priorityHashtags)
			? body.priorityHashtags
					.map((item) => (typeof item === "string" ? formatHashtag(item) : null))
					.filter((item): item is string => Boolean(item))
			: [];
		const unique = Array.from(new Set(list));
		await routeCtx.settings.set("priorityHashtags", unique.join(" "));
	}

	const rawPriority = (await routeCtx.settings.get<string>("priorityHashtags")) ?? "";
	const rawMax = await routeCtx.settings.get<number>("maxHashtags");
	const maxHashtags =
		typeof rawMax === "number" && Number.isFinite(rawMax)
			? Math.max(0, Math.floor(rawMax))
			: defaultMaxHashtags;
	const priorityHashtags = rawPriority
		.split(/[\s,、]+/)
		.map((s) => formatHashtag(s))
		.filter((s): s is string => Boolean(s));
	const availableTags = db ? await listRegisteredTags(db) : [];

	return {
		priorityHashtags,
		availableTags,
		maxHashtags,
	};
}
