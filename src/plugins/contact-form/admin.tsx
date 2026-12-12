import "../admin-controls.css";
import React, { useEffect, useRef, useState } from "react";
import type {
	ContactFieldConfig,
	ContactFieldType,
	ContactFormConfig,
	ContactSubmissionRecord,
} from "../../utils/contact";

const FIELD_TYPE_LABELS: Record<ContactFieldType, string> = {
	text: "1行テキスト",
	name_split: "名前（姓名）",
	kana_split: "フリガナ（姓名）",
	email: "メールアドレス",
	tel: "電話番号",
	url: "URL",
	select: "セレクト（選択肢）",
	radio: "ラジオボタン",
	address: "住所（郵便番号・都道府県市区町村・番地等）",
	textarea: "複数行テキスト",
};

const STATUS_LABELS: Record<string, string> = {
	new: "新規",
	replied: "対応中",
	archived: "アーカイブ",
};

async function pluginFetch<T>(path: string, init?: RequestInit): Promise<T> {
	const headers = new Headers(init?.headers);
	headers.set("X-EmDash-Request", "1");
	if (init?.body && !headers.has("Content-Type")) {
		headers.set("Content-Type", "application/json");
	}
	const res = await fetch(`/_emdash/api/plugins/breeze-contact/${path}`, {
		...init,
		headers,
		credentials: "include",
	});
	const json = (await res.json().catch(() => ({}))) as {
		success?: boolean;
		data?: T;
		error?: { message?: string };
	};
	if (!res.ok || json.success === false) {
		throw new Error(json.error?.message || `HTTP ${res.status}`);
	}
	return (json.data ?? json) as T;
}













function makeUniquePath(forms: ContactFormConfig[], base: string): string {
	const used = new Set(forms.map((f) => f.formPath));
	if (!used.has(base)) return base;
	let i = 2;
	while (used.has(`${base}-${i}`)) i++;
	return `${base}-${i}`;
}

