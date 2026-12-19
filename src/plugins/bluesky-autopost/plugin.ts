import { definePlugin } from "emdash";
import {
	handlePriorityTagsRoute,
	resolvePostSocialHashtags,
} from "../../utils/social-hashtags";

const DEFAULT_PDS_URL = "https://bsky.social";
const DEFAULT_MAX_HASHTAGS = 2;
const MAX_GRAPHEMES = 300;
const MAX_THUMB_BYTES = 950_000;

const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
const encoder = new TextEncoder();

interface BlueskyEnv {
	DB?: D1Database;
	SITE_URL?: string;
	BLUESKY_HANDLE?: string;
	BLUESKY_APP_PASSWORD?: string;
	BLUESKY_PDS_URL?: string;
}

interface Facet {
	index: { byteStart: number; byteEnd: number };
	features: Array<
		| { $type: "app.bsky.richtext.facet#link"; uri: string }
		| { $type: "app.bsky.richtext.facet#tag"; tag: string }
	>;
}

function graphemeLength(str: string): number {
	let count = 0;
	for (const _ of segmenter.segment(str)) count++;
	return count;
}

function truncateToGraphemes(str: string, maxGraphemes: number): string {
	if (maxGraphemes <= 0) return "";
	const segments = Array.from(segmenter.segment(str), (s) => s.segment);
	if (segments.length <= maxGraphemes) return str;
	if (maxGraphemes === 1) return "…";
	return `${segments.slice(0, maxGraphemes - 1).join("").trimEnd()}…`;
}

function buildBlueskyPostText(
	title: string,
	postUrl: string,
	prefix: string,
	hashtags: string[],
	excerpt: string,
): { text: string; urlStartChar: number; urlEndChar: number; tagRanges: Array<{ startChar: number; endChar: number; tag: string }> } {
	const urlLen = graphemeLength(postUrl);
	// Reserve space for the URL + newline.
	let remaining = MAX_GRAPHEMES - urlLen - 1;

	const minTitleLen = Math.min(40, graphemeLength(title));
	const excerptReserve = excerpt ? Math.min(40, graphemeLength(excerpt) + 1) : 0;

	const fittingTags: string[] = [];
	for (const hashtag of hashtags) {
		const len = graphemeLength(hashtag) + 1;
		if (remaining - len < minTitleLen + excerptReserve) continue;
		fittingTags.push(hashtag);
		remaining -= len;
	}

	const tagsLine = fittingTags.join(" ");
	const tagsReserve = tagsLine ? graphemeLength(tagsLine) + 1 : 0;
	const maxHeadLen = remaining - excerptReserve - (tagsReserve > 0 ? 0 : 0);

	const cleanPrefix = prefix.trim()
		? truncateToGraphemes(prefix.trim(), Math.max(0, maxHeadLen - minTitleLen - 1))
		: "";
	const head = cleanPrefix ? `${cleanPrefix} ${title}` : title;
	const trimmedHead = truncateToGraphemes(head, maxHeadLen);
	const trimmedExcerpt = excerpt
		? truncateToGraphemes(excerpt, Math.max(0, remaining - graphemeLength(trimmedHead) - 1))
		: "";

	const parts = [trimmedHead, trimmedExcerpt, tagsLine, postUrl].filter(Boolean);
	const text = parts.join("\n");

	const urlStartChar = text.lastIndexOf(postUrl);
	const urlEndChar = urlStartChar + postUrl.length;

	const tagRanges: Array<{ startChar: number; endChar: number; tag: string }> = [];
	if (tagsLine) {
		const tagsLineStart = text.indexOf(tagsLine);
		let cursor = tagsLineStart;
		for (const ht of fittingTags) {
			const idx = text.indexOf(ht, cursor);
			if (idx !== -1) {
				tagRanges.push({ startChar: idx, endChar: idx + ht.length, tag: ht.slice(1) });
				cursor = idx + ht.length;
			}
		}
	}

	return { text, urlStartChar, urlEndChar, tagRanges };
}

function buildFacets(
	text: string,
	postUrl: string,
	urlStartChar: number,
	urlEndChar: number,
	tagRanges: Array<{ startChar: number; endChar: number; tag: string }>,
): Facet[] {
	const facets: Facet[] = [];
	const byteOffsetOf = (charIdx: number) => encoder.encode(text.slice(0, charIdx)).byteLength;

	if (urlStartChar >= 0) {
		facets.push({
			index: {
				byteStart: byteOffsetOf(urlStartChar),
				byteEnd: byteOffsetOf(urlEndChar),
			},
			features: [{ $type: "app.bsky.richtext.facet#link", uri: postUrl }],
		});
	}

	for (const tr of tagRanges) {
		facets.push({
			index: {
				byteStart: byteOffsetOf(tr.startChar),
				byteEnd: byteOffsetOf(tr.endChar),
			},
			features: [{ $type: "app.bsky.richtext.facet#tag", tag: tr.tag }],
		});
	}

	return facets;
}

