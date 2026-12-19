import React, { useEffect, useMemo, useState } from "react";

interface TagOption {
	slug: string;
	label: string;
	hashtag: string;
}

interface PriorityTagsPayload {
	priorityHashtags: string[];
	availableTags: TagOption[];
	maxHashtags: number;
}

async function fetchPriorityTags(pluginId: string): Promise<PriorityTagsPayload> {
	const res = await fetch(`/_emdash/api/plugins/${pluginId}/priorityTags`, {
		headers: { "X-EmDash-Request": "1" },
		credentials: "include",
	});
	const json = (await res.json().catch(() => ({}))) as {
		success?: boolean;
		ok?: boolean;
		data?: PriorityTagsPayload;
		error?: string | { message?: string };
	};
	if (!res.ok || json.success === false || json.ok === false) {
		const msg =
			typeof json.error === "string"
				? json.error
				: json.error?.message || `HTTP ${res.status}`;
		throw new Error(msg);
	}
	return (json.data ?? json) as PriorityTagsPayload;
}

async function savePriorityTags(
	pluginId: string,
	priorityHashtags: string[],
): Promise<PriorityTagsPayload> {
	const res = await fetch(`/_emdash/api/plugins/${pluginId}/priorityTags`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"X-EmDash-Request": "1",
		},
		credentials: "include",
		body: JSON.stringify({ priorityHashtags }),
	});
	const json = (await res.json().catch(() => ({}))) as {
		success?: boolean;
		ok?: boolean;
		data?: PriorityTagsPayload;
		error?: string | { message?: string };
	};
	if (!res.ok || json.success === false || json.ok === false) {
		const msg =
			typeof json.error === "string"
				? json.error
				: json.error?.message || `HTTP ${res.status}`;
		throw new Error(msg);
	}
	return (json.data ?? json) as PriorityTagsPayload;
}

const cardStyle: React.CSSProperties = {
	maxWidth: "720px",
	background: "var(--kumo-bg-surface, #ffffff)",
	border: "1px solid var(--kumo-border-default, #e2e8f0)",
	borderRadius: "10px",
	padding: "20px 24px",
	display: "flex",
	flexDirection: "column",
	gap: "16px",
};

const btnSecondaryStyle: React.CSSProperties = {
	padding: "6px 12px",
	borderRadius: "6px",
	border: "1px solid var(--kumo-border-default, #cbd5e1)",
	background: "var(--kumo-bg-surface, #ffffff)",
	color: "var(--kumo-text-primary, #0f172a)",
	fontSize: "13px",
	fontWeight: 600,
	cursor: "pointer",
};

const btnPrimaryStyle: React.CSSProperties = {
	padding: "8px 18px",
	borderRadius: "6px",
	border: "1px solid #1d4ed8",
	background: "#1d4ed8",
	color: "#ffffff",
	fontSize: "13px",
	fontWeight: 600,
	cursor: "pointer",
};

