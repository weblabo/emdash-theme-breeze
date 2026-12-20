import { Resvg } from "@cf-wasm/resvg";
import satori, { init as initSatori } from "satori/standalone";
import layoutWasm from "satori/layout.wasm";

let satoriInitPromise: Promise<typeof satori> | null = null;

function ensureSatori(): Promise<typeof satori> {
	if (!satoriInitPromise) {
		satoriInitPromise = (async () => {
			await initSatori(layoutWasm);
			return satori;
		})();
	}
	return satoriInitPromise;
}

export interface OgImageOptions {
	title: string;
	siteTitle: string;
	category?: string;
	dateText?: string;
	domainText?: string;
}

const GOOGLE_FONTS_TTF_UA =
	"Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1 (KHTML, like Gecko) Version/5.0.5 Safari/533.21.1";

async function fetchGoogleFontTtf(weight: 500 | 700, text: string): Promise<ArrayBuffer> {
	const uniqueChars = Array.from(new Set(text + "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.-/: ()")).join("");
	const cssUrl = `https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@${weight}&text=${encodeURIComponent(uniqueChars)}`;
	const cssRes = await fetch(cssUrl, {
		headers: {
			"User-Agent": GOOGLE_FONTS_TTF_UA,
		},
	});
	if (!cssRes.ok) {
		throw new Error(`Google Fonts CSS fetch failed: ${cssRes.status}`);
	}
	const css = await cssRes.text();
	const match = css.match(/src:\s*url\(([^)]+)\)/);
	if (!match?.[1]) {
		throw new Error("Could not extract font URL from Google Fonts CSS");
	}
	const fontRes = await fetch(match[1]);
	if (!fontRes.ok) {
		throw new Error(`Google Font binary fetch failed: ${fontRes.status}`);
	}
	return fontRes.arrayBuffer();
}

function getTitleFontSize(title: string): number {
	const len = [...title].length;
	if (len > 48) return 40;
	if (len > 34) return 46;
	if (len > 22) return 52;
	return 58;
}

export async function generateOgPng(options: OgImageOptions): Promise<Uint8Array> {
	const title = options.title.trim() || options.siteTitle;
	const siteTitle = options.siteTitle.trim() || "Blog";
	const category = options.category?.trim() || "";
	const dateText = options.dateText?.trim() || "";
	const domainText = options.domainText?.trim() || "";

	const allText = `${title}${siteTitle}${category}${dateText}${domainText}`;
	const fontBold = await fetchGoogleFontTtf(700, allText);

	const titleFontSize = getTitleFontSize(title);

	const vdom = {
		type: "div",
		props: {
			style: {
				width: "1200px",
				height: "630px",
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: "#f3f5f8",
				padding: "36px",
				fontFamily: '"Noto Sans JP"',
			},
			children: {
				type: "div",
				props: {
					style: {
						width: "100%",
						height: "100%",
						display: "flex",
						flexDirection: "column",
						justifyContent: "space-between",
						backgroundColor: "#ffffff",
						border: "1px solid #d8e0e8",
						borderRadius: "16px",
						borderLeft: "10px solid #2c425c",
						padding: "44px 52px",
					},
					children: [
						{
							type: "div",
							props: {
								style: {
									display: "flex",
									alignItems: "center",
									justifyContent: "space-between",
									width: "100%",
								},
								children: [
									category
										? {
												type: "div",
												props: {
													style: {
														display: "flex",
														alignItems: "center",
														backgroundColor: "#2c425c",
														color: "#ffffff",
														fontSize: "22px",
														fontWeight: 700,
														padding: "8px 22px",
														borderRadius: "999px",
													},
													children: category,
												},
											}
										: {
												type: "div",
												props: {
													style: {
														display: "flex",
														alignItems: "center",
														backgroundColor: "#eef2f6",
														color: "#2c425c",
														fontSize: "22px",
														fontWeight: 700,
														padding: "8px 22px",
														borderRadius: "999px",
													},
													children: siteTitle,
												},
											},
									dateText
										? {
												type: "div",
												props: {
													style: {
														display: "flex",
														fontSize: "22px",
														fontWeight: 500,
														color: "#595959",
													},
													children: dateText,
												},
											}
										: {
												type: "div",
												props: {
													style: { display: "flex" },
													children: "",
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
									flexGrow: 1,
									paddingTop: "16px",
									paddingBottom: "16px",
								},
								children: {
									type: "div",
									props: {
										style: {
											display: "flex",
											fontSize: `${titleFontSize}px`,
											fontWeight: 700,
											lineHeight: 1.38,
											color: "#111827",
											wordBreak: "break-word",
										},
										children: title,
									},
								},
							},
						},
						{
							type: "div",
							props: {
								style: {
									display: "flex",
									alignItems: "center",
									justifyContent: "space-between",
									width: "100%",
									paddingTop: "24px",
									borderTop: "1px solid #e5e7eb",
								},
								children: [
									{
										type: "div",
										props: {
											style: {
												display: "flex",
												alignItems: "center",
												gap: "14px",
											},
											children: [
												{
													type: "div",
													props: {
														style: {
															display: "flex",
															alignItems: "center",
															justifyContent: "center",
															width: "36px",
															height: "36px",
															borderRadius: "8px",
															backgroundColor: "#2c425c",
															color: "#ffffff",
															fontSize: "20px",
															fontWeight: 700,
														},
														children: Array.from(siteTitle)[0]?.toUpperCase() || "B",
													},
												},
												{
													type: "div",
													props: {
														style: {
															display: "flex",
															fontSize: "28px",
															fontWeight: 700,
															color: "#243850",
														},
														children: siteTitle,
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
												fontSize: "22px",
												fontWeight: 500,
												color: "#595959",
											},
											children: domainText,
										},
									},
								],
							},
						},
					],
				},
			},
		},
	};

	const satori = await ensureSatori();

	const svg = await satori(vdom as never, {
		width: 1200,
		height: 630,
		fonts: [
			{
				name: "Noto Sans JP",
				data: fontBold,
				weight: 700,
				style: "normal",
			},
		],
	});

	const resvg = await Resvg.async(svg);
	return resvg.render().asPng();
}
