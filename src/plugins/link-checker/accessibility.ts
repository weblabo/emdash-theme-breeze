type EntryNode = Record<string, unknown>;

function nodes(value: unknown): EntryNode[] {
	return Array.isArray(value) ? value.filter(item => item && typeof item === "object") : [];
}

export function checkAccessibility(raw: string | null): string[] {
	let blocks: unknown;
	try {
		blocks = JSON.parse(raw ?? "[]");
	} catch {
		return ["本文データを読み取れませんでした。プレビューで確認してください。"];
	}
	if (!Array.isArray(blocks)) return ["本文の形式を確認できません。プレビューで確認してください。"];
	const issues: string[] = [];
	let previousLevel = 1; // The template renders the entry title as H1.
	for (const [index, block] of blocks.entries()) {
		if (!block || typeof block !== "object") continue;
		const location = `本文の${index + 1}ブロック目`;
		if (block._type === "image" && !String(block.alt ?? "").trim()) {
			issues.push(`${location}の画像：内容を伝える画像には代替テキストを入力してください。装飾画像は空欄で構いません。`);
		}
		if (block._type !== "block") continue;
		const spans = nodes(block.children);
		const text = spans.map(span => typeof span.text === "string" ? span.text : "").join("").trim();
		if (/^h[1-6]$/.test(block.style)) {
			const level = Number(block.style[1]);
			const heading = `${location}の見出し「${text.slice(0, 40)}」`;
			if (!text) issues.push(`${location}に空の見出しがあります。見出し名を入力するか削除してください。`);
			if (level === 1) issues.push(`${heading}：記事タイトルがH1です。本文の大見出しにはH2を使ってください。`);
			if (level > previousLevel + 1) issues.push(`${heading}：H${previousLevel}からH${level}に飛んでいます。見出しの階層を確認してください。`);
			previousLevel = level;
		}
		for (const link of nodes(block.markDefs)) {
			if (link._type !== "link" || typeof link._key !== "string") continue;
			const marked = spans.filter(span => Array.isArray(span.marks) && span.marks.includes(link._key));
			if (!marked.length || marked.some(span => span._type && span._type !== "span")) continue;
			const label = marked.map(span => span.text ?? "").join("").trim();
			if (!label || /^(こちら|ここ|詳細|詳しくはこちら|click here|read more)$/i.test(label)) {
				issues.push(`${location}のリンク「${label || "空欄"}」：文脈からリンク先が分かるか確認してください。`);
			}
		}
	}
	return issues;
}