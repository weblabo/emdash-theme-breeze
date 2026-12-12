import { fetchPublicUrl, isBlockedPrivateHost } from "../../utils/public-fetch";
import { isSameSiteHost } from "../../utils/site-url";
import { checkAccessibility } from "./accessibility";
type D1DatabaseLike = {
	prepare(query: string): {
		bind(...values: unknown[]): {
			all<T = unknown>(): Promise<{ results?: T[] }>;
			first<T = unknown>(): Promise<T | null>;
			run(): Promise<unknown>;
		};
		all<T = unknown>(): Promise<{ results?: T[] }>;
		first<T = unknown>(): Promise<T | null>;
		run(): Promise<unknown>;
	};
};

type R2ObjectLike = {
	key: string;
	size: number;
	uploaded?: Date;
};

type R2BucketLike = {
	list(options?: { cursor?: string; limit?: number }): Promise<{
		objects: R2ObjectLike[];
		truncated: boolean;
		cursor?: string;
	}>;
	delete(keys: string | string[]): Promise<void>;
};

export interface OrphanEntryItem {
	collection: "pages" | "posts";
	id: string;
	slug: string;
	title: string;
	publicUrl: string;
	editUrl: string;
	updatedAt: string | null;
}

export interface UnusedMediaItem {
	id: string;
	filename: string;
	mimeType: string;
	size: number;
	storageKey: string;
	createdAt: string;
	previewUrl: string;
	adminUrl: string;
}

export interface OrphanR2Object {
	key: string;
	size: number;
	uploadedAt: string;
}

export interface LinkWhitelistEntry {
	id: string;
	pattern: string;
	note: string;
	createdAt: string;
}

export interface LinkOccurrence {
	sourceType: "post" | "page" | "menu";
	sourceId: string;
	sourceSlug: string;
	sourceTitle: string;
	editUrl: string;
	publicUrl: string;
	linkText: string;
	href: string;
}

export interface InternalLinkIssue extends LinkOccurrence {
	status: "broken_internal" | "broken_anchor" | "redirect" | "malformed";
	detail: string;
	normalizedPath: string;
}

export interface ExternalLinkGroup {
	url: string;
	host: string;
	whitelisted: boolean;
	matchedPattern: string | null;
	occurrences: LinkOccurrence[];
}

export interface ScanResult {
	scannedAt: string;
	stats: {
		postsCount: number;
		pagesCount: number;
		menuItemsCount: number;
		internalLinksTotal: number;
		internalBrokenCount: number;
		internalRedirectCount: number;
		internalMalformedCount: number;
		externalUniqueCount: number;
		externalWhitelistedCount: number;
		orphanPagesCount?: number;
		orphanPostsCount?: number;
		mediaTotalCount?: number;
		unusedMediaCount?: number;
		r2ObjectsCount?: number;
		orphanR2Count?: number;
	};
	internalIssues: InternalLinkIssue[];
	externalLinks: ExternalLinkGroup[];
	whitelist: LinkWhitelistEntry[];
	orphanEntries?: OrphanEntryItem[];
	unusedMedia?: UnusedMediaItem[];
	orphanR2Objects?: OrphanR2Object[];
	r2Checked?: boolean;
}

export interface ExternalCheckResult {
	url: string;
	status: "ok" | "broken" | "blocked" | "whitelisted" | "skipped";
	httpStatus: number | null;
	finalUrl: string | null;
	detail: string;
}

let cachedOwnHost = "";

function isOwnHost(hostname: string): boolean {
	return Boolean(cachedOwnHost && isSameSiteHost(hostname, cachedOwnHost));
}
const STATIC_INTERNAL_PATHS = new Set(["/", "/posts", "/search", "/rss.xml"]);

let schemaEnsured = false;

async function getDb(): Promise<D1DatabaseLike> {
	const mod = (await import("cloudflare:workers")) as {
		env?: { DB?: D1DatabaseLike; MEDIA?: R2BucketLike };
	};
	if ((mod.env as { SITE_URL?: string } | undefined)?.SITE_URL) {
		try {
			cachedOwnHost = new URL((mod.env as { SITE_URL: string }).SITE_URL).hostname;
		} catch {
			// Ignore malformed SITE_URL
		}
	}
	if (!mod.env?.DB) {
		throw new Error("D1 バインディング (DB) が利用できません。");
	}
	return mod.env.DB;
}

async function getMediaBucket(): Promise<R2BucketLike | null> {
	try {
		const mod = (await import("cloudflare:workers")) as {
			env?: { MEDIA?: R2BucketLike };
		};
		return mod.env?.MEDIA ?? null;
	} catch {
		return null;
	}
}

async function ensureWhitelistTable(db: D1DatabaseLike): Promise<void> {
	if (schemaEnsured) return;
	await db
		.prepare(
			`CREATE TABLE IF NOT EXISTS _breeze_link_whitelist (
				id TEXT PRIMARY KEY,
				pattern TEXT NOT NULL UNIQUE,
				note TEXT NOT NULL DEFAULT '',
				created_at TEXT NOT NULL DEFAULT (datetime('now'))
			)`,
		)
		.run();
	await db
		.prepare(
			`CREATE TABLE IF NOT EXISTS _breeze_link_scan_cache (
				id TEXT PRIMARY KEY,
				result_json TEXT NOT NULL,
				scanned_at TEXT NOT NULL
			)`,
		)
		.run();
	schemaEnsured = true;
}

export async function getLatestSavedScan(): Promise<{
	scan: ScanResult | null;
	whitelist: LinkWhitelistEntry[];
}> {
	const db = await getDb();
	await ensureWhitelistTable(db);
	const [row, whitelist] = await Promise.all([
		db
			.prepare("SELECT result_json FROM _breeze_link_scan_cache WHERE id = 'latest' LIMIT 1")
			.first<{ result_json: string }>(),
		listWhitelist(),
	]);
	if (!row?.result_json) {
		return { scan: null, whitelist };
	}
	try {
		const parsed = JSON.parse(row.result_json) as ScanResult;
		const updatedExternal = parsed.externalLinks.map((item) => {
			const matchedPattern = matchWhitelist(item.url, whitelist);
			return {
				...item,
				whitelisted: matchedPattern !== null,
				matchedPattern,
			};
		});
		return {
			scan: {
				...parsed,
				externalLinks: updatedExternal,
				whitelist,
				stats: {
					...parsed.stats,
					externalWhitelistedCount: updatedExternal.filter((l) => l.whitelisted).length,
				},
			},
			whitelist,
		};
	} catch {
		return { scan: null, whitelist };
	}
}

export async function listWhitelist(): Promise<LinkWhitelistEntry[]> {
	const db = await getDb();
	await ensureWhitelistTable(db);
	const res = await db
		.prepare(
			"SELECT id, pattern, note, created_at FROM _breeze_link_whitelist ORDER BY created_at DESC, pattern ASC",
		)
		.all<{ id: string; pattern: string; note: string; created_at: string }>();
	return (res.results ?? []).map((r) => ({
		id: r.id,
		pattern: r.pattern,
		note: r.note ?? "",
		createdAt: r.created_at,
	}));
}

export async function addWhitelistPattern(rawPattern: string, note = ""): Promise<LinkWhitelistEntry[]> {
	const pattern = normalizeWhitelistPattern(rawPattern);
	if (!pattern) {
		throw new Error("ホワイトリストに登録するドメインまたは URL プレフィックスを入力してください。");
	}
	const db = await getDb();
	await ensureWhitelistTable(db);
	const id = crypto.randomUUID();
	await db
		.prepare(
			`INSERT INTO _breeze_link_whitelist (id, pattern, note)
			 VALUES (?1, ?2, ?3)
			 ON CONFLICT(pattern) DO UPDATE SET note = CASE WHEN excluded.note != '' THEN excluded.note ELSE _breeze_link_whitelist.note END`,
		)
		.bind(id, pattern, note.trim().slice(0, 200))
		.run();
	return listWhitelist();
}

