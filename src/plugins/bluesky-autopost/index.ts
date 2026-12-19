import { fileURLToPath } from "node:url";
import type { PluginDescriptor } from "emdash";

const toPosixPath = (url: URL) => fileURLToPath(url).replace(/\\/g, "/");

export function breezeBlueskyAutopostPlugin(): PluginDescriptor {
	return {
		id: "breeze-bluesky-autopost",
		displayName: "Bluesky自動投稿",
		description: "記事公開時に Bluesky（AT Protocol）へ自動でポストします。",
		version: "0.1.0",
		format: "native",
		entrypoint: toPosixPath(new URL("./plugin.ts", import.meta.url)),
		adminEntry: toPosixPath(new URL("./admin.tsx", import.meta.url)),
		capabilities: ["content:read"],
	};
}
