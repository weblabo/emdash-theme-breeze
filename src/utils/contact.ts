import { sendSmtpEmail, type SmtpConfig } from "./smtp";

export type ContactFieldType =
	| "text"
	| "name_split"
	| "kana_split"
	| "email"
	| "tel"
	| "url"
	| "select"
	| "radio"
	| "address"
	| "textarea";

export interface ContactFieldConfig {
	id: string;
	label: string;
	type: ContactFieldType;
	required: boolean;
	placeholder?: string;
	maxLength?: number;
	options?: string[];
	confirmEmail?: boolean;
}

export type ContactFormStatus = "draft" | "published";

export interface ContactFormConfig {
	id: string;
	name: string;
	status: ContactFormStatus;
	formPath: string;
	pageTitle: string;
	leadText: string;
	privacyLabel: string;
	privacyUrl: string;
	requirePrivacyConsent: boolean;
	submitButtonText: string;
	confirmButtonText: string;
	doneTitle: string;
	doneMessage: string;
	enableAutoReply: boolean;
	fromEmail?: string;
	fromName?: string;
	notifyToEmail?: string;
	fields: ContactFieldConfig[];
}

export const CONTACT_CATEGORIES = [
	"ウェブサイトに関するご意見・ご要望",
	"リンク切れや掲載情報の間違いについて",
	"書籍の紹介（献本）",
	"仕事の依頼",
	"広告掲載について",
	"その他",
] as const;

export const DEFAULT_CONTACT_FORM_CONFIG: ContactFormConfig = {
	id: "default",
	name: "お問い合わせフォーム",
	status: "published",
	formPath: "/contact",
	pageTitle: "お問い合わせ",
	leadText:
		"ご意見・ご要望、記事内容のご指摘、お仕事のご依頼などは以下のフォームよりお送りください。",
	privacyLabel: "プライバシーポリシーに同意する",
	privacyUrl: "/pages/policy",
	requirePrivacyConsent: true,
	submitButtonText: "確認画面へ進む",
	confirmButtonText: "この内容で送信する",
	doneTitle: "お問い合わせを受け付けました",
	doneMessage:
		"送信が完了しました。自動返信メールをお送りしていますので、あわせてご確認ください。",
	enableAutoReply: true,
	fields: [
		{
			id: "name",
			label: "お名前",
			type: "text",
			required: true,
			placeholder: "例：山田 太郎",
			maxLength: 32,
		},
		{
			id: "email",
			label: "メールアドレス",
			type: "email",
			required: true,
			placeholder: "example@example.com",
			maxLength: 64,
		},
		{
			id: "category",
			label: "問合せ区分",
			type: "select",
			required: true,
			options: [...CONTACT_CATEGORIES],
		},
		{
			id: "message",
			label: "コメントまたはメッセージ",
			type: "textarea",
			required: true,
			placeholder: "お問い合わせ内容をご入力ください。",
			maxLength: 800,
		},
	],
};

export interface ContactAddressParts {
	zip: string;
	prefCity: string;
	street: string;
}

export interface ContactSplitNameParts {
	last: string;
	first: string;
}

export interface DynamicContactSubmission {
	values: Record<string, string>;
	confirmValues: Record<string, string>;
	addressParts: Record<string, ContactAddressParts>;
	nameParts: Record<string, ContactSplitNameParts>;
	privacyAgreed: boolean;
	website: string;
}

export type ContactErrors = Record<string, string | undefined>;

export interface ContactSubmissionRecord {
	id: string;
	form_id?: string | null;
	form_name?: string | null;
	name: string;
	email: string;
	category: string;
	message: string;
	status: string;
	created_at: string;
}