export async function removeWhitelistPattern(id: string): Promise<LinkWhitelistEntry[]> {
	const cleanId = id.trim();
	if (!cleanId) {
		throw new Error("削除する ID が指定されていません。");
	}
	const db = await getDb();
	await ensureWhitelistTable(db);
	await db.prepare("DELETE FROM _breeze_link_whitelist WHERE id = ?1").bind(cleanId).run();
	return listWhitelist();
}

function normalizeWhitelistPattern(raw: string): string {
	const trimmed = raw.trim().toLowerCase();
	if (!trimmed) return "";
	if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
		return trimmed;
	}
	// Strip accidental path/trailing slash when entering bare domain
	return trimmed.replace(/^\/+|\/+$/g, "");
}

export function matchWhitelist(urlStr: string, whitelist: LinkWhitelistEntry[]): string | null {
	let parsed: URL;
	try {
		parsed = new URL(urlStr);
	} catch {
		return null;
	}
	const full = parsed.href.toLowerCase();
	const host = parsed.hostname.toLowerCase();

	for (const entry of whitelist) {
		const p = entry.pattern.toLowerCase();
		if (!p) continue;
		if (p.startsWith("http://") || p.startsWith("https://")) {
			if (full.startsWith(p)) return entry.pattern;
		} else {
			if (host === p || host.endsWith(`.${p}`)) return entry.pattern;
		}
	}
	return null;
}

interface ExtractedLink {
	href: string;
	text: string;
}

function extractTextFromNode(node: unknown): string {
	if (!node || typeof node !== "object") return "";
	const obj = node as Record<string, unknown>;
	if (typeof obj.text === "string") return obj.text;
	if (Array.isArray(obj.children)) {
		return obj.children.map(extractTextFromNode).join("");
	}
	return "";
}

function countHeadingsInPortableText(rawContent: string | null): number {
	if (!rawContent) return 0;
	try {
		const parsed = JSON.parse(rawContent) as unknown;
		if (!Array.isArray(parsed)) return 0;
		let count = 0;
		for (const block of parsed) {
			if (!block || typeof block !== "object") continue;
			const b = block as Record<string, unknown>;
			if (b._type === "block" && typeof b.style === "string" && /^h[1-6]$/.test(b.style)) {
				count += 1;
			}
		}
		return count;
	} catch {
		return 0;
	}
}

function extractLinksFromPortableText(rawContent: string | null): ExtractedLink[] {
	if (!rawContent) return [];
	let parsed: unknown;
	try {
		parsed = JSON.parse(rawContent);
	} catch {
		return [];
	}
	const results: ExtractedLink[] = [];

	const walk = (node: unknown) => {
		if (!node) return;
		if (Array.isArray(node)) {
			for (const item of node) walk(item);
			return;
		}
		if (typeof node !== "object") return;
		const obj = node as Record<string, unknown>;

		// Portable Text block markDefs
		if (Array.isArray(obj.markDefs)) {
			const markTextMap = new Map<string, string>();
			if (Array.isArray(obj.children)) {
				for (const child of obj.children) {
					if (!child || typeof child !== "object") continue;
					const c = child as Record<string, unknown>;
					if (Array.isArray(c.marks) && typeof c.text === "string") {
						for (const m of c.marks) {
							if (typeof m === "string") {
								markTextMap.set(m, (markTextMap.get(m) ?? "") + c.text);
							}
						}
					}
				}
			}
			for (const def of obj.markDefs) {
				if (!def || typeof def !== "object") continue;
				const d = def as Record<string, unknown>;
				if (d._type === "link" && typeof d.href === "string") {
					const key = typeof d._key === "string" ? d._key : "";
					results.push({
						href: d.href,
						text: (markTextMap.get(key) ?? "").trim() || d.href,
					});
				}
			}
		}

		// Custom block attributes (e.g. button / linkCard)
		if (obj._type && obj._type !== "image" && obj._type !== "file") {
			for (const field of ["href", "url"]) {
				if (typeof obj[field] === "string" && obj[field]) {
					const label =
						(typeof obj.label === "string" && obj.label) ||
						(typeof obj.title === "string" && obj.title) ||
						extractTextFromNode(obj) ||
						(obj[field] as string);
					results.push({ href: obj[field] as string, text: label.trim() });
				}
			}
		}

		for (const val of Object.values(obj)) {
			if (val && typeof val === "object") {
				walk(val);
			}
		}
	};

	walk(parsed);
	return results;
}

const PAGINATION_PATH = /^\/(?:posts|(?:category|tag)\/[^/]+)\/page\/[1-9]\d{0,8}\/?$/;

function normalizeInternalPath(pathname: string): string {
	let p = pathname.trim();
	if (!p.startsWith("/")) p = `/${p}`;
	if (p.length > 1 && p.endsWith("/")) {
		p = p.slice(0, -1);
	}
	return p;
}

const ULID_PATTERN = /\b01[0-9A-HJKMNP-TV-Z]{24}\b/g;
const MEDIA_FILE_URL_PATTERN = /\/_emdash\/api\/media\/file\/([^\s"'?#<>]+)/g;

function collectMediaTokensFromString(str: string, tokens: Set<string>): void {
	if (!str) return;
	const trimmed = str.trim();
	if (!trimmed) return;
	if (/^01[0-9A-HJKMNP-TV-Z]{24}$/.test(trimmed)) {
		tokens.add(trimmed);
	}
	for (const m of trimmed.matchAll(ULID_PATTERN)) {
		tokens.add(m[0]);
	}
	for (const m of trimmed.matchAll(MEDIA_FILE_URL_PATTERN)) {
		const rawKey = m[1];
		if (rawKey) {
			try {
				tokens.add(decodeURIComponent(rawKey));
			} catch {
				tokens.add(rawKey);
			}
		}
	}
}

function collectMediaTokensFromUnknown(value: unknown, tokens: Set<string>): void {
	if (value == null) return;
	if (typeof value === "string") {
		collectMediaTokensFromString(value, tokens);
		if (
			(value.startsWith("{") && value.endsWith("}")) ||
			(value.startsWith("[") && value.endsWith("]"))
		) {
			try {
				const parsed = JSON.parse(value);
				collectMediaTokensFromUnknown(parsed, tokens);
			} catch {
				// Not JSON, string scan above is sufficient
			}
		}
		return;
	}
	if (Array.isArray(value)) {
		for (const item of value) {
			collectMediaTokensFromUnknown(item, tokens);
		}
		return;
	}
	if (typeof value === "object") {
		const obj = value as Record<string, unknown>;
		for (const key of ["id", "mediaId", "media_id", "assetId", "storageKey", "storage_key"]) {
			const val = obj[key];
			if (typeof val === "string" && val.trim()) {
				tokens.add(val.trim());
			}
		}
		for (const val of Object.values(obj)) {
			if (val !== null && (typeof val === "object" || typeof val === "string")) {
				collectMediaTokensFromUnknown(val, tokens);
			}
		}
	}
}

function extractInternalHrefsFromText(text: string): string[] {
	if (!text) return [];
	const hrefs: string[] = [];
	const attrRe = /(?:href|to|url)\s*[:=]\s*["']([^"']+)["']/gi;
	for (const m of text.matchAll(attrRe)) {
		if (m[1]) hrefs.push(m[1]);
	}
	const mdLinkRe = /\[[^\]]*\]\(([^)\s]+)\)/g;
	for (const m of text.matchAll(mdLinkRe)) {
		if (m[1]) hrefs.push(m[1]);
	}
	return hrefs;
}

