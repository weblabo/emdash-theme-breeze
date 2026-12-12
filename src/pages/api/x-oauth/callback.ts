import { hasPermission } from "@emdash-cms/auth";
import type { APIRoute } from "astro";
import {
	exchangeCodeForTokens,
	resolveXCallbackUrl,
	saveTokens,
	type XOAuthEnv,
} from "../../../plugins/x-autopost/oauth2";

function htmlPage(title: string, bodyHtml: string, status = 200): Response {
	return new Response(
		`<!doctype html><html lang="ja"><meta charset="utf-8"><title>${title}</title><body style="font-family:sans-serif;max-width:600px;margin:3rem auto;padding:0 1rem;line-height:1.6;">${bodyHtml}</body></html>`,
		{ status, headers: { "Content-Type": "text/html; charset=utf-8" } },
	);
}

export const GET: APIRoute = async ({ url, locals, cookies }) => {
	if (locals.user && !hasPermission(locals.user, "plugins:manage")) return new Response(null, { status: 403 });
	if (!locals.user) {
		return htmlPage(
			"認証エラー",
			`<h1>管理画面へのログインが必要です</h1><p><a href="/_emdash/admin">EmDash 管理画面</a> にログインしてからやり直してください。</p>`,
			401,
		);
	}

	const errorParam = url.searchParams.get("error");
	if (errorParam) {
		return htmlPage(
			"連携キャンセル",
			`<h1>X との連携がキャンセルまたは拒否されました</h1><p>連携を再度開始してください。</p><p><a href="/api/x-oauth/start">もう一度試す</a></p>`,
			400,
		);
	}

	const code = url.searchParams.get("code") ?? "";
	const state = url.searchParams.get("state") ?? "";
	if (!code || !state || cookies.get("__Host-x-oauth-state")?.value !== state) {
		return htmlPage("パラメータ不足", `<h1>不正なリクエストです</h1><p>code または state がありません。</p>`, 400);
	}

	const { env } = (await import("cloudflare:workers")) as { env: XOAuthEnv };
	if (!env.DB || !env.X_CLIENT_ID || !env.X_CLIENT_SECRET) {
		return htmlPage(
			"設定不足",
			`<h1>X_CLIENT_ID / X_CLIENT_SECRET が未設定です</h1>`,
			500,
		);
	}

	cookies.delete("__Host-x-oauth-state", { path: "/" });
	const stateRow = await env.DB.prepare(
		"DELETE FROM _breeze_x_oauth_state WHERE state = ?1 RETURNING code_verifier, created_at",
	)
		.bind(JSON.stringify([locals.user.id, state]))
		.first<{ code_verifier: string; created_at: number }>();

	if (!stateRow || Date.now() - stateRow.created_at > 15 * 60 * 1000) {
		return htmlPage(
			"期限切れ",
			`<h1>認証セッションが無効または期限切れです</h1><p><a href="/api/x-oauth/start">もう一度連携を開始する</a></p>`,
			400,
		);
	}

	try {
		const tokenRes = await exchangeCodeForTokens({
			code,
			codeVerifier: stateRow.code_verifier,
			clientId: env.X_CLIENT_ID,
			clientSecret: env.X_CLIENT_SECRET,
			redirectUri: resolveXCallbackUrl(url.origin, env.SITE_URL),
		});

		if (!tokenRes.access_token || !tokenRes.refresh_token) {
			throw new Error("access_token または refresh_token が返されませんでした（offline.access スコープを確認してください）");
		}

		let xUsername: string | null = null;
		try {
			const meRes = await fetch("https://api.x.com/2/users/me", {
				headers: { Authorization: `Bearer ${tokenRes.access_token}` },
			});
			if (meRes.ok) {
				const meJson = (await meRes.json()) as { data?: { username?: string } };
				xUsername = meJson.data?.username ?? null;
			}
		} catch {
			// Optional metadata lookup
		}

		await saveTokens(env.DB, {
			accessToken: tokenRes.access_token,
			refreshToken: tokenRes.refresh_token,
			expiresIn: tokenRes.expires_in ?? 7200,
			scope: tokenRes.scope,
			xUsername,
		});

		const accountLabel = xUsername ? `@${xUsername}` : "X アカウント";
		return htmlPage(
			"X 連携完了",
			`<h1>X との連携が完了しました</h1><p><strong>${accountLabel.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</strong> のアクセストークンとリフレッシュトークンを保存しました。</p><p>今後は記事公開時に <code>Xに自動投稿する</code> がオンの場合、自動で X に投稿されます。</p><p><a href="/_emdash/admin">EmDash 管理画面へ戻る</a></p>`,
		);
	} catch {
		return htmlPage(
			"X 連携エラー",
			`<h1>トークン取得に失敗しました</h1><pre style="background:#f5f5f5;padding:1rem;overflow:auto;">連携設定を確認してください。</pre><p><a href="/api/x-oauth/start">もう一度試す</a></p>`,
			500,
		);
	}
};