const EMAIL_RE = /^[^\s@<>(),;:"[\]\\]+@[^\s@<>(),;:"[\]\\]+\.[^\s@<>(),;:"[\]\\]+$/;
const URL_RE = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;
const ZIP_RE = /^\d{3}-?\d{4}$/;
const VALID_TYPES = new Set<ContactFieldType>([
	"text",
	"name_split",
	"kana_split",
	"email",
	"tel",
	"url",
	"select",
	"radio",
	"address",
	"textarea",
]);

const RESERVED_PATH_PREFIXES = [
	"/_emdash",
	"/api",
	"/posts",
	"/pages",
	"/category",
	"/tag",
	"/archive",
	"/search",
	"/rss.xml",
	"/og",
	"/404",
	"/robots.txt",
	"/sitemap.xml",
	"/favicon.ico",
	"/favicon.png",
	"/favicon.svg",
	"/site.webmanifest",
];

export const MAX_FORM_PATH_LENGTH = 32;

export function validateFormPath(raw: unknown): { ok: true; path: string } | { ok: false; error: string } {
	let p = String(raw ?? "")
		.trim()
		.split(/[?#]/)[0]
		.replace(/\/+/g, "/")
		.replace(/\/+$/, "");
	if (!p || p === "/") {
		return {
			ok: false,
			error: "公開URL「/」はトップページと重複するため使用できません。別のパス（例：/contact）を指定してください。",
		};
	}
	if (!p.startsWith("/")) p = `/${p}`;
	if (p.length > MAX_FORM_PATH_LENGTH) {
		return {
			ok: false,
			error: `公開URLは${MAX_FORM_PATH_LENGTH}文字以内で指定してください（現在 ${p.length} 文字）。`,
		};
	}
	if (!/^\/[a-zA-Z0-9/_-]+$/.test(p)) {
		return {
			ok: false,
			error: "公開URLは半角英数字と「/」「-」「_」のみ使用できます（例：/contact、/inquiry）。",
		};
	}
	const lower = p.toLowerCase();
	if (RESERVED_PATH_PREFIXES.some((prefix) => lower === prefix || lower.startsWith(`${prefix}/`))) {
		return {
			ok: false,
			error: `公開URL「${p}」は既存のサイト機能（予約パス）と重複するため使用できません。別のパスを指定してください。`,
		};
	}
	return { ok: true, path: p };
}

export function normalizeFormPath(raw: unknown): string {
	const res = validateFormPath(raw);
	return res.ok ? res.path : "/contact";
}

interface WorkerEnv {
	DB?: D1Database;
	EMAIL_SMTP_HOST?: string;
	EMAIL_SMTP_PORT?: string;
	EMAIL_SMTP_SECURE?: string;
	EMAIL_SMTP_USER?: string;
	EMAIL_SMTP_PASS?: string;
	EMAIL_SMTP_FROM?: string;
	EMAIL_SMTP_FROM_NAME?: string;
	EMAIL_SMTP_FROM_EMAIL?: string;
	CONTACT_TO_EMAIL?: string;
	CONTACT_WEBHOOK_URL?: string;
}

async function getDb(explicitDb?: D1Database): Promise<D1Database> {
	if (explicitDb) return explicitDb;
	const { env } = (await import("cloudflare:workers")) as { env: WorkerEnv };
	if (!env.DB) {
		throw new Error("D1 database binding (DB) is not available.");
	}
	return env.DB;
}

async function ensureConfigTable(db: D1Database): Promise<void> {
	await db
		.prepare(
			`CREATE TABLE IF NOT EXISTS contact_form_config (
				id TEXT PRIMARY KEY,
				config_json TEXT NOT NULL,
				updated_at TEXT NOT NULL
			)`,
		)
		.run();
}

async function ensureSubmissionsTable(db: D1Database): Promise<void> {
	await db
		.prepare(
			`CREATE TABLE IF NOT EXISTS contact_submissions (
				id TEXT PRIMARY KEY,
				form_id TEXT,
				form_name TEXT,
				name TEXT NOT NULL,
				email TEXT NOT NULL,
				category TEXT NOT NULL,
				message TEXT NOT NULL,
				ip_hash TEXT,
				user_agent TEXT,
				status TEXT NOT NULL DEFAULT 'new',
				created_at TEXT NOT NULL
			)`,
		)
		.run();

	const { results } = await db
		.prepare("PRAGMA table_info(contact_submissions)")
		.all<{ name: string }>();
	const cols = new Set((results ?? []).map((r) => r.name));
	if (!cols.has("form_id")) {
		await db.prepare("ALTER TABLE contact_submissions ADD COLUMN form_id TEXT").run();
	}
	if (!cols.has("form_name")) {
		await db.prepare("ALTER TABLE contact_submissions ADD COLUMN form_name TEXT").run();
	}
}

function sanitizeFieldId(raw: string, fallbackIndex: number): string {
	const cleaned = raw
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9_-]/g, "_")
		.replace(/^_+|_+$/g, "");
	return cleaned || `field_${fallbackIndex + 1}`;
}

function sanitizeFormId(raw: unknown): string {
	const cleaned = String(raw ?? "")
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9_-]/g, "_")
		.replace(/^_+|_+$/g, "");
	return cleaned || `form_${Date.now()}`;
}