async function createSession(pdsUrl: string, identifier: string, password: string) {
	const res = await fetch(`${pdsUrl}/xrpc/com.atproto.server.createSession`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ identifier, password }),
	});
	if (!res.ok) {
		const errText = await res.text().catch(() => "");
		throw new Error(`createSession HTTP ${res.status}: ${errText.slice(0, 200)}`);
	}
	const data = (await res.json()) as { did?: string; accessJwt?: string };
	if (!data.did || !data.accessJwt) {
		throw new Error("createSession response missing did or accessJwt");
	}
	return { did: data.did, accessJwt: data.accessJwt };
}

async function uploadOgThumb(
	pdsUrl: string,
	accessJwt: string,
	baseUrl: string,
	slug: string,
): Promise<unknown | undefined> {
	try {
		const ogRes = await fetch(`${baseUrl}/og/${encodeURIComponent(slug)}.png`);
		if (!ogRes.ok) return undefined;
		const contentType = ogRes.headers.get("content-type") || "image/png";
		const buf = await ogRes.arrayBuffer();
		if (buf.byteLength === 0 || buf.byteLength > MAX_THUMB_BYTES) return undefined;

		const uploadRes = await fetch(`${pdsUrl}/xrpc/com.atproto.repo.uploadBlob`, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${accessJwt}`,
				"Content-Type": contentType,
			},
			body: buf,
		});
		if (!uploadRes.ok) return undefined;
		const json = (await uploadRes.json()) as { blob?: unknown };
		return json.blob;
	} catch {
		return undefined;
	}
}

export function createPlugin() {
	return definePlugin({
		id: "breeze-bluesky-autopost",
		version: "0.1.0",
		capabilities: ["content:read"],
		admin: {
			pages: [{ path: "/tags", label: "Bluesky優先タグ設定", icon: "hash" }],
			settingsSchema: {
				enabled: {
					type: "boolean",
					label: "記事公開時にBlueskyへ自動投稿する",
					default: true,
				},
				requireEntryToggle: {
					type: "boolean",
					label: "記事の「Blueskyに自動投稿する」がONのときのみ投稿する",
					default: true,
				},
				handle: {
					type: "string",
					label: "Blueskyハンドル（未設定時は環境変数 BLUESKY_HANDLE を使用）",
					default: "",
				},
				pdsUrl: {
					type: "string",
					label: "PDS URL（未設定時は https://bsky.social）",
					default: "",
				},
				siteUrl: {
					type: "string",
					label: "サイトURL（未設定時は環境変数 SITE_URL を使用）",
					default: "",
				},
				prefix: {
					type: "string",
					label: "投稿の冒頭に付ける文言（任意）",
					default: "",
				},
				includeTags: {
					type: "boolean",
					label: "記事のタグをハッシュタグとして自動付与する",
					default: true,
				},
				maxHashtags: {
					type: "number",
					label: "ハッシュタグの最大数",
					default: DEFAULT_MAX_HASHTAGS,
					min: 0,
				},
				includeExcerpt: {
					type: "boolean",
					label: "投稿本文に記事の抜粋を含める",
					default: true,
				},
				hashtags: {
					type: "string",
					label: "固定ハッシュタグ（スペース区切り・任意）",
					default: "",
				},
			},
		},
		routes: {
			priorityTags: {
				permission: "plugins:manage",
				methods: ["GET", "POST"],
				handler: async (routeCtx) => handlePriorityTagsRoute(routeCtx, DEFAULT_MAX_HASHTAGS),
			},
		},
		hooks: {
			"content:afterPublish": async (event, ctx) => {
				if (event.collection !== "posts") return;

				const settings = Object.fromEntries(
					(await ctx.settings.list()).map(({ key, value }) => [key, value]),
				) as {
					enabled?: boolean;
					requireEntryToggle?: boolean;
					handle?: string;
					pdsUrl?: string;
					siteUrl?: string;
					prefix?: string;
					includeTags?: boolean;
					maxHashtags?: number;
					includeExcerpt?: boolean;
					priorityHashtags?: string;
					hashtags?: string;
				};
				if (settings.enabled === false) {
					return;
				}

				const entry = event.content as unknown as {
					id?: string;
					slug?: string;
					title?: string;
					excerpt?: string | null;
					post_to_bluesky?: boolean | number | null;
					sns_hashtags?: string | null;
					data?: {
						title?: string;
						excerpt?: string | null;
						post_to_bluesky?: boolean | number | null;
						sns_hashtags?: string | null;
					};
				};
				const entryId = entry?.id ?? "";
				const slug = entry?.slug ?? "";
				const title = (entry?.data?.title ?? entry?.title ?? "").trim();
				const excerpt = (entry?.data?.excerpt ?? entry?.excerpt ?? "").trim();
				const postToBluesky = entry?.data?.post_to_bluesky ?? entry?.post_to_bluesky;
				const customHashtags = entry?.data?.sns_hashtags ?? entry?.sns_hashtags ?? "";

				if (!entryId || !slug || !title) {
					return;
				}

				if (settings.requireEntryToggle !== false && postToBluesky !== true && postToBluesky !== 1) {
					ctx.log.info("Skipping Bluesky autopost (post_to_bluesky is off for this entry)", {
						entryId,
					});
					return;
				}

				let env: BlueskyEnv = {};
				try {
					const mod = (await import("cloudflare:workers")) as { env?: BlueskyEnv };
					env = mod.env ?? {};
				} catch {
					return;
				}

				const handle = (settings.handle?.trim() || env.BLUESKY_HANDLE?.trim() || "").replace(/^@/, "");
				const appPassword = env.BLUESKY_APP_PASSWORD?.trim() || "";
				if (!handle || !appPassword) {
					ctx.log.info("Bluesky credentials missing; skipping auto-post", {
						entryId,
						slug,
					});
					return;
				}

				if (!env.DB) return;

				const baseUrl = (settings.siteUrl?.trim() || env.SITE_URL?.trim() || "").replace(/\/+$/, "");
				if (!baseUrl) {
					ctx.log.warn("siteUrl / SITE_URL is not set; skipping Bluesky autopost");
					return;
				}

				const pdsUrl = (settings.pdsUrl?.trim() || env.BLUESKY_PDS_URL?.trim() || DEFAULT_PDS_URL).replace(
					/\/+$/,
					"",
				);

				await env.DB.prepare(
					"CREATE TABLE IF NOT EXISTS _breeze_bluesky_posts (entry_id TEXT PRIMARY KEY, slug TEXT NOT NULL, post_uri TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')))",
				).run();

				const reservation = "pending:" + crypto.randomUUID();
				const claimed = await env.DB.prepare(
					"INSERT INTO _breeze_bluesky_posts (entry_id, slug, post_uri) VALUES (?1, ?2, ?3) ON CONFLICT(entry_id) DO NOTHING RETURNING entry_id",
				)
					.bind(entryId, slug, reservation)
					.first();
				if (!claimed) return;

				try {
					const configuredMaxHashtags = settings.maxHashtags ?? DEFAULT_MAX_HASHTAGS;
					const maxHashtags = Number.isFinite(configuredMaxHashtags)
						? Math.max(0, Math.floor(configuredMaxHashtags))
						: DEFAULT_MAX_HASHTAGS;
					const hashtags = await resolvePostSocialHashtags({
						db: env.DB,
						entryId,
						maxHashtags,
						includeTags: settings.includeTags !== false,
						priorityHashtags: settings.priorityHashtags,
						fixedHashtags: settings.hashtags,
						customHashtags,
						onWarn: (msg, detail) => ctx.log.warn(msg, detail),
					});

					const postUrl = `${baseUrl}/posts/${encodeURIComponent(slug)}`;
					const { text, urlStartChar, urlEndChar, tagRanges } = buildBlueskyPostText(
						title,
						postUrl,
						settings.prefix ?? "",
						hashtags,
						settings.includeExcerpt === false ? "" : excerpt,
					);
					const facets = buildFacets(text, postUrl, urlStartChar, urlEndChar, tagRanges);

					const { did, accessJwt } = await createSession(pdsUrl, handle, appPassword);
					const thumb = await uploadOgThumb(pdsUrl, accessJwt, baseUrl, slug);

					const external: Record<string, unknown> = {
						uri: postUrl,
						title,
						description: excerpt || title,
					};
					if (thumb) {
						external.thumb = thumb;
					}

					const record: Record<string, unknown> = {
						$type: "app.bsky.feed.post",
						text,
						facets,
						langs: ["ja"],
						createdAt: new Date().toISOString(),
						embed: {
							$type: "app.bsky.embed.external",
							external,
						},
					};

					const res = await fetch(`${pdsUrl}/xrpc/com.atproto.repo.createRecord`, {
						method: "POST",
						headers: {
							Authorization: `Bearer ${accessJwt}`,
							"Content-Type": "application/json",
						},
						body: JSON.stringify({
							repo: did,
							collection: "app.bsky.feed.post",
							record,
						}),
					});

					if (!res.ok) {
						if (res.status >= 400 && res.status < 500) {
							await env.DB.prepare(
								"DELETE FROM _breeze_bluesky_posts WHERE entry_id=?1 AND post_uri=?2",
							)
								.bind(entryId, reservation)
								.run();
						}
						const errText = await res.text().catch(() => "");
						ctx.log.error("Failed to post to Bluesky", {
							status: res.status,
							body: errText.slice(0, 300),
							entryId,
							slug,
						});
						return;
					}

					const payload = (await res.json().catch(() => ({}))) as { uri?: string };
					const postUri = payload?.uri ?? "unknown";

					await env.DB.prepare(
						"UPDATE _breeze_bluesky_posts SET post_uri=?3 WHERE entry_id=?1 AND post_uri=?2",
					)
						.bind(entryId, reservation, postUri)
						.run();

					ctx.log.info("Auto-posted to Bluesky", { entryId, slug, postUri });
				} catch (err) {
					await env.DB.prepare("DELETE FROM _breeze_bluesky_posts WHERE entry_id=?1 AND post_uri=?2")
						.bind(entryId, reservation)
						.run()
						.catch(() => {});
					ctx.log.error("Bluesky autopost error", {
						error: err instanceof Error ? err.message : String(err),
						entryId,
						slug,
					});
				}
			},
		},
	});
}

export default createPlugin;
