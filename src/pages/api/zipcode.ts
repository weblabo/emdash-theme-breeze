import type { APIRoute } from "astro";

interface ZipCloudResult {
	address1?: string;
	address2?: string;
	address3?: string;
}

interface ZipCloudResponse {
	status?: number;
	message?: string | null;
	results?: ZipCloudResult[] | null;
}

export const GET: APIRoute = async ({ request, url }) => {
	const raw = url.searchParams.get("zipcode") ?? "";
	const digits = raw.replace(/\D/g, "");
	if (digits.length !== 7) {
		return new Response(
			JSON.stringify({ ok: false, error: "7桁の郵便番号を入力してください。" }),
			{
				status: 400,
				headers: { "Content-Type": "application/json; charset=utf-8" },
			},
		);
	}

	try {
		const { env } = await import("cloudflare:workers");
		const client = request.headers.get("CF-Connecting-IP");
		if (client && env.ZIPCODE_LIMIT && !(await env.ZIPCODE_LIMIT.limit({ key: client })).success) {
			return new Response(
				JSON.stringify({ ok: false, error: "リクエストが多すぎます。しばらくしてから再度お試しください。" }),
				{
					status: 429,
					headers: { "Content-Type": "application/json; charset=utf-8" },
				},
			);
		}
	} catch {
		// Ignore outside Workers runtime
	}

	try {
		const res = await fetch(
			`https://zipcloud.ibsnet.co.jp/api/search?zipcode=${encodeURIComponent(digits)}`,
		);
		if (!res.ok) {
			throw new Error(`ZipCloud HTTP ${res.status}`);
		}
		const data = (await res.json()) as ZipCloudResponse;
		const first = data.results?.[0];
		if (!first) {
			return new Response(
				JSON.stringify({ ok: false, error: "該当する住所が見つかりませんでした。" }),
				{
					status: 404,
					headers: { "Content-Type": "application/json; charset=utf-8" },
				},
			);
		}

		const prefCity = `${first.address1 ?? ""}${first.address2 ?? ""}${first.address3 ?? ""}`;
		return new Response(
			JSON.stringify({
				ok: true,
				zipcode: `${digits.slice(0, 3)}-${digits.slice(3)}`,
				prefCity,
			}),
			{
				status: 200,
				headers: {
					"Content-Type": "application/json; charset=utf-8",
					"Cache-Control": "public, max-age=86400",
				},
			},
		);
	} catch (err) {
		console.error("[zipcode] Lookup failed:", err);
		return new Response(
			JSON.stringify({ ok: false, error: "住所の取得に失敗しました。手入力してください。" }),
			{
				status: 502,
				headers: { "Content-Type": "application/json; charset=utf-8" },
			},
		);
	}
};
