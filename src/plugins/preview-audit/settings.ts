export const pluginId = "breeze-preview-audit";
export const scanGroups = {
	wcag20: ["wcag2a", "wcag2aa"],
	wcag21: ["wcag21a", "wcag21aa"],
	wcag22: ["wcag22a", "wcag22aa"],
	practices: ["best-practice"],
	aaa: ["wcag2aaa", "wcag21aaa", "wcag22aaa"],
};
const levels = {
	showA: ["wcag2a", "wcag21a", "wcag22a"],
	showAA: ["wcag2aa", "wcag21aa", "wcag22aa"],
	showAAA: scanGroups.aaa,
	showPractices: scanGroups.practices,
};
export function auditOptions(settings: Record<string, unknown>) {
	return {
		scan: Object.entries(scanGroups).flatMap(([key, tags]) =>
			(settings[key] ?? (key !== "aaa")) === true ? tags : []),
		display: Object.entries(levels).flatMap(([key, tags]) => settings[key] !== false ? tags : []),
		includeReview: settings.results !== "violations",
	};
}
