import { definePlugin } from "emdash";
import { getLatestSavedScan, listDraftEntries } from "../link-checker/scanner";
import { listContactSubmissions } from "../../utils/contact";

export interface DashboardSummaryPayload {
	config: {
		showDrafts: boolean;
		showLinkCheck: boolean;
		showA11yAudit: boolean;
		showContacts: boolean;
	};
	drafts: {
		total: number;
		items: Array<{
			id: string;
			collection: "posts" | "pages";
			title: string;
			status: string;
			updatedAt: string;
		}>;
	} | null;
	linkCheck: {
		hasScan: boolean;
		scannedAt: string | null;
		brokenInternalCount: number;
		externalUniqueCount: number;
		externalWhitelistedCount: number;
	} | null;
	a11yAudit: {
		hasAudit: boolean;
		checkedPages: number;
		violations: number;
		review: number;
		finishedAt: string | null;
	} | null;
	contacts: {
		newCount: number;
		latest: {
			name: string;
			category: string;
			message: string;
			createdAt: string;
		} | null;
	} | null;
}

async function getD1(): Promise<D1Database | null> {
	try {
		const mod = (await import("cloudflare:workers")) as { env?: { DB?: D1Database } };
		return mod.env?.DB ?? null;
	} catch {
		return null;
	}
}

export function createPlugin() {
	return definePlugin({
		id: "breeze-dashboard-summary",
		version: "0.1.0",
		admin: {
			widgets: [
				{
					id: "site-summary",
					title: "サイト運営サマリー",
					size: "full",
				},
			],
			settingsSchema: {
				showDrafts: {
					type: "boolean",
					label: "下書き（ドラフト）一覧を表示",
					default: true,
				},
				draftLimit: {
					type: "number",
					label: "下書きの表示件数",
					default: 5,
				},
				showLinkCheck: {
					type: "boolean",
					label: "リンク切れチェック結果を表示",
					default: true,
				},
				showA11yAudit: {
					type: "boolean",
					label: "アクセシビリティ診断サマリーを表示",
					default: true,
				},
				showContacts: {
					type: "boolean",
					label: "お問い合わせ受信状況を表示",
					default: true,
				},
			},
		},
		routes: {
			summary: {
				permission: "content:read",
				methods: ["GET"],
				handler: async (routeCtx) => {
					const rawSettings = Object.fromEntries(
						(await routeCtx.settings.list()).map((item: { key: string; value: unknown }) => [
							item.key,
							item.value,
						]),
					) as {
						showDrafts?: boolean;
						draftLimit?: number;
						showLinkCheck?: boolean;
						showA11yAudit?: boolean;
						showContacts?: boolean;
					};

					const config = {
						showDrafts: rawSettings.showDrafts !== false,
						showLinkCheck: rawSettings.showLinkCheck !== false,
						showA11yAudit: rawSettings.showA11yAudit !== false,
						showContacts: rawSettings.showContacts !== false,
					};
					const draftLimit = Math.min(20, Math.max(1, Math.floor(Number(rawSettings.draftLimit) || 5)));

					const [drafts, linkCheck, a11yAudit, contacts] = await Promise.all([
						config.showDrafts
							? listDraftEntries()
									.then((all) => ({
										total: all.length,
										items: all.slice(0, draftLimit).map((d) => ({
											id: d.id,
											collection: d.collection,
											title: d.title,
											status: d.status,
											updatedAt: d.updatedAt,
										})),
									}))
									.catch(() => ({ total: 0, items: [] }))
							: Promise.resolve(null),

						config.showLinkCheck
							? getLatestSavedScan()
									.then(({ scan }) => {
										if (!scan) {
											return {
												hasScan: false,
												scannedAt: null,
												brokenInternalCount: 0,
												externalUniqueCount: 0,
												externalWhitelistedCount: 0,
											};
										}
										return {
											hasScan: true,
											scannedAt: scan.scannedAt,
											brokenInternalCount:
												scan.stats.internalBrokenCount + scan.stats.internalMalformedCount,
											externalUniqueCount: scan.stats.externalUniqueCount,
											externalWhitelistedCount: scan.stats.externalWhitelistedCount,
										};
									})
									.catch(() => ({
										hasScan: false,
										scannedAt: null,
										brokenInternalCount: 0,
										externalUniqueCount: 0,
										externalWhitelistedCount: 0,
									}))
							: Promise.resolve(null),

						config.showA11yAudit
							? (async () => {
									const db = await getD1();
									if (!db) {
										return { hasAudit: false, checkedPages: 0, violations: 0, review: 0, finishedAt: null };
									}
									try {
										const [agg, batch] = await Promise.all([
											db
												.prepare(
													"SELECT count(*) AS checked, COALESCE(SUM(violations), 0) AS violations, COALESCE(SUM(review), 0) AS review FROM audit_page WHERE done = 1",
												)
												.first<{ checked: number; violations: number; review: number }>(),
											db
												.prepare(
													"SELECT t.finished AS finished FROM audit_batch b LEFT JOIN audit_times t ON t.run = b.run WHERE b.id = 1",
												)
												.first<{ finished: number | null }>(),
										]);
										const checked = Number(agg?.checked ?? 0);
										return {
											hasAudit: checked > 0,
											checkedPages: checked,
											violations: Number(agg?.violations ?? 0),
											review: Number(agg?.review ?? 0),
											finishedAt: batch?.finished ? new Date(Number(batch.finished)).toISOString() : null,
										};
									} catch {
										return { hasAudit: false, checkedPages: 0, violations: 0, review: 0, finishedAt: null };
									}
								})()
							: Promise.resolve(null),

						config.showContacts
							? (async () => {
									const db = await getD1();
									if (!db) return { newCount: 0, latest: null };
									try {
										const list = await listContactSubmissions({ limit: 100 }, db);
										const newItems = list.filter((item) => item.status === "new");
										const latest = newItems[0] ?? null;
										return {
											newCount: newItems.length,
											latest: latest
												? {
														name: latest.name,
														category: latest.category,
														message: latest.message.slice(0, 60),
														createdAt: latest.created_at,
													}
												: null,
										};
									} catch {
										return { newCount: 0, latest: null };
									}
								})()
							: Promise.resolve(null),
					]);

					const payload: DashboardSummaryPayload = {
						config,
						drafts,
						linkCheck,
						a11yAudit,
						contacts,
					};
					return payload;
				},
			},
		},
	});
}
