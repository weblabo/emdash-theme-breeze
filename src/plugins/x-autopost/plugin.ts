import { definePlugin } from "emdash";
import twitterText from "twitter-text";
import { getValidXAccessToken, type XOAuthEnv } from "./oauth2";
import {
	handlePreviewHashtagsRoute,
	handlePriorityTagsRoute,
	resolvePostSocialHashtags,
} from "../../utils/social-hashtags";
import {
	buildAutopostUrl,
	claimAutopostSlot,
	extractAutopostEntry,
	finalizeAutopostSlot,
	releaseAutopostSlot,
	resolveAutopostBaseUrl,
	resolveMaxHashtags,
} from "../../utils/social-autopost";

const DEFAULT_MAX_HASHTAGS = 2;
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
			pages: [{ path: "/tags", label: "X優先タグ設定", icon: "hash" }],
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
		routes: {
			priorityTags: {
				permission: "plugins:manage",
				methods: ["GET", "POST"],
				handler: async (routeCtx) => handlePriorityTagsRoute(routeCtx, DEFAULT_MAX_HASHTAGS),
			},
			previewHashtags: {
				permission: "content:read",
				methods: ["GET"],
				handler: async (routeCtx) => handlePreviewHashtagsRoute(routeCtx, DEFAULT_MAX_HASHTAGS),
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
					priorityHashtags?: string;
					hashtags?: string;
				};
				if (settings.enabled === false) {
					return;
				}

				const extracted = extractAutopostEntry(event.content, "post_to_x");
				if (!extracted) {
					return;
				}
				const { entryId, slug, title, excerpt, toggleEnabled, customHashtags } = extracted;

				if (!toggleEnabled) {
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

				const maxHashtags = resolveMaxHashtags(settings.maxHashtags, DEFAULT_MAX_HASHTAGS);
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

				const baseUrl = resolveAutopostBaseUrl(
					settings.siteUrl,
					(env as { SITE_URL?: string }).SITE_URL,
				);
				if (!baseUrl) {
					console.warn("[breeze-x-autopost] siteUrl / SITE_URL が未設定のため投稿をスキップしました。");
					return;
				}
				const postUrl = buildAutopostUrl(baseUrl, slug);
				const tweetText = buildTweetText(
					title,
					postUrl,
					settings.prefix ?? "",
					hashtags,
					settings.includeExcerpt === false ? "" : excerpt,
				);

				const reservation = await claimAutopostSlot(env.DB, "x", entryId, slug);
				if (!reservation) return;
				const res = await fetch("https://api.x.com/2/tweets", {
					method: "POST",
					headers: {
						Authorization: `Bearer ${accessToken}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({ text: tweetText }),
				});

				if (!res.ok) {
					if (res.status >= 400 && res.status < 500) {
						await releaseAutopostSlot(env.DB, "x", entryId, reservation);
					}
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
						await finalizeAutopostSlot(env.DB, "x", entryId, reservation, tweetId);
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
