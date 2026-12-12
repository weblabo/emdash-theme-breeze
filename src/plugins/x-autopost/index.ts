import { fileURLToPath } from "node:url";
import type { PluginDescriptor } from "emdash";

const toPosixPath = (url: URL) => fileURLToPath(url).replace(/\\/g, "/");

export function breezeXAutopostPlugin(): PluginDescriptor {
	return {
		id: "breeze-x-autopost",
		displayName: "X自動投稿",
		version: "0.1.0",
		format: "native",
		entrypoint: toPosixPath(new URL("./plugin.ts", import.meta.url)),
		capabilities: ["content:read"],
	};
}