export function sanitizeContactFormConfig(
	raw: unknown,
	fallbackId = "default",
): ContactFormConfig {
	const obj = (raw && typeof raw === "object" ? raw : {}) as Partial<ContactFormConfig>;
	const rawFields = Array.isArray(obj.fields) ? obj.fields : DEFAULT_CONTACT_FORM_CONFIG.fields;

	const usedIds = new Set<string>();
	const fields: ContactFieldConfig[] = [];

	rawFields.forEach((f, idx) => {
		if (!f || typeof f !== "object") return;
		const type: ContactFieldType = VALID_TYPES.has(f.type as ContactFieldType)
			? (f.type as ContactFieldType)
			: "text";
		let id = sanitizeFieldId(String(f.id ?? ""), idx);
		while (usedIds.has(id)) {
			id = `${id}_${idx + 1}`;
		}
		usedIds.add(id);

		const label = String(f.label ?? "").trim() || `項目 ${idx + 1}`;
		const placeholder = String(f.placeholder ?? "").trim() || undefined;
		const rawMax = Number(f.maxLength);
		const defaultMax = type === "textarea" ? 800 : 200;
		const maxLength =
			Number.isFinite(rawMax) && rawMax > 0 ? Math.min(5000, Math.floor(rawMax)) : defaultMax;

		let options: string[] | undefined;
		if (type === "select" || type === "radio") {
			const opts = Array.isArray(f.options)
				? f.options.map((o) => String(o).trim()).filter(Boolean)
				: [];
			options = opts.length > 0 ? opts : ["選択肢1"];
		}

		fields.push({
			id,
			label,
			type,
			required: Boolean(f.required),
			placeholder,
			maxLength,
			options,
			confirmEmail: type === "email" ? Boolean(f.confirmEmail) : undefined,
		});
	});

	if (fields.length === 0) {
		fields.push(...DEFAULT_CONTACT_FORM_CONFIG.fields);
	}

	const id = obj.id ? sanitizeFormId(obj.id) : sanitizeFormId(fallbackId);
	const status: ContactFormStatus = obj.status === "draft" ? "draft" : "published";
	const rawFromEmail = String(obj.fromEmail ?? "").trim();
	const fromEmail = rawFromEmail && EMAIL_RE.test(rawFromEmail) ? rawFromEmail : undefined;
	const fromName = String(obj.fromName ?? "").trim() || undefined;
	const notifyToList = String(obj.notifyToEmail ?? "")
		.split(/[,;\s]+/)
		.map((s) => s.trim())
		.filter((s) => EMAIL_RE.test(s));
	const notifyToEmail = notifyToList.length > 0 ? notifyToList.join(", ") : undefined;

	return {
		id,
		name:
			String(obj.name ?? "").trim() ||
			String(obj.pageTitle ?? "").trim() ||
			DEFAULT_CONTACT_FORM_CONFIG.name,
		status,
		formPath: normalizeFormPath(obj.formPath),
		pageTitle:
			String(obj.pageTitle ?? "").trim() || DEFAULT_CONTACT_FORM_CONFIG.pageTitle,
		leadText:
			String(obj.leadText ?? "").trim() || DEFAULT_CONTACT_FORM_CONFIG.leadText,
		privacyLabel:
			String(obj.privacyLabel ?? "").trim() || DEFAULT_CONTACT_FORM_CONFIG.privacyLabel,
		privacyUrl:
			String(obj.privacyUrl ?? "").trim() || DEFAULT_CONTACT_FORM_CONFIG.privacyUrl,
		requirePrivacyConsent:
			typeof obj.requirePrivacyConsent === "boolean"
				? obj.requirePrivacyConsent
				: DEFAULT_CONTACT_FORM_CONFIG.requirePrivacyConsent,
		submitButtonText:
			String(obj.submitButtonText ?? "").trim() ||
			DEFAULT_CONTACT_FORM_CONFIG.submitButtonText,
		confirmButtonText:
			String(obj.confirmButtonText ?? "").trim() ||
			DEFAULT_CONTACT_FORM_CONFIG.confirmButtonText,
		doneTitle:
			String(obj.doneTitle ?? "").trim() || DEFAULT_CONTACT_FORM_CONFIG.doneTitle,
		doneMessage:
			String(obj.doneMessage ?? "").trim() || DEFAULT_CONTACT_FORM_CONFIG.doneMessage,
		enableAutoReply:
			typeof obj.enableAutoReply === "boolean"
				? obj.enableAutoReply
				: DEFAULT_CONTACT_FORM_CONFIG.enableAutoReply,
		fromEmail,
		fromName,
		notifyToEmail,
		fields,
	};
}

