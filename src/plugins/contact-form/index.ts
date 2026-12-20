import { fileURLToPath } from "node:url";
import type { PluginDescriptor } from "emdash";

const toPosixPath = (url: URL) => fileURLToPath(url).replace(/\\/g, "/");

export function breezeContactPlugin(): PluginDescriptor {
	return {
		id: "breeze-contact",
		displayName: "お問い合わせフォーム",
		description: "管理画面からお問い合わせフォームの項目・文言・受信一覧を編集・管理します。",
		version: "0.2.0",
		format: "native",
		entrypoint: toPosixPath(new URL("./plugin.ts", import.meta.url)),
		adminEntry: toPosixPath(new URL("./admin.tsx", import.meta.url)),
		adminPages: [{ path: "/form", label: "フォーム管理", icon: "mail" }],
	};
}