const SCAN_CHUNK_SIZE = 50;

export async function runSiteLinkScan(strictMediaCheck = false): Promise<ScanResult> {
	const db = await getDb();
	await ensureWhitelistTable(db);

	const [termsRes, redirectsRes, menuRes, whitelist] = await Promise.all([
		db
			.prepare("SELECT name, slug FROM taxonomies")
			.all<{ name: string; slug: string }>(),
		db
			.prepare("SELECT source, destination, is_pattern FROM _emdash_redirects WHERE enabled = 1")
			.all<{ source: string; destination: string; is_pattern: number }>(),
		db
			.prepare(
				"SELECT id, label, type, reference_collection, reference_id, custom_url FROM _emdash_menu_items",
			)
			.all<{
				id: string;
				label: string;
				type: string;
				reference_collection: string | null;
				reference_id: string | null;
				custom_url: string | null;
			}>(),
		listWhitelist(),
	]);

	// Add published contact form routes from contact_form_config
	const contactPaths = new Set<string>();
	try {
		const cfRes = await db
			.prepare("SELECT config_json FROM contact_form_config")
			.all<{ config_json: string | null }>();
		for (const row of cfRes.results ?? []) {
			if (!row.config_json) continue;
			const parsed = JSON.parse(row.config_json) as {
				status?: string;
				formPath?: string;
			};
			if (parsed.status === "published" && parsed.formPath) {
				contactPaths.add(normalizeInternalPath(parsed.formPath));
			}
		}
	} catch {
		// Ignore if contact_form_config does not exist
	}

	const validPaths = new Set<string>(STATIC_INTERNAL_PATHS);
	for (const p of contactPaths) validPaths.add(p);

	const headingCountByPath = new Map<string, number>();
	const inboundLinkedPaths = new Set<string>();
	const referencedMediaTokens = new Set<string>();
	const publishedPostMeta = new Map<
		string,
		{ id: string; slug: string; title: string; updatedAt: string | null }
	>();
	const publishedPageMeta = new Map<
		string,
		{ id: string; slug: string; title: string; updatedAt: string | null }
	>();

	const recordInboundPath = (occ: LinkOccurrence, targetNorm: string) => {
		if (occ.sourceType === "post" && targetNorm === occ.publicUrl) return;
		if (occ.sourceType === "page") {
			const selfP1 = normalizeInternalPath(`/pages/${occ.sourceSlug}`);
			const selfP2 = normalizeInternalPath(`/${occ.sourceSlug}`);
			if (targetNorm === selfP1 || targetNorm === selfP2) return;
		}
		inboundLinkedPaths.add(targetNorm);
	};

	// Pass 1 (chunked): collect valid paths and heading counts without keeping all content in memory
	let postsCount = 0;
	for (let offset = 0; ; offset += SCAN_CHUNK_SIZE) {
		const chunk = await db
			.prepare(
				"SELECT slug, content FROM ec_posts WHERE status = 'published' AND deleted_at IS NULL ORDER BY published_at DESC LIMIT ?1 OFFSET ?2",
			)
			.bind(SCAN_CHUNK_SIZE, offset)
			.all<{ slug: string; content: string | null }>();
		const rows = chunk.results ?? [];
		if (rows.length === 0) break;
		postsCount += rows.length;
		for (const post of rows) {
			const p = normalizeInternalPath(`/posts/${post.slug}`);
			validPaths.add(p);
			headingCountByPath.set(p, countHeadingsInPortableText(post.content));
		}
		if (rows.length < SCAN_CHUNK_SIZE) break;
	}

	let pagesCount = 0;
	for (let offset = 0; ; offset += SCAN_CHUNK_SIZE) {
		const chunk = await db
			.prepare(
				"SELECT slug, content FROM ec_pages WHERE status = 'published' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT ?1 OFFSET ?2",
			)
			.bind(SCAN_CHUNK_SIZE, offset)
			.all<{ slug: string; content: string | null }>();
		const rows = chunk.results ?? [];
		if (rows.length === 0) break;
		pagesCount += rows.length;
		for (const page of rows) {
			const p1 = normalizeInternalPath(`/pages/${page.slug}`);
			const p2 = normalizeInternalPath(`/${page.slug}`);
			validPaths.add(p1);
			validPaths.add(p2);
			const hCount = countHeadingsInPortableText(page.content);
			headingCountByPath.set(p1, hCount);
			headingCountByPath.set(p2, hCount);
		}
		if (rows.length < SCAN_CHUNK_SIZE) break;
	}

	for (const t of termsRes.results ?? []) {
		if (t.name === "category") {
			validPaths.add(normalizeInternalPath(`/category/${t.slug}`));
		} else if (t.name === "tag") {
			validPaths.add(normalizeInternalPath(`/tag/${t.slug}`));
		}
	}

	const redirectMap = new Map<string, string>();
	for (const r of redirectsRes.results ?? []) {
		if (r.is_pattern === 0 && r.source) {
			redirectMap.set(normalizeInternalPath(r.source), r.destination);
		}
	}

	const internalIssues: InternalLinkIssue[] = [];
	const externalMap = new Map<string, ExternalLinkGroup>();
	let internalLinksTotal = 0;

	const processLink = (occ: LinkOccurrence) => {
		const raw = occ.href.trim();
		if (!raw) {
			internalLinksTotal += 1;
			internalIssues.push({
				...occ,
				status: "malformed",
				detail: "リンク先 URL が空です。",
				normalizedPath: "",
			});
			return;
		}
		if (/^(mailto:|tel:|sms:|data:)/i.test(raw)) return;
		if (/^javascript:/i.test(raw)) {
			internalLinksTotal += 1;
			internalIssues.push({
				...occ,
				status: "malformed",
				detail: "javascript: スキームのリンクです。",
				normalizedPath: raw,
			});
			return;
		}
		if (raw === "#") {
			internalLinksTotal += 1;
			internalIssues.push({
				...occ,
				status: "malformed",
				detail: "リンク先が '#' のみ（ダミーリンク）です。",
				normalizedPath: "#",
			});
			return;
		}

		// Same-page fragment (#heading-0 etc.)
		if (raw.startsWith("#")) {
			internalLinksTotal += 1;
			const m = /^#heading-(\d+)$/.exec(raw);
			if (m) {
				const idx = Number(m[1]);
				const maxHeadings = headingCountByPath.get(occ.publicUrl) ?? 0;
				if (idx >= maxHeadings) {
					internalIssues.push({
						...occ,
						status: "broken_anchor",
						detail: `記事内の見出しアンカー (${raw}) が見出し数 (${maxHeadings}) を超えています。`,
						normalizedPath: `${occ.publicUrl}${raw}`,
					});
				}
			}
			return;
		}

		// Relative path or own domain URL
		let isInternal = false;
		let pathname = "";
		let hash = "";

		if (raw.startsWith("/") && !raw.startsWith("//")) {
			isInternal = true;
			try {
				const u = new URL(raw, "https://example.com");
				pathname = u.pathname;
				hash = u.hash;
			} catch {
				internalLinksTotal += 1;
				internalIssues.push({
					...occ,
					status: "malformed",
					detail: "内部パスを解析できませんでした。",
					normalizedPath: raw,
				});
				return;
			}
		} else if (/^https?:\/\//i.test(raw)) {
			try {
				const u = new URL(raw);
				if (isOwnHost(u.hostname)) {
					isInternal = true;
					pathname = u.pathname;
					hash = u.hash;
				} else {
					const normalizedExternal = u.href;
					const existing = externalMap.get(normalizedExternal);
					if (existing) {
						existing.occurrences.push(occ);
					} else {
						const matchedPattern = matchWhitelist(normalizedExternal, whitelist);
						externalMap.set(normalizedExternal, {
							url: normalizedExternal,
							host: u.hostname.toLowerCase(),
							whitelisted: matchedPattern !== null,
							matchedPattern,
							occurrences: [occ],
						});
					}
					return;
				}
			} catch {
				internalLinksTotal += 1;
				internalIssues.push({
					...occ,
					status: "malformed",
					detail: "URL 形式が不正です。",
					normalizedPath: raw,
				});
				return;
			}
		} else {
			// Protocol-relative or non-slash relative path
			internalLinksTotal += 1;
			internalIssues.push({
				...occ,
				status: "malformed",
				detail: "先頭に / または https:// がない相対リンクです。",
				normalizedPath: raw,
			});
			return;
		}

		if (!isInternal || PAGINATION_PATH.test(pathname)) return;
		internalLinksTotal += 1;

		// Skip media file routes and admin routes from CMS slug check
		const norm = normalizeInternalPath(pathname);
		if (norm.startsWith("/_emdash/")) {
			return;
		}

		if (validPaths.has(norm)) {
			recordInboundPath(occ, norm);
			if (hash) {
				const m = /^#heading-(\d+)$/.exec(hash);
				if (m) {
					const idx = Number(m[1]);
					const maxHeadings = headingCountByPath.get(norm) ?? 0;
					if (idx >= maxHeadings) {
						internalIssues.push({
							...occ,
							status: "broken_anchor",
							detail: `リンク先 ${norm} 内の見出しアンカー (${hash}) が見つかりません。`,
							normalizedPath: `${norm}${hash}`,
						});
					}
				}
			}
			return;
		}

		const redirectDest = redirectMap.get(norm);
		if (redirectDest) {
			if (redirectDest.startsWith("/")) {
				recordInboundPath(occ, normalizeInternalPath(redirectDest.split(/[?#]/)[0] || "/"));
			}
			internalIssues.push({
				...occ,
				status: "redirect",
				detail: `リダイレクト設定経由（転送先: ${redirectDest}）`,
				normalizedPath: norm,
			});
			return;
		}

		internalIssues.push({
			...occ,
			status: "broken_internal",
			detail: "該当する公開記事・固定ページ・カテゴリ・タグが見つかりません。",
			normalizedPath: norm,
		});
	};

	// Pass 2 (chunked): extract and verify links in batches
	for (let offset = 0; ; offset += SCAN_CHUNK_SIZE) {
		const chunk = await db
			.prepare(
				"SELECT id, slug, title, featured_image, content, published_at, updated_at FROM ec_posts WHERE status = 'published' AND deleted_at IS NULL ORDER BY published_at DESC LIMIT ?1 OFFSET ?2",
			)
			.bind(SCAN_CHUNK_SIZE, offset)
			.all<{
				id: string;
				slug: string;
				title: string;
				featured_image: string | null;
				content: string | null;
				published_at: string | null;
				updated_at: string | null;
			}>();
		const rows = chunk.results ?? [];
		if (rows.length === 0) break;
		for (const post of rows) {
			publishedPostMeta.set(post.id, {
				id: post.id,
				slug: post.slug,
				title: post.title || "(無題)",
				updatedAt: post.published_at ?? post.updated_at ?? null,
			});
			collectMediaTokensFromUnknown(post.featured_image, referencedMediaTokens);
			collectMediaTokensFromUnknown(post.content, referencedMediaTokens);
			const links = extractLinksFromPortableText(post.content);
			const pubUrl = normalizeInternalPath(`/posts/${post.slug}`);
			for (const link of links) {
				processLink({
					sourceType: "post",
					sourceId: post.id,
					sourceSlug: post.slug,
					sourceTitle: post.title || "(無題)",
					editUrl: `/_emdash/admin/content/posts/${post.id}`,
					publicUrl: pubUrl,
					linkText: link.text,
					href: link.href,
				});
			}
		}
		if (rows.length < SCAN_CHUNK_SIZE) break;
	}

	for (let offset = 0; ; offset += SCAN_CHUNK_SIZE) {
		const chunk = await db
			.prepare(
				"SELECT id, slug, title, content, updated_at FROM ec_pages WHERE status = 'published' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT ?1 OFFSET ?2",
			)
			.bind(SCAN_CHUNK_SIZE, offset)
			.all<{
				id: string;
				slug: string;
				title: string;
				content: string | null;
				updated_at: string | null;
			}>();
		const rows = chunk.results ?? [];
		if (rows.length === 0) break;
		for (const page of rows) {
			publishedPageMeta.set(page.id, {
				id: page.id,
				slug: page.slug,
				title: page.title || "(無題)",
				updatedAt: page.updated_at ?? null,
			});
			collectMediaTokensFromUnknown(page.content, referencedMediaTokens);
			const links = extractLinksFromPortableText(page.content);
			const pubUrl = normalizeInternalPath(`/pages/${page.slug}`);
			for (const link of links) {
				processLink({
					sourceType: "page",
					sourceId: page.id,
					sourceSlug: page.slug,
					sourceTitle: page.title || "(無題)",
					editUrl: `/_emdash/admin/content/pages/${page.id}`,
					publicUrl: pubUrl,
					linkText: link.text,
					href: link.href,
				});
			}
		}
		if (rows.length < SCAN_CHUNK_SIZE) break;
	}

	// Include draft/scheduled posts and pages for media reference checks so active drafts aren't marked unused
	for (let offset = 0; ; offset += SCAN_CHUNK_SIZE) {
		const chunk = await db
			.prepare(
				"SELECT featured_image, content FROM ec_posts WHERE status IN ('draft', 'scheduled') AND deleted_at IS NULL LIMIT ?1 OFFSET ?2",
			)
			.bind(SCAN_CHUNK_SIZE, offset)
			.all<{ featured_image: string | null; content: string | null }>();
		const rows = chunk.results ?? [];
		if (rows.length === 0) break;
		for (const row of rows) {
			collectMediaTokensFromUnknown(row.featured_image, referencedMediaTokens);
			collectMediaTokensFromUnknown(row.content, referencedMediaTokens);
		}
		if (rows.length < SCAN_CHUNK_SIZE) break;
	}
	for (let offset = 0; ; offset += SCAN_CHUNK_SIZE) {
		const chunk = await db
			.prepare(
				"SELECT content FROM ec_pages WHERE status IN ('draft', 'scheduled') AND deleted_at IS NULL LIMIT ?1 OFFSET ?2",
			)
			.bind(SCAN_CHUNK_SIZE, offset)
			.all<{ content: string | null }>();
		const rows = chunk.results ?? [];
		if (rows.length === 0) break;
		for (const row of rows) {
			collectMediaTokensFromUnknown(row.content, referencedMediaTokens);
		}
		if (rows.length < SCAN_CHUNK_SIZE) break;
	}

	const menuItems = menuRes.results ?? [];
	for (const item of menuItems) {
		if (item.custom_url) {
			processLink({
				sourceType: "menu",
				sourceId: item.id,
				sourceSlug: "",
				sourceTitle: `メニュー: ${item.label || item.id}`,
				editUrl: "/_emdash/admin/menus",
				publicUrl: "/",
				linkText: item.label || item.custom_url,
				href: item.custom_url,
			});
		}
		if (item.reference_collection === "pages" && item.reference_id) {
			const targetPage = publishedPageMeta.get(item.reference_id);
			if (targetPage) {
				inboundLinkedPaths.add(normalizeInternalPath(`/pages/${targetPage.slug}`));
				inboundLinkedPaths.add(normalizeInternalPath(`/${targetPage.slug}`));
			}
		} else if (item.reference_collection === "posts" && item.reference_id) {
			const targetPost = publishedPostMeta.get(item.reference_id);
			if (targetPost) {
				inboundLinkedPaths.add(normalizeInternalPath(`/posts/${targetPost.slug}`));
			}
		}
	}

	// Scan widgets, bylines, options, and SEO settings for internal links & media references
	try {
		const widgetRes = await db
			.prepare("SELECT content, component_props FROM _emdash_widgets")
			.all<{ content: string | null; component_props: string | null }>();
		for (const w of widgetRes.results ?? []) {
			collectMediaTokensFromUnknown(w.content, referencedMediaTokens);
			collectMediaTokensFromUnknown(w.component_props, referencedMediaTokens);
			for (const href of [
				...extractInternalHrefsFromText(w.content ?? ""),
				...extractInternalHrefsFromText(w.component_props ?? ""),
			]) {
				if (href.startsWith("/") && !href.startsWith("//")) {
					inboundLinkedPaths.add(normalizeInternalPath(href.split(/[?#]/)[0] || "/"));
				} else if (/^https?:\/\//i.test(href)) {
					try {
						const u = new URL(href);
						if (isOwnHost(u.hostname)) {
							inboundLinkedPaths.add(normalizeInternalPath(u.pathname));
						}
					} catch {
						// Ignore malformed URL
					}
				}
			}
		}
	} catch {
		if (strictMediaCheck) throw new Error("Media references could not be verified");
		// Ignore if _emdash_widgets does not exist
	}

	try {
		const [bylinesRes, optionsRes, seoRes] = await Promise.all([
			db
				.prepare("SELECT avatar_media_id FROM _emdash_bylines WHERE avatar_media_id IS NOT NULL")
				.all<{ avatar_media_id: string | null }>(),
			db.prepare("SELECT value FROM options").all<{ value: string | null }>(),
			db
				.prepare("SELECT seo_image FROM _emdash_seo WHERE seo_image IS NOT NULL")
				.all<{ seo_image: string | null }>(),
		]);
		for (const b of bylinesRes.results ?? []) {
			collectMediaTokensFromUnknown(b.avatar_media_id, referencedMediaTokens);
		}
		for (const o of optionsRes.results ?? []) {
			collectMediaTokensFromUnknown(o.value, referencedMediaTokens);
		}
		for (const s of seoRes.results ?? []) {
			collectMediaTokensFromUnknown(s.seo_image, referencedMediaTokens);
		}
	} catch {
		if (strictMediaCheck) throw new Error("Media references could not be verified");
		// Ignore optional metadata tables if unavailable
	}

	// Compute orphan pages and posts (0 inbound internal links from other posts, pages, menus, or widgets)
	const orphanEntries: OrphanEntryItem[] = [];
	for (const page of publishedPageMeta.values()) {
		const p1 = normalizeInternalPath(`/pages/${page.slug}`);
		const p2 = normalizeInternalPath(`/${page.slug}`);
		if (!inboundLinkedPaths.has(p1) && !inboundLinkedPaths.has(p2)) {
			orphanEntries.push({
				collection: "pages",
				id: page.id,
				slug: page.slug,
				title: page.title,
				publicUrl: p1,
				editUrl: `/_emdash/admin/content/pages/${page.id}`,
				updatedAt: page.updatedAt,
			});
		}
	}
	for (const post of publishedPostMeta.values()) {
		const p = normalizeInternalPath(`/posts/${post.slug}`);
		if (!inboundLinkedPaths.has(p)) {
			orphanEntries.push({
				collection: "posts",
				id: post.id,
				slug: post.slug,
				title: post.title,
				publicUrl: p,
				editUrl: `/_emdash/admin/content/posts/${post.id}`,
				updatedAt: post.updatedAt,
			});
		}
	}

	// Check unused media in D1 and orphaned objects in R2
	let mediaTotalCount = 0;
	const knownStorageKeys = new Set<string>();
	const unusedMedia: UnusedMediaItem[] = [];
	for (let offset = 0; ; offset += SCAN_CHUNK_SIZE) {
		const chunk = await db
			.prepare(
				"SELECT id, filename, mime_type, size, storage_key, created_at FROM media WHERE status = 'ready' ORDER BY created_at DESC LIMIT ?1 OFFSET ?2",
			)
			.bind(SCAN_CHUNK_SIZE, offset)
			.all<{
				id: string;
				filename: string;
				mime_type: string;
				size: number;
				storage_key: string;
				created_at: string;
			}>();
		const rows = chunk.results ?? [];
		if (rows.length === 0) break;
		mediaTotalCount += rows.length;
		for (const m of rows) {
			if (m.storage_key) knownStorageKeys.add(m.storage_key);
			const isReferenced =
				referencedMediaTokens.has(m.id) ||
				(m.storage_key ? referencedMediaTokens.has(m.storage_key) : false);
			if (!isReferenced) {
				const encodedKey = (m.storage_key || "")
					.split("/")
					.map((seg) => encodeURIComponent(seg))
					.join("/");
				unusedMedia.push({
					id: m.id,
					filename: m.filename,
					mimeType: m.mime_type,
					size: Number(m.size ?? 0),
					storageKey: m.storage_key,
					createdAt: m.created_at,
					previewUrl: `/_emdash/api/media/file/${encodedKey}`,
					adminUrl: "/_emdash/admin/media",
				});
			}
		}
		if (rows.length < SCAN_CHUNK_SIZE) break;
	}

	let r2Checked = false;
	let r2ObjectsCount = 0;
	const orphanR2Objects: OrphanR2Object[] = [];
	const mediaBucket = await getMediaBucket();
	if (mediaBucket) {
		try {
			r2Checked = true;
			let cursor: string | undefined;
			for (let page = 0; page < 10; page++) {
				const listed = await mediaBucket.list({ cursor, limit: 1000 });
				for (const obj of listed.objects ?? []) {
					r2ObjectsCount += 1;
					if (!knownStorageKeys.has(obj.key)) {
						orphanR2Objects.push({
							key: obj.key,
							size: Number(obj.size ?? 0),
							uploadedAt: obj.uploaded ? new Date(obj.uploaded).toISOString() : "",
						});
					}
				}
				if (!listed.truncated || !listed.cursor) break;
				cursor = listed.cursor;
			}
		} catch {
			r2Checked = false;
		}
	}

	const externalLinks = Array.from(externalMap.values()).sort((a, b) =>
		a.url.localeCompare(b.url),
	);

	const orphanPagesCount = orphanEntries.filter((e) => e.collection === "pages").length;
	const orphanPostsCount = orphanEntries.filter((e) => e.collection === "posts").length;

	const scannedAt = new Date().toISOString();
	const result: ScanResult = {
		scannedAt,
		stats: {
			postsCount,
			pagesCount,
			menuItemsCount: menuItems.length,
			internalLinksTotal,
			internalBrokenCount: internalIssues.filter(
				(i) => i.status === "broken_internal" || i.status === "broken_anchor",
			).length,
			internalRedirectCount: internalIssues.filter((i) => i.status === "redirect").length,
			internalMalformedCount: internalIssues.filter((i) => i.status === "malformed").length,
			externalUniqueCount: externalLinks.length,
			externalWhitelistedCount: externalLinks.filter((l) => l.whitelisted).length,
			orphanPagesCount,
			orphanPostsCount,
			mediaTotalCount,
			unusedMediaCount: unusedMedia.length,
			r2ObjectsCount,
			orphanR2Count: orphanR2Objects.length,
		},
		internalIssues,
		externalLinks,
		whitelist,
		orphanEntries,
		unusedMedia,
		orphanR2Objects,
		r2Checked,
	};

	await db
		.prepare(
			`INSERT OR REPLACE INTO _breeze_link_scan_cache (id, result_json, scanned_at)
			 VALUES ('latest', ?1, ?2)`,
		)
		.bind(JSON.stringify(result), scannedAt)
		.run();

	return result;
}

async function fetchWithTimeout(
	url: string,
	method: "HEAD" | "GET",
	timeoutMs = 5000,
): Promise<Response> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		return await fetchPublicUrl(url, {
			method,
			
			signal: controller.signal,
			headers: {
				"User-Agent": "Mozilla/5.0 (compatible; EmDashLinkChecker/1.0)",
				Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
				...(method === "GET" ? { Range: "bytes=0-1023" } : {}),
			},
		});
	} finally {
		clearTimeout(timer);
	}
}

export async function checkExternalUrls(urls: string[]): Promise<ExternalCheckResult[]> {
	const whitelist = await listWhitelist();
	const targets = urls.slice(0, 15);

	const results = await Promise.all(
		targets.map(async (rawUrl): Promise<ExternalCheckResult> => {
			let parsed: URL;
			try {
				parsed = new URL(rawUrl);
			} catch {
				return {
					url: rawUrl,
					status: "broken",
					httpStatus: null,
					finalUrl: null,
					detail: "不正な URL 形式です。",
				};
			}

			if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
				return {
					url: rawUrl,
					status: "skipped",
					httpStatus: null,
					finalUrl: null,
					detail: "http/https 以外はチェック対象外です。",
				};
			}

			if (isBlockedPrivateHost(parsed.hostname)) {
				return {
					url: rawUrl,
					status: "skipped",
					httpStatus: null,
					finalUrl: null,
					detail: "ローカル／プライベートネットワーク宛てのためブロックしました。",
				};
			}

			const matched = matchWhitelist(parsed.href, whitelist);
			if (matched !== null) {
				return {
					url: rawUrl,
					status: "whitelisted",
					httpStatus: null,
					finalUrl: null,
					detail: `ホワイトリスト (${matched}) に登録済みのためスキップしました。`,
				};
			}

			try {
				let res = await fetchWithTimeout(parsed.href, "HEAD", 5000);
				if (res.status === 405 || res.status === 501 || res.status === 403 || res.status === 400) {
					try {
						res.body?.cancel().catch(() => {});
					} catch {
						// ignore
					}
					res = await fetchWithTimeout(parsed.href, "GET", 5000);
				}
				try {
					res.body?.cancel().catch(() => {});
				} catch {
					// ignore
				}

				if (res.ok || (res.status >= 300 && res.status < 400)) {
					return {
						url: rawUrl,
						status: "ok",
						httpStatus: res.status,
						finalUrl: res.url || parsed.href,
						detail: `HTTP ${res.status} OK`,
					};
				}

				if (res.status === 403 || res.status === 429 || res.status === 503) {
					return {
						url: rawUrl,
						status: "blocked",
						httpStatus: res.status,
						finalUrl: res.url || parsed.href,
						detail: `HTTP ${res.status}（Bot 対策等で拒否された可能性があります。要目視確認）`,
					};
				}

				return {
					url: rawUrl,
					status: "broken",
					httpStatus: res.status,
					finalUrl: res.url || parsed.href,
					detail: `HTTP ${res.status} エラー`,
				};
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				const isAbort = /abort|timeout/i.test(msg);
				return {
					url: rawUrl,
					status: isAbort ? "blocked" : "broken",
					httpStatus: null,
					finalUrl: null,
					detail: isAbort ? "タイムアウト (5秒)。要目視確認" : `接続エラー: ${msg.slice(0, 120)}`,
				};
			}
		}),
	);

	return results;
}

export interface DraftEntrySummary {
	id: string;
	collection: "posts" | "pages";
	slug: string;
	title: string;
	status: string;
	updatedAt: string;
}

export interface SingleEntryCheckResult {
	accessibilityIssues: string[];
	entry: {
		id: string;
		collection: "posts" | "pages";
		slug: string;
		title: string;
		status: string;
		editUrl: string;
	};
	internalLinksTotal: number;
	internalIssues: InternalLinkIssue[];
	externalLinks: ExternalLinkGroup[];
}

function normalizeContentInput(raw: unknown): string | null {
	if (!raw) return null;
	if (typeof raw === "string") return raw;
	if (Array.isArray(raw)) return JSON.stringify(raw);
	return null;
}

async function buildSiteLinkContext(db: D1DatabaseLike) {
	const [termsRes, redirectsRes, whitelist] = await Promise.all([
		db.prepare("SELECT name, slug FROM taxonomies").all<{ name: string; slug: string }>(),
		db
			.prepare("SELECT source, destination, is_pattern FROM _emdash_redirects WHERE enabled = 1")
			.all<{ source: string; destination: string; is_pattern: number }>(),
		listWhitelist(),
	]);

	const validPaths = new Set<string>(STATIC_INTERNAL_PATHS);
	const headingCountByPath = new Map<string, number>();

	try {
		const cfRes = await db
			.prepare("SELECT config_json FROM contact_form_config")
			.all<{ config_json: string | null }>();
		for (const row of cfRes.results ?? []) {
			if (!row.config_json) continue;
			const parsed = JSON.parse(row.config_json) as { status?: string; formPath?: string };
			if (parsed.status === "published" && parsed.formPath) {
				validPaths.add(normalizeInternalPath(parsed.formPath));
			}
		}
	} catch {
		// Ignore if contact_form_config does not exist
	}

	for (let offset = 0; ; offset += SCAN_CHUNK_SIZE) {
		const chunk = await db
			.prepare(
				"SELECT slug, content FROM ec_posts WHERE status = 'published' AND deleted_at IS NULL LIMIT ?1 OFFSET ?2",
			)
			.bind(SCAN_CHUNK_SIZE, offset)
			.all<{ slug: string; content: string | null }>();
		const rows = chunk.results ?? [];
		if (rows.length === 0) break;
		for (const post of rows) {
			const p = normalizeInternalPath(`/posts/${post.slug}`);
			validPaths.add(p);
			headingCountByPath.set(p, countHeadingsInPortableText(post.content));
		}
		if (rows.length < SCAN_CHUNK_SIZE) break;
	}

	for (let offset = 0; ; offset += SCAN_CHUNK_SIZE) {
		const chunk = await db
			.prepare(
				"SELECT slug, content FROM ec_pages WHERE status = 'published' AND deleted_at IS NULL LIMIT ?1 OFFSET ?2",
			)
			.bind(SCAN_CHUNK_SIZE, offset)
			.all<{ slug: string; content: string | null }>();
		const rows = chunk.results ?? [];
		if (rows.length === 0) break;
		for (const page of rows) {
			const p1 = normalizeInternalPath(`/pages/${page.slug}`);
			const p2 = normalizeInternalPath(`/${page.slug}`);
			validPaths.add(p1);
			validPaths.add(p2);
			const hCount = countHeadingsInPortableText(page.content);
			headingCountByPath.set(p1, hCount);
			headingCountByPath.set(p2, hCount);
		}
		if (rows.length < SCAN_CHUNK_SIZE) break;
	}

	for (const t of termsRes.results ?? []) {
		if (t.name === "category") {
			validPaths.add(normalizeInternalPath(`/category/${t.slug}`));
		} else if (t.name === "tag") {
			validPaths.add(normalizeInternalPath(`/tag/${t.slug}`));
		}
	}

	const redirectMap = new Map<string, string>();
	for (const r of redirectsRes.results ?? []) {
		if (r.is_pattern === 0 && r.source) {
			redirectMap.set(normalizeInternalPath(r.source), r.destination);
		}
	}

	return { validPaths, headingCountByPath, redirectMap, whitelist };
}

export async function listDraftEntries(): Promise<DraftEntrySummary[]> {
	const db = await getDb();
	await ensureWhitelistTable(db);
	const [postsRes, pagesRes] = await Promise.all([
		db
			.prepare(
				"SELECT id, slug, title, status, updated_at FROM ec_posts WHERE status IN ('draft', 'scheduled') AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 50",
			)
			.all<{ id: string; slug: string; title: string; status: string; updated_at: string }>(),
		db
			.prepare(
				"SELECT id, slug, title, status, updated_at FROM ec_pages WHERE status IN ('draft', 'scheduled') AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 50",
			)
			.all<{ id: string; slug: string; title: string; status: string; updated_at: string }>(),
	]);

	const items: DraftEntrySummary[] = [];
	for (const p of postsRes.results ?? []) {
		items.push({
			id: p.id,
			collection: "posts",
			slug: p.slug,
			title: p.title || "(無題)",
			status: p.status,
			updatedAt: p.updated_at,
		});
	}
	for (const p of pagesRes.results ?? []) {
		items.push({
			id: p.id,
			collection: "pages",
			slug: p.slug,
			title: p.title || "(無題)",
			status: p.status,
			updatedAt: p.updated_at,
		});
	}
	return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function checkSingleEntryLinks(params: {
	collection: "posts" | "pages";
	id: string;
	slug?: string;
	title?: string;
	rawContent?: unknown;
}): Promise<SingleEntryCheckResult> {
	const db = await getDb();
	await ensureWhitelistTable(db);

	let slug = params.slug ?? "";
	let title = params.title ?? "";
	let status = "draft";
	let rawContentStr = normalizeContentInput(params.rawContent);

	if (!rawContentStr || !slug) {
		const table = params.collection === "posts" ? "ec_posts" : "ec_pages";
		const row = await db
			.prepare(`SELECT id, slug, title, status, content FROM ${table} WHERE id = ?1 LIMIT 1`)
			.bind(params.id)
			.first<{
				id: string;
				slug: string;
				title: string;
				status: string;
				content: string | null;
			}>();
		if (!row) {
			throw new Error("指定された記事・固定ページが見つかりません。");
		}
		slug = slug || row.slug;
		title = title || row.title || "(無題)";
		status = row.status;
		rawContentStr = rawContentStr ?? row.content;
	}

	const { validPaths, headingCountByPath, redirectMap, whitelist } = await buildSiteLinkContext(db);

	// Register the entry's own path and headings so self-links/anchors do not false-positive
	const selfPubUrl = normalizeInternalPath(
		params.collection === "posts" ? `/posts/${slug}` : `/pages/${slug}`,
	);
	const selfHeadings = countHeadingsInPortableText(rawContentStr);
	validPaths.add(selfPubUrl);
	headingCountByPath.set(selfPubUrl, selfHeadings);
	if (params.collection === "pages") {
		const altPageUrl = normalizeInternalPath(`/${slug}`);
		validPaths.add(altPageUrl);
		headingCountByPath.set(altPageUrl, selfHeadings);
	}

	const internalIssues: InternalLinkIssue[] = [];
	const externalMap = new Map<string, ExternalLinkGroup>();
	let internalLinksTotal = 0;

	const occBase = {
		sourceType: params.collection === "posts" ? ("post" as const) : ("page" as const),
		sourceId: params.id,
		sourceSlug: slug,
		sourceTitle: title || "(無題)",
		editUrl: `/_emdash/admin/content/${params.collection}/${params.id}`,
		publicUrl: selfPubUrl,
	};

	const links = extractLinksFromPortableText(rawContentStr);
	for (const link of links) {
		const occ: LinkOccurrence = { ...occBase, linkText: link.text, href: link.href };
		const raw = link.href.trim();
		if (!raw) {
			internalLinksTotal += 1;
			internalIssues.push({
				...occ,
				status: "malformed",
				detail: "リンク先 URL が空です。",
				normalizedPath: "",
			});
			continue;
		}
		if (/^(mailto:|tel:|sms:|data:)/i.test(raw)) continue;
		if (/^javascript:/i.test(raw)) {
			internalLinksTotal += 1;
			internalIssues.push({
				...occ,
				status: "malformed",
				detail: "javascript: スキームのリンクです。",
				normalizedPath: raw,
			});
			continue;
		}
		if (raw === "#") {
			internalLinksTotal += 1;
			internalIssues.push({
				...occ,
				status: "malformed",
				detail: "リンク先が '#' のみ（ダミーリンク）です。",
				normalizedPath: "#",
			});
			continue;
		}
		if (raw.startsWith("#")) {
			internalLinksTotal += 1;
			const m = /^#heading-(\d+)$/.exec(raw);
			if (m && Number(m[1]) >= selfHeadings) {
				internalIssues.push({
					...occ,
					status: "broken_anchor",
					detail: `記事内の見出しアンカー (${raw}) が見出し数 (${selfHeadings}) を超えています。`,
					normalizedPath: `${selfPubUrl}${raw}`,
				});
			}
			continue;
		}

		let isInternal = false;
		let pathname = "";
		let hash = "";
		if (raw.startsWith("/") && !raw.startsWith("//")) {
			isInternal = true;
			try {
				const u = new URL(raw, "https://example.com");
				pathname = u.pathname;
				hash = u.hash;
			} catch {
				internalLinksTotal += 1;
				internalIssues.push({
					...occ,
					status: "malformed",
					detail: "内部パスを解析できませんでした。",
					normalizedPath: raw,
				});
				continue;
			}
		} else if (/^https?:\/\//i.test(raw)) {
			try {
				const u = new URL(raw);
				if (isOwnHost(u.hostname)) {
					isInternal = true;
					pathname = u.pathname;
					hash = u.hash;
				} else {
					const normalizedExternal = u.href;
					const existing = externalMap.get(normalizedExternal);
					if (existing) {
						existing.occurrences.push(occ);
					} else {
						const matchedPattern = matchWhitelist(normalizedExternal, whitelist);
						externalMap.set(normalizedExternal, {
							url: normalizedExternal,
							host: u.hostname.toLowerCase(),
							whitelisted: matchedPattern !== null,
							matchedPattern,
							occurrences: [occ],
						});
					}
					continue;
				}
			} catch {
				internalLinksTotal += 1;
				internalIssues.push({
					...occ,
					status: "malformed",
					detail: "URL 形式が不正です。",
					normalizedPath: raw,
				});
				continue;
			}
		} else {
			internalLinksTotal += 1;
			internalIssues.push({
				...occ,
				status: "malformed",
				detail: "先頭に / または https:// がない相対リンクです。",
				normalizedPath: raw,
			});
			continue;
		}

		if (!isInternal || PAGINATION_PATH.test(pathname)) continue;
		internalLinksTotal += 1;
		const norm = normalizeInternalPath(pathname);
		if (norm.startsWith("/_emdash/")) continue;

		if (validPaths.has(norm)) {
			if (hash) {
				const m = /^#heading-(\d+)$/.exec(hash);
				if (m) {
					const idx = Number(m[1]);
					const maxHeadings = headingCountByPath.get(norm) ?? 0;
					if (idx >= maxHeadings) {
						internalIssues.push({
							...occ,
							status: "broken_anchor",
							detail: `リンク先 ${norm} 内の見出しアンカー (${hash}) が見つかりません。`,
							normalizedPath: `${norm}${hash}`,
						});
					}
				}
			}
			continue;
		}

		const redirectDest = redirectMap.get(norm);
		if (redirectDest) {
			internalIssues.push({
				...occ,
				status: "redirect",
				detail: `リダイレクト設定経由（転送先: ${redirectDest}）`,
				normalizedPath: norm,
			});
			continue;
		}

		internalIssues.push({
			...occ,
			status: "broken_internal",
			detail: "該当する公開記事・固定ページ・カテゴリ・タグが見つかりません。",
			normalizedPath: norm,
		});
	}

	return {
		entry: {
			id: params.id,
			collection: params.collection,
			slug,
			title: title || "(無題)",
			status,
			editUrl: occBase.editUrl,
		},
		accessibilityIssues: checkAccessibility(rawContentStr),
		internalLinksTotal,
		internalIssues,
		externalLinks: Array.from(externalMap.values()).sort((a, b) => a.url.localeCompare(b.url)),
	};
}

export async function deleteUnusedMedia(ids: string[]): Promise<{
	deletedIds: string[];
	deletedCount: number;
}> {
	const uniqueIds = Array.from(
		new Set(ids.map((id) => id.trim()).filter((id) => id.length > 0)),
	).slice(0, 200);
	if (uniqueIds.length === 0) {
		return { deletedIds: [], deletedCount: 0 };
	}

	const db = await getDb();
	await ensureWhitelistTable(db);
	const mediaBucket = await getMediaBucket();

	const deletedIds: string[] = [];
	if (!mediaBucket) throw new Error("Media storage is unavailable");
    await db.prepare("CREATE TABLE IF NOT EXISTS _breeze_media_cleanup (id TEXT PRIMARY KEY, storage_key TEXT NOT NULL)").run();
    const currentScan = await runSiteLinkScan(true);
    const unusedIds = new Set(currentScan.unusedMedia?.map(item => item.id));
    for (const id of uniqueIds) {
        if (unusedIds.has(id)) {
            await db.prepare("INSERT OR IGNORE INTO _breeze_media_cleanup (id,storage_key) SELECT id,storage_key FROM media WHERE id=?1 AND status='ready' AND storage_key IS NOT NULL AND NOT EXISTS (SELECT 1 FROM _emdash_media_usage WHERE media_id=?1)").bind(id).run();
            const removed = await db.prepare("DELETE FROM media WHERE id=?1 AND status='ready' AND EXISTS (SELECT 1 FROM _breeze_media_cleanup q WHERE q.id=media.id AND q.storage_key=media.storage_key) AND NOT EXISTS (SELECT 1 FROM _emdash_media_usage WHERE media_id=?1) RETURNING id").bind(id).first();
            if (removed) deletedIds.push(id);
        }
        // A failed R2 delete leaves its key here for a retry. A reused key is protected.
        const pending = await db.prepare("SELECT storage_key FROM _breeze_media_cleanup q WHERE id=?1 AND NOT EXISTS (SELECT 1 FROM media m WHERE m.id=q.id OR m.storage_key=q.storage_key)").bind(id).first<{storage_key:string}>();
        if (!pending) continue;
        await mediaBucket.delete(pending.storage_key);
        await db.prepare("DELETE FROM _breeze_media_cleanup WHERE id=?1 AND storage_key=?2").bind(id,pending.storage_key).run();
    }

    if (deletedIds.length > 0) {
		const deletedSet = new Set(deletedIds);
		const cached = await db
			.prepare("SELECT result_json, scanned_at FROM _breeze_link_scan_cache WHERE id = 'latest' LIMIT 1")
			.first<{ result_json: string; scanned_at: string }>();
		if (cached?.result_json) {
			try {
				const parsed = JSON.parse(cached.result_json) as ScanResult;
				if (Array.isArray(parsed.unusedMedia)) {
					parsed.unusedMedia = parsed.unusedMedia.filter((m) => !deletedSet.has(m.id));
					parsed.stats.unusedMediaCount = parsed.unusedMedia.length;
					if (typeof parsed.stats.mediaTotalCount === "number") {
						parsed.stats.mediaTotalCount = Math.max(
							0,
							parsed.stats.mediaTotalCount - deletedIds.length,
						);
					}
					await db
						.prepare(
							`INSERT OR REPLACE INTO _breeze_link_scan_cache (id, result_json, scanned_at)
							 VALUES ('latest', ?1, ?2)`,
						)
						.bind(JSON.stringify(parsed), cached.scanned_at)
						.run();
				}
			} catch {
				// Ignore malformed cache
			}
		}
	}

	return { deletedIds, deletedCount: deletedIds.length };
}

export async function deleteOrphanR2Objects(keys: string[]): Promise<{
	deletedKeys: string[];
	deletedCount: number;
}> {
	const uniqueKeys = Array.from(
		new Set(keys.map((k) => k.trim()).filter((k) => k.length > 0)),
	).slice(0, 200);
	if (uniqueKeys.length === 0) {
		return { deletedKeys: [], deletedCount: 0 };
	}

	const db = await getDb();
	await ensureWhitelistTable(db);
	const mediaBucket = await getMediaBucket();
	if (!mediaBucket) {
		throw new Error("R2 バインディング (MEDIA) が利用できません。");
	}

	// Safety guard: never delete keys that exist in D1 media table
	const safeKeys: string[] = [];
	for (const key of uniqueKeys) {
		const existing = await db
			.prepare("SELECT id FROM media WHERE storage_key = ?1 LIMIT 1")
			.bind(key)
			.first<{ id: string }>();
		if (!existing) {
			safeKeys.push(key);
		}
	}

	if (safeKeys.length > 0) {
		await mediaBucket.delete(safeKeys);
		const deletedSet = new Set(safeKeys);
		const cached = await db
			.prepare("SELECT result_json, scanned_at FROM _breeze_link_scan_cache WHERE id = 'latest' LIMIT 1")
			.first<{ result_json: string; scanned_at: string }>();
		if (cached?.result_json) {
			try {
				const parsed = JSON.parse(cached.result_json) as ScanResult;
				if (Array.isArray(parsed.orphanR2Objects)) {
					parsed.orphanR2Objects = parsed.orphanR2Objects.filter((o) => !deletedSet.has(o.key));
					parsed.stats.orphanR2Count = parsed.orphanR2Objects.length;
					if (typeof parsed.stats.r2ObjectsCount === "number") {
						parsed.stats.r2ObjectsCount = Math.max(
							0,
							parsed.stats.r2ObjectsCount - safeKeys.length,
						);
					}
					await db
						.prepare(
							`INSERT OR REPLACE INTO _breeze_link_scan_cache (id, result_json, scanned_at)
							 VALUES ('latest', ?1, ?2)`,
						)
						.bind(JSON.stringify(parsed), cached.scanned_at)
						.run();
				}
			} catch {
				// Ignore malformed cache
			}
		}
	}

	return { deletedKeys: safeKeys, deletedCount: safeKeys.length };
}
