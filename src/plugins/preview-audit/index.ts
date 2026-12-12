import { fileURLToPath } from "node:url";
import type { PluginDescriptor } from "emdash";
import { pluginId } from "./settings";

export function previewAuditPlugin(): PluginDescriptor {
	return {
		id: pluginId, displayName: "アクセシビリティ診断", version: "1.0.0",
		description: "記事・固定ページのプレビューのaxe-core診断と結果表示を設定します。",
		adminEntry: fileURLToPath(new URL("./admin.tsx", import.meta.url)).replace(/\\/g, "/"),
		adminPages: [{ path: "/check", label: "アクセシビリティ一括チェック", icon: "check" }],
		format: "native", entrypoint: fileURLToPath(new URL("./plugin.ts", import.meta.url)).replace(/\\/g, "/"),
	};
}
