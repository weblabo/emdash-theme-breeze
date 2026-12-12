import { hasPermission } from "@emdash-cms/auth";
import type { APIRoute } from "astro";
import {
	createCodeChallenge,
	generateRandomBase64Url,
	resolveXCallbackUrl,
	X_OAUTH_SCOPES,
	type XOAuthEnv,
} from "../../../plugins/x-autopost/oauth2";

export const GET: APIRoute = async ({ url, locals, cookies }) => {
	if (locals.user && !hasPermission(locals.user, "plugins:manage")) return new Response(null, { status: 403 });
	if (!locals.user) {
		return new Response(
			`<!doctype html><html lang="ja"><meta charset="utf-8"><title>認証が必要です</title><body style="font-family:sans-serif;padding:2rem;"><h1>管理画面へのログインが必要です</h1><p>先に <a href="/_emdash/admin">EmDash 管理画面</a> にログインしてから、もう一度この URL を開いてください。</p></body></html>`,
			{ status: 401, headers: { "Content-Type": "text/html; charset=utf-8" } },
		);
	}

	const { env } = (await import("cloudflare:workers")) as { env: XOAuthEnv };
	if (!env.DB || !env.X_CLIENT_ID) {
		return new Response(
			`<!doctype html><html lang="ja"><meta charset="utf-8"><title>設定不足</title><body style="font-family:sans-serif;padding:2rem;"><h1>X_CLIENT_ID が未設定です</h1><p><code>npx wrangler secret put X_CLIENT_ID</code> と <code>X_CLIENT_SECRET</code> を設定してから再度アクセスしてください。</p></body></html>`,
			{ status: 500, headers: { "Content-Type": "text/html; charset=utf-8" } },
		);
	}

	const state = generateRandomBase64Url(24);
	const codeVerifier = generateRandomBase64Url(48);
	const codeChallenge = await createCodeChallenge(codeVerifier);

	// Clean up expired states (> 15 minutes) and save new state
	const cutoff = Date.now() - 15 * 60 * 1000;
	await env.DB.prepare("DELETE FROM _breeze_x_oauth_state WHERE created_at < ?1")
		.bind(cutoff)
		.run();
	await env.DB.prepare(
		"INSERT INTO _breeze_x_oauth_state (state, code_verifier, created_at) VALUES (?1, ?2, ?3)",
	)
		.bind(JSON.stringify([locals.user.id, state]), codeVerifier, Date.now())
		.run();

	const authUrl = new URL("https://x.com/i/oauth2/authorize");
	authUrl.searchParams.set("response_type", "code");
	authUrl.searchParams.set("client_id", env.X_CLIENT_ID);
	authUrl.searchParams.set("redirect_uri", resolveXCallbackUrl(url.origin, env.SITE_URL));
	authUrl.searchParams.set("scope", X_OAUTH_SCOPES);
	authUrl.searchParams.set("state", state);
	authUrl.searchParams.set("code_challenge", codeChallenge);
	authUrl.searchParams.set("code_challenge_method", "S256");

	cookies.set("__Host-x-oauth-state", state, { path: "/", secure: true, httpOnly: true, sameSite: "lax", maxAge: 900 });
	return Response.redirect(authUrl.toString(), 302);
};