function ContactFormAdminPage() {
	const topRef = useRef<HTMLDivElement | null>(null);
	const bottomFieldRef = useRef<HTMLDivElement | null>(null);
	const [tab, setTab] = useState<"builder" | "preview" | "submissions">("builder");
	const [forms, setForms] = useState<ContactFormConfig[]>([]);
	const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
	const [selectedId, setSelectedId] = useState<string>("default");
	const [draft, setDraft] = useState<ContactFormConfig | null>(null);
	const [defaults, setDefaults] = useState<ContactFormConfig | null>(null);
	const [submissions, setSubmissions] = useState<ContactSubmissionRecord[]>([]);
	const [filterFormId, setFilterFormId] = useState<string>("");
	const [filterStatus, setFilterStatus] = useState<string>("");
	const [selectedSubmissionIds, setSelectedSubmissionIds] = useState<Set<string>>(new Set());
	const [bulkBusy, setBulkBusy] = useState(false);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const [formsRes, subRes] = await Promise.all([
					pluginFetch<{ forms: ContactFormConfig[]; defaults: ContactFormConfig }>("forms"),
					pluginFetch<{ items: ContactSubmissionRecord[] }>("submissions"),
				]);
				if (!cancelled) {
					const list = formsRes.forms ?? [];
					setForms(list);
					setSavedIds(new Set(list.map((f) => f.id)));
					setDefaults(formsRes.defaults);
					if (list.length > 0) {
						setSelectedId(list[0].id);
						setDraft(structuredClone(list[0]));
					}
					setSubmissions(subRes.items ?? []);
				}
			} catch (err) {
				if (!cancelled) {
					setNotice({
						type: "err",
						text: err instanceof Error ? err.message : "読み込みに失敗しました。",
					});
				}
			} finally {
				if (!cancelled) setLoading(false);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	function selectForm(id: string) {
		const target = forms.find((f) => f.id === id);
		if (!target) return;
		setSelectedId(id);
		setDraft(structuredClone(target));
		setNotice(null);
	}

	function handleCreateNewForm() {
		if (!defaults) return;
		const id = `form_${Date.now().toString(36)}`;
		const nextNum = forms.length + 1;
		const nextPath = makeUniquePath(forms, `/form-${nextNum}`);
		const newForm: ContactFormConfig = {
			...structuredClone(defaults),
			id,
			name: `新規フォーム ${nextNum}`,
			status: "draft",
			pageTitle: `お問い合わせ ${nextNum}`,
			formPath: nextPath,
			fields: [
				{
					id: "name",
					label: "お名前",
					type: "text",
					required: true,
					placeholder: "例：山田 太郎",
					maxLength: 50,
				},
				{
					id: "email",
					label: "メールアドレス",
					type: "email",
					required: true,
					placeholder: "example@example.com",
					maxLength: 100,
				},
				{
					id: "message",
					label: "内容",
					type: "textarea",
					required: true,
					placeholder: "ご入力ください。",
					maxLength: 800,
				},
			],
		};
		setForms([...forms, newForm]);
		setSelectedId(id);
		setDraft(newForm);
		setNotice({
			type: "ok",
			text: `新しいフォーム（下書き）を作成しました。内容を編集して「下書き保存」または「公開する」を押してください。`,
		});
	}

	function handleDuplicateForm() {
		if (!draft) return;
		const id = `form_${Date.now().toString(36)}`;
		const nextPath = makeUniquePath(forms, `${draft.formPath}-copy`);
		const copy: ContactFormConfig = {
			...structuredClone(draft),
			id,
			name: `${draft.name}（コピー）`,
			status: "draft",
			formPath: nextPath,
		};
		setForms([...forms, copy]);
		setSelectedId(id);
		setDraft(copy);
		setNotice({
			type: "ok",
			text: `フォームを複製しました（下書き）。「公開する」を押すと公開されます。`,
		});
	}

	async function handleDeleteForm() {
		if (!draft || forms.length <= 1) return;
		if (!window.confirm(`「${draft.name} (${draft.formPath})」を削除しますか？`)) return;

		setNotice(null);
		if (!savedIds.has(draft.id)) {
			const remaining = forms.filter((f) => f.id !== draft.id);
			setForms(remaining);
			if (remaining.length > 0) {
				setSelectedId(remaining[0].id);
				setDraft(structuredClone(remaining[0]));
			}
			setNotice({ type: "ok", text: "未保存のフォームを取り消しました。" });
			return;
		}

		try {
			const res = await pluginFetch<{ ok?: boolean; error?: string; forms: ContactFormConfig[] }>(
				"forms",
				{
					method: "POST",
					body: JSON.stringify({ action: "delete", id: draft.id }),
				},
			);
			if (res.ok === false || res.error) {
				setNotice({ type: "err", text: res.error || "削除に失敗しました。" });
				return;
			}
			const list = res.forms ?? [];
			setForms(list);
			setSavedIds(new Set(list.map((f) => f.id)));
			if (list.length > 0) {
				setSelectedId(list[0].id);
				setDraft(structuredClone(list[0]));
			}
			setNotice({ type: "ok", text: "フォームを削除しました。" });
		} catch (err) {
			setNotice({
				type: "err",
				text: err instanceof Error ? err.message : "削除に失敗しました。",
			});
		}
	}

	function updateField(index: number, patch: Partial<ContactFieldConfig>) {
		if (!draft) return;
		const next = [...draft.fields];
		const current = next[index];
		const updated: ContactFieldConfig = { ...current, ...patch };
		if (
			(patch.type === "select" || patch.type === "radio") &&
			(!updated.options || updated.options.length === 0)
		) {
			updated.options = ["選択肢1", "選択肢2"];
		}
		next[index] = updated;
		setDraft({ ...draft, fields: next });
	}

	function moveField(index: number, delta: -1 | 1) {
		if (!draft) return;
		const target = index + delta;
		if (target < 0 || target >= draft.fields.length) return;
		const next = [...draft.fields];
		[next[index], next[target]] = [next[target], next[index]];
		setDraft({ ...draft, fields: next });
	}

	function removeField(index: number) {
		if (!draft || draft.fields.length <= 1) return;
		const target = draft.fields[index];
		if (!window.confirm(`項目「${target?.label || `#${index + 1}`}」を削除しますか？`)) return;
		setDraft({
			...draft,
			fields: draft.fields.filter((_, i) => i !== index),
		});
	}

	function addField() {
		if (!draft) return;
		const n = draft.fields.length + 1;
		setDraft({
			...draft,
			fields: [
				...draft.fields,
				{
					id: `field_${n}`,
					label: `新しい項目 ${n}`,
					type: "text",
					required: false,
					placeholder: "",
					maxLength: 200,
				},
			],
		});
		setTimeout(() => {
			bottomFieldRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
		}, 40);
	}

	function scrollToTop() {
		topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
		window.scrollTo({ top: 0, behavior: "smooth" });
	}

	async function handleSave(targetStatus: "draft" | "published") {
		if (!draft) return;
		setSaving(true);
		setNotice(null);
		const payload: ContactFormConfig = {
			...draft,
			status: targetStatus,
		};
		try {
			const res = await pluginFetch<{
				ok?: boolean;
				error?: string;
				form: ContactFormConfig;
				forms: ContactFormConfig[];
			}>("forms", {
				method: "PUT",
				body: JSON.stringify({ form: payload }),
			});
			if (res.ok === false || res.error) {
				setNotice({ type: "err", text: res.error || "保存に失敗しました。" });
				scrollToTop();
				return;
			}
			const list = res.forms ?? forms;
			setForms(list);
			setSavedIds(new Set(list.map((f) => f.id)));
			setSelectedId(res.form.id);
			setDraft(structuredClone(res.form));
			setNotice({
				type: "ok",
				text:
					res.form.status === "published"
						? `「${res.form.name}」を公開しました（${res.form.formPath}）。`
						: `「${res.form.name}」を下書き保存しました（公開ページでは非表示です）。`,
			});
			scrollToTop();
		} catch (err) {
			setNotice({
				type: "err",
				text: err instanceof Error ? err.message : "保存に失敗しました。",
			});
			scrollToTop();
		} finally {
			setSaving(false);
		}
	}

	async function handleStatusChange(id: string, status: "new" | "replied" | "archived") {
		try {
			const res = await pluginFetch<{ items: ContactSubmissionRecord[] }>("submissions", {
				method: "POST",
				body: JSON.stringify({ id, status, formId: filterFormId || undefined }),
			});
			setSubmissions(res.items ?? []);
		} catch (err) {
			setNotice({
				type: "err",
				text: err instanceof Error ? err.message : "ステータス更新に失敗しました。",
			});
		}
	}

	async function handleDeleteSubmission(id: string) {
		if (!window.confirm("このお問い合わせを削除しますか？（元に戻せません）")) return;
		setBulkBusy(true);
		setNotice(null);
		try {
			const res = await pluginFetch<{ items: ContactSubmissionRecord[] }>("submissions", {
				method: "POST",
				body: JSON.stringify({ action: "delete", ids: [id] }),
			});
			setSubmissions(res.items ?? []);
			setSelectedSubmissionIds((prev) => {
				const next = new Set(prev);
				next.delete(id);
				return next;
			});
			setNotice({ type: "ok", text: "お問い合わせを削除しました。" });
		} catch (err) {
			setNotice({
				type: "err",
				text: err instanceof Error ? err.message : "削除に失敗しました。",
			});
		} finally {
			setBulkBusy(false);
		}
	}

	async function handleBulkStatus(status: "new" | "replied" | "archived") {
		const ids = Array.from(selectedSubmissionIds);
		if (ids.length === 0) return;
		setBulkBusy(true);
		setNotice(null);
		try {
			const res = await pluginFetch<{ items: ContactSubmissionRecord[] }>("submissions", {
				method: "POST",
				body: JSON.stringify({ action: "bulk_status", ids, status }),
			});
			setSubmissions(res.items ?? []);
			setSelectedSubmissionIds(new Set());
			setNotice({
				type: "ok",
				text: `${ids.length} 件のステータスを「${STATUS_LABELS[status]}」に変更しました。`,
			});
		} catch (err) {
			setNotice({
				type: "err",
				text: err instanceof Error ? err.message : "一括更新に失敗しました。",
			});
		} finally {
			setBulkBusy(false);
		}
	}

	async function handleBulkDelete() {
		const ids = Array.from(selectedSubmissionIds);
		if (ids.length === 0) return;
		if (!window.confirm(`選択した ${ids.length} 件のお問い合わせを削除しますか？（元に戻せません）`)) {
			return;
		}
		setBulkBusy(true);
		setNotice(null);
		try {
			const res = await pluginFetch<{ items: ContactSubmissionRecord[] }>("submissions", {
				method: "POST",
				body: JSON.stringify({ action: "delete", ids }),
			});
			setSubmissions(res.items ?? []);
			setSelectedSubmissionIds(new Set());
			setNotice({ type: "ok", text: `${ids.length} 件のお問い合わせを削除しました。` });
		} catch (err) {
			setNotice({
				type: "err",
				text: err instanceof Error ? err.message : "一括削除に失敗しました。",
			});
		} finally {
			setBulkBusy(false);
		}
	}

	const filteredSubmissions = submissions.filter((s) => {
		if (filterFormId && (s.form_id || "default") !== filterFormId) return false;
		if (filterStatus === "active") return s.status !== "archived";
		if (filterStatus && s.status !== filterStatus) return false;
		return true;
	});

	const allFilteredSelected =
		filteredSubmissions.length > 0 &&
		filteredSubmissions.every((s) => selectedSubmissionIds.has(s.id));

	function toggleSelectAllFiltered() {
		setSelectedSubmissionIds((prev) => {
			const next = new Set(prev);
			if (allFilteredSelected) {
				for (const s of filteredSubmissions) next.delete(s.id);
			} else {
				for (const s of filteredSubmissions) next.add(s.id);
			}
			return next;
		});
	}

	function toggleSelectOne(id: string) {
		setSelectedSubmissionIds((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	}

	if (loading) {
		return <div className="cf-padding-24px">読み込み中...</div>;
	}

	if (!draft) {
		return (
			<div className="cf-padding-24px cf-color-dc2626">
				{notice?.text || "フォーム設定を取得できませんでした。"}
			</div>
		);
	}

	return (
		<div ref={topRef} className="plugin-workspace">
			<div
				className="plugin-page-heading"
			>
				<div>
					<h1 className="cf-margin-0 cf-font-size-22px cf-font-weight-700">
						フォーム管理
					</h1>
					<div className="cf-display-flex cf-align-items-center cf-gap-8px cf-flex-wrap-wrap cf-margin-top-6px cf-font-size-13px">
						<span
							className={"cf-display-inline-block cf-padding-2px-8px cf-border-radius-999px cf-font-size-11px cf-font-weight-700" + " " + (draft.status === "published" ? "cf-background-dcfce7" : "cf-background-f1f5f9") + " " + (draft.status === "published" ? "cf-color-166534" : "cf-color-475569")}
						>
							{draft.status === "published" ? "公開中" : "下書き"}
						</span>
						{draft.status === "published" ? (
							<a
								href={draft.formPath}
								target="_blank"
								rel="noreferrer"
								className="plugin-button cf-display-inline-flex cf-align-items-center cf-gap-5px cf-padding-4px-10px cf-text-decoration-none"
							>
								<svg
									viewBox="0 0 24 24"
									width="14"
									height="14"
									fill="none"
									stroke="currentColor"
									strokeWidth="2"
									strokeLinecap="round"
									strokeLinejoin="round"
									aria-hidden="true"
								>
									<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
									<polyline points="15 3 21 3 21 9" />
									<line x1="10" y1="14" x2="21" y2="3" />
								</svg>
								<span>{draft.formPath} を開く</span>
							</a>
						) : (
							<span className="cf-opacity-0-75">公開URL予定: {draft.formPath}</span>
						)}
					</div>
				</div>
				<div className="plugin-view-list" role="group" aria-label="フォーム管理の表示">
					<button
						type="button"
						className="plugin-button plugin-view"
						aria-pressed={tab === "builder"}
						onClick={() => setTab("builder")}
					>
						フォーム項目・設定
					</button>
					<button
						type="button"
						className="plugin-button plugin-view"
						aria-pressed={tab === "preview"}
						onClick={() => setTab("preview")}
					>
						プレビュー
					</button>
					<button
						type="button"
						className="plugin-button plugin-view"
						aria-pressed={tab === "submissions"}
						onClick={() => setTab("submissions")}
					>
						受信一覧 ({submissions.length})
					</button>
				</div>
			</div>

			{notice && (
				<div
					role="status"
					className={"cf-padding-12px-16px cf-border-radius-8px cf-margin-bottom-16px cf-font-size-13px cf-font-weight-600" + " " + (notice.type === "ok" ? "cf-background-ecfdf5" : "cf-background-fef2f2") + " " + (notice.type === "ok" ? "cf-color-065f46" : "cf-color-991b1b") + " " + (notice.type === "ok" ? "cf-border-1px-solid-6ee7b7" : "cf-border-1px-solid-fecaca")}
				>
					{notice.text}
				</div>
			)}

			{tab === "builder" ? (
				<>
					<div className="plugin-panel">
						<div
							className="cf-display-flex cf-justify-content-space-between cf-align-items-center cf-flex-wrap-wrap cf-gap-10px"
						>
							<div className="cf-display-flex cf-align-items-center cf-gap-10px cf-flex-wrap-wrap">
								<label className="cf-font-size-13px cf-font-weight-600">編集するフォーム:</label>
								<select
									className="plugin-field cf-width-auto cf-min-width-260px"
									value={selectedId}
									onChange={(e) => selectForm(e.target.value)}
								>
									{forms.map((f) => (
										<option key={f.id} value={f.id}>
											[{f.status === "published" ? "公開中" : "下書き"}] {f.name} ({f.formPath})
										</option>
									))}
								</select>
							</div>
							<div className="cf-display-flex cf-gap-8px cf-flex-wrap-wrap">
								<button type="button" className="plugin-button plugin-button--primary" onClick={handleCreateNewForm}>
									＋ 新規フォーム作成
								</button>
								<button type="button" className="plugin-button" onClick={handleDuplicateForm}>
									複製
								</button>
								<button
									type="button"
									className="plugin-button plugin-button--danger"
									disabled={forms.length <= 1}
									onClick={handleDeleteForm}
								>
									削除
								</button>
							</div>
						</div>
					</div>

					<div className="plugin-panel">
						<h2 className="cf-margin-0-0-14px cf-font-size-16px">基本設定</h2>
						<div
							className="cf-display-grid cf-grid-template-columns-repeat-auto-fit-minmax-240px-1fr cf-gap-12px"
						>
							<div>
								<label className="cf-label-style">フォーム名（管理用）</label>
								<input
									className="plugin-field"
									value={draft.name}
									onChange={(e) => setDraft({ ...draft, name: e.target.value })}
								/>
							</div>
							<div>
								<label className="cf-label-style">公開URL（パス・32文字以内）</label>
								<input
									className="plugin-field"
									placeholder="/contact"
									maxLength={32}
									value={draft.formPath}
									onChange={(e) => setDraft({ ...draft, formPath: e.target.value })}
								/>
							</div>
							<div>
								<label className="cf-label-style">ページタイトル</label>
								<input
									className="plugin-field"
									value={draft.pageTitle}
									onChange={(e) => setDraft({ ...draft, pageTitle: e.target.value })}
								/>
							</div>
							<div>
								<label className="cf-label-style">確認へ進むボタン文言</label>
								<input
									className="plugin-field"
									value={draft.submitButtonText}
									onChange={(e) =>
										setDraft({ ...draft, submitButtonText: e.target.value })
									}
								/>
							</div>
							<div>
								<label className="cf-label-style">送信確定ボタン文言</label>
								<input
									className="plugin-field"
									value={draft.confirmButtonText}
									onChange={(e) =>
										setDraft({ ...draft, confirmButtonText: e.target.value })
									}
								/>
							</div>
							<div>
								<label className="cf-label-style">プライバシーポリシーURL</label>
								<input
									className="plugin-field"
									value={draft.privacyUrl}
									onChange={(e) => setDraft({ ...draft, privacyUrl: e.target.value })}
								/>
							</div>
						</div>

						<div className="cf-margin-top-12px">
							<label className="cf-label-style">リード文</label>
							<textarea
								className="plugin-field cf-min-height-64px"
								value={draft.leadText}
								onChange={(e) => setDraft({ ...draft, leadText: e.target.value })}
							/>
						</div>

						<div
							className="cf-display-grid cf-grid-template-columns-repeat-auto-fit-minmax-260px-1fr cf-gap-12px cf-margin-top-12px"
						>
							<div>
								<label className="cf-label-style">送信完了見出し</label>
								<input
									className="plugin-field"
									value={draft.doneTitle}
									onChange={(e) => setDraft({ ...draft, doneTitle: e.target.value })}
								/>
							</div>
							<div>
								<label className="cf-label-style">送信完了メッセージ</label>
								<input
									className="plugin-field"
									value={draft.doneMessage}
									onChange={(e) => setDraft({ ...draft, doneMessage: e.target.value })}
								/>
							</div>
						</div>

						<div className="cf-display-flex cf-gap-20px cf-flex-wrap-wrap cf-margin-top-14px">
							<label className="cf-display-flex cf-align-items-center cf-gap-6px cf-font-size-13px">
								<input
									type="checkbox"
									checked={draft.requirePrivacyConsent}
									onChange={(e) =>
										setDraft({ ...draft, requirePrivacyConsent: e.target.checked })
									}
								/>
								プライバシーポリシー同意チェックを表示・必須にする
							</label>
							<label className="cf-display-flex cf-align-items-center cf-gap-6px cf-font-size-13px">
								<input
									type="checkbox"
									checked={draft.enableAutoReply}
									onChange={(e) =>
										setDraft({ ...draft, enableAutoReply: e.target.checked })
									}
								/>
								メールアドレス項目がある場合に自動返信メールを送る
							</label>
						</div>

						<div
							className="cf-margin-top-16px cf-padding-top-14px cf-border-top-1px-solid-var-kumo-border-default-e2e8f0"
						>
							<h3 className="cf-margin-0-0-10px cf-font-size-14px cf-font-weight-600">
								メール設定（フォーム個別・空欄時はサイト共通設定を使用）
							</h3>
							<div
								className="cf-display-grid cf-grid-template-columns-repeat-auto-fit-minmax-240px-1fr cf-gap-12px"
							>
								<div>
									<label className="cf-label-style">送信元メールアドレス</label>
									<input
										type="email"
										className="plugin-field"
										placeholder="例: info@example.com"
										value={draft.fromEmail ?? ""}
										onChange={(e) => setDraft({ ...draft, fromEmail: e.target.value })}
									/>
								</div>
								<div>
									<label className="cf-label-style">送信元表示名（任意）</label>
									<input
										className="plugin-field"
										placeholder="例: サイト運営事務局"
										value={draft.fromName ?? ""}
										onChange={(e) => setDraft({ ...draft, fromName: e.target.value })}
									/>
								</div>
								<div>
									<label className="cf-label-style">通知先メールアドレス（カンマ区切りで複数可）</label>
									<input
										className="plugin-field"
										placeholder="例: staff@example.com, admin@example.com"
										value={draft.notifyToEmail ?? ""}
										onChange={(e) => setDraft({ ...draft, notifyToEmail: e.target.value })}
									/>
								</div>
							</div>
						</div>
					</div>

					<div className="plugin-panel">
						<div
							className="cf-display-flex cf-justify-content-space-between cf-align-items-center cf-margin-bottom-14px"
						>
							<h2 className="cf-margin-0 cf-font-size-16px">
								フォーム項目（{draft.fields.length}件）
							</h2>
							<button type="button" className="plugin-button" onClick={addField}>
								＋ 項目を追加
							</button>
						</div>

						{draft.fields.map((field, idx) => (
							<div
								key={idx}
								ref={idx === draft.fields.length - 1 ? bottomFieldRef : undefined}
								className="cf-border-1px-solid-var-kumo-border-default-e2e8f0 cf-border-radius-8px cf-padding-14px cf-margin-bottom-12px"
							>
								<div
									className="cf-display-flex cf-justify-content-space-between cf-align-items-center cf-margin-bottom-10px"
								>
									<strong className="cf-font-size-14px">
										#{idx + 1} {field.label}
									</strong>
									<div className="cf-display-flex cf-gap-6px">
										<button
											type="button"
											className="plugin-button"
											disabled={idx === 0}
											onClick={() => moveField(idx, -1)}
										>
											↑
										</button>
										<button
											type="button"
											className="plugin-button"
											disabled={idx === draft.fields.length - 1}
											onClick={() => moveField(idx, 1)}
										>
											↓
										</button>
										<button
											type="button"
											className="plugin-button plugin-button--danger"
											disabled={draft.fields.length <= 1}
											onClick={() => removeField(idx)}
										>
											削除
										</button>
									</div>
								</div>

								<div
									className="cf-display-grid cf-grid-template-columns-repeat-auto-fit-minmax-170px-1fr cf-gap-10px"
								>
									<div>
										<label className="cf-label-style">項目名（ラベル）</label>
										<input
											className="plugin-field"
											value={field.label}
											onChange={(e) => updateField(idx, { label: e.target.value })}
										/>
									</div>
									<div>
										<label className="cf-label-style">項目ID（英数字）</label>
										<input
											className="plugin-field"
											value={field.id}
											onChange={(e) => updateField(idx, { id: e.target.value })}
										/>
									</div>
									<div>
										<label className="cf-label-style">入力タイプ</label>
										<select
											className="plugin-field"
											value={field.type}
											onChange={(e) =>
												updateField(idx, { type: e.target.value as ContactFieldType })
											}
										>
											{Object.entries(FIELD_TYPE_LABELS).map(([k, v]) => (
												<option key={k} value={k}>
													{v}
												</option>
											))}
										</select>
									</div>
									<div>
										<label className="cf-label-style">最大文字数</label>
										<input
											type="number"
											min={1}
											max={5000}
											className="plugin-field"
											value={field.maxLength ?? (field.type === "textarea" ? 800 : 200)}
											onChange={(e) =>
												updateField(idx, { maxLength: Number(e.target.value) || 200 })
											}
										/>
									</div>
								</div>

								<div
									className="cf-display-grid cf-grid-template-columns-1fr-auto cf-gap-12px cf-align-items-end cf-margin-top-10px"
								>
									<div>
										<label className="cf-label-style">プレースホルダー（任意）</label>
										<input
											className="plugin-field"
											value={field.placeholder ?? ""}
											onChange={(e) => updateField(idx, { placeholder: e.target.value })}
										/>
									</div>
									<label
										className="cf-display-flex cf-align-items-center cf-gap-6px cf-font-size-13px cf-padding-bottom-8px"
									>
										<input
											type="checkbox"
											checked={field.required}
											onChange={(e) => updateField(idx, { required: e.target.checked })}
										/>
										必須項目
									</label>
								</div>

								{(field.type === "select" || field.type === "radio") && (
									<div className="cf-margin-top-10px">
										<label className="cf-label-style">選択肢（1行につき1つ）</label>
										<textarea
											className="plugin-field cf-min-height-88px"
											value={(field.options ?? []).join("\n")}
											onChange={(e) =>
												updateField(idx, {
													options: e.target.value.split("\n"),
												})
											}
										/>
									</div>
								)}

								{field.type === "email" && (
									<div className="cf-margin-top-10px">
										<label
											className="cf-display-flex cf-align-items-center cf-gap-6px cf-font-size-13px"
										>
											<input
												type="checkbox"
												checked={Boolean(field.confirmEmail)}
												onChange={(e) =>
													updateField(idx, { confirmEmail: e.target.checked })
												}
											/>
											確認用の再入力欄を表示する
										</label>
									</div>
								)}
							</div>
						))}
						<div className="cf-display-flex cf-justify-content-flex-end cf-margin-top-8px">
							<button type="button" className="plugin-button" onClick={addField}>
								＋ 項目を追加
							</button>
						</div>
					</div>

					<div className="cf-display-flex cf-justify-content-flex-end cf-gap-12px">
						<button
							type="button"
							className="plugin-button"
							disabled={saving}
							onClick={() => handleSave("draft")}
						>
							{saving ? "処理中..." : "下書き保存"}
						</button>
						<button
							type="button"
							className="plugin-button plugin-button--primary"
							disabled={saving}
							onClick={() => handleSave("published")}
						>
							{saving ? "処理中..." : "公開する"}
						</button>
					</div>
				</>
			) : tab === "preview" ? (
				<div className="plugin-panel">
					<div
						className="cf-display-flex cf-justify-content-space-between cf-align-items-center cf-flex-wrap-wrap cf-gap-8px cf-padding-10px-14px cf-border-radius-8px cf-background-f8fafc cf-border-1px-solid-e2e8f0 cf-margin-bottom-20px cf-font-size-12px cf-color-475569"
					>
						<span>
							リアルタイムプレビュー（未保存の編集内容・下書きも反映されます。実際の送信は行われません）
						</span>
						<button
							type="button"
							className="plugin-button"
							onClick={() => setTab("builder")}
						>
							編集に戻る
						</button>
					</div>

					<div className="cf-max-width-680px cf-margin-0-auto">
						<h2 className="cf-margin-0-0-8px cf-font-size-24px cf-font-weight-700">
							{draft.pageTitle}
						</h2>
						<p className="cf-margin-0-0-20px cf-font-size-14px cf-opacity-0-8 cf-line-height-1-6">
							{draft.leadText}
						</p>

						<form onSubmit={(e) => e.preventDefault()} className="cf-display-grid cf-gap-16px">
							{draft.fields.map((field, idx) => {
								const badge = field.required ? (
									<span
										className="cf-display-inline-block cf-margin-left-6px cf-padding-1px-6px cf-border-radius-4px cf-font-size-11px cf-font-weight-700 cf-background-fee2e2 cf-color-b91c1c"
									>
										必須
									</span>
								) : null;

								if (field.type === "name_split" || field.type === "kana_split") {
									const lastLabel = field.type === "kana_split" ? "セイ" : "姓";
									const firstLabel = field.type === "kana_split" ? "メイ" : "名";
									const lastPh = field.type === "kana_split" ? "例：ヤマダ" : "例：山田";
									const firstPh = field.type === "kana_split" ? "例：タロウ" : "例：太郎";
									return (
										<div key={idx}>
											<label className="cf-label-style cf-font-size-13px">
												{field.label}
												{badge}
											</label>
											<div className="cf-display-grid cf-grid-template-columns-1fr-1fr cf-gap-10px">
												<div>
													<label className="cf-label-style">{lastLabel}</label>
													<input className="plugin-field" placeholder={lastPh} />
												</div>
												<div>
													<label className="cf-label-style">{firstLabel}</label>
													<input className="plugin-field" placeholder={firstPh} />
												</div>
											</div>
										</div>
									);
								}

								if (field.type === "address") {
									return (
										<fieldset
											key={idx}
											className="cf-border-1px-solid-e2e8f0 cf-border-radius-8px cf-padding-14px cf-margin-0 cf-display-grid cf-gap-10px"
										>
											<legend className="cf-font-size-13px cf-font-weight-700 cf-padding-0-6px">
												{field.label}
												{badge}
											</legend>
											<div>
												<label className="cf-label-style">郵便番号</label>
												<div className="cf-display-flex cf-gap-8px cf-flex-wrap-wrap cf-align-items-center">
													<input
														className="plugin-field cf-width-160px"
														placeholder="例：100-0001"
													/>
													<button type="button" className="plugin-button">
														住所を自動入力
													</button>
												</div>
											</div>
											<div>
												<label className="cf-label-style">都道府県・市区町村</label>
												<input className="plugin-field" placeholder="例：東京都千代田区千代田" />
											</div>
											<div>
												<label className="cf-label-style">番地・マンション名など</label>
												<input className="plugin-field" placeholder="例：1-1 〇〇マンション101" />
											</div>
										</fieldset>
									);
								}

								return (
									<div key={idx} className="cf-display-grid cf-gap-12px">
										<div>
											<label className="cf-label-style cf-font-size-13px">
												{field.label}
												{badge}
											</label>
											{field.type === "select" ? (
												<select className="plugin-field" defaultValue="">
													<option value="" disabled>
														選択してください
													</option>
													{(field.options ?? []).map((opt, optIdx) => (
														<option key={optIdx} value={opt}>
															{opt}
														</option>
													))}
												</select>
											) : field.type === "radio" ? (
												<div className="cf-display-flex cf-flex-wrap-wrap cf-gap-12px cf-padding-top-4px">
													{(field.options ?? []).map((opt, optIdx) => (
														<label
															key={optIdx}
															className="cf-display-inline-flex cf-align-items-center cf-gap-6px cf-font-size-14px"
														>
															<input type="radio" name={`preview_${field.id}_${idx}`} value={opt} />
															<span>{opt}</span>
														</label>
													))}
												</div>
											) : field.type === "textarea" ? (
												<>
													<textarea
														className="plugin-field cf-min-height-120px"
														placeholder={field.placeholder}
													/>
													<div className="cf-text-align-right cf-font-size-12px cf-opacity-0-65 cf-margin-top-4px">
														0 / {field.maxLength ?? 800}文字
													</div>
												</>
											) : (
												<input
													type={field.type}
													className="plugin-field"
													placeholder={field.placeholder}
												/>
											)}
										</div>

										{field.type === "email" && field.confirmEmail && (
											<div>
												<label className="cf-label-style cf-font-size-13px">
													{field.label}（確認用）
													{badge}
												</label>
												<input
													type="email"
													className="plugin-field"
													placeholder="確認のためもう一度ご入力ください"
												/>
											</div>
										)}
									</div>
								);
							})}

							{draft.requirePrivacyConsent && (
								<label className="cf-display-flex cf-align-items-center cf-gap-8px cf-font-size-14px">
									<input type="checkbox" />
									<span>
										<a href={draft.privacyUrl} target="_blank" rel="noreferrer">
											プライバシーポリシー
										</a>
										に同意する
										<span
											className="cf-display-inline-block cf-margin-left-6px cf-padding-1px-6px cf-border-radius-4px cf-font-size-11px cf-font-weight-700 cf-background-fee2e2 cf-color-b91c1c"
										>
											必須
										</span>
									</span>
								</label>
							)}

							<div className="cf-display-flex cf-justify-content-flex-end cf-margin-top-8px">
								<button type="submit" className="plugin-button plugin-button--primary">
									{draft.submitButtonText}
								</button>
							</div>
						</form>
					</div>
				</div>
			) : (
				<div className="plugin-panel">
					<div
						className="cf-display-flex cf-justify-content-space-between cf-align-items-center cf-flex-wrap-wrap cf-gap-12px cf-margin-bottom-14px"
					>
						<h2 className="cf-margin-0 cf-font-size-16px">受信したお問い合わせ</h2>
						<div className="cf-display-flex cf-gap-8px cf-flex-wrap-wrap">
							<select
								className="plugin-field cf-width-auto cf-min-width-180px"
								value={filterStatus}
								onChange={(e) => setFilterStatus(e.target.value)}
							>
								<option value="">すべてのステータス</option>
								<option value="active">未アーカイブ（新規・対応中）</option>
								<option value="new">新規のみ</option>
								<option value="replied">対応中のみ</option>
								<option value="archived">アーカイブのみ</option>
							</select>
							<select
								className="plugin-field cf-width-auto cf-min-width-220px"
								value={filterFormId}
								onChange={(e) => setFilterFormId(e.target.value)}
							>
								<option value="">すべてのフォーム</option>
								{forms.map((f) => (
									<option key={f.id} value={f.id}>
										{f.name} ({f.formPath})
									</option>
								))}
							</select>
						</div>
					</div>

					{filteredSubmissions.length > 0 && (
						<div
							className="cf-display-flex cf-justify-content-space-between cf-align-items-center cf-flex-wrap-wrap cf-gap-10px cf-padding-10px-12px cf-margin-bottom-12px cf-border-radius-8px cf-background-f8fafc cf-border-1px-solid-var-kumo-border-default-e2e8f0"
						>
							<label className="cf-display-flex cf-align-items-center cf-gap-8px cf-font-size-13px cf-font-weight-600 cf-cursor-pointer">
								<input
									type="checkbox"
									checked={allFilteredSelected}
									onChange={toggleSelectAllFiltered}
								/>
								<span>すべて選択（{selectedSubmissionIds.size}件選択中）</span>
							</label>
							<div className="cf-display-flex cf-gap-6px cf-flex-wrap-wrap">
								<button
									type="button"
									className="plugin-button"
									disabled={bulkBusy || selectedSubmissionIds.size === 0}
									onClick={() => handleBulkStatus("new")}
								>
									一括: 新規
								</button>
								<button
									type="button"
									className="plugin-button"
									disabled={bulkBusy || selectedSubmissionIds.size === 0}
									onClick={() => handleBulkStatus("replied")}
								>
									一括: 対応中
								</button>
								<button
									type="button"
									className="plugin-button"
									disabled={bulkBusy || selectedSubmissionIds.size === 0}
									onClick={() => handleBulkStatus("archived")}
								>
									一括: アーカイブ
								</button>
								<button
									type="button"
									className="plugin-button plugin-button--danger"
									disabled={bulkBusy || selectedSubmissionIds.size === 0}
									onClick={handleBulkDelete}
								>
									一括削除
								</button>
							</div>
						</div>
					)}

					{filteredSubmissions.length === 0 ? (
						<p className="cf-font-size-13px cf-opacity-0-75">該当する受信履歴がありません。</p>
					) : (
						<div className="cf-display-grid cf-gap-12px">
							{filteredSubmissions.map((item) => (
								<div
									key={item.id}
									className="cf-border-1px-solid-var-kumo-border-default-e2e8f0 cf-border-radius-8px cf-padding-12px-14px"
								>
									<div
										className="cf-display-flex cf-justify-content-space-between cf-align-items-center cf-gap-12px cf-flex-wrap-wrap cf-margin-bottom-8px"
									>
										<div className="cf-display-flex cf-align-items-center cf-gap-8px cf-font-size-13px cf-flex-wrap-wrap">
											<input
												type="checkbox"
												aria-label={`${item.name} のお問い合わせを選択`}
												checked={selectedSubmissionIds.has(item.id)}
												onChange={() => toggleSelectOne(item.id)}
											/>
											<span
												className="cf-display-inline-block cf-padding-2px-8px cf-border-radius-999px cf-background-f1f5f9 cf-color-334155 cf-font-size-11px cf-font-weight-600"
											>
												{item.form_name || "お問い合わせ"}
											</span>
											<strong>{item.name}</strong>
											{item.email ? ` (${item.email})` : ""} ・ {item.category} ・{" "}
											<span className="cf-opacity-0-7">
												{new Date(item.created_at).toLocaleString("ja-JP")}
											</span>
										</div>
										<div className="cf-display-flex cf-align-items-center cf-gap-6px">
											<select
												value={item.status}
												onChange={(e) =>
													handleStatusChange(
														item.id,
														e.target.value as "new" | "replied" | "archived",
													)
												}
												className="plugin-field cf-width-auto cf-padding-4px-8px"
											>
												{Object.entries(STATUS_LABELS).map(([k, v]) => (
													<option key={k} value={k}>
														{v}
													</option>
												))}
											</select>
											<button
												type="button"
												className="plugin-button plugin-button--danger cf-padding-4px-10px"
												disabled={bulkBusy}
												onClick={() => handleDeleteSubmission(item.id)}
											>
												削除
											</button>
										</div>
									</div>
									<pre
										className="cf-margin-0 cf-white-space-pre-wrap cf-font-family-inherit cf-font-size-13px cf-line-height-1-6 cf-opacity-0-9"
									>
										{item.message}
									</pre>
								</div>
							))}
						</div>
					)}
				</div>
			)}
		</div>
	);
}

export const pages = {
	"/form": () => <div className="plugin-admin contact-form-admin"><link rel="stylesheet" href="/contact-form/admin-v1.css" /><ContactFormAdminPage /></div>,
};
