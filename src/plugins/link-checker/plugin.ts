import { definePlugin } from "emdash";
import {
	addWhitelistPattern,
	checkExternalUrls,
	checkSingleEntryLinks,
	deleteOrphanR2Objects,
	deleteUnusedMedia,
	getLatestSavedScan,
	listDraftEntries,
	listWhitelist,
	removeWhitelistPattern,
	runSiteLinkScan,
} from "./scanner";

async function validateLinksBeforePublish(
	event: {
		collection?: string;
		content?: Record<string, unknown>;
	},
	ctx: { settings?: Record<string, unknown>; log?: { warn: (msg: string, meta?: unknown) => void } },
) {
	if (event.collection !== "posts" && event.collection !== "pages") return;
	const settings = (ctx.settings ?? {}) as {
		blockPublishOnBrokenInternal?: boolean;
		blockPublishOnBrokenExternal?: boolean;
	};
	const checkInternal = settings.blockPublishOnBrokenInternal !== false;
	const checkExternal = settings.blockPublishOnBrokenExternal !== false;
	if (!checkInternal && !checkExternal) return;

	const entry = (event.content ?? {}) as {
		id?: string;
		slug?: string;
		title?: string;
		content?: unknown;
		data?: {
			title?: string;
			content?: unknown;
		};
	};
	const id = String(entry.id ?? "");
	if (!id) return;

	try {
		const res = await checkSingleEntryLinks({
			collection: event.collection,
			id,
			slug: entry.slug,
			title: entry.data?.title ?? entry.title,
			rawContent: entry.data?.content ?? entry.content,
		});

		const errorMessages: string[] = [];

		if (checkInternal) {
			const blockingInternal = res.internalIssues.filter(
				(i) =>
					i.status === "broken_internal" ||
					i.status === "broken_anchor" ||
					i.status === "malformed",
			);
			if (blockingInternal.length > 0) {
				const summary = blockingInternal
					.slice(0, 3)
					.map((i) => i.href || "(空のURL)")
					.join(", ");
				const more = blockingInternal.length > 3 ? ` 他${blockingInternal.length - 3}件` : "";
				errorMessages.push(`内部リンクエラー(${blockingInternal.length}件): ${summary}${more}`);
			}
		}

		if (checkExternal && res.externalLinks.length > 0) {
			const targets = res.externalLinks
				.filter((item) => !item.whitelisted)
				.slice(0, 10)
				.map((item) => item.url);
			if (targets.length > 0) {
				const extRes = await checkExternalUrls(targets);
				const brokenExt = extRes.filter((r) => r.status === "broken");
				if (brokenExt.length > 0) {
					const summary = brokenExt
						.slice(0, 3)
						.map((r) => `${r.url} (${r.detail})`)
						.join(", ");
					const more = brokenExt.length > 3 ? ` 他${brokenExt.length - 3}件` : "";
					errorMessages.push(`外部リンクエラー(${brokenExt.length}件): ${summary}${more}`);
				}
			}
		}

		if (errorMessages.length > 0) {
			const reason = `公開前リンクチェックで問題が見つかりました — ${errorMessages.join(" / ")}`;
			return {
				cancel: true as const,
				reason: reason.slice(0, 480),
			};
		}
	} catch (err) {
		ctx.log?.warn("Pre-publish link check skipped due to error", {
			error: err instanceof Error ? err.message : String(err),
			id,
		});
	}
}

