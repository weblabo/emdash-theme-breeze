/**
 * Copy text to the clipboard using the Clipboard API with a legacy fallback.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
	if (!text) return false;
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		const textarea = document.createElement("textarea");
		textarea.value = text;
		textarea.setAttribute("readonly", "");
		textarea.style.position = "fixed";
		textarea.style.opacity = "0";
		textarea.style.pointerEvents = "none";
		document.body.appendChild(textarea);
		textarea.select();
		try {
			const legacyDoc = document as unknown as {
				execCommand?: (commandId: string) => boolean;
			};
			return Boolean(legacyDoc.execCommand?.("copy"));
		} finally {
			textarea.remove();
		}
	}
}
