import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.resolve(__dirname, "..");
const ASSETS_DIR = path.join(__dirname, "eyecatch-assets");

const require = createRequire(path.join(WORKSPACE, "package.json"));
const { Resvg } = await import(
	pathToFileURL(path.join(WORKSPACE, "node_modules/@cf-wasm/resvg/dist/node.js")).href
);
const satoriMod = require("satori");
const satori = satoriMod.default ?? satoriMod;

/**
 * 15 color themes (12 mapped to current categories/tags + 3 reserved for future tags).
 */
export const THEMES = {
	// 1. 緊急情報・障害・重要警告
	red: {
		outerBg: "#dc2626",
		cardBg: "#fef2f2",
		accent: "#dc2626",
		accentText: "#ffffff",
		titleColor: "#18181b",
		borderColor: "#dc2626",
		gridColor: "rgba(220, 38, 38, 0.12)",
		brandColor: "#b91c1c",
	},
	// 2. セキュリティ（WAF・認証・SSL）
	orange: {
		outerBg: "#b45309",
		cardBg: "#fff7ed",
		accent: "#b45309",
		accentText: "#ffffff",
		titleColor: "#18181b",
		borderColor: "#b45309",
		gridColor: "rgba(234, 88, 12, 0.12)",
		brandColor: "#c2410c",
	},
	// 3. 使い方・設定・初期構築
	emerald: {
		outerBg: "#059669",
		cardBg: "#ecfdf5",
		accent: "#fde047",
		accentText: "#0f172a",
		titleColor: "#0f172a",
		borderColor: "#059669",
		gridColor: "rgba(5, 150, 105, 0.14)",
		brandColor: "#047857",
	},
	// 4. アプリ開発・GitHub・JavaScript
	navy: {
		outerBg: "#0f2942",
		cardBg: "#133554",
		accent: "#38bdf8",
		accentText: "#0f172a",
		titleColor: "#ffffff",
		borderColor: "#0f2942",
		gridColor: "rgba(56, 189, 248, 0.16)",
		brandColor: "#bae6fd",
	},
	// 5. Astro・フロントエンド・CSS・高速化
	teal: {
		outerBg: "#0f766e",
		cardBg: "#f0fdfa",
		accent: "#0f766e",
		accentText: "#ffffff",
		titleColor: "#0f172a",
		borderColor: "#0f766e",
		gridColor: "rgba(15, 118, 110, 0.14)",
		brandColor: "#0f766e",
	},
	// 6. Cloudflare・サーバー・ドメイン・DNS
	amber: {
		outerBg: "#b45309",
		cardBg: "#fffbeb",
		accent: "#b45309",
		accentText: "#ffffff",
		titleColor: "#18181b",
		borderColor: "#b45309",
		gridColor: "rgba(217, 119, 6, 0.13)",
		brandColor: "#b45309",
	},
	// 7. AI・自動化・MCP
	purple: {
		outerBg: "#6d28d9",
		cardBg: "#f5f3ff",
		accent: "#6d28d9",
		accentText: "#ffffff",
		titleColor: "#1e1b4b",
		borderColor: "#6d28d9",
		gridColor: "rgba(109, 40, 217, 0.12)",
		brandColor: "#5b21b6",
	},
	// 8. UI/UX・デザイン・フォント・アクセシビリティ
	coral: {
		outerBg: "#b45309",
		cardBg: "#fbf5eb",
		accent: "#b45309",
		accentText: "#ffffff",
		titleColor: "#18181b",
		borderColor: "#b45309",
		gridColor: "rgba(224, 99, 70, 0.12)",
		brandColor: "#c2410c",
	},
	// 9. EmDash・CMS（設計・管理機能）
	slate: {
		outerBg: "#476c9b",
		cardBg: "#eef3f8",
		accent: "#33527a",
		accentText: "#ffffff",
		titleColor: "#0f172a",
		borderColor: "#476c9b",
		gridColor: "rgba(71, 108, 155, 0.15)",
		brandColor: "#33527a",
	},
	// 10. SEO・AIO・アクセス解析・検索
	sky: {
		outerBg: "#476c9b",
		cardBg: "#eef3f8",
		accent: "#33527a",
		accentText: "#ffffff",
		titleColor: "#0f172a",
		borderColor: "#476c9b",
		gridColor: "rgba(71, 108, 155, 0.15)",
		brandColor: "#33527a",
	},
	// 11. レビュー・書籍・ガジェット・ゲーム
	rose: {
		outerBg: "#be185d",
		cardBg: "#fdf2f8",
		accent: "#be185d",
		accentText: "#ffffff",
		titleColor: "#18181b",
		borderColor: "#be185d",
		gridColor: "rgba(190, 24, 93, 0.12)",
		brandColor: "#9d174d",
	},
	// 12. お知らせ・考察・雑記・Tips（標準）
	charcoal: {
		outerBg: "#18181b",
		cardBg: "#f4f4f5",
		accent: "#18181b",
		accentText: "#ffffff",
		titleColor: "#18181b",
		borderColor: "#18181b",
		gridColor: "rgba(24, 24, 27, 0.11)",
		brandColor: "#27272a",
	},
	// 13-15. 予備カラー（今後のタグ拡張用）
	lime: {
		outerBg: "#4d7c0f",
		cardBg: "#f7fee7",
		accent: "#4d7c0f",
		accentText: "#ffffff",
		titleColor: "#1a2e05",
		borderColor: "#4d7c0f",
		gridColor: "rgba(77, 124, 15, 0.13)",
		brandColor: "#3f6212",
	},
	indigo: {
		outerBg: "#3730a3",
		cardBg: "#eef2ff",
		accent: "#3730a3",
		accentText: "#ffffff",
		titleColor: "#1e1b4b",
		borderColor: "#3730a3",
		gridColor: "rgba(55, 48, 163, 0.12)",
		brandColor: "#312e81",
	},
	gold: {
		outerBg: "#262626",
		cardBg: "#f59e0b",
		accent: "#18181b",
		accentText: "#ffffff",
		titleColor: "#18181b",
		borderColor: "#262626",
		gridColor: "rgba(24, 24, 27, 0.12)",
		brandColor: "#18181b",
	},
};

