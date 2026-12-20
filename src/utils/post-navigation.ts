import { getEmDashCollection, getTermsForEntries } from "emdash";

type PostCollectionResult = Awaited<ReturnType<typeof getEmDashCollection<"posts">>>;
type PostEntry = PostCollectionResult["entries"][number];

const NAV_PAGE_SIZE = 200;

export interface FetchPostsOptions {
	where?: Record<string, string>;
	maxPages?: number;
}

/**
 * Fetch published posts across cursor pages so prev/next navigation, archives,
 * and search filters keep working even after the site grows beyond 200 articles.
 */
export async function fetchAllPublishedPostsForNav(options: number | FetchPostsOptions = 10) {
	const maxPages = typeof options === "number" ? options : (options.maxPages ?? 10);
	const where = typeof options === "number" ? undefined : options.where;
	const entries: PostEntry[] = [];
	const cacheHints: NonNullable<PostCollectionResult["cacheHint"]>[] = [];
	let cursor: string | undefined;

	for (let page = 0; page < maxPages; page++) {
		const res = await getEmDashCollection("posts", {
			...(where ? { where } : {}),
			orderBy: { published_at: "desc" },
			limit: NAV_PAGE_SIZE,
			...(cursor ? { cursor } : {}),
		});
		entries.push(...res.entries);
		if (res.cacheHint) cacheHints.push(res.cacheHint);
		if (!res.nextCursor || res.entries.length < NAV_PAGE_SIZE) break;
		cursor = res.nextCursor;
	}

	return { entries, cacheHints };
}

export interface ComputeNavigationOptions {
	allPosts: PostEntry[];
	currentPostId: string;
	categories: Array<{ slug: string; label: string }>;
	tags: Array<{ slug: string; label: string }>;
	viewRankSlugs: string[];
}

export async function computePostNavigationAndRelated(options: ComputeNavigationOptions) {
	const { allPosts, currentPostId, categories, tags, viewRankSlugs } = options;

	const currentIndex = allPosts.findIndex((p) => p.id === currentPostId);
	const nextEntry = currentIndex > 0 ? allPosts[currentIndex - 1] : null;
	const prevEntry =
		currentIndex >= 0 && currentIndex < allPosts.length - 1 ? allPosts[currentIndex + 1] : null;

	const candidatePosts = allPosts.filter((p) => p.id !== currentPostId);
	const candidateIds = candidatePosts.map((p) => p.data.id);
	const [allCatsByEntry, allTagsByEntry] = await Promise.all([
		getTermsForEntries("posts", candidateIds, "category"),
		getTermsForEntries("posts", candidateIds, "tag"),
	]);

	const prevPostNav = prevEntry
		? {
				slug: prevEntry.id,
				title: prevEntry.data.title || "記事",
				image: prevEntry.data.featured_image,
				category: allCatsByEntry.get(prevEntry.data.id)?.[0]?.label,
			}
		: null;
	const nextPostNav = nextEntry
		? {
				slug: nextEntry.id,
				title: nextEntry.data.title || "記事",
				image: nextEntry.data.featured_image,
				category: allCatsByEntry.get(nextEntry.data.id)?.[0]?.label,
			}
		: null;

	const currentCatSlugs = new Set(categories.map((c) => c.slug));
	const currentTagSlugs = new Set(tags.map((t) => t.slug));

	const otherPostsWithTags = candidatePosts
		.map((p, idx) => {
			const pCats = allCatsByEntry.get(p.data.id) ?? [];
			const pTags = allTagsByEntry.get(p.data.id) ?? [];
			const tagMatches = pTags.filter((t) => currentTagSlugs.has(t.slug)).length;
			const catMatches = pCats.filter((c) => currentCatSlugs.has(c.slug)).length;
			const score = tagMatches * 10 + catMatches * 3;
			return {
				post: p,
				score,
				idx,
				categories: pCats.map((c) => ({ slug: c.slug, label: c.label })),
				tags: pTags.map((t) => ({ slug: t.slug, label: t.label })),
			};
		})
		.sort((a, b) => b.score - a.score || a.idx - b.idx)
		.slice(0, 3);

	const candidateBySlug = new Map(candidatePosts.map((p) => [p.id, p]));
	const relatedSlugSet = new Set(otherPostsWithTags.map((item) => item.post.id));
	const popularCandidates: PostEntry[] = [];
	const seenPopular = new Set<string>();

	for (const rankedSlug of viewRankSlugs) {
		const matched = candidateBySlug.get(rankedSlug);
		if (matched && !seenPopular.has(matched.id)) {
			popularCandidates.push(matched);
			seenPopular.add(matched.id);
			if (popularCandidates.length >= 3) break;
		}
	}
	for (const fallbackPost of candidatePosts) {
		if (popularCandidates.length >= 3) break;
		if (!seenPopular.has(fallbackPost.id) && !relatedSlugSet.has(fallbackPost.id)) {
			popularCandidates.push(fallbackPost);
			seenPopular.add(fallbackPost.id);
		}
	}
	for (const fallbackPost of candidatePosts) {
		if (popularCandidates.length >= 3) break;
		if (!seenPopular.has(fallbackPost.id)) {
			popularCandidates.push(fallbackPost);
			seenPopular.add(fallbackPost.id);
		}
	}

	const popularPosts = popularCandidates.map((p) => ({
		post: p,
		categories: (allCatsByEntry.get(p.data.id) ?? []).map((c) => ({
			slug: c.slug,
			label: c.label,
		})),
		tags: (allTagsByEntry.get(p.data.id) ?? []).map((t) => ({ slug: t.slug, label: t.label })),
	}));

	return { prevPostNav, nextPostNav, otherPostsWithTags, popularPosts };
}