export async function listContactForms(explicitDb?: D1Database): Promise<ContactFormConfig[]> {
	try {
		const db = await getDb(explicitDb);
		await ensureConfigTable(db);
		const { results } = await db
			.prepare(
				`SELECT id, config_json FROM contact_form_config
				 ORDER BY CASE WHEN id = 'default' THEN 0 ELSE 1 END, updated_at ASC`,
			)
			.all<{ id: string; config_json: string }>();

		if (!results || results.length === 0) {
			return [sanitizeContactFormConfig(DEFAULT_CONTACT_FORM_CONFIG, "default")];
		}

		return results.map((row) => {
			try {
				return sanitizeContactFormConfig(JSON.parse(row.config_json), row.id);
			} catch {
				return sanitizeContactFormConfig(DEFAULT_CONTACT_FORM_CONFIG, row.id);
			}
		});
	} catch (err) {
		console.warn("[contact] Falling back to default form list:", err);
		return [sanitizeContactFormConfig(DEFAULT_CONTACT_FORM_CONFIG, "default")];
	}
}

export async function getContactFormConfig(explicitDb?: D1Database): Promise<ContactFormConfig> {
	const forms = await listContactForms(explicitDb);
	return forms[0] ?? sanitizeContactFormConfig(DEFAULT_CONTACT_FORM_CONFIG, "default");
}

export async function getContactFormByPath(
	requestPath: string,
	explicitDb?: D1Database,
): Promise<ContactFormConfig | null> {
	const normalized = requestPath.replace(/\/+$/, "") || "/";
	const forms = await listContactForms(explicitDb);
	return forms.find((f) => f.status === "published" && f.formPath === normalized) ?? null;
}

export async function saveContactFormConfig(
	config: unknown,
	explicitDb?: D1Database,
): Promise<ContactFormConfig> {
	const rawObj = (config && typeof config === "object" ? config : {}) as Partial<ContactFormConfig>;
	const pathCheck = validateFormPath(rawObj.formPath);
	if (!pathCheck.ok) {
		throw new Error(pathCheck.error);
	}
	const sanitized = sanitizeContactFormConfig(config);
	const db = await getDb(explicitDb);
	await ensureConfigTable(db);

	const existing = await listContactForms(db);
	const conflict = existing.find(
		(f) => f.id !== sanitized.id && f.formPath === sanitized.formPath,
	);
	if (conflict) {
		throw new Error(
			`公開URL「${sanitized.formPath}」は別のフォーム（${conflict.name}）ですでに使用されています。別のパスを指定してください。`,
		);
	}

	const now = new Date().toISOString();
	await db
		.prepare(
			`INSERT INTO contact_form_config (id, config_json, updated_at)
			 VALUES (?, ?, ?)
			 ON CONFLICT(id) DO UPDATE SET config_json = excluded.config_json, updated_at = excluded.updated_at`,
		)
		.bind(sanitized.id, JSON.stringify(sanitized), now)
		.run();

	// Ensure default exists if saving a brand-new form when table was previously empty
	if (
		sanitized.id !== "default" &&
		!existing.some((f) => f.id === "default")
	) {
		const hasDefaultRow = await db
			.prepare("SELECT id FROM contact_form_config WHERE id = 'default'")
			.first<{ id: string }>();
		if (!hasDefaultRow && DEFAULT_CONTACT_FORM_CONFIG.formPath !== sanitized.formPath) {
			await db
				.prepare(
					`INSERT INTO contact_form_config (id, config_json, updated_at)
					 VALUES ('default', ?, ?)`,
				)
				.bind(JSON.stringify(DEFAULT_CONTACT_FORM_CONFIG), now)
				.run();
		}
	}

	return sanitized;
}

