export function isBlockedPrivateHost(hostname: string): boolean {
	const host = hostname.toLowerCase();
	if (
		!host.includes(".") || host.endsWith(".") || host.includes(":") || /^(?:0|127|22[4-9]|23\d|24\d|25[0-5])\./.test(host) || /^100\.(?:6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\./.test(host) ||
		host === "localhost" ||
		host === "127.0.0.1" ||
		host === "::1" ||
		host === "0.0.0.0" ||
		host.endsWith(".local") ||
		host.endsWith(".internal") ||
		host.endsWith(".localhost")
	) {
		return true;
	}
	if (/^10\./.test(host)) return true;
	if (/^192\.168\./.test(host)) return true;
	if (/^169\.254\./.test(host)) return true;
	const m172 = /^172\.(\d+)\./.exec(host);
	if (m172) {
		const second = Number(m172[1]);
		if (second >= 16 && second <= 31) return true;
	}
	if (/^fc00:|^fd[0-9a-f]{2}:|^fe80:/i.test(host)) return true;
	return false;
}

export async function fetchPublicUrl(input: string, options: RequestInit): Promise<Response> {
 let url = new URL(input);
 for (let hop = 0; hop <= 5; hop++) {
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || isBlockedPrivateHost(url.hostname)) throw new Error("Unsupported destination");
  const response = await fetch(url, { ...options, redirect: "manual" });
  const next = response.headers.get("location");
  if (!next || ![301, 302, 303, 307, 308].includes(response.status)) return response;
  await response.body?.cancel();
  url = new URL(next, url);
 }
 throw new Error("Too many redirects");
}
