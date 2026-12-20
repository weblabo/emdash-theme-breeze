export type D1DatabaseLike = {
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

export type R2ObjectLike = {
	key: string;
	size: number;
	uploaded?: Date;
};

export type R2BucketLike = {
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
