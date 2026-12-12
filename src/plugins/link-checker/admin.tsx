import "../admin-controls.css";
import { CheckHeader, ScanButton, ResultFilter } from "../check-controls";
import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
	DraftEntrySummary,
	ExternalCheckResult,
	ExternalLinkGroup,
	InternalLinkIssue,
	LinkWhitelistEntry,
	ScanResult,
	SingleEntryCheckResult,
} from "./scanner";

async function pluginFetch<T>(path: string, init?: RequestInit): Promise<T> {
	const headers = new Headers(init?.headers);
	headers.set("X-EmDash-Request", "1");
	if (init?.body && !headers.has("Content-Type")) {
		headers.set("Content-Type", "application/json");
	}
	const res = await fetch(`/_emdash/api/plugins/breeze-link-checker/${path}`, {
		...init,
		headers,
		credentials: "include",
	});
	const json = (await res.json().catch(() => ({}))) as {
		ok?: boolean;
		success?: boolean;
		data?: T;
		error?: string | { message?: string };
	};
	if (!res.ok || json.success === false || json.ok === false) {
		const errMsg =
			typeof json.error === "string"
				? json.error
				: json.error?.message || `HTTP ${res.status}`;
		throw new Error(errMsg);
	}
	return (json.data ?? json) as T;
}











type ActiveTab = "internal" | "external" | "orphan" | "media" | "draft" | "whitelist";
type InternalFilter = "all" | "broken" | "redirect" | "malformed";
type ExternalFilter = "all" | "issues" | "unchecked" | "ok" | "whitelisted";
type OrphanFilter = "pages" | "posts" | "all";

function formatBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function InternalBadge({ status }: { status: InternalLinkIssue["status"] }) {
	const styles: Record<InternalLinkIssue["status"], { bg: string; color: string; label: string }> = {
		broken_internal: { bg: "#fee2e2", color: "#991b1b", label: "リンク切れ" },
		broken_anchor: { bg: "#ffedd5", color: "#9a3412", label: "アンカー不明" },
		redirect: { bg: "#fef3c7", color: "#92400e", label: "リダイレクト経由" },
		malformed: { bg: "#e2e8f0", color: "#334155", label: "形式要確認" },
	};
	const s = styles[status];
	return (
		<span
			className="lc-display-inline-block lc-padding-2px-8px lc-border-radius-999px lc-font-size-12px lc-font-weight-600 lc-badge" data-status={status}
		>
			{s.label}
		</span>
	);
}

function ExternalBadge({
	group,
	result,
}: {
	group: ExternalLinkGroup;
	result?: ExternalCheckResult;
}) {
	if (group.whitelisted) {
		return (
			<span
				className="lc-display-inline-block lc-padding-2px-8px lc-border-radius-999px lc-font-size-12px lc-font-weight-600 lc-background-e0f2fe lc-color-075985"
			>
				ホワイトリスト ({group.matchedPattern})
			</span>
		);
	}
	if (!result) {
		return (
			<span
				className="lc-display-inline-block lc-padding-2px-8px lc-border-radius-999px lc-font-size-12px lc-font-weight-600 lc-background-f1f5f9 lc-color-475569"
			>
				未チェック
			</span>
		);
	}
	const map: Record<ExternalCheckResult["status"], { bg: string; color: string; label: string }> = {
		ok: { bg: "#dcfce7", color: "#166534", label: `OK (${result.httpStatus ?? 200})` },
		broken: {
			bg: "#fee2e2",
			color: "#991b1b",
			label: result.httpStatus ? `エラー (${result.httpStatus})` : "接続エラー",
		},
		blocked: {
			bg: "#fef3c7",
			color: "#92400e",
			label: result.httpStatus ? `要確認 (${result.httpStatus})` : "要確認 (タイムアウト)",
		},
		whitelisted: { bg: "#e0f2fe", color: "#075985", label: "ホワイトリスト" },
		skipped: { bg: "#f1f5f9", color: "#475569", label: "対象外" },
	};
	const m = map[result.status];
	return (
		<span
			className="lc-display-inline-block lc-padding-2px-8px lc-border-radius-999px lc-font-size-12px lc-font-weight-600 lc-badge" data-status={result.status}
		>
			{m.label}
		</span>
	);
}

