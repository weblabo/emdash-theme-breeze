import React from "react";
import { useQuery } from "@tanstack/react-query";
import type { DashboardSummaryPayload } from "./plugin";

async function fetchSummary(): Promise<DashboardSummaryPayload> {
	const res = await fetch("/_emdash/api/plugins/breeze-dashboard-summary/summary", {
		headers: { "X-EmDash-Request": "1" },
		credentials: "include",
	});
	const json = (await res.json().catch(() => ({}))) as {
		ok?: boolean;
		success?: boolean;
		data?: DashboardSummaryPayload | { ok?: boolean; data?: DashboardSummaryPayload };
		error?: string | { message?: string };
	};
	if (!res.ok || json.success === false || json.ok === false) {
		const errMsg =
			typeof json.error === "string"
				? json.error
				: json.error?.message || `HTTP ${res.status}`;
		throw new Error(errMsg);
	}
	const inner = (json.data ?? json) as
		| DashboardSummaryPayload
		| { ok?: boolean; data?: DashboardSummaryPayload };
	const payload = "config" in inner ? inner : inner.data;
	if (!payload || !("config" in payload)) {
		throw new Error(`Invalid response (HTTP ${res.status})`);
	}
	return payload;
}

function formatDate(raw: string | null | undefined): string {
	if (!raw) return "—";
	const d = new Date(raw.includes("T") ? raw : `${raw.replace(" ", "T")}Z`);
	if (Number.isNaN(d.getTime())) return raw.slice(0, 16);
	return d.toLocaleString("ja-JP", {
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	});
}

function Badge({
	tone,
	children,
}: {
	tone: "ok" | "warn" | "danger" | "neutral";
	children: React.ReactNode;
}) {
	const styles: Record<"ok" | "warn" | "danger" | "neutral", React.CSSProperties> = {
		ok: { background: "#dcfce7", color: "#166534", border: "1px solid #bbf7d0" },
		warn: { background: "#fef3c7", color: "#92400e", border: "1px solid #fde68a" },
		danger: { background: "#fee2e2", color: "#991b1b", border: "1px solid #fecaca" },
		neutral: { background: "#f1f5f9", color: "#334155", border: "1px solid #e2e8f0" },
	};
	return (
		<span
			style={{
				display: "inline-flex",
				alignItems: "center",
				padding: "2px 8px",
				borderRadius: "9999px",
				fontSize: "12px",
				fontWeight: 600,
				lineHeight: 1.4,
				...styles[tone],
			}}
		>
			{children}
		</span>
	);
}

const sectionBoxStyle: React.CSSProperties = {
	border: "1px solid #e2e8f0",
	borderRadius: "8px",
	padding: "14px 16px",
	background: "#ffffff",
	display: "flex",
	flexDirection: "column",
	gap: "10px",
};

const sectionHeaderStyle: React.CSSProperties = {
	display: "flex",
	alignItems: "center",
	justifyContent: "space-between",
	gap: "8px",
};

const sectionTitleStyle: React.CSSProperties = {
	margin: 0,
	fontSize: "14px",
	fontWeight: 700,
	color: "#0f172a",
};

const linkStyle: React.CSSProperties = {
	fontSize: "12px",
	fontWeight: 600,
	color: "#1d4ed8",
	textDecoration: "none",
};