export function createPlugin() {
	return definePlugin({
		id: "breeze-link-checker",
		version: "0.2.0",
		capabilities: ["hooks.content-policy:register"],
		admin: {
			entry: "./admin.tsx",
			pages: [{ path: "/check", label: "リンク切れチェック", icon: "link" }],
			settingsSchema: {
				blockPublishOnBrokenInternal: {
					type: "boolean",
					label: "内部リンク切れがある場合は公開・予約を止める",
					default: true,
				},
				blockPublishOnBrokenExternal: {
					type: "boolean",
					label: "外部リンク切れ（接続エラー・404など）がある場合は公開・予約を止める",
					default: true,
				},
			},
		},
		hooks: {
			"content:beforePublish": async (event, ctx) => {
				return validateLinksBeforePublish(
					event as { collection?: string; content?: Record<string, unknown> },
					ctx as unknown as Parameters<typeof validateLinksBeforePublish>[1],
				);
			},
			"content:beforeSchedule": async (event, ctx) => {
				return validateLinksBeforePublish(
					event as { collection?: string; content?: Record<string, unknown> },
					ctx as unknown as Parameters<typeof validateLinksBeforePublish>[1],
				);
			},
		},
		routes: {
			scan: {
				permission: "plugins:manage",
				methods: ["GET", "POST"],
				handler: async (routeCtx) => {
					const method = routeCtx.request.method.toUpperCase();
					if (method === "GET") {
						const cached = await getLatestSavedScan();
						return { ok: true, ...cached };
					}
					const result = await runSiteLinkScan();
					return { ok: true, scan: result, whitelist: result.whitelist };
				},
			},
			drafts: {
				permission: "plugins:manage",
				methods: ["GET"],
				handler: async () => {
					const drafts = await listDraftEntries();
					return { ok: true, drafts };
				},
			},
			"check-entry": {
				permission: "plugins:manage",
				methods: ["POST"],
				handler: async (routeCtx) => {
					const body =
						routeCtx.input && typeof routeCtx.input === "object"
							? (routeCtx.input as { collection?: string; id?: string })
							: ((await routeCtx.request.json().catch(() => ({}))) as {
									collection?: string;
									id?: string;
								});
					const collection = body.collection === "pages" ? "pages" : "posts";
					const id = String(body.id ?? "").trim();
					if (!id) {
						return { ok: false, error: "チェック対象の記事 ID が指定されていません。" };
					}
					try {
						const result = await checkSingleEntryLinks({ collection, id });
						return { ok: true, result };
					} catch (err) {
						return {
							ok: false,
							error: err instanceof Error ? err.message : "単一記事チェックに失敗しました。",
						};
					}
				},
			},
			"check-external": {
				permission: "plugins:manage",
				methods: ["POST"],
				handler: async (routeCtx) => {
					const body =
						routeCtx.input && typeof routeCtx.input === "object"
							? (routeCtx.input as { urls?: unknown })
							: ((await routeCtx.request.json().catch(() => ({}))) as { urls?: unknown });
					const urls = Array.isArray(body.urls)
						? body.urls.filter((u): u is string => typeof u === "string" && u.trim().length > 0)
						: [];
					if (urls.length === 0) {
						return { ok: false, error: "チェック対象の URL が指定されていません。" };
					}
					const results = await checkExternalUrls(urls);
					return { ok: true, results };
				},
			},
			"delete-media": {
				permission: "plugins:manage",
				methods: ["POST"],
				handler: async (routeCtx) => {
					const body =
						routeCtx.input && typeof routeCtx.input === "object"
							? (routeCtx.input as { ids?: unknown })
							: ((await routeCtx.request.json().catch(() => ({}))) as { ids?: unknown });
					const ids = Array.isArray(body.ids)
						? body.ids.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
						: [];
					if (ids.length === 0) {
						return { ok: false, error: "削除対象のメディア ID が指定されていません。" };
					}
					try {
						const res = await deleteUnusedMedia(ids);
						return { ok: true, ...res };
					} catch (err) {
						return {
							ok: false,
							error: err instanceof Error ? err.message : "メディアの削除に失敗しました。",
						};
					}
				},
			},
			"delete-r2": {
				permission: "plugins:manage",
				methods: ["POST"],
				handler: async (routeCtx) => {
					const body =
						routeCtx.input && typeof routeCtx.input === "object"
							? (routeCtx.input as { keys?: unknown })
							: ((await routeCtx.request.json().catch(() => ({}))) as { keys?: unknown });
					const keys = Array.isArray(body.keys)
						? body.keys.filter((k): k is string => typeof k === "string" && k.trim().length > 0)
						: [];
					if (keys.length === 0) {
						return { ok: false, error: "削除対象の R2 キーが指定されていません。" };
					}
					try {
						const res = await deleteOrphanR2Objects(keys);
						return { ok: true, ...res };
					} catch (err) {
						return {
							ok: false,
							error: err instanceof Error ? err.message : "R2 ファイルの削除に失敗しました。",
						};
					}
				},
			},
			whitelist: {
				permission: "plugins:manage",
				methods: ["GET", "POST", "DELETE"],
				handler: async (routeCtx) => {
					const method = routeCtx.request.method.toUpperCase();
					if (method === "GET") {
						const whitelist = await listWhitelist();
						return { ok: true, whitelist };
					}
					const body =
						routeCtx.input && typeof routeCtx.input === "object"
							? (routeCtx.input as { id?: string; pattern?: string; note?: string; action?: string })
							: ((await routeCtx.request.json().catch(() => ({}))) as {
									id?: string;
									pattern?: string;
									note?: string;
									action?: string;
								});
					try {
						if (method === "DELETE" || body.action === "delete") {
							const id = String(
								body.id ?? new URL(routeCtx.request.url).searchParams.get("id") ?? "",
							);
							const whitelist = await removeWhitelistPattern(id);
							return { ok: true, whitelist };
						}
						const whitelist = await addWhitelistPattern(
							String(body.pattern ?? ""),
							String(body.note ?? ""),
						);
						return { ok: true, whitelist };
					} catch (err) {
						return {
							ok: false,
							error: err instanceof Error ? err.message : "ホワイトリストの更新に失敗しました。",
						};
					}
				},
			},
		},
	});
}

export default createPlugin;