export default function LinkCheckerAdmin() {
	const [scan, setScan] = useState<ScanResult | null>(null);
	const [whitelist, setWhitelist] = useState<LinkWhitelistEntry[]>([]);
	const [loading, setLoading] = useState(true);
	const [scanning, setScanning] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [tab, setTab] = useState<ActiveTab>("internal");
	const [internalFilter, setInternalFilter] = useState<InternalFilter>("all");
	const [externalFilter, setExternalFilter] = useState<ExternalFilter>("all");
	const [orphanFilter, setOrphanFilter] = useState<OrphanFilter>("pages");

	const [extResults, setExtResults] = useState<Record<string, ExternalCheckResult>>({});
	const [checkingExt, setCheckingExt] = useState(false);
	const [extProgress, setExtProgress] = useState<{ done: number; total: number }>({
		done: 0,
		total: 0,
	});
	const cancelExtRef = useRef(false);

	const [newPattern, setNewPattern] = useState("");
	const [newNote, setNewNote] = useState("");
	const [savingWhitelist, setSavingWhitelist] = useState(false);

	const [drafts, setDrafts] = useState<DraftEntrySummary[]>([]);
	const [selectedDraftKey, setSelectedDraftKey] = useState("");
	const [draftResult, setDraftResult] = useState<SingleEntryCheckResult | null>(null);
	const [checkingDraft, setCheckingDraft] = useState(false);

	const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([]);
	const [selectedR2Keys, setSelectedR2Keys] = useState<string[]>([]);
	const [deletingMedia, setDeletingMedia] = useState(false);
	const [deletingR2, setDeletingR2] = useState(false);

	const loadSavedState = async () => {
		setLoading(true);
		setError(null);
		try {
			const [data, draftsRes] = await Promise.all([
				pluginFetch<{
					scan: ScanResult | null;
					whitelist: LinkWhitelistEntry[];
				}>("scan"),
				pluginFetch<{ drafts: DraftEntrySummary[] }>("drafts").catch(() => ({ drafts: [] })),
			]);
			setScan(data.scan ?? null);
			setWhitelist(data.whitelist ?? data.scan?.whitelist ?? []);
			const list = draftsRes.drafts ?? [];
			setDrafts(list);
			if (list.length > 0 && !selectedDraftKey) {
				setSelectedDraftKey(`${list[0].collection}:${list[0].id}`);
			}
		} catch (err) {
			setError(err instanceof Error ? err.message : "保存済みデータの読み込みに失敗しました。");
		} finally {
			setLoading(false);
		}
	};

	const runDraftCheck = async () => {
		if (!selectedDraftKey) return;
		const [collection, id] = selectedDraftKey.split(":");
		if (!id) return;
		setCheckingDraft(true);
		setError(null);
		setNotice(null);
		try {
			const data = await pluginFetch<{ result: SingleEntryCheckResult }>("check-entry", {
				method: "POST",
				body: JSON.stringify({ collection, id }),
			});
			setDraftResult(data.result);
		} catch (err) {
			setError(err instanceof Error ? err.message : "下書き記事のチェックに失敗しました。");
		} finally {
			setCheckingDraft(false);
		}
	};

	const handleDeleteMedia = async (ids: string[], label?: string) => {
		const targets = Array.from(new Set(ids.filter(Boolean)));
		if (targets.length === 0) return;
		const msg = label
			? `「${label}」を D1 メディア管理と R2 バケットから完全に削除しますか？（この操作は取り消せません）`
			: `選択した ${targets.length} 件の未使用メディアを D1 メディア管理と R2 バケットから完全に削除しますか？（この操作は取り消せません）`;
		if (!window.confirm(msg)) return;
		setDeletingMedia(true);
		setError(null);
		setNotice(null);
		try {
			const res = await pluginFetch<{ deletedIds: string[]; deletedCount: number }>("delete-media", {
				method: "POST",
				body: JSON.stringify({ ids: targets }),
			});
			const deletedSet = new Set(res.deletedIds ?? targets);
			setScan((prev) => {
				if (!prev || !prev.unusedMedia) return prev;
				const nextUnused = prev.unusedMedia.filter((m) => !deletedSet.has(m.id));
				return {
					...prev,
					unusedMedia: nextUnused,
					stats: {
						...prev.stats,
						unusedMediaCount: nextUnused.length,
						mediaTotalCount:
							typeof prev.stats.mediaTotalCount === "number"
								? Math.max(0, prev.stats.mediaTotalCount - deletedSet.size)
								: prev.stats.mediaTotalCount,
					},
				};
			});
			setSelectedMediaIds((prev) => prev.filter((id) => !deletedSet.has(id)));
			setNotice(`未使用メディアを ${res.deletedCount} 件削除しました。`);
		} catch (err) {
			setError(err instanceof Error ? err.message : "未使用メディアの削除に失敗しました。");
		} finally {
			setDeletingMedia(false);
		}
	};

	const handleDeleteR2 = async (keys: string[], label?: string) => {
		const targets = Array.from(new Set(keys.filter(Boolean)));
		if (targets.length === 0) return;
		const msg = label
			? `R2 孤立ファイル「${label}」を R2 バケットから完全に削除しますか？（この操作は取り消せません）`
			: `選択した ${targets.length} 件の R2 孤立ファイルを R2 バケットから完全に削除しますか？（この操作は取り消せません）`;
		if (!window.confirm(msg)) return;
		setDeletingR2(true);
		setError(null);
		setNotice(null);
		try {
			const res = await pluginFetch<{ deletedKeys: string[]; deletedCount: number }>("delete-r2", {
				method: "POST",
				body: JSON.stringify({ keys: targets }),
			});
			const deletedSet = new Set(res.deletedKeys ?? targets);
			setScan((prev) => {
				if (!prev || !prev.orphanR2Objects) return prev;
				const nextOrphans = prev.orphanR2Objects.filter((o) => !deletedSet.has(o.key));
				return {
					...prev,
					orphanR2Objects: nextOrphans,
					stats: {
						...prev.stats,
						orphanR2Count: nextOrphans.length,
						r2ObjectsCount:
							typeof prev.stats.r2ObjectsCount === "number"
								? Math.max(0, prev.stats.r2ObjectsCount - deletedSet.size)
								: prev.stats.r2ObjectsCount,
					},
				};
			});
			setSelectedR2Keys((prev) => prev.filter((k) => !deletedSet.has(k)));
			setNotice(`R2 孤立ファイルを ${res.deletedCount} 件削除しました。`);
		} catch (err) {
			setError(err instanceof Error ? err.message : "R2 孤立ファイルの削除に失敗しました。");
		} finally {
			setDeletingR2(false);
		}
	};

	const runScan = async () => {
		setScanning(true);
		setError(null);
		setNotice(null);
		try {
			const data = await pluginFetch<{
				scan: ScanResult;
				whitelist: LinkWhitelistEntry[];
			}>("scan", { method: "POST" });
			setScan(data.scan);
			setWhitelist(data.whitelist ?? data.scan.whitelist ?? []);
			setSelectedMediaIds([]);
			setSelectedR2Keys([]);
			setNotice("最新のスキャンが完了し、結果を保存しました。");
		} catch (err) {
			setError(err instanceof Error ? err.message : "スキャンに失敗しました。");
		} finally {
			setScanning(false);
		}
	};

	useEffect(() => {
		void loadSavedState();
	}, []);

	const runExternalBatchCheck = async () => {
		if (!scan || checkingExt) return;
		const targets = scan.externalLinks.filter(
			(item) => !item.whitelisted && !extResults[item.url],
		);
		if (targets.length === 0) {
			setNotice("チェック対象の外部リンクはありません（すべてチェック済みまたはホワイトリスト登録済みです）。");
			return;
		}
		cancelExtRef.current = false;
		setCheckingExt(true);
		setError(null);
		setNotice(null);
		setExtProgress({ done: 0, total: targets.length });

		const batchSize = 10;
		let processed = 0;
		try {
			for (let i = 0; i < targets.length; i += batchSize) {
				if (cancelExtRef.current) break;
				const batch = targets.slice(i, i + batchSize).map((t) => t.url);
				const res = await pluginFetch<{ results: ExternalCheckResult[] }>("check-external", {
					method: "POST",
					body: JSON.stringify({ urls: batch }),
				});
				setExtResults((prev) => {
					const next = { ...prev };
					for (const r of res.results) {
						next[r.url] = r;
					}
					return next;
				});
				processed += batch.length;
				setExtProgress({ done: Math.min(processed, targets.length), total: targets.length });
			}
			if (cancelExtRef.current) {
				setNotice(`外部リンクチェックを中断しました（${processed} / ${targets.length} 件完了）。`);
			} else {
				setNotice(`外部リンクチェックが完了しました（${targets.length} 件）。`);
			}
		} catch (err) {
			setError(err instanceof Error ? err.message : "外部リンクチェック中にエラーが発生しました。");
		} finally {
			setCheckingExt(false);
		}
	};

	const handleAddWhitelist = async (pattern: string, note = "") => {
		if (!pattern.trim()) return;
		setSavingWhitelist(true);
		setError(null);
		setNotice(null);
		try {
			await pluginFetch<{ whitelist: LinkWhitelistEntry[] }>("whitelist", {
				method: "POST",
				body: JSON.stringify({ pattern, note }),
			});
			setNewPattern("");
			setNewNote("");
			setNotice(`「${pattern.trim()}」をホワイトリストに追加しました。`);
			await loadSavedState();
		} catch (err) {
			setError(err instanceof Error ? err.message : "ホワイトリストの追加に失敗しました。");
		} finally {
			setSavingWhitelist(false);
		}
	};

	const handleDeleteWhitelist = async (id: string, pattern: string) => {
		setSavingWhitelist(true);
		setError(null);
		setNotice(null);
		try {
			await pluginFetch<{ whitelist: LinkWhitelistEntry[] }>(
				`whitelist?id=${encodeURIComponent(id)}`,
				{ method: "DELETE" },
			);
			setNotice(`「${pattern}」をホワイトリストから削除しました。`);
			await loadSavedState();
		} catch (err) {
			setError(err instanceof Error ? err.message : "ホワイトリストの削除に失敗しました。");
		} finally {
			setSavingWhitelist(false);
		}
	};

	const filteredInternal = useMemo(() => {
		if (!scan) return [];
		return scan.internalIssues.filter((item) => {
			if (internalFilter === "broken") {
				return item.status === "broken_internal" || item.status === "broken_anchor";
			}
			if (internalFilter === "redirect") return item.status === "redirect";
			if (internalFilter === "malformed") return item.status === "malformed";
			return true;
		});
	}, [scan, internalFilter]);

	const filteredExternal = useMemo(() => {
		if (!scan) return [];
		return scan.externalLinks.filter((item) => {
			const r = extResults[item.url];
			if (externalFilter === "whitelisted") return item.whitelisted;
			if (externalFilter === "unchecked") return !item.whitelisted && !r;
			if (externalFilter === "ok") return !item.whitelisted && r?.status === "ok";
			if (externalFilter === "issues") {
				return !item.whitelisted && (r?.status === "broken" || r?.status === "blocked");
			}
			return true;
		});
	}, [scan, externalFilter, extResults]);

	const externalIssueCount = useMemo(() => {
		if (!scan) return 0;
		return scan.externalLinks.filter((item) => {
			const r = extResults[item.url];
			return !item.whitelisted && (r?.status === "broken" || r?.status === "blocked");
		}).length;
	}, [scan, extResults]);

	return (
		<div className="plugin-workspace">
			<CheckHeader>
				<div>
					<h1 className="lc-font-size-24px lc-font-weight-700 lc-margin-0">リンク切れチェック</h1>
					<p className="lc-margin-4px-0-0 lc-font-size-13px lc-color-64748b">
						公開記事・固定ページ・メニュー内の内部リンク点検と、外部リンクの分割チェック・ホワイトリスト管理を行います。
						{scan?.scannedAt && (
							<span className="lc-margin-left-8px">
								（最終スキャン: {new Date(scan.scannedAt).toLocaleString("ja-JP")}）
							</span>
						)}
					</p>
				</div>
				<ScanButton running={scanning} hasResults={!!scan} disabled={loading} onClick={() => void runScan()} />
			</CheckHeader>
			<div className="link-result-tabs" role="tablist" onKeyDown={event => {
				const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
				const index = tabs.indexOf(event.target as HTMLButtonElement);
				if (index < 0) return;
				let next: number;
				switch (event.key) {
					case "ArrowRight": next = (index + 1) % tabs.length; break;
					case "ArrowLeft": next = (index + tabs.length - 1) % tabs.length; break;
					case "Home": next = 0; break;
					case "End": next = tabs.length - 1; break;
					default: return;
				}
				event.preventDefault();
				tabs[next].focus();
				tabs[next].click();
			}} aria-label="表示する結果">
					<button
						type="button"
						className="plugin-button link-result-tab" role="tab" id="lc-tab-internal"
						aria-controls="lc-result-panel" aria-selected={tab === "internal"} tabIndex={tab === "internal" ? 0 : -1}
						onClick={() => setTab("internal")}
					>
						内部リンク ({scan?.stats.internalBrokenCount ?? 0}件エラー)
					</button>
					<button
						type="button"
						className="plugin-button link-result-tab" role="tab" id="lc-tab-external"
						aria-controls="lc-result-panel" aria-selected={tab === "external"} tabIndex={tab === "external" ? 0 : -1}
						onClick={() => setTab("external")}
					>
						外部リンク ({scan?.stats.externalUniqueCount ?? 0}件)
					</button>
					<button
						type="button"
						className="plugin-button link-result-tab" role="tab" id="lc-tab-orphan"
						aria-controls="lc-result-panel" aria-selected={tab === "orphan"} tabIndex={tab === "orphan" ? 0 : -1}
						onClick={() => setTab("orphan")}
					>
						浮遊ページ ({scan?.stats.orphanPagesCount ?? 0})
					</button>
					<button
						type="button"
						className="plugin-button link-result-tab" role="tab" id="lc-tab-media"
						aria-controls="lc-result-panel" aria-selected={tab === "media"} tabIndex={tab === "media" ? 0 : -1}
						onClick={() => setTab("media")}
					>
						未使用ファイル ({(scan?.stats.unusedMediaCount ?? 0) + (scan?.stats.orphanR2Count ?? 0)})
					</button>
					<button
						type="button"
						className="plugin-button link-result-tab" role="tab" id="lc-tab-draft"
						aria-controls="lc-result-panel" aria-selected={tab === "draft"} tabIndex={tab === "draft" ? 0 : -1}
						onClick={() => setTab("draft")}
					>
						下書き個別 ({drafts.length})
					</button>
					<button
						type="button"
						className="plugin-button link-result-tab" role="tab" id="lc-tab-whitelist"
						aria-controls="lc-result-panel" aria-selected={tab === "whitelist"} tabIndex={tab === "whitelist" ? 0 : -1}
						onClick={() => setTab("whitelist")}
					>
						ホワイトリスト ({whitelist.length})
					</button>
					
                </div>

			{error && (
				<div
					className="plugin-panel lc-border-color-fca5a5 lc-background-fef2f2 lc-color-991b1b lc-padding-12px-16px"
				>
					{error}
				</div>
			)}

			{notice && (
				<div
					className="plugin-panel lc-border-color-99f6e4 lc-background-f0fdfa lc-color-115e59 lc-padding-12px-16px"
				>
					{notice}
				</div>
			)}

			{scan && (
				<div
					className="lc-scan-summary"
				>
					<div className="plugin-panel lc-margin-bottom-0 lc-padding-14px-16px">
						<div className="lc-font-size-12px lc-color-64748b">スキャン対象</div>
						<div className="lc-font-size-20px lc-font-weight-700 lc-margin-top-4px">
							<span>記事 {scan.stats.postsCount.toLocaleString("ja-JP")}</span> / <span>ページ {scan.stats.pagesCount.toLocaleString("ja-JP")}</span>
						</div>
					</div>
					<div className="plugin-panel lc-margin-bottom-0 lc-padding-14px-16px">
						<div className="lc-font-size-12px lc-color-64748b">内部リンク切れ・アンカー</div>
						<div
							className={"lc-font-size-20px lc-font-weight-700 lc-margin-top-4px" + " " + (scan.stats.internalBrokenCount > 0 ? "lc-color-b91c1c" : "lc-color-15803d")}
						>
							<span>{scan.stats.internalBrokenCount.toLocaleString("ja-JP")} 件</span> / <span>{scan.stats.internalLinksTotal.toLocaleString("ja-JP")} 件中</span>
						</div>
					</div>
					<div className="plugin-panel lc-margin-bottom-0 lc-padding-14px-16px">
						<div className="lc-font-size-12px lc-color-64748b">リダイレクト経由</div>
						<div className="lc-font-size-20px lc-font-weight-700 lc-margin-top-4px">
							{scan.stats.internalRedirectCount} 件
						</div>
					</div>
					<div className="plugin-panel lc-margin-bottom-0 lc-padding-14px-16px">
						<div className="lc-font-size-12px lc-color-64748b">外部リンク (除外済)</div>
						<div className="lc-font-size-20px lc-font-weight-700 lc-margin-top-4px">
							<span>{scan.stats.externalUniqueCount.toLocaleString("ja-JP")} 件</span> <span>({scan.stats.externalWhitelistedCount.toLocaleString("ja-JP")} 除外)</span>
						</div>
					</div>
					<div className="plugin-panel lc-margin-bottom-0 lc-padding-14px-16px">
						<div className="lc-font-size-12px lc-color-64748b">浮遊固定ページ</div>
						<div
							className={"lc-font-size-20px lc-font-weight-700 lc-margin-top-4px" + " " + ((scan.stats.orphanPagesCount ?? 0) > 0 ? "lc-color-b45309" : "lc-color-15803d")}
						>
							{scan.stats.orphanPagesCount ?? 0} 件
						</div>
					</div>
					<div className="plugin-panel lc-margin-bottom-0 lc-padding-14px-16px">
						<div className="lc-font-size-12px lc-color-64748b">未使用ファイル (D1 / R2)</div>
						<div
							className={"lc-font-size-20px lc-font-weight-700 lc-margin-top-4px" + " " + ((scan.stats.unusedMediaCount ?? 0) + (scan.stats.orphanR2Count ?? 0) > 0 ? "lc-color-b45309" : "lc-color-15803d")}
						>
							{scan.stats.unusedMediaCount ?? 0} / {scan.stats.orphanR2Count ?? 0} 件
						</div>
					</div>
				</div>
			)}

			<section role="tabpanel" id="lc-result-panel" aria-labelledby={"lc-tab-" + tab} tabIndex={0}>
			{tab === "internal" && (
				<div className="plugin-panel">
					<div
						className="plugin-check-results-bar"
					>
						<h2 className="lc-font-size-16px lc-font-weight-700 lc-margin-0">
							内部リンク点検結果（DB 照合・外部通信なし）
						</h2>
						<ResultFilter label="内部リンクの結果を絞り込み" value={internalFilter}
							onChange={(e) => setInternalFilter(e.target.value as InternalFilter)}
						>
							<option value="all">すべて表示 ({scan?.internalIssues.length ?? 0})</option>
							<option value="broken">
								リンク切れ・アンカー不明のみ ({scan?.stats.internalBrokenCount ?? 0})
							</option>
							<option value="redirect">
								リダイレクト経由のみ ({scan?.stats.internalRedirectCount ?? 0})
							</option>
							<option value="malformed">
								形式要確認のみ ({scan?.stats.internalMalformedCount ?? 0})
							</option>
						</ResultFilter>
					</div>

					{loading ? (
						<p className="lc-color-64748b lc-font-size-14px">保存済みデータを読み込んでいます...</p>
					) : !scan ? (
						<p className="lc-color-64748b lc-font-size-14px lc-margin-0">
							まだスキャンが実行されていません。右上の「スキャンを実行」ボタンからサイト内リンクを点検してください。
						</p>
					) : filteredInternal.length === 0 ? (
						<p className="lc-color-15803d lc-font-size-14px lc-margin-0">
							該当する内部リンクの問題は見つかりませんでした。
						</p>
					) : (
						<div className="lc-display-grid lc-gap-10px">
							{filteredInternal.map((issue, idx) => (
								<div
									key={`${issue.sourceId}-${issue.href}-${idx}`}
									className="lc-border-1px-solid-var-kumo-border-default-e2e8f0 lc-border-radius-8px lc-padding-12px-14px"
								>
									<div
										className="lc-display-flex lc-justify-content-space-between lc-align-items-center lc-flex-wrap-wrap lc-gap-8px lc-margin-bottom-6px"
									>
										<div className="lc-display-flex lc-align-items-center lc-gap-8px lc-flex-wrap-wrap">
											<InternalBadge status={issue.status} />
											<strong className="lc-font-size-14px">{issue.sourceTitle}</strong>
										</div>
										<a
											href={issue.editUrl}
											className="plugin-button lc-text-decoration-none lc-padding-4px-10px lc-font-size-12px"
										>
											{issue.sourceType === "menu" ? "メニューを編集" : "記事を編集"}
										</a>
									</div>
									<div className="lc-font-size-13px lc-margin-bottom-4px lc-word-break-break-all">
										リンク先: <code>{issue.href}</code>{" "}
										<span className="lc-color-64748b">（テキスト: {issue.linkText}）</span>
									</div>
									<div className="lc-font-size-12px lc-color-64748b">{issue.detail}</div>
								</div>
							))}
						</div>
					)}
				</div>
			)}

			{tab === "external" && (
				<div className="plugin-panel">
					<div
						className="lc-display-flex lc-justify-content-space-between lc-align-items-center lc-flex-wrap-wrap lc-gap-10px lc-margin-bottom-14px"
					>
						<div>
							<h2 className="lc-font-size-16px lc-font-weight-700 lc-margin-0">
								外部リンク一覧・分割チェック
							</h2>
							<p className="lc-margin-4px-0-0 lc-font-size-12px lc-color-64748b">
								10件ずつ分割して HTTP 応答を確認します。Bot 対策等で拒否されるサイトはホワイトリストへ登録できます。
							</p>
						</div>
						<div className="lc-display-flex lc-gap-8px lc-flex-wrap-wrap lc-align-items-center">
							<ResultFilter label="外部リンクの結果を絞り込み" value={externalFilter}
								onChange={(e) => setExternalFilter(e.target.value as ExternalFilter)}
							>
								<option value="all">すべて ({scan?.externalLinks.length ?? 0})</option>
								<option value="issues">エラー・要確認 ({externalIssueCount})</option>
								<option value="unchecked">未チェックのみ</option>
								<option value="ok">OK のみ</option>
								<option value="whitelisted">
									ホワイトリスト ({scan?.stats.externalWhitelistedCount ?? 0})
								</option>
							</ResultFilter>
							{checkingExt ? (
								<button
									type="button"
									className="plugin-button plugin-button--danger"
									onClick={() => {
										cancelExtRef.current = true;
									}}
								>
									中断 ({extProgress.done}/{extProgress.total})
								</button>
							) : (
								<button
									type="button"
									className="plugin-button plugin-button--primary"
									onClick={() => void runExternalBatchCheck()}
									disabled={!scan}
								>
									未チェックを一括確認
								</button>
							)}
						</div>
					</div>

					<div className="lc-display-grid lc-gap-10px">
						{filteredExternal.map((group) => {
							const res = extResults[group.url];
							return (
								<div
									key={group.url}
									className="lc-border-1px-solid-var-kumo-border-default-e2e8f0 lc-border-radius-8px lc-padding-12px-14px"
								>
									<div
										className="lc-display-flex lc-justify-content-space-between lc-align-items-center lc-flex-wrap-wrap lc-gap-8px lc-margin-bottom-6px"
									>
										<div className="lc-display-flex lc-align-items-center lc-gap-8px lc-flex-wrap-wrap">
											<ExternalBadge group={group} result={res} />
											<a
												href={group.url}
												target="_blank"
												rel="noopener noreferrer"
												className="lc-font-size-13px lc-font-weight-600 lc-word-break-break-all"
											>
												{group.url}
											</a>
										</div>
										{!group.whitelisted && (
											<div className="lc-display-flex lc-gap-6px lc-flex-wrap-wrap">
												<button
													type="button"
													className="plugin-button lc-padding-4px-8px lc-font-size-12px"
													onClick={() =>
														void handleAddWhitelist(group.host, "Bot対策・常時許可ドメイン")
													}
													disabled={savingWhitelist}
												>
													ドメインを許可 ({group.host})
												</button>
												<button
													type="button"
													className="plugin-button lc-padding-4px-8px lc-font-size-12px"
													onClick={() => void handleAddWhitelist(group.url, "個別URL許可")}
													disabled={savingWhitelist}
												>
													このURLを許可
												</button>
											</div>
										)}
									</div>
									{res && (
										<div className="lc-font-size-12px lc-color-475569 lc-margin-bottom-6px">
											結果: {res.detail}
										</div>
									)}
									<div className="lc-font-size-12px lc-color-64748b lc-display-flex lc-flex-wrap-wrap lc-gap-8px">
										<span>掲載元 ({group.occurrences.length}箇所):</span>
										{group.occurrences.map((occ, idx) => (
											<a key={`${occ.sourceId}-${idx}`} href={occ.editUrl}>
												{occ.sourceTitle}
											</a>
										))}
									</div>
								</div>
							);
						})}
						{filteredExternal.length === 0 && (
							<p className="lc-color-64748b lc-font-size-14px lc-margin-0">
								該当する外部リンクはありません。
							</p>
						)}
					</div>
				</div>
			)}

			{tab === "draft" && (
				<div className="plugin-panel">
					<h2 className="lc-font-size-16px lc-font-weight-700 lc-margin-0-0-8px">
						下書き・予約記事のリンク・アクセシビリティチェック
					</h2>
					<p className="lc-font-size-13px lc-color-64748b lc-margin-0-0-14px">
						公開・予約時には内部リンク切れがあると自動でブロックされます。公開前に下書き記事内の内部リンク・外部リンクを事前確認したい場合はこちらからチェックできます。
					</p>

					{drafts.length > 0 ? (
						<div className="lc-display-flex lc-gap-8px lc-flex-wrap-wrap lc-margin-bottom-16px">
							<select
								className="plugin-field lc-flex-1-1-320px lc-width-auto"
								value={selectedDraftKey}
								onChange={(e) => setSelectedDraftKey(e.target.value)}
							>
								{drafts.map((d) => (
									<option key={`${d.collection}:${d.id}`} value={`${d.collection}:${d.id}`}>
										[{d.collection === "posts" ? "記事" : "固定ページ"} /{" "}
										{d.status === "scheduled" ? "予約" : "下書き"}] {d.title}
									</option>
								))}
							</select>
							<button
								type="button"
								className="plugin-button plugin-button--primary"
								onClick={() => void runDraftCheck()}
								disabled={checkingDraft}
							>
								{checkingDraft ? "チェック中..." : "この記事をチェック"}
							</button>
						</div>
					) : (
						<p className="lc-font-size-13px lc-color-64748b lc-margin-0-0-12px">
							現在チェック対象の下書き・予約記事はありません。
						</p>
					)}

					{draftResult && (
						<div className="lc-display-grid lc-gap-12px">
							<div
								className="lc-display-flex lc-justify-content-space-between lc-align-items-center lc-flex-wrap-wrap lc-gap-8px lc-padding-10px-12px lc-background-f8fafc lc-border-radius-8px lc-border-1px-solid-var-kumo-border-default-e2e8f0"
							>
								<div className="lc-font-size-13px">
									<strong>{draftResult.entry.title}</strong>{" "}
									<span className="lc-color-64748b">
										（内部リンク {draftResult.internalLinksTotal} 件 / 問題{" "}
										{draftResult.internalIssues.length} 件 / 外部リンク{" "}
										{draftResult.externalLinks.length} 件）
									</span>
								</div>
								<a
									href={draftResult.entry.editUrl}
									className="plugin-button lc-text-decoration-none lc-padding-4px-10px lc-font-size-12px"
								>
									記事を編集
								</a>
							</div>

							<section>
								<h3>アクセシビリティチェック</h3>
								{draftResult.accessibilityIssues.length > 0 ? (
									<ul>{draftResult.accessibilityIssues.map((issue, i) => <li key={i}>{issue}</li>)}</ul>
								) : <p>画像の代替テキスト、見出し、リンク文言の自動チェックで指摘はありません。</p>}
							</section><div>
								<h3 className="lc-font-size-14px lc-font-weight-700 lc-margin-0-0-8px">
									内部リンクの問題 ({draftResult.internalIssues.length}件)
								</h3>
								{draftResult.internalIssues.length === 0 ? (
									<p className="lc-color-15803d lc-font-size-13px lc-margin-0">
										内部リンク切れは見つかりませんでした。
									</p>
								) : (
									<div className="lc-display-grid lc-gap-8px">
										{draftResult.internalIssues.map((issue, idx) => (
											<div
												key={`${issue.href}-${idx}`}
												className="lc-border-1px-solid-var-kumo-border-default-e2e8f0 lc-border-radius-8px lc-padding-10px-12px"
											>
												<div className="lc-display-flex lc-gap-8px lc-align-items-center lc-margin-bottom-4px">
													<InternalBadge status={issue.status} />
													<code className="lc-font-size-13px">{issue.href}</code>
												</div>
												<div className="lc-font-size-12px lc-color-64748b">{issue.detail}</div>
											</div>
										))}
									</div>
								)}
							</div>

							<div>
								<h3 className="lc-font-size-14px lc-font-weight-700 lc-margin-0-0-8px">
									この記事内の外部リンク ({draftResult.externalLinks.length}件)
								</h3>
								{draftResult.externalLinks.length === 0 ? (
									<p className="lc-color-64748b lc-font-size-13px lc-margin-0">
										外部リンクはありません。
									</p>
								) : (
									<div className="lc-display-grid lc-gap-8px">
										{draftResult.externalLinks.map((group) => (
											<div
												key={group.url}
												className="lc-border-1px-solid-var-kumo-border-default-e2e8f0 lc-border-radius-8px lc-padding-10px-12px lc-display-flex lc-justify-content-space-between lc-align-items-center lc-flex-wrap-wrap lc-gap-8px"
											>
												<div className="lc-display-flex lc-align-items-center lc-gap-8px lc-flex-wrap-wrap">
													<ExternalBadge group={group} result={extResults[group.url]} />
													<a
														href={group.url}
														target="_blank"
														rel="noopener noreferrer"
														className="lc-font-size-13px lc-word-break-break-all"
													>
														{group.url}
													</a>
												</div>
												{!group.whitelisted && (
													<button
														type="button"
														className="plugin-button lc-padding-4px-8px lc-font-size-12px"
														onClick={async () => {
															const res = await pluginFetch<{ results: ExternalCheckResult[] }>(
																"check-external",
																{ method: "POST", body: JSON.stringify({ urls: [group.url] }) },
															);
															setExtResults((prev) => ({
																...prev,
																...(res.results[0] ? { [group.url]: res.results[0] } : {}),
															}));
														}}
													>
														疎通確認
													</button>
												)}
											</div>
										))}
									</div>
								)}
							</div>
						</div>
					)}
				</div>
			)}

			{tab === "orphan" && (
				<div className="plugin-panel">
					<div
						className="plugin-check-results-bar"
					>
						<div>
							<h2 className="lc-font-size-16px lc-font-weight-700 lc-margin-0">
								浮遊ページ・孤立コンテンツ（被内部リンク 0 件）
							</h2>
							<p className="lc-font-size-12px lc-color-64748b lc-margin-4px-0-0">
								他記事・固定ページ・メニュー・ウィジェットのいずれからもリンクされていない公開コンテンツです。
							</p>
						</div>
						<ResultFilter label="孤立ページの結果を絞り込み" value={orphanFilter}
							onChange={(e) => setOrphanFilter(e.target.value as OrphanFilter)}
						>
							<option value="pages">
								固定ページのみ（導線なし: {scan?.stats.orphanPagesCount ?? 0}）
							</option>
							<option value="posts">
								記事のみ（被リンク0件: {scan?.stats.orphanPostsCount ?? 0}）
							</option>
							<option value="all">
								すべて ({(scan?.orphanEntries ?? []).length})
							</option>
						</ResultFilter>
					</div>

					{!scan ? (
						<p className="lc-font-size-13px lc-color-64748b lc-margin-0">
							「スキャンを実行」を押すと検出されます。
						</p>
					) : !scan.orphanEntries ? (
						<p className="lc-font-size-13px lc-color-64748b lc-margin-0">
							前回のスキャン結果には浮遊ページデータが含まれていません。「再スキャン」を実行してください。
						</p>
					) : (() => {
						const filteredOrphans = scan.orphanEntries.filter((item) =>
							orphanFilter === "all" ? true : item.collection === orphanFilter,
						);
						if (filteredOrphans.length === 0) {
							return (
								<p className="lc-font-size-14px lc-color-15803d lc-font-weight-600 lc-margin-0">
									該当する浮遊ページ・孤立コンテンツはありません。
								</p>
							);
						}
						return (
							<div className="plugin-table-scroll">
								<table className="lc-width-100 lc-border-collapse-collapse lc-font-size-13px">
									<thead>
										<tr className="lc-border-bottom-1px-solid-e2e8f0 lc-text-align-left">
											<th className="lc-padding-8px">種別</th>
											<th className="lc-padding-8px">タイトル</th>
											<th className="lc-padding-8px">公開 URL</th>
											<th className="lc-padding-8px">更新 / 公開日</th>
											<th className="lc-padding-8px">操作</th>
										</tr>
									</thead>
									<tbody>
										{filteredOrphans.map((item) => (
											<tr key={`${item.collection}:${item.id}`} className="lc-border-bottom-1px-solid-f1f5f9">
												<td className="lc-padding-8px lc-white-space-nowrap">
													<span
														className={"lc-display-inline-block lc-padding-2px-8px lc-border-radius-999px lc-font-size-12px lc-font-weight-600" + " " + (item.collection === "pages" ? "lc-background-fef3c7" : "lc-background-e0f2fe") + " " + (item.collection === "pages" ? "lc-color-92400e" : "lc-color-075985")}
													>
														{item.collection === "pages" ? "固定ページ" : "記事"}
													</span>
												</td>
												<td className="lc-padding-8px lc-font-weight-600">{item.title}</td>
												<td className="lc-padding-8px">
													<a href={item.publicUrl} target="_blank" rel="noreferrer">
														<code>{item.publicUrl}</code>
													</a>
												</td>
												<td className="lc-padding-8px lc-white-space-nowrap lc-color-64748b">
													{item.updatedAt
														? new Date(item.updatedAt).toLocaleDateString("ja-JP")
														: "-"}
												</td>
												<td className="lc-padding-8px lc-white-space-nowrap">
													<a href={item.editUrl} target="_blank" rel="noreferrer">
														編集画面
													</a>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						);
					})()}
				</div>
			)}

			{tab === "media" && (
				<div className="lc-display-grid lc-gap-16px">
					<div className="plugin-panel">
						<div
							className="lc-display-flex lc-justify-content-space-between lc-align-items-center lc-flex-wrap-wrap lc-gap-10px lc-margin-bottom-14px"
						>
							<div>
								<h2 className="lc-font-size-16px lc-font-weight-700 lc-margin-0">
									未使用メディア（D1 メディア管理に登録済みで未参照）
								</h2>
								<p className="lc-font-size-12px lc-color-64748b lc-margin-4px-0-0">
									公開・下書き・予約済みの記事・固定ページ・アイキャッチ・執筆者・ウィジェット・SEO 設定のいずれからも参照されていないファイルです。
									{typeof scan?.stats.mediaTotalCount === "number" && (
										<span className="lc-margin-left-6px">
											（全 {scan.stats.mediaTotalCount} 件中 {scan.stats.unusedMediaCount ?? 0} 件）
										</span>
									)}
								</p>
							</div>
							{scan?.unusedMedia && scan.unusedMedia.length > 0 && (
								<div className="lc-display-flex lc-gap-8px lc-align-items-center">
									<button
										type="button"
										className={"plugin-button plugin-button--danger lc-padding-7px-12px lc-font-size-13px" + " " + (selectedMediaIds.length === 0 || deletingMedia ? "lc-opacity-0-5" : "lc-opacity-1")}
										disabled={selectedMediaIds.length === 0 || deletingMedia}
										onClick={() => void handleDeleteMedia(selectedMediaIds)}
									>
										{deletingMedia
											? "削除中..."
											: `選択した ${selectedMediaIds.length} 件を一括削除`}
									</button>
								</div>
							)}
						</div>

						{!scan ? (
							<p className="lc-font-size-13px lc-color-64748b lc-margin-0">
								「スキャンを実行」を押すと検出されます。
							</p>
						) : !scan.unusedMedia ? (
							<p className="lc-font-size-13px lc-color-64748b lc-margin-0">
								前回のスキャン結果にはメディアデータが含まれていません。「再スキャン」を実行してください。
							</p>
						) : scan.unusedMedia.length === 0 ? (
							<p className="lc-font-size-14px lc-color-15803d lc-font-weight-600 lc-margin-0">
								未使用のメディアはありません。
							</p>
						) : (
							<div className="plugin-table-scroll">
								<table className="lc-width-100 lc-border-collapse-collapse lc-font-size-13px">
									<thead>
										<tr className="lc-border-bottom-1px-solid-e2e8f0 lc-text-align-left">
											<th className="lc-padding-8px lc-width-36px lc-min-width-36px">
												<input
													type="checkbox"
													aria-label="未使用メディアをすべて選択"
													checked={
														scan.unusedMedia.length > 0 &&
														scan.unusedMedia.every((m) => selectedMediaIds.includes(m.id))
													}
													onChange={(e) => {
														if (e.target.checked) {
															setSelectedMediaIds(scan.unusedMedia?.map((m) => m.id) ?? []);
														} else {
															setSelectedMediaIds([]);
														}
													}}
												/>
											</th>
											<th className="lc-padding-8px lc-width-76px lc-min-width-76px lc-white-space-nowrap">
												プレビュー
											</th>
											<th className="lc-padding-8px">ファイル名</th>
											<th className="lc-padding-8px lc-white-space-nowrap">種別 / サイズ</th>
											<th className="lc-padding-8px">ストレージキー</th>
											<th className="lc-padding-8px lc-white-space-nowrap">登録日</th>
											<th className="lc-padding-8px lc-white-space-nowrap">操作</th>
										</tr>
									</thead>
									<tbody>
										{scan.unusedMedia.map((m) => {
											const isChecked = selectedMediaIds.includes(m.id);
											return (
											<tr key={m.id} className="lc-border-bottom-1px-solid-f1f5f9">
												<td className="lc-padding-8px lc-width-36px lc-min-width-36px">
													<input
														type="checkbox"
														aria-label={`${m.filename} を選択`}
														checked={isChecked}
														onChange={(e) => {
															setSelectedMediaIds((prev) =>
																e.target.checked
																	? [...prev, m.id]
																	: prev.filter((id) => id !== m.id),
															);
														}}
													/>
												</td>
												<td className="lc-padding-8px lc-width-76px lc-min-width-76px">
													{m.mimeType.startsWith("image/") ? (
														<a
															href={m.previewUrl}
															target="_blank"
															rel="noreferrer"
															title="ファイルを開く"
															className="lc-display-inline-block"
														>
															<img
																src={m.previewUrl}
																alt={m.filename}
																className="lc-display-block lc-width-60px lc-min-width-60px lc-max-width-none lc-height-45px lc-min-height-45px lc-object-fit-cover lc-border-radius-6px lc-border-1px-solid-e2e8f0"
															/>
														</a>
													) : (
														<a
															href={m.previewUrl}
															target="_blank"
															rel="noreferrer"
															className="lc-font-size-12px lc-color-64748b"
														>
															FILE
														</a>
													)}
												</td>
												<td className="lc-padding-8px lc-font-weight-600">{m.filename}</td>
												<td className="lc-padding-8px lc-white-space-nowrap">
													<div>{m.mimeType}</div>
													<div className="lc-font-size-12px lc-color-64748b">
														{formatBytes(m.size)}
													</div>
												</td>
												<td className="lc-padding-8px">
													<code className="lc-font-size-12px">{m.storageKey}</code>
												</td>
												<td className="lc-padding-8px lc-white-space-nowrap lc-color-64748b">
													{m.createdAt ? new Date(m.createdAt).toLocaleDateString("ja-JP") : "-"}
												</td>
												<td className="lc-padding-8px lc-white-space-nowrap">
													<a
														href={m.previewUrl}
														target="_blank"
														rel="noreferrer"
														className="lc-margin-right-10px"
													>
														ファイルを開く
													</a>
													<button
														type="button"
														className="plugin-button plugin-button--danger"
														disabled={deletingMedia}
														onClick={() => void handleDeleteMedia([m.id], m.filename)}
													>
														削除
													</button>
												</td>
											</tr>
											);
										})}
									</tbody>
								</table>
							</div>
						)}
					</div>

					<div className="plugin-panel">
						<div
							className="lc-display-flex lc-justify-content-space-between lc-align-items-center lc-flex-wrap-wrap lc-gap-10px lc-margin-bottom-14px"
						>
							<div>
								<h2 className="lc-font-size-16px lc-font-weight-700 lc-margin-0">
									R2 孤立ファイル（D1 メディア管理に未登録のオブジェクト）
								</h2>
								<p className="lc-font-size-12px lc-color-64748b lc-margin-4px-0-0">
									R2 バケット（<code>my-emdash-media</code>）内に存在するが、D1 の <code>media</code> テーブルに紐づいていないファイルです。
									{scan?.r2Checked && typeof scan.stats.r2ObjectsCount === "number" && (
										<span className="lc-margin-left-6px">
											（R2 総オブジェクト {scan.stats.r2ObjectsCount} 件中 {scan.stats.orphanR2Count ?? 0} 件）
										</span>
									)}
								</p>
							</div>
							{scan?.r2Checked && (scan.orphanR2Objects ?? []).length > 0 && (
								<button
									type="button"
									className={"plugin-button plugin-button--danger lc-padding-7px-12px lc-font-size-13px" + " " + (selectedR2Keys.length === 0 || deletingR2 ? "lc-opacity-0-5" : "lc-opacity-1")}
									disabled={selectedR2Keys.length === 0 || deletingR2}
									onClick={() => void handleDeleteR2(selectedR2Keys)}
								>
									{deletingR2
										? "削除中..."
										: `選択した ${selectedR2Keys.length} 件を一括削除`}
								</button>
							)}
						</div>

						{!scan ? (
							<p className="lc-font-size-13px lc-color-64748b lc-margin-0">
								「スキャンを実行」を押すと検出されます。
							</p>
						) : !scan.r2Checked ? (
							<p className="lc-font-size-13px lc-color-64748b lc-margin-0">
								R2 バインディング（<code>MEDIA</code>）が取得できないか、未スキャンのためスキップされました。
							</p>
						) : (scan.orphanR2Objects ?? []).length === 0 ? (
							<p className="lc-font-size-14px lc-color-15803d lc-font-weight-600 lc-margin-0">
								R2 バケット内の孤立ファイルはありません。
							</p>
						) : (
							<div className="plugin-table-scroll">
								<table className="lc-width-100 lc-border-collapse-collapse lc-font-size-13px">
									<thead>
										<tr className="lc-border-bottom-1px-solid-e2e8f0 lc-text-align-left">
											<th className="lc-padding-8px lc-width-36px lc-min-width-36px">
												<input
													type="checkbox"
													aria-label="R2 孤立ファイルをすべて選択"
													checked={
														(scan.orphanR2Objects ?? []).length > 0 &&
														(scan.orphanR2Objects ?? []).every((o) =>
															selectedR2Keys.includes(o.key),
														)
													}
													onChange={(e) => {
														if (e.target.checked) {
															setSelectedR2Keys(
																(scan.orphanR2Objects ?? []).map((o) => o.key),
															);
														} else {
															setSelectedR2Keys([]);
														}
													}}
												/>
											</th>
											<th className="lc-padding-8px">R2 キー</th>
											<th className="lc-padding-8px">サイズ</th>
											<th className="lc-padding-8px">アップロード日時</th>
											<th className="lc-padding-8px lc-white-space-nowrap">操作</th>
										</tr>
									</thead>
									<tbody>
										{(scan.orphanR2Objects ?? []).map((obj) => {
											const isChecked = selectedR2Keys.includes(obj.key);
											return (
											<tr key={obj.key} className="lc-border-bottom-1px-solid-f1f5f9">
												<td className="lc-padding-8px lc-width-36px lc-min-width-36px">
													<input
														type="checkbox"
														aria-label={`${obj.key} を選択`}
														checked={isChecked}
														onChange={(e) => {
															setSelectedR2Keys((prev) =>
																e.target.checked
																	? [...prev, obj.key]
																	: prev.filter((k) => k !== obj.key),
															);
														}}
													/>
												</td>
												<td className="lc-padding-8px">
													<code className="lc-font-size-12px">{obj.key}</code>
												</td>
												<td className="lc-padding-8px lc-white-space-nowrap">
													{formatBytes(obj.size)}
												</td>
												<td className="lc-padding-8px lc-white-space-nowrap lc-color-64748b">
													{obj.uploadedAt
														? new Date(obj.uploadedAt).toLocaleString("ja-JP")
														: "-"}
												</td>
												<td className="lc-padding-8px lc-white-space-nowrap">
													<button
														type="button"
														className="plugin-button plugin-button--danger"
														disabled={deletingR2}
														onClick={() => void handleDeleteR2([obj.key], obj.key)}
													>
														削除
													</button>
												</td>
											</tr>
											);
										})}
									</tbody>
								</table>
							</div>
						)}
					</div>
				</div>
			)}

			{tab === "whitelist" && (
				<div className="plugin-panel">
					<h2 className="lc-font-size-16px lc-font-weight-700 lc-margin-0-0-8px">
						外部リンク ホワイトリスト設定
					</h2>
					<p className="lc-font-size-13px lc-color-64748b lc-margin-0-0-14px">
						Bot 対策などで機械チェックが失敗するドメイン（例: <code>x.com</code>、<code>linkedin.com</code>）や特定 URL プレフィックス（例: <code>https://example.com/member/</code>）を登録すると、外部チェックの対象から自動除外されます。
					</p>

					<form
						onSubmit={(e) => {
							e.preventDefault();
							void handleAddWhitelist(newPattern, newNote);
						}}
						className="lc-display-grid lc-grid-template-columns-2fr-2fr-auto lc-gap-8px lc-margin-bottom-16px"
					>
						<input
							type="text"
							className="plugin-field"
							placeholder="ドメイン (例: x.com) または URL プレフィックス"
							value={newPattern}
							onChange={(e) => setNewPattern(e.target.value)}
							required
						/>
						<input
							type="text"
							className="plugin-field"
							placeholder="メモ (任意: 例 Bot対策のため除外)"
							value={newNote}
							onChange={(e) => setNewNote(e.target.value)}
						/>
						<button type="submit" className="plugin-button plugin-button--primary" disabled={savingWhitelist}>
							追加
						</button>
					</form>

					{whitelist.length > 0 ? (
						<div className="lc-display-grid lc-gap-8px">
							{whitelist.map((entry) => (
								<div
									key={entry.id}
									className="lc-display-flex lc-justify-content-space-between lc-align-items-center lc-gap-10px lc-padding-10px-12px lc-border-1px-solid-var-kumo-border-default-e2e8f0 lc-border-radius-8px"
								>
									<div>
										<code className="lc-font-size-13px lc-font-weight-600">{entry.pattern}</code>
										{entry.note && (
											<span className="lc-font-size-12px lc-color-64748b lc-margin-left-10px">
												{entry.note}
											</span>
										)}
									</div>
									<button
										type="button"
										className="plugin-button plugin-button--danger"
										onClick={() => void handleDeleteWhitelist(entry.id, entry.pattern)}
										disabled={savingWhitelist}
									>
										削除
									</button>
								</div>
							))}
						</div>
					) : (
						<p className="lc-font-size-13px lc-color-64748b lc-margin-0">
							登録されているホワイトリストはありません。
						</p>
					)}
				</div>
			)}
			</section>
		</div>
	);
}

export const pages = {
	"/check": () => <div className="plugin-admin link-checker-admin"><link rel="stylesheet" href="/link-checker/admin-v1.css" /><LinkCheckerAdmin /></div>,
};
