import { fileURLToPath } from "node:url";
import type { PluginDescriptor } from "emdash";

const toPosixPath = (url: URL) => fileURLToPath(url).replace(/\\/g, "/");

export function breezeXAutopostPlugin(): PluginDescriptor {
	return {
		id: "breeze-x-autopost",
		displayName: "X自動投稿",
		description: "記事公開時に X（旧 Twitter）へ自動でポストします。",
		version: "0.1.0",
		format: "native",
		entrypoint: toPosixPath(new URL("./plugin.ts", import.meta.url)),
		adminEntry: toPosixPath(new URL("./admin.tsx", import.meta.url)),
		capabilities: ["content:read"],
	};
}
