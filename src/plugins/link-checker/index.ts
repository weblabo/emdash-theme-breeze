import { fileURLToPath } from "node:url";
import type { PluginDescriptor } from "emdash";

const toPosixPath = (url: URL) => fileURLToPath(url).replace(/\\/g, "/");

export function breezeLinkCheckerPlugin(): PluginDescriptor {
	return {
		id: "breeze-link-checker",
		displayName: "リンク切れチェック",
		description: "公開記事・固定ページ内の内部リンク切れ点検と、外部リンクの分割チェック・ホワイトリスト管理を行います。",
		version: "0.2.0",
		format: "native",
		entrypoint: toPosixPath(new URL("./plugin.ts", import.meta.url)),
		adminEntry: toPosixPath(new URL("./admin.tsx", import.meta.url)),
		adminPages: [{ path: "/check", label: "リンク切れチェック", icon: "link" }],
	};
}
