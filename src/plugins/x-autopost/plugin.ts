import { definePlugin, getTermsForEntries } from "emdash";
import twitterText from "twitter-text";
import { getValidXAccessToken, type XOAuthEnv } from "./oauth2";

const DEFAULT_MAX_HASHTAGS = 2;
const INTERNAL_TAGS = new Set(["pickup", "ピックアップ"]);
const graphemes = new Intl.Segmenter();

function weightedLength(str: string): number {
	return twitterText.parseTweet(str).weightedLength;
}

function truncateToWeightedLength(str: string, maxWeight: number): string {
	if (maxWeight <= 0) return "";
	if (weightedLength(str) <= maxWeight) return str;
	if (maxWeight < weightedLength("…")) return "";
	const ends = Array.from(graphemes.segment(str), ({ index, segment }) => index + segment.length);
	let low = 0;
	let high = ends.length - 1;
	let out = "";
	while (low <= high) {
		const middle = Math.floor((low + high) / 2);
		const candidate = `${str.slice(0, ends[middle]).trimEnd()}…`;
		if (weightedLength(candidate) <= maxWeight) {
			out = candidate;
			low = middle + 1;
		} else {
			high = middle - 1;
		}
	}
	return out;
}

function formatHashtag(raw: string): string | null {
	const cleaned = raw
		.trim()
		.replace(/^[#＃]+/, "")
		.replace(/[\s・/／\-.,!?()（）「」『』]+/g, "");
	if (!cleaned) return null;
	return `#${cleaned}`;
}

function buildTweetText(
	title: string,
	postUrl: string,
	prefix: string,
	hashtags: string[],
	excerpt: string,
): string {
	// X assigns 23 weighted characters to the URL; reserve one more for its newline.
	let remaining = 280 - 24;
	const minTitleWeight = Math.min(40, weightedLength(title));
	const excerptReserve = excerpt ? Math.min(40, weightedLength(excerpt) + 1) : 0;
	const fittingTags: string[] = [];
	for (const hashtag of hashtags) {
		const weight = weightedLength(hashtag) + 1;
		if (remaining - weight < minTitleWeight + excerptReserve) continue;
		fittingTags.push(hashtag);
		remaining -= weight;
	}

	const maxHeadWeight = remaining - excerptReserve;
	const cleanPrefix = truncateToWeightedLength(prefix.trim(), maxHeadWeight - minTitleWeight - 1);
	const head = cleanPrefix ? `${cleanPrefix} ${title}` : title;
	const trimmedHead = truncateToWeightedLength(head, maxHeadWeight);
	const trimmedExcerpt = truncateToWeightedLength(excerpt, remaining - weightedLength(trimmedHead) - 1);

	return [trimmedHead, trimmedExcerpt, fittingTags.join(" "), postUrl].filter(Boolean).join("\n");
}

export function createPlugin() {
	return definePlugin({
		id: "breeze-x-autopost",
		version: "0.1.0",
		capabilities: ["content:read"],
		admin: {
			settingsSchema: {
				enabled: {
					type: "boolean",
					label: "記事公開時にXへ自動投稿する",
					default: true,
				},
				siteUrl: {
					type: "string",
					label: "サイトURL（未設定時は環境変数 SITE_URL を使用）",
					default: "",
				},
				prefix: {
					type: "string",
					label: "投稿の冒頭に付ける文言（任意）",
					default: "【新着記事】",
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
					label: "Xの投稿本文に記事の抜粋を含める",
					default: true,
				},
				hashtags: {
					type: "string",
					label: "固定ハッシュタグ（スペース区切り・任意）",
					default: "",
				},
			},
		},
		hooks: {
			"content:afterPublish": async (event, ctx) => {
				if (event.collection !== "posts") return;

				const settings = Object.fromEntries(
					(await ctx.settings.list()).map(({ key, value }) => [key, value]),
				) as {
					enabled?: boolean;
					siteUrl?: string;
					prefix?: string;
					includeTags?: boolean;
					maxHashtags?: number;
					includeExcerpt?: boolean;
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
					post_to_x?: boolean | number | null;
					data?: {
						title?: string;
						excerpt?: string | null;
						post_to_x?: boolean | number | null;
					};
				};
				const entryId = entry?.id ?? "";
				const slug = entry?.slug ?? "";
				const title = (entry?.data?.title ?? entry?.title ?? "").trim();
				const excerpt = (entry?.data?.excerpt ?? entry?.excerpt ?? "").trim();
				const postToX = entry?.data?.post_to_x ?? entry?.post_to_x;

				if (!entryId || !slug || !title) {
					return;
				}

				if (postToX !== true && postToX !== 1) {
					ctx.log.info("Skipping X autopost (post_to_x is off for this entry)", {
						entryId,
					});
					return;
				}

				let env: XOAuthEnv = {};
				try {
					const mod = (await import("cloudflare:workers")) as { env?: XOAuthEnv };
					env = mod.env ?? {};
				} catch {
					return;
				}

				let accessToken: string | null = null;
				try {
					accessToken = await getValidXAccessToken(env);
				} catch (err) {
					ctx.log.error("Failed to refresh X OAuth 2.0 token", {
						error: err instanceof Error ? err.message : String(err),
						entryId,
					});
					return;
				}

				if (!accessToken) {
					ctx.log.info("X OAuth 2.0 not connected or credentials missing; skipping auto-post", {
						entryId,
						slug,
					});
					return;
				}

				if (!env.DB) return;

				const configuredMaxHashtags = settings.maxHashtags ?? DEFAULT_MAX_HASHTAGS;
				const maxHashtags = Number.isFinite(configuredMaxHashtags)
					? Math.max(0, Math.floor(configuredMaxHashtags))
					: DEFAULT_MAX_HASHTAGS;
				const hashtagSet = new Map<string, string>();
				if (maxHashtags > 0 && settings.includeTags !== false) {
					try {
						const tagMap = await getTermsForEntries("posts", [entryId], "tag");
						const postTags = tagMap.get(entryId) ?? [];
						for (const t of postTags) {
							const formatted = formatHashtag(t.label);
							if (!formatted) continue;
							const key = formatted.toLowerCase();
							if (INTERNAL_TAGS.has(t.slug.toLowerCase()) || INTERNAL_TAGS.has(key.slice(1))) continue;
							hashtagSet.set(key, formatted);
						}
					} catch (err) {
						ctx.log.warn("Failed to fetch post tags for hashtags", {
							error: err instanceof Error ? err.message : String(err),
						});
					}
				}
				if (maxHashtags > 0 && settings.hashtags?.trim()) {
					for (const part of settings.hashtags.trim().split(/\s+/)) {
						const formatted = formatHashtag(part);
						if (formatted) {
							hashtagSet.set(formatted.toLowerCase(), formatted);
						}
					}
				}
				const hashtags = Array.from(hashtagSet.values()).slice(0, maxHashtags);

				const baseUrl = (settings.siteUrl?.trim() || (env as { SITE_URL?: string }).SITE_URL?.trim() || "").replace(/\/+$/, "");
				if (!baseUrl) {
					console.warn("[breeze-x-autopost] siteUrl / SITE_URL が未設定のため投稿をスキップしました。");
					return;
				}
				const postUrl = `${baseUrl}/posts/${encodeURIComponent(slug)}`;
				const tweetText = buildTweetText(
					title,
					postUrl,
					settings.prefix ?? "【新着記事】",
					hashtags,
					settings.includeExcerpt === false ? "" : excerpt,
				);

				const reservation = "pending:" + crypto.randomUUID();
                const claimed = await env.DB.prepare("INSERT INTO _breeze_x_posts (entry_id, slug, tweet_id) VALUES (?1, ?2, ?3) ON CONFLICT(entry_id) DO NOTHING RETURNING entry_id").bind(entryId, slug, reservation).first();
                if (!claimed) return;
                const res = await fetch("https://api.x.com/2/tweets", {
					method: "POST",
					headers: {
						Authorization: `Bearer ${accessToken}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({ text: tweetText }),
				});

				if (!res.ok) {
					if (res.status >= 400 && res.status < 500) await env.DB.prepare("DELETE FROM _breeze_x_posts WHERE entry_id=?1 AND tweet_id=?2").bind(entryId, reservation).run();
                    const errText = await res.text().catch(() => "");
					ctx.log.error("Failed to post to X", {
						status: res.status,
						body: errText.slice(0, 300),
						entryId,
						slug,
					});
					return;
				}

				const payload = (await res.json().catch(() => ({}))) as {
					data?: { id?: string };
				};
				const tweetId = payload?.data?.id ?? "unknown";

				if (env.DB) {
					try {
						await env.DB.prepare(
							`UPDATE _breeze_x_posts SET tweet_id=?3 WHERE entry_id=?1 AND tweet_id=?2`,
                        ).bind(entryId, reservation, tweetId)
							.run();
					} catch (err) {
						ctx.log.warn("Failed to record posted tweet in D1", {
							error: err instanceof Error ? err.message : String(err),
						});
					}
				}

				ctx.log.info("Auto-posted to X", { entryId, slug, tweetId });
			},
		},
	});
}

export default createPlugin;
