import type { APIRoute } from "astro";
import { getSiteSettings } from "emdash";
import { readBody } from "../../utils/bounded-body";
import { isSameSiteHost, SITE_CONTENT_PATH_RE } from "../../utils/site-url";

const MAX_QUERY_CHARS = 40;

interface ChatSource {
	title: string;
	url: string;
}

function jsonResponse(payload: Record<string, unknown>, status = 200): Response {
	return new Response(JSON.stringify(payload), {
		status,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
		},
	});
}

function normalizeSourceUrl(rawKey: string | undefined, siteUrl: URL): string | null {
	if (!rawKey) return null;
	const trimmed = rawKey.trim();
	let prefix = "";
	let path = "";

	if (/^https?:\/\//i.test(trimmed)) {
		try {
			const parsed = new URL(trimmed);
			if (!isSameSiteHost(parsed.hostname, siteUrl.hostname)) {
				return null;
			}
			prefix = siteUrl.origin;
			path = parsed.pathname;
		} catch {
			return null;
		}
	} else if (/^\/(?:posts|pages|category|tag|archive)(?:\/|$)/.test(trimmed)) {
		path = trimmed.split(/[?#]/)[0] ?? "";
	} else if (/^(?:posts|pages)\/[^\s]+$/.test(trimmed)) {
		path = `/${trimmed.split(/[?#]/)[0] ?? ""}`;
	} else {
		return null;
	}

	// ページネーション（/page/2 などやクエリ）を除去し、一覧の1ページ目に正規化する
	path = path.replace(/\/page\/\d+\/?$/, "");
	if (path.length > 1) {
		path = path.replace(/\/+$/, "");
	}
	if (!SITE_CONTENT_PATH_RE.test(path)) {
		return null;
	}
	return `${prefix}${path}`;
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripArticleLinksFromAnswer(answer: string, siteOrigin: string): string {
	const originPattern = escapeRegExp(siteOrigin);
	// Markdownリンク [タイトル](https://example.com/...) はタイトルのみ残す
	let cleaned = answer.replace(
		new RegExp(
			`\\[([^\\]]+)\\]\\((?:${originPattern})?\\/(?:posts|pages|category|tag|archive)[^)]*\\)`,
			"gi",
		),
		"$1",
	);
	// 裸のサイト内記事URL（https://example.com/posts/... 等）を除去する
	cleaned = cleaned.replace(
		new RegExp(
			`${originPattern}\\/(?:posts|pages|category|tag|archive)[^\\s)）」』、。]*`,
			"gi",
		),
		"",
	);
	// URL除去後に残った空行や行末スペースを整理する
	cleaned = cleaned
		.replace(/[ \t]+\n/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
	return cleaned;
}

function extractSources(
	chunks: Array<{ item?: { key?: string; metadata?: Record<string, unknown> } }> | undefined,
	siteUrl: URL,
): ChatSource[] {
	if (!Array.isArray(chunks)) return [];
	const seen = new Set<string>();
	const sources: ChatSource[] = [];

	for (const chunk of chunks) {
		const meta = chunk?.item?.metadata;
		const rawUrl =
			(typeof meta?.url === "string" && meta.url) ||
			(typeof chunk?.item?.key === "string" && chunk.item.key) ||
			"";
		const url = normalizeSourceUrl(rawUrl, siteUrl);
		if (!url) continue;
		const dedupeKey = url.startsWith(siteUrl.origin) ? url.slice(siteUrl.origin.length) || "/" : url;
		if (seen.has(dedupeKey)) continue;
		seen.add(dedupeKey);

		const title =
			(typeof meta?.title === "string" && meta.title.trim()) ||
			dedupeKey ||
			url;
		sources.push({ title, url });
		if (sources.length >= 3) break;
	}
	return sources;
}

export const POST: APIRoute = async ({ request }) => {
	let query = "";
	try {
		const raw = new TextDecoder().decode(await readBody(request.body, 512));
		const parsed = JSON.parse(raw) as { query?: unknown };
		if (typeof parsed.query === "string") {
			query = parsed.query.trim();
		}
	} catch (err) {
		if (err instanceof RangeError) {
			return jsonResponse({ ok: false, error: "リクエストサイズが大きすぎます。" }, 413);
		}
		return jsonResponse({ ok: false, error: "不正なリクエストです。" }, 400);
	}

	const charCount = [...query].length;
	if (charCount === 0) {
		return jsonResponse({ ok: false, error: "質問を入力してください。" }, 400);
	}
	if (charCount > MAX_QUERY_CHARS) {
		return jsonResponse(
			{ ok: false, error: `質問は${MAX_QUERY_CHARS}文字以内で入力してください。` },
			400,
		);
	}

	try {
		const siteUrl = new URL(request.url);
		const { env } = await import("cloudflare:workers");
		const client = request.headers.get("CF-Connecting-IP") || "unknown";
		if (env.CHAT_LIMIT && !(await env.CHAT_LIMIT.limit({ key: client })).success) {
			return jsonResponse(
				{ ok: false, error: "質問回数の上限に達しました。少し時間をおいてお試しください。" },
				429,
			);
		}

		if (!env.AI_SEARCH) {
			return jsonResponse(
				{ ok: false, error: "AI Search バインディングが設定されていません。" },
				503,
			);
		}

		const instanceId = env.AI_SEARCH_INSTANCE?.trim();
		if (!instanceId) {
			return jsonResponse(
				{ ok: false, error: "AI Search インスタンスが設定されていません。" },
				503,
			);
		}
		let siteName = "このサイト";
		try {
			const settings = await getSiteSettings();
			if (settings?.title?.trim()) {
				siteName = settings.title.trim();
			}
		} catch {
			// Fall back to generic site name if settings are unavailable
		}
		const instance = env.AI_SEARCH.get(instanceId);
		const result = await instance.chatCompletions({
			messages: [
				{
					role: "system",
					content:
						`あなたは技術ブログ「${siteName}」の案内アシスタントです。検索結果（コンテキスト）に基づいて日本語で簡潔に回答してください。参照リンクは画面下部に自動表示されるため、本文中には記事のURLやMarkdownリンク（[タイトル](URL)）を一切書かず、記事タイトルのみで案内してください。根拠が検索結果にない場合は推測せず、該当記事が見つからない旨とお問い合わせページ（/contact）への案内を伝えてください。`,
				},
				{ role: "user", content: query },
			],
			ai_search_options: {
				retrieval: {
					max_num_results: 4,
					match_threshold: 0.35,
				},
			},
		});

		const rawAnswer =
			result.choices?.[0]?.message?.content?.trim() ||
			"該当する記事が見つかりませんでした。";
		const answer = stripArticleLinksFromAnswer(rawAnswer, siteUrl.origin) || rawAnswer;
		const sources = extractSources(result.chunks, siteUrl);
		return jsonResponse({ ok: true, answer, sources });
	} catch (err) {
		console.error("[chat] AI Search failed:", err);
		return jsonResponse(
			{ ok: false, error: "回答の取得中にエラーが発生しました。時間をおいてお試しください。" },
			502,
		);
	}
};
