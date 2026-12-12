import { fileURLToPath } from "node:url";
import type { PluginDescriptor } from "emdash";

const toPosixPath = (url: URL) => fileURLToPath(url).replace(/\\/g, "/");

export function breezeBlocksPlugin(): PluginDescriptor {
	return {
		id: "breeze-blocks",
		version: "0.1.0",
		format: "native",
		entrypoint: toPosixPath(new URL("./registry.ts", import.meta.url)),
		componentsEntry: toPosixPath(new URL("./components.ts", import.meta.url)),
	};
}