function SiteSummaryWidget() {
	const { data, isLoading, isError, error } = useQuery({
		queryKey: ["breeze-dashboard-summary", "summary"],
		queryFn: fetchSummary,
	});

	if (isLoading) {
		return <p style={{ margin: 0, fontSize: "13px", color: "#64748b" }}>読み込み中...</p>;
	}

	if (isError || !data) {
		return (
			<p style={{ margin: 0, fontSize: "13px", color: "#b91c1c" }}>
				サマリーの取得に失敗しました（{error instanceof Error ? error.message : "不明なエラー"}）
			</p>
		);
	}

	const { config, drafts, linkCheck, a11yAudit, contacts } = data;
	const hasAny = config.showDrafts || config.showLinkCheck || config.showA11yAudit || config.showContacts;

	return (
		<div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
			<div style={{ display: "flex", justifyContent: "flex-end" }}>
				<a href="/_emdash/admin/plugins" style={linkStyle}>
					表示設定
				</a>
			</div>

			{!hasAny ? (
				<p style={{ margin: 0, fontSize: "13px", color: "#64748b" }}>
					表示項目がすべてオフになっています。「表示設定」から表示する項目を有効にしてください。
				</p>
			) : (
				<div
					style={{
						display: "grid",
						gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
						gap: "12px",
					}}
				>
					{config.showDrafts && drafts && (
						<section style={sectionBoxStyle} aria-label="下書き（ドラフト）">
							<div style={sectionHeaderStyle}>
								<h3 style={sectionTitleStyle}>下書き（ドラフト）</h3>
								<Badge tone="neutral">{drafts.total}件</Badge>
							</div>
							{drafts.items.length === 0 ? (
								<p style={{ margin: 0, fontSize: "13px", color: "#64748b" }}>下書きはありません。</p>
							) : (
								<ul
									style={{
										listStyle: "none",
										margin: 0,
										padding: 0,
										display: "flex",
										flexDirection: "column",
										gap: "8px",
									}}
								>
									{drafts.items.map((item) => (
										<li
											key={`${item.collection}-${item.id}`}
											style={{
												display: "flex",
												alignItems: "center",
												justifyContent: "space-between",
												gap: "8px",
												paddingBottom: "6px",
												borderBottom: "1px solid #f1f5f9",
												fontSize: "13px",
											}}
										>
											<span
												style={{
													overflow: "hidden",
													textOverflow: "ellipsis",
													whiteSpace: "nowrap",
													color: "#1e293b",
													flex: 1,
												}}
												title={item.title}
											>
												{item.title}
											</span>
											<span style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
												<Badge tone="neutral">{item.collection === "posts" ? "記事" : "固定ページ"}</Badge>
												<span style={{ fontSize: "12px", color: "#64748b" }}>{formatDate(item.updatedAt)}</span>
												<a href={`/_emdash/admin/content/${item.collection}/${item.id}`} style={linkStyle}>
													編集
												</a>
											</span>
										</li>
									))}
								</ul>
							)}
						</section>
					)}

					{config.showLinkCheck && linkCheck && (
						<section style={sectionBoxStyle} aria-label="リンク切れチェック">
							<div style={sectionHeaderStyle}>
								<h3 style={sectionTitleStyle}>リンク切れチェック</h3>
								<a href="/_emdash/admin/plugins/breeze-link-checker/check" style={linkStyle}>
									詳細を見る
								</a>
							</div>
							{!linkCheck.hasScan ? (
								<p style={{ margin: 0, fontSize: "13px", color: "#64748b" }}>
									保存済みのスキャン結果がありません。
								</p>
							) : (
								<>
									<div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
										<Badge tone={linkCheck.brokenInternalCount === 0 ? "ok" : "danger"}>
											内部エラー {linkCheck.brokenInternalCount}件
										</Badge>
										<Badge tone="neutral">
											外部リンク {linkCheck.externalUniqueCount}件（許可 {linkCheck.externalWhitelistedCount}件）
										</Badge>
									</div>
									<p style={{ margin: 0, fontSize: "12px", color: "#64748b" }}>
										最終スキャン: {formatDate(linkCheck.scannedAt)}
									</p>
								</>
							)}
						</section>
					)}

					{config.showA11yAudit && a11yAudit && (
						<section style={sectionBoxStyle} aria-label="アクセシビリティ診断">
							<div style={sectionHeaderStyle}>
								<h3 style={sectionTitleStyle}>アクセシビリティ診断</h3>
								<a href="/_emdash/admin/plugins/breeze-preview-audit/check" style={linkStyle}>
									一括チェック
								</a>
							</div>
							{!a11yAudit.hasAudit ? (
								<p style={{ margin: 0, fontSize: "13px", color: "#64748b" }}>
									診断結果がありません。一括チェックを実行してください。
								</p>
							) : (
								<>
									<div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
										<Badge tone={a11yAudit.violations === 0 ? "ok" : "danger"}>
											違反 {a11yAudit.violations}件
										</Badge>
										<Badge tone={a11yAudit.review === 0 ? "neutral" : "warn"}>
											要確認 {a11yAudit.review}件
										</Badge>
									</div>
									<p style={{ margin: 0, fontSize: "12px", color: "#64748b" }}>
										診断済み: {a11yAudit.checkedPages}ページ
										{a11yAudit.finishedAt ? `（${formatDate(a11yAudit.finishedAt)}）` : ""}
									</p>
								</>
							)}
						</section>
					)}

					{config.showContacts && contacts && (
						<section style={sectionBoxStyle} aria-label="お問い合わせ">
							<div style={sectionHeaderStyle}>
								<h3 style={sectionTitleStyle}>お問い合わせ</h3>
								<a href="/_emdash/admin/plugins/breeze-contact/form" style={linkStyle}>
									一覧を見る
								</a>
							</div>
							<div>
								<Badge tone={contacts.newCount === 0 ? "ok" : "warn"}>
									未対応 {contacts.newCount}件
								</Badge>
							</div>
							{contacts.latest ? (
								<div
									style={{
										background: "#f8fafc",
										border: "1px solid #e2e8f0",
										borderRadius: "6px",
										padding: "8px 10px",
										fontSize: "12px",
										color: "#334155",
									}}
								>
									<div style={{ fontWeight: 600, marginBottom: "2px" }}>
										{contacts.latest.name}（{contacts.latest.category}）
									</div>
									<div style={{ color: "#64748b" }}>{contacts.latest.message}</div>
								</div>
							) : (
								<p style={{ margin: 0, fontSize: "13px", color: "#64748b" }}>
									未対応のお問い合わせはありません。
								</p>
							)}
						</section>
					)}
				</div>
			)}
		</div>
	);
}

export const widgets = {
	"site-summary": SiteSummaryWidget,
};
