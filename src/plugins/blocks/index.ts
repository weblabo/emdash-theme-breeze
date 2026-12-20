import { fileURLToPath } from "node:url";
import type { PluginDescriptor } from "emdash";

const toPosixPath = (url: URL) => fileURLToPath(url).replace(/\\/g, "/");

export function breezeBlocksPlugin(): PluginDescriptor {
	return {
		id: "breeze-blocks",
		displayName: "Breeze 汎用ブロック",
		description: "収録ブロック: コールアウト / リンクカード / 折りたたみ",
		version: "0.2.0",
		format: "native",
		entrypoint: toPosixPath(new URL("./registry.ts", import.meta.url)),
		componentsEntry: toPosixPath(new URL("./components.ts", import.meta.url)),
	};
}