export function PriorityHashtagsAdmin({
	pluginId,
	serviceName,
}: {
	pluginId: string;
	serviceName: string;
}) {
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [availableTags, setAvailableTags] = useState<TagOption[]>([]);
	const [selected, setSelected] = useState<string[]>([]);
	const [maxHashtags, setMaxHashtags] = useState(2);
	const [pickerValue, setPickerValue] = useState("");

	useEffect(() => {
		let cancelled = false;
		setLoading(true);
		setError("");
		fetchPriorityTags(pluginId)
			.then((payload) => {
				if (cancelled) return;
				setAvailableTags(payload.availableTags ?? []);
				setSelected(payload.priorityHashtags ?? []);
				setMaxHashtags(payload.maxHashtags ?? 2);
			})
			.catch((err) => {
				if (cancelled) return;
				setError(err instanceof Error ? err.message : "読み込みに失敗しました");
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [pluginId]);

	const tagByKey = useMemo(() => {
		const map = new Map<string, TagOption>();
		for (const t of availableTags) {
			map.set(t.hashtag.toLowerCase(), t);
			map.set(t.slug.toLowerCase(), t);
		}
		return map;
	}, [availableTags]);

	const selectedKeySet = useMemo(
		() => new Set(selected.map((s) => s.toLowerCase())),
		[selected],
	);

	const selectableTags = useMemo(
		() => availableTags.filter((t) => !selectedKeySet.has(t.hashtag.toLowerCase())),
		[availableTags, selectedKeySet],
	);

	useEffect(() => {
		if (selectableTags.length === 0) {
			setPickerValue("");
		} else if (!selectableTags.some((t) => t.hashtag === pickerValue)) {
			setPickerValue(selectableTags[0].hashtag);
		}
	}, [selectableTags, pickerValue]);

	async function persistList(nextList: string[], successMessage: string) {
		if (saving) return;
		setSaving(true);
		setError("");
		setNotice("");
		try {
			const saved = await savePriorityTags(pluginId, nextList);
			setSelected(saved.priorityHashtags ?? nextList);
			setNotice(successMessage);
		} catch (err) {
			setError(err instanceof Error ? err.message : "保存に失敗しました");
		} finally {
			setSaving(false);
		}
	}

	function handleAdd() {
		if (!pickerValue || saving) return;
		if (selectedKeySet.has(pickerValue.toLowerCase())) return;
		const next = [...selected, pickerValue];
		setSelected(next);
		void persistList(next, "追加して保存しました。");
	}

	function handleMove(index: number, delta: -1 | 1) {
		if (saving) return;
		const target = index + delta;
		if (target < 0 || target >= selected.length) return;
		const next = [...selected];
		const [item] = next.splice(index, 1);
		next.splice(target, 0, item);
		setSelected(next);
		void persistList(next, "並び順を保存しました。");
	}

	function handleRemove(index: number) {
		if (saving) return;
		const next = selected.filter((_, i) => i !== index);
		setSelected(next);
		void persistList(next, "削除して保存しました。");
	}

	async function handleSave() {
		await persistList(selected, "優先ハッシュタグを保存しました。");
	}

	return (
		<section className="plugin-admin plugin-workspace" style={{ padding: "8px 0" }}>
			<div style={cardStyle}>
				<div>
					<h1 style={{ margin: "0 0 6px", fontSize: "20px", fontWeight: 700 }}>
						{serviceName} 優先ハッシュタグ設定
					</h1>
					<p style={{ margin: 0, fontSize: "13px", color: "var(--kumo-text-secondary, #475569)" }}>
						記事公開時に選択したタグが記事に付いている場合、上から優先して最大 {maxHashtags} 件を採用します。
						記事に含まれない場合はスキップされ、残りの枠は「Tags」の並び順（上へ／下へ）で補充されます。
					</p>
				</div>

				{loading ? (
					<p style={{ margin: 0, fontSize: "13px", color: "#64748b" }}>読み込み中...</p>
				) : (
					<>
						<div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
							<label htmlFor={`tag-select-${pluginId}`} style={{ fontSize: "13px", fontWeight: 600 }}>
								登録済みタグ:
							</label>
							<select
								id={`tag-select-${pluginId}`}
								value={pickerValue}
								onChange={(e) => setPickerValue(e.target.value)}
								disabled={selectableTags.length === 0}
								style={{
									minWidth: "240px",
									padding: "7px 10px",
									borderRadius: "6px",
									border: "1px solid var(--kumo-border-default, #cbd5e1)",
									background: "var(--kumo-bg-surface, #ffffff)",
									color: "var(--kumo-text-primary, #0f172a)",
									fontSize: "13px",
								}}
							>
								{selectableTags.length === 0 ? (
									<option value="">追加可能なタグがありません</option>
								) : (
									selectableTags.map((tag) => (
										<option key={tag.slug} value={tag.hashtag}>
											{tag.label}（{tag.hashtag}）
										</option>
									))
								)}
							</select>
							<button
								type="button"
								onClick={handleAdd}
								disabled={!pickerValue || selectableTags.length === 0}
								style={{
									...btnSecondaryStyle,
									opacity: !pickerValue || selectableTags.length === 0 ? 0.5 : 1,
								}}
							>
								追加
							</button>
						</div>

						<div>
							<div style={{ fontSize: "13px", fontWeight: 600, marginBottom: "8px" }}>
								優先順位リスト（{selected.length}件）
							</div>
							{selected.length === 0 ? (
								<p
									style={{
										margin: 0,
										padding: "12px 14px",
										borderRadius: "6px",
										background: "#f8fafc",
										border: "1px dashed #cbd5e1",
										fontSize: "13px",
										color: "#64748b",
									}}
								>
									優先ハッシュタグはまだ設定されていません。上のプルダウンからタグを選択して「追加」を押してください。
								</p>
							) : (
								<ol
									style={{
										listStyle: "none",
										margin: 0,
										padding: 0,
										display: "flex",
										flexDirection: "column",
										gap: "8px",
									}}
								>
									{selected.map((item, idx) => {
										const info = tagByKey.get(item.toLowerCase());
										return (
											<li
												key={item}
												style={{
													display: "flex",
													alignItems: "center",
													justifyContent: "space-between",
													gap: "12px",
													padding: "8px 12px",
													borderRadius: "6px",
													border: "1px solid #e2e8f0",
													background: "#f8fafc",
													fontSize: "13px",
												}}
											>
												<span style={{ fontWeight: 600, color: "#0f172a" }}>
													{idx + 1}. {info ? `${info.label}（${info.hashtag}）` : item}
												</span>
												<span style={{ display: "inline-flex", gap: "6px" }}>
													<button
														type="button"
														onClick={() => handleMove(idx, -1)}
														disabled={idx === 0}
														aria-label={`${item} を上へ`}
														style={{ ...btnSecondaryStyle, padding: "4px 8px", opacity: idx === 0 ? 0.4 : 1 }}
													>
														↑
													</button>
													<button
														type="button"
														onClick={() => handleMove(idx, 1)}
														disabled={idx === selected.length - 1}
														aria-label={`${item} を下へ`}
														style={{
															...btnSecondaryStyle,
															padding: "4px 8px",
															opacity: idx === selected.length - 1 ? 0.4 : 1,
														}}
													>
														↓
													</button>
													<button
														type="button"
														onClick={() => handleRemove(idx)}
														aria-label={`${item} を削除`}
														style={{ ...btnSecondaryStyle, padding: "4px 10px", color: "#b91c1c" }}
													>
														削除
													</button>
												</span>
											</li>
										);
									})}
								</ol>
							)}
						</div>

						{error && (
							<p role="alert" style={{ margin: 0, fontSize: "13px", color: "#b91c1c" }}>
								{error}
							</p>
						)}
						{notice && (
							<p role="status" style={{ margin: 0, fontSize: "13px", color: "#15803d", fontWeight: 600 }}>
								{notice}
							</p>
						)}

						<div style={{ display: "flex", justifyContent: "flex-end" }}>
							<button type="button" onClick={handleSave} disabled={saving} style={btnPrimaryStyle}>
								{saving ? "保存中..." : "設定を保存"}
							</button>
						</div>
					</>
				)}
			</div>
		</section>
	);
}