export async function deleteContactFormConfig(
	id: string,
	explicitDb?: D1Database,
): Promise<void> {
	const db = await getDb(explicitDb);
	await ensureConfigTable(db);
	const forms = await listContactForms(db);
	if (forms.length <= 1) {
		throw new Error("最後の1つのフォームは削除できません。");
	}
	await db.prepare("DELETE FROM contact_form_config WHERE id = ?").bind(id).run();
}

export function sanitizeDynamicContactInput(
	formData: FormData,
	config: ContactFormConfig,
): DynamicContactSubmission {
	const values: Record<string, string> = {};
	const confirmValues: Record<string, string> = {};
	const addressParts: Record<string, ContactAddressParts> = {};
	const nameParts: Record<string, ContactSplitNameParts> = {};
	for (const field of config.fields) {
		if (field.type === "address") {
			const zip = String(formData.get(`${field.id}_zip`) ?? "").trim();
			const prefCity = String(formData.get(`${field.id}_pref_city`) ?? "").trim();
			const street = String(formData.get(`${field.id}_street`) ?? "").trim();
			addressParts[field.id] = { zip, prefCity, street };
			const combined = [zip ? `〒${zip}` : "", prefCity, street].filter(Boolean).join(" ");
			values[field.id] = combined;
		} else if (field.type === "name_split" || field.type === "kana_split") {
			const last = String(formData.get(`${field.id}_last`) ?? "").trim();
			const first = String(formData.get(`${field.id}_first`) ?? "").trim();
			nameParts[field.id] = { last, first };
			values[field.id] = [last, first].filter(Boolean).join(" ");
		} else {
			values[field.id] = String(formData.get(field.id) ?? "").trim();
			if (field.type === "email" && field.confirmEmail) {
				confirmValues[field.id] = String(formData.get(`${field.id}_confirm`) ?? "").trim();
			}
		}
	}
	return {
		values,
		confirmValues,
		addressParts,
		nameParts,
		privacyAgreed: formData.get("privacyAgreed") === "1",
		website: String(formData.get("website") ?? "").trim(),
	};
}

