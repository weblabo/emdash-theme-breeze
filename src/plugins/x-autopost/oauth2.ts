export interface XOAuthEnv {
	DB?: D1Database;
	SITE_URL?: string;
	X_CLIENT_ID?: string;
	X_CLIENT_SECRET?: string;
}

interface StoredTokenRow {
	access_token: string;
	refresh_token: string;
	expires_at: number;
	scope: string | null;
	x_username: string | null;
}

interface TokenResponse {
	token_type?: string;
	expires_in?: number;
	access_token?: string;
	scope?: string;
	refresh_token?: string;
}

export const X_OAUTH_SCOPES = "tweet.read tweet.write users.read offline.access";

export function resolveXCallbackUrl(origin: string, configuredSiteUrl?: string): string {
	const base = (configuredSiteUrl?.trim() || origin).replace(/\/+$/, "");
	return `${base}/api/x-oauth/callback`;
}

function toBase64Url(bytes: Uint8Array): string {
	let binary = "";
	for (const b of bytes) {
		binary += String.fromCharCode(b);
	}
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function generateRandomBase64Url(byteLength = 32): string {
	const bytes = new Uint8Array(byteLength);
	crypto.getRandomValues(bytes);
	return toBase64Url(bytes);
}

export async function createCodeChallenge(verifier: string): Promise<string> {
	const data = new TextEncoder().encode(verifier);
	const digest = await crypto.subtle.digest("SHA-256", data);
	return toBase64Url(new Uint8Array(digest));
}

function buildBasicAuthHeader(clientId: string, clientSecret: string): string {
	const credentials = `${clientId}:${clientSecret}`;
	const bytes = new TextEncoder().encode(credentials);
	let binary = "";
	for (const b of bytes) {
		binary += String.fromCharCode(b);
	}
	return `Basic ${btoa(binary)}`;
}

export async function exchangeCodeForTokens(params: {
	code: string;
	codeVerifier: string;
	clientId: string;
	clientSecret: string;
	redirectUri: string;
}): Promise<TokenResponse> {
	const body = new URLSearchParams({
		code: params.code,
		grant_type: "authorization_code",
		client_id: params.clientId,
		redirect_uri: params.redirectUri,
		code_verifier: params.codeVerifier,
	});

	const res = await fetch("https://api.x.com/2/oauth2/token", {
		method: "POST",
		headers: {
			"Content-Type": "application/x-www-form-urlencoded",
			Authorization: buildBasicAuthHeader(params.clientId, params.clientSecret),
		},
		body: body.toString(),
	});

	if (!res.ok) {
		const errText = await res.text();
		throw new Error(`X OAuth token exchange failed (${res.status}): ${errText}`);
	}

	return (await res.json()) as TokenResponse;
}

export async function refreshAccessToken(params: {
	refreshToken: string;
	clientId: string;
	clientSecret: string;
}): Promise<TokenResponse> {
	const body = new URLSearchParams({
		refresh_token: params.refreshToken,
		grant_type: "refresh_token",
		client_id: params.clientId,
	});

	const res = await fetch("https://api.x.com/2/oauth2/token", {
		method: "POST",
		headers: {
			"Content-Type": "application/x-www-form-urlencoded",
			Authorization: buildBasicAuthHeader(params.clientId, params.clientSecret),
		},
		body: body.toString(),
	});

	if (!res.ok) {
		const errText = await res.text();
		throw new Error(`X OAuth token refresh failed (${res.status}): ${errText}`);
	}

	return (await res.json()) as TokenResponse;
}

export async function saveTokens(
	db: D1Database,
	tokens: {
		accessToken: string;
		refreshToken: string;
		expiresIn: number;
		scope?: string;
		xUsername?: string | null;
	},
): Promise<void> {
	const expiresAt = Date.now() + Math.max(60, tokens.expiresIn) * 1000;
	await db
		.prepare(
			`INSERT INTO _breeze_x_oauth
			   (id, access_token, refresh_token, expires_at, scope, x_username, updated_at)
			 VALUES ('default', ?1, ?2, ?3, ?4, ?5, CURRENT_TIMESTAMP)
			 ON CONFLICT(id) DO UPDATE SET
			   access_token = excluded.access_token,
			   refresh_token = excluded.refresh_token,
			   expires_at = excluded.expires_at,
			   scope = excluded.scope,
			   x_username = COALESCE(excluded.x_username, _breeze_x_oauth.x_username),
			   updated_at = CURRENT_TIMESTAMP`,
		)
		.bind(
			tokens.accessToken,
			tokens.refreshToken,
			expiresAt,
			tokens.scope ?? null,
			tokens.xUsername ?? null,
		)
		.run();
}

export async function getValidXAccessToken(env: XOAuthEnv): Promise<string | null> {
	if (!env.DB || !env.X_CLIENT_ID || !env.X_CLIENT_SECRET) {
		return null;
	}

	const row = await env.DB.prepare(
		"SELECT access_token, refresh_token, expires_at, scope, x_username FROM _breeze_x_oauth WHERE id = 'default' LIMIT 1",
	).first<StoredTokenRow>();

	if (!row?.access_token) {
		return null;
	}

	// Still valid for at least 60 seconds
	if (row.expires_at > Date.now() + 60_000) {
		return row.access_token;
	}

	if (!row.refresh_token) {
		return null;
	}

	const refreshed = await refreshAccessToken({
		refreshToken: row.refresh_token,
		clientId: env.X_CLIENT_ID,
		clientSecret: env.X_CLIENT_SECRET,
	});

	if (!refreshed.access_token) {
		return null;
	}

	await saveTokens(env.DB, {
		accessToken: refreshed.access_token,
		refreshToken: refreshed.refresh_token ?? row.refresh_token,
		expiresIn: refreshed.expires_in ?? 7200,
		scope: refreshed.scope ?? row.scope ?? undefined,
		xUsername: row.x_username,
	});

	return refreshed.access_token;
}
