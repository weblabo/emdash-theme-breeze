import { fileURLToPath } from "node:url";
import type { PluginDescriptor } from "emdash";

const toPosixPath = (url: URL) => fileURLToPath(url).replace(/\\/g, "/");

export function breezeDashboardSummaryPlugin(): PluginDescriptor {
	return {
		id: "breeze-dashboard-summary",
		displayName: "サイト運営サマリー",
		description: "ダッシュボードに下書き一覧・リンク切れチェック・アクセシビリティ診断・お問い合わせ状況を表示します。",
		version: "0.1.0",
		format: "native",
		entrypoint: toPosixPath(new URL("./plugin.ts", import.meta.url)),
		adminEntry: toPosixPath(new URL("./admin.tsx", import.meta.url)),
	};
}
