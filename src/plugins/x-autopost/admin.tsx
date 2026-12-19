import React, { useCallback, useEffect, useState } from "react";
import { PriorityHashtagsAdmin } from "../priority-hashtags-admin";

function XPriorityTagsPage() {
	return <PriorityHashtagsAdmin pluginId="breeze-x-autopost" serviceName="X自動投稿" />;
}

interface FieldWidgetProps {
	value: unknown;
	onChange: (value: unknown) => void;
	label: string;
	id: string;
	required?: boolean;
}

function getCurrentEntryId(): string | null {
	if (typeof window === "undefined") return null;
	const parts = window.location.pathname.replace(/\/+$/, "").split("/");
	const last = parts[parts.length - 1] ?? "";
	if (!last || last === "new" || last === "posts") return null;
	return last;
}

function SnsHashtagsField({ value, onChange, label, id }: FieldWidgetProps) {
	const textValue = typeof value === "string" ? value : "";
	const hasOverride = textValue.trim().length > 0;
	const [entryId, setEntryId] = useState<string | null>(() => getCurrentEntryId());
	const [autoHashtags, setAutoHashtags] = useState<string[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const loadPreview = useCallback(async (targetId: string | null) => {
		if (!targetId) {
			setAutoHashtags([]);
			return;
		}
		setLoading(true);
		setError(null);
		try {
			const res = await fetch(
				`/_emdash/api/plugins/breeze-x-autopost/previewHashtags?entryId=${encodeURIComponent(targetId)}`,
				{
					headers: { "X-EmDash-Request": "1" },
					credentials: "include",
				},
			);
			const json = (await res.json().catch(() => ({}))) as {
				success?: boolean;
				ok?: boolean;
				data?: { hashtags?: string[] };
				hashtags?: string[];
				error?: string | { message?: string };
			};
			if (!res.ok || json.success === false || json.ok === false) {
				const msg =
					typeof json.error === "string"
						? json.error
						: json.error?.message || `HTTP ${res.status}`;
				throw new Error(msg);
			}
			const payload = json.data ?? json;
			setAutoHashtags(Array.isArray(payload.hashtags) ? payload.hashtags : []);
		} catch (err) {
			setError(err instanceof Error ? err.message : "取得に失敗しました");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		const idFromUrl = getCurrentEntryId();
		setEntryId(idFromUrl);
		void loadPreview(idFromUrl);
	}, [loadPreview]);

	useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | null = null;
		const scheduleReload = () => {
			if (timer) clearTimeout(timer);
			timer = setTimeout(() => {
				const nextId = getCurrentEntryId();
				setEntryId(nextId);
				void loadPreview(nextId);
			}, 1200);
		};
		const onClick = (e: MouseEvent) => {
			const target = e.target as HTMLElement | null;
			const btn = target?.closest("button");
			if (!btn) return;
			const labelText = (btn.textContent ?? "").trim();
			if (
				btn.getAttribute("type") === "submit" ||
				/保存|Save|下書き|Publish|公開/i.test(labelText)
			) {
				scheduleReload();
			}
		};
		document.addEventListener("click", onClick, true);
		return () => {
			document.removeEventListener("click", onClick, true);
			if (timer) clearTimeout(timer);
		};
	}, [loadPreview]);

	const autoText = autoHashtags.join(" ");

	return (
		<div style={{ display: "grid", gap: "8px" }}>
			<label
				htmlFor={id}
				style={{ fontSize: "0.875rem", fontWeight: 500, color: "inherit" }}
			>
				{label}
			</label>
			<input
				id={id}
				type="text"
				value={textValue}
				onChange={(e) => onChange(e.target.value)}
				placeholder={
					autoText
						? `空欄時は自動計算（${autoText}）`
						: "例: #AI自動化 #セキュリティ（空欄時は自動計算）"
				}
				style={{
					width: "100%",
					padding: "8px 12px",
					borderRadius: "8px",
					border: "1px solid var(--color-border, #d4d4d8)",
					backgroundColor: "var(--color-surface, #ffffff)",
					color: "inherit",
					fontSize: "0.875rem",
				}}
			/>
			<div
				style={{
					display: "flex",
					flexWrap: "wrap",
					alignItems: "center",
					justifyContent: "space-between",
					gap: "8px",
					padding: "8px 12px",
					borderRadius: "8px",
					border: "1px solid var(--color-border, #e4e4e7)",
					backgroundColor: "var(--color-fill, rgba(128, 128, 128, 0.06))",
					fontSize: "0.8125rem",
					lineHeight: 1.5,
				}}
			>
				<div style={{ display: "grid", gap: "2px" }}>
					<div>
						<strong>状態: </strong>
						{hasOverride
							? "手動入力で上書き中（下書き保存しても維持されます）"
							: "自動計算を使用中（X・Bluesky 共通）"}
					</div>
					<div style={{ opacity: 0.85 }}>
						<strong>自動計算の予定タグ: </strong>
						{!entryId
							? "下書き保存すると表示されます"
							: loading
								? "読み込み中..."
								: error
									? `取得エラー（${error}）`
									: autoText || "（対象タグなし）"}
					</div>
				</div>
				<div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
					{entryId && (
						<button
							type="button"
							onClick={() => void loadPreview(entryId)}
							disabled={loading}
							style={{
								padding: "4px 10px",
								borderRadius: "6px",
								border: "1px solid var(--color-border, #d4d4d8)",
								backgroundColor: "transparent",
								color: "inherit",
								fontSize: "0.75rem",
								cursor: loading ? "not-allowed" : "pointer",
							}}
						>
							再取得
						</button>
					)}
					{!hasOverride && autoText && (
						<button
							type="button"
							onClick={() => onChange(autoText)}
							style={{
								padding: "4px 10px",
								borderRadius: "6px",
								border: "1px solid var(--color-border, #d4d4d8)",
								backgroundColor: "transparent",
								color: "inherit",
								fontSize: "0.75rem",
								cursor: "pointer",
							}}
						>
							予定タグを編集欄にコピー
						</button>
					)}
					{hasOverride && (
						<button
							type="button"
							onClick={() => onChange("")}
							style={{
								padding: "4px 10px",
								borderRadius: "6px",
								border: "1px solid var(--color-border, #d4d4d8)",
								backgroundColor: "transparent",
								color: "inherit",
								fontSize: "0.75rem",
								cursor: "pointer",
							}}
						>
							自動計算に戻す
						</button>
					)}
				</div>
			</div>
		</div>
	);
}

export const pages = {
	"/tags": XPriorityTagsPage,
};

export const fields = {
	snsHashtags: SnsHashtagsField,
};
