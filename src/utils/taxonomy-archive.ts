import {
	decodeSlug,
	getEmDashCollection,
	getTaxonomyTermsWithCacheHint,
	getTermsForEntries,
} from "emdash";

const ITEMS_PER_PAGE = 20;

export interface TaxonomyArchiveOptions {
	taxonomy: "category" | "tag";
	slugParam?: string;
	pageParam?: string;
	cursor?: string;
}

export async function loadTaxonomyArchive(options: TaxonomyArchiveOptions) {
	const { taxonomy, slugParam, pageParam, cursor } = options;
	const slug = decodeSlug(slugParam);
	const termsResult = await getTaxonomyTermsWithCacheHint(taxonomy, {
		includeCounts: true,
	});
	const term = slug ? termsResult.data.find((item) => item.slug === slug) : null;

	if (!term) {
		return { notFound: true as const };
	}

	const page = Number(pageParam ?? 1);
	const last = Math.max(1, Math.ceil((term.count ?? 0) / ITEMS_PER_PAGE));
	const basePath = `/${taxonomy}/${encodeURIComponent(term.slug)}`;
	const where: Record<string, string> =
		taxonomy === "category" ? { category: term.slug } : { tag: term.slug };

	const {
		entries: posts,
		cacheHint,
		nextCursor,
	} = await getEmDashCollection("posts", {
		where,
		orderBy: { published_at: "desc" },
		limit: ITEMS_PER_PAGE,
		...(cursor ? { cursor } : { offset: (page - 1) * ITEMS_PER_PAGE }),
	});

	if (page > 1 && !posts.length) {
		return { notFound: true as const };
	}

	const postIds = posts.map((p) => p.data.id);
	const [categoriesByEntry, tagsByEntry] = await Promise.all([
		taxonomy === "tag"
			? getTermsForEntries("posts", postIds, "category")
			: Promise.resolve(new Map<string, Array<{ slug: string; label: string }>>()),
		getTermsForEntries("posts", postIds, "tag"),
	]);

	const filteredPosts = posts.map((post) => ({
		post,
		categories:
			taxonomy === "tag"
				? (categoriesByEntry.get(post.data.id) ?? []).map((c) => ({
						slug: c.slug,
						label: c.label,
					}))
				: undefined,
		tags: (tagsByEntry.get(post.data.id) ?? [])
			.filter((t) => taxonomy !== "tag" || t.slug !== term.slug)
			.map((t) => ({ slug: t.slug, label: t.label })),
	}));

	return {
		notFound: false as const,
		taxonomy,
		term,
		page,
		last,
		basePath,
		cursor,
		nextCursor,
		cacheHints: [termsResult.cacheHint, cacheHint],
		filteredPosts,
	};
}