export function validateDynamicContactInput(
	submission: DynamicContactSubmission,
	config: ContactFormConfig,
): ContactErrors {
	const errors: ContactErrors = {};

	if (submission.website) {
		errors.form = "送信に失敗しました。時間をおいて再度お試しください。";
		return errors;
	}

	for (const field of config.fields) {
		if (field.type === "name_split" || field.type === "kana_split") {
			const parts = submission.nameParts[field.id] ?? { last: "", first: "" };
			const lastLabel = field.type === "kana_split" ? "セイ" : "姓";
			const firstLabel = field.type === "kana_split" ? "メイ" : "名";
			const maxLen = Math.min(64, field.maxLength ?? 32);
			if (field.required && !parts.last) {
				errors[`${field.id}_last`] = `${lastLabel}を入力してください。`;
			} else if (parts.last.length > maxLen) {
				errors[`${field.id}_last`] = `${lastLabel}は${maxLen}文字以内で入力してください。`;
			}
			if (field.required && !parts.first) {
				errors[`${field.id}_first`] = `${firstLabel}を入力してください。`;
			} else if (parts.first.length > maxLen) {
				errors[`${field.id}_first`] = `${firstLabel}は${maxLen}文字以内で入力してください。`;
			}
			continue;
		}

		if (field.type === "address") {
			const parts = submission.addressParts[field.id] ?? {
				zip: "",
				prefCity: "",
				street: "",
			};
			if (field.required && !parts.zip) {
				errors[`${field.id}_zip`] = "郵便番号を入力してください。";
			} else if (parts.zip && !ZIP_RE.test(parts.zip)) {
				errors[`${field.id}_zip`] = "郵便番号は7桁の数字（例：100-0001）で入力してください。";
			}
			if (field.required && !parts.prefCity) {
				errors[`${field.id}_pref_city`] = "都道府県・市区町村を入力してください。";
			} else if (parts.prefCity.length > 120) {
				errors[`${field.id}_pref_city`] = "都道府県・市区町村は120文字以内で入力してください。";
			}
			if (field.required && !parts.street) {
				errors[`${field.id}_street`] = "番地・マンション名などを入力してください。";
			} else if (parts.street.length > 160) {
				errors[`${field.id}_street`] = "番地・マンション名などは160文字以内で入力してください。";
			}
			continue;
		}

		const val = submission.values[field.id] ?? "";
		const maxLen = field.maxLength ?? (field.type === "textarea" ? 800 : 200);
		const isChoice = field.type === "select" || field.type === "radio";

		if (field.required && !val) {
			errors[field.id] = `${field.label}を入力${isChoice ? "または選択" : ""}してください。`;
			continue;
		}
		if (val) {
			if (val.length > maxLen) {
				errors[field.id] = `${field.label}は${maxLen}文字以内で入力してください。`;
				continue;
			}
			if (field.type === "email" && !EMAIL_RE.test(val)) {
				errors[field.id] = `有効な${field.label}を入力してください。`;
				continue;
			} else if (field.type === "url" && !URL_RE.test(val)) {
				errors[field.id] = `有効なURL（http:// または https://）を入力してください。`;
				continue;
			} else if (isChoice && field.options && !field.options.includes(val)) {
				errors[field.id] = `有効な${field.label}を選択してください。`;
				continue;
			}
		}

		if (field.type === "email" && field.confirmEmail) {
			const confirmKey = `${field.id}_confirm`;
			const confirmVal = submission.confirmValues[field.id] ?? "";
			if ((field.required || val) && !confirmVal) {
				errors[confirmKey] = `確認用の${field.label}を入力してください。`;
			} else if (val !== confirmVal) {
				errors[confirmKey] = `${field.label}と確認用メールアドレスが一致しません。`;
			}
		}
	}

	if (config.requirePrivacyConsent && !submission.privacyAgreed) {
		errors.privacyAgreed = "プライバシーポリシーへの同意が必要です。";
	}

	return errors;
}

async function hashIp(ip: string): Promise<string> {
	const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
	return [...new Uint8Array(buf)]
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("")
		.slice(0, 32);
}

function resolveSmtpConfig(env: WorkerEnv): SmtpConfig | null {
	if (!env.EMAIL_SMTP_HOST || !env.EMAIL_SMTP_USER || !env.EMAIL_SMTP_PASS) {
		return null;
	}
	const port = Number(env.EMAIL_SMTP_PORT || "587");
	if (!Number.isInteger(port) || port < 1 || port > 65535 || port === 25) {
		return null;
	}
	const secure: "starttls" | "tls" =
		env.EMAIL_SMTP_SECURE === "tls" || (env.EMAIL_SMTP_SECURE !== "starttls" && port === 465)
			? "tls"
			: "starttls";

	let fromEmail = env.EMAIL_SMTP_FROM_EMAIL || env.EMAIL_SMTP_USER;
	let fromName = env.EMAIL_SMTP_FROM_NAME;

	if (!env.EMAIL_SMTP_FROM_EMAIL && env.EMAIL_SMTP_FROM) {
		const m = env.EMAIL_SMTP_FROM.match(/^\s*(?:"([^"]*)"|([^<]*?))\s*<([^>]+)>\s*$/);
		if (m) {
			fromName = fromName || (m[1] ?? m[2] ?? "").trim() || undefined;
			fromEmail = m[3].trim();
		} else {
			fromEmail = env.EMAIL_SMTP_FROM.trim();
		}
	}

	return {
		host: env.EMAIL_SMTP_HOST,
		port,
		secure,
		user: env.EMAIL_SMTP_USER,
		pass: env.EMAIL_SMTP_PASS,
		fromEmail,
		fromName,
	};
}