/**
 * Priority-based theme resolver from EmDash category and tag slugs.
 */
export function resolveThemeFromTaxonomies({
	categories = [],
	tags = [],
	isUrgent = false,
} = {}) {
	const catSet = new Set(categories.map((c) => c.toLowerCase()));
	const tagSet = new Set(tags.map((t) => t.toLowerCase()));

	if (isUrgent || tagSet.has("urgent") || tagSet.has("emergency")) return "red";
	if (tagSet.has("security")) return "orange";
	if (tagSet.has("ai")) return "purple";
	if (tagSet.has("seo-aio") || tagSet.has("analytics")) return "sky";
	if (tagSet.has("cloudflare") || tagSet.has("server") || tagSet.has("domain-dns")) {
		return "amber";
	}
	if (
		tagSet.has("ui-ux") ||
		tagSet.has("design") ||
		tagSet.has("font") ||
		tagSet.has("accessibility") ||
		tagSet.has("usability")
	) {
		return "coral";
	}
	if (tagSet.has("astro") || tagSet.has("frontend") || tagSet.has("css") || tagSet.has("html")) {
		return "teal";
	}
	if (tagSet.has("how-to")) return "emerald";
	if (tagSet.has("emdash") || tagSet.has("cms")) return "slate";
	if (catSet.has("development") || tagSet.has("javascript") || tagSet.has("github")) {
		return "navy";
	}
	if (
		catSet.has("books") ||
		catSet.has("gadget") ||
		catSet.has("game") ||
		tagSet.has("review") ||
		tagSet.has("desk-setup")
	) {
		return "rose";
	}
	if (catSet.has("web")) return "teal";
	return "charcoal";
}

const GOOGLE_FONTS_TTF_UA =
	"Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1 (KHTML, like Gecko) Version/5.0.5 Safari/533.21.1";

const fontCache = new Map();
async function fetchNotoBold(text) {
	const chars = Array.from(
		new Set(
			text +
				"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.-/: ()×【】「」!?・→＋＆",
		),
	)
		.sort()
		.join("");
	if (fontCache.has(chars)) return fontCache.get(chars);
	const cssUrl = `https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@700&text=${encodeURIComponent(chars)}`;
	const cssRes = await fetch(cssUrl, { headers: { "User-Agent": GOOGLE_FONTS_TTF_UA } });
	if (!cssRes.ok) throw new Error(`Font CSS error: ${cssRes.status}`);
	const css = await cssRes.text();
	const match = css.match(/src:\s*url\(([^)]+)\)/);
	if (!match?.[1]) throw new Error("No font URL found");
	const fontRes = await fetch(match[1]);
	const buf = await fontRes.arrayBuffer();
	fontCache.set(chars, buf);
	return buf;
}