export async function saveAndNotifyDynamicContact(
	submission: DynamicContactSubmission,
	config: ContactFormConfig,
	meta: { ip?: string | null; userAgent?: string | null; siteTitle: string; siteUrl?: string },
): Promise<{ id: string }> {
	const { env } = (await import("cloudflare:workers")) as { env: WorkerEnv };
	const id = crypto.randomUUID();
	const createdAt = new Date().toISOString();
	const ipHash = meta.ip ? await hashIp(meta.ip) : null;
	const userAgent = meta.userAgent ? meta.userAgent.slice(0, 255) : null;

	const db = await getDb(env.DB);
	await ensureSubmissionsTable(db);

	const nameField =
		config.fields.find((f) => f.id === "name") ??
		config.fields.find((f) => f.type === "name_split" || f.type === "text");
	const emailField =
		config.fields.find((f) => f.type === "email") ??
		config.fields.find((f) => f.id === "email");
	const categoryField =
		config.fields.find((f) => f.id === "category") ??
		config.fields.find((f) => f.type === "select");

	const nameVal = (nameField ? submission.values[nameField.id] : "") || "-";
	const emailVal = (emailField ? submission.values[emailField.id] : "") || "";
	const categoryVal = (categoryField ? submission.values[categoryField.id] : "") || config.name;

	const fieldLines = config.fields.map(
		(f) => `${f.label}: ${submission.values[f.id] || "（未入力）"}`,
	);
	const fullMessage = fieldLines.join("\n");

	const stored = await db
		.prepare(
			`INSERT INTO contact_submissions (id, form_id, form_name, name, email, category, message, ip_hash, user_agent, status, created_at)
			 SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'new', ?10 WHERE NOT EXISTS (SELECT 1 FROM contact_submissions WHERE form_id=?2 AND created_at>=?11 AND ip_hash IS ?8 AND message=?7 AND email=?5) RETURNING id`,
		)
		.bind(
			id,
			config.id,
			config.name,
			nameVal,
			emailVal,
			categoryVal,
			fullMessage,
			ipHash,
			userAgent,
			createdAt,
            new Date(Date.now() - 60_000).toISOString(),
		)
		.first<{ id: string }>();
    if (!stored) return { id: "" };

	const notifications: Promise<unknown>[] = [];
	const baseSmtp = resolveSmtpConfig(env);
	const smtp: SmtpConfig | null = baseSmtp
		? {
				...baseSmtp,
				fromEmail:
					config.fromEmail && EMAIL_RE.test(config.fromEmail)
						? config.fromEmail
						: baseSmtp.fromEmail,
				fromName: config.fromName?.trim() || baseSmtp.fromName,
			}
		: null;

	const configuredTo = (config.notifyToEmail ?? "")
		.split(/[,;\s]+/)
		.map((s) => s.trim())
		.filter((s) => EMAIL_RE.test(s));
	const fallbackTo = env.CONTACT_TO_EMAIL || smtp?.fromEmail;
	const toList = configuredTo.length > 0 ? configuredTo : fallbackTo ? [fallbackTo] : [];

	if (smtp && toList.length > 0) {
		const subject = `[${meta.siteTitle}] ${config.name}: ${categoryVal}`;
		const text = [
			`サイトにお問い合わせがありました。`,
			``,
			`フォーム: ${config.name} (${config.formPath})`,
			`ID: ${id}`,
			`日時: ${createdAt}`,
			...fieldLines,
		].join("\n");

		for (const toEmail of toList) {
			notifications.push(
				sendSmtpEmail(smtp, {
					to: toEmail,
					replyTo: emailVal || undefined,
					subject,
					text,
				}).then(() => console.log(`[contact] SMTP notification sent`)),
			);
		}

		if (config.enableAutoReply && emailVal && EMAIL_RE.test(emailVal)) {
			const autoReplySubject = `[${meta.siteTitle}] ${config.pageTitle}を受け付けました`;
			const autoReplyText = [
				`${nameVal !== "-" ? `${nameVal} 様` : "お問い合わせありがとうございます"}`,
				``,
				`この度は「${meta.siteTitle}」へ送信いただき、誠にありがとうございます。`,
				`以下の内容で受け付けました。`,
				``,
				`----------------------------------------`,
				`受付ID: ${id}`,
				`受付日時: ${createdAt}`,
				...fieldLines,
				`----------------------------------------`,
				``,
				`内容を確認のうえ、必要に応じて折り返しご連絡いたします。`,
				`※このメールにお心当たりがない場合は、お手数ですが破棄してください。`,
				``,
				`--`,
				`${meta.siteTitle}`,
				...(meta.siteUrl ? [meta.siteUrl] : []),
			].join("\n");

			notifications.push(
				sendSmtpEmail(smtp, {
					to: emailVal,
					replyTo: toList[0],
					subject: autoReplySubject,
					text: autoReplyText,
				}).then(() => console.log(`[contact] SMTP auto-reply sent`)),
			);
		}
	}

	if (env.CONTACT_WEBHOOK_URL) {
		const summary = [
			`📩 **${config.name}** (${meta.siteTitle})`,
			...config.fields.map(
				(f) => `• **${f.label}**: ${submission.values[f.id] || "（未入力）"}`,
			),
		].join("\n");

		notifications.push(
			fetch(env.CONTACT_WEBHOOK_URL, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ text: summary, content: summary }),
			}),
		);
	}

	if (notifications.length > 0) {
		const results = await Promise.allSettled(notifications);
		for (const res of results) {
			if (res.status === "rejected") {
				console.error("[contact] Notification failed:", res.reason);
			}
		}
	}

	return { id };
}