export async function renderEyecatch({
	lines,
	badge,
	themeName = "charcoal",
	illuName = "ui",
	illustrationPath,
	outputPath,
}) {
	const t = THEMES[themeName] ?? THEMES.charcoal;
	const allText = `${lines.join("")}${badge}WebLabo`;
	const fontData = await fetchNotoBold(allText);

	const resolvedIllu =
		illustrationPath ?? path.join(ASSETS_DIR, `${illuName}.jpg`);
	let imgDataUri = null;
	if (resolvedIllu && fs.existsSync(resolvedIllu)) {
		const ext = path.extname(resolvedIllu).toLowerCase() === ".png" ? "png" : "jpeg";
		const b64 = fs.readFileSync(resolvedIllu).toString("base64");
		imgDataUri = `data:image/${ext};base64,${b64}`;
	}

	const maxLineLen = Math.max(...lines.map((l) => [...l].length));
	const fontSize = maxLineLen > 12 ? 50 : maxLineLen > 10 ? 56 : 64;

	const tree = {
		type: "div",
		props: {
			style: {
				width: "1200px",
				height: "675px",
				display: "flex",
				backgroundColor: t.outerBg,
				padding: "28px",
				fontFamily: "Noto Sans JP",
			},
			children: [
				{
					type: "div",
					props: {
						style: {
							width: "1138px",
							height: "613px",
							display: "flex",
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "space-between",
							backgroundColor: t.cardBg,
							backgroundImage: `linear-gradient(${t.gridColor} 1px, transparent 1px), linear-gradient(90deg, ${t.gridColor} 1px, transparent 1px)`,
							backgroundSize: "40px 40px",
							padding: "44px 48px",
							boxSizing: "border-box",
							border: `3px solid ${t.borderColor}`,
						},
						children: [
							{
								type: "div",
								props: {
									style: {
										display: "flex",
										flexDirection: "column",
										justifyContent: "space-between",
										width: "540px",
										height: "525px",
										paddingRight: "28px",
										boxSizing: "border-box",
									},
									children: [
										{
											type: "div",
											props: {
												style: { display: "flex", alignItems: "center" },
												children: [
													{
														type: "div",
														props: {
															style: {
																backgroundColor: t.accent,
																color: t.accentText,
																fontSize: "24px",
																fontWeight: 700,
																padding: "8px 20px",
																letterSpacing: "0.04em",
															},
															children: badge,
														},
													},
												],
											},
										},
										{
											type: "div",
											props: {
												style: {
													display: "flex",
													flexDirection: "column",
													gap: "10px",
													color: t.titleColor,
													fontSize: `${fontSize}px`,
													fontWeight: 700,
													lineHeight: 1.25,
													letterSpacing: "-0.02em",
												},
												children: lines.map((line) => ({
													type: "div",
													props: {
														style: { display: "flex" },
														children: line,
													},
												})),
											},
										},
										{
											type: "div",
											props: {
												style: {
													display: "flex",
													alignItems: "center",
													color: t.brandColor,
													fontSize: "22px",
													fontWeight: 700,
													letterSpacing: "0.06em",
												},
												children: "WebLabo",
											},
										},
									],
								},
							},
							{
								type: "div",
								props: {
									style: {
										display: "flex",
										alignItems: "center",
										justifyContent: "center",
										width: "460px",
										height: "460px",
										boxSizing: "border-box",
										backgroundColor: "#ffffff",
										border: `3px solid ${t.borderColor}`,
										padding: "16px",
										flexShrink: 0,
									},
									children: imgDataUri
										? [
												{
													type: "img",
													props: {
														src: imgDataUri,
														style: {
															width: "100%",
															height: "100%",
															objectFit: "contain",
														},
													},
												},
											]
										: [],
								},
							},
						],
					},
				},
			],
		},
	};

	const svg = await satori(tree, {
		width: 1200,
		height: 675,
		fonts: [{ name: "Noto Sans JP", data: fontData, weight: 700, style: "normal" }],
	});

	const resvg = new Resvg(svg, { fitTo: { mode: "width", value: 1200 } });
	const pngData = resvg.render().asPng();
	fs.mkdirSync(path.dirname(outputPath), { recursive: true });
	fs.writeFileSync(outputPath, pngData);
	return outputPath;
}

// Optional CLI usage:
// node scripts/eyecatch-generator.mjs --title="行1|行2|行3" --badge="セキュリティ" --tags="security" --illu="waf" --out="eyecatch.png"
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const args = Object.fromEntries(
		process.argv
			.slice(2)
			.filter((a) => a.startsWith("--") && a.includes("="))
			.map((a) => {
				const [k, ...v] = a.slice(2).split("=");
				return [k, v.join("=")];
			}),
	);
	if (args.title && args.out) {
		const themeName =
			args.theme ||
			resolveThemeFromTaxonomies({
				categories: args.categories ? args.categories.split(",") : [],
				tags: args.tags ? args.tags.split(",") : [],
				isUrgent: args.urgent === "true",
			});
		await renderEyecatch({
			lines: args.title.split("|"),
			badge: args.badge || "WebLabo",
			themeName,
			illuName: args.illu || "ui",
			outputPath: path.resolve(args.out),
		});
		console.log(`Generated ${args.out} (theme: ${themeName})`);
	}
}