export async function listContactSubmissions(
	options?: { formId?: string; limit?: number } | number,
	explicitDb?: D1Database,
): Promise<ContactSubmissionRecord[]> {
	const db = await getDb(explicitDb);
	await ensureSubmissionsTable(db);
	const opts = typeof options === "number" ? { limit: options } : (options ?? {});
	const safeLimit = Math.min(200, Math.max(1, Math.floor(opts.limit ?? 100)));

	if (opts.formId) {
		const { results } = await db
			.prepare(
				`SELECT id, form_id, form_name, name, email, category, message, status, created_at
				 FROM contact_submissions
				 WHERE form_id = ?
				 ORDER BY created_at DESC
				 LIMIT ?`,
			)
			.bind(opts.formId, safeLimit)
			.all<ContactSubmissionRecord>();
		return results ?? [];
	}

	const { results } = await db
		.prepare(
			`SELECT id, form_id, form_name, name, email, category, message, status, created_at
			 FROM contact_submissions
			 ORDER BY created_at DESC
			 LIMIT ?`,
		)
		.bind(safeLimit)
		.all<ContactSubmissionRecord>();
	return results ?? [];
}

export async function updateContactSubmissionStatus(
	id: string,
	status: "new" | "replied" | "archived",
	explicitDb?: D1Database,
): Promise<void> {
	const db = await getDb(explicitDb);
	await ensureSubmissionsTable(db);
	await db
		.prepare("UPDATE contact_submissions SET status = ? WHERE id = ?")
		.bind(status, id)
		.run();
}

export async function bulkUpdateContactSubmissionStatus(
	ids: string[],
	status: "new" | "replied" | "archived",
	explicitDb?: D1Database,
): Promise<void> {
	const cleanIds = ids.map((id) => String(id).trim()).filter(Boolean);
	if (cleanIds.length === 0) return;
	const db = await getDb(explicitDb);
	await ensureSubmissionsTable(db);
	const placeholders = cleanIds.map(() => "?").join(", ");
	await db
		.prepare(`UPDATE contact_submissions SET status = ? WHERE id IN (${placeholders})`)
		.bind(status, ...cleanIds)
		.run();
}

export async function deleteContactSubmissions(
	ids: string[],
	explicitDb?: D1Database,
): Promise<void> {
	const cleanIds = ids.map((id) => String(id).trim()).filter(Boolean);
	if (cleanIds.length === 0) return;
	const db = await getDb(explicitDb);
	await ensureSubmissionsTable(db);
	const placeholders = cleanIds.map(() => "?").join(", ");
	await db
		.prepare(`DELETE FROM contact_submissions WHERE id IN (${placeholders})`)
		.bind(...cleanIds)
		.run();
}
