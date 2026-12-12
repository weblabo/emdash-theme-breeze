export interface TurnstileVerifyParams {
	token: string;
	secret: string;
	remoteIp?: string;
}

export interface TurnstileVerifyResult {
	ok: boolean;
	errorCodes?: string[];
}

interface TurnstileApiResponse {
	success?: boolean;
	"error-codes"?: string[];
}

const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Verify a Cloudflare Turnstile token via the Siteverify API.
 */
export async function verifyTurnstileToken({
	token,
	secret,
	remoteIp,
}: TurnstileVerifyParams): Promise<TurnstileVerifyResult> {
	const trimmedToken = token.trim();
	const trimmedSecret = secret.trim();
	if (!trimmedToken || !trimmedSecret) {
		return { ok: false, errorCodes: ["missing-input-response"] };
	}

	const body = new URLSearchParams({
		secret: trimmedSecret,
		response: trimmedToken,
	});
	if (remoteIp) {
		body.set("remoteip", remoteIp);
	}

	try {
		const res = await fetch(TURNSTILE_VERIFY_URL, {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: body.toString(),
			signal: AbortSignal.timeout(5000),
		});
		if (!res.ok) {
			return { ok: false, errorCodes: [`http-${res.status}`] };
		}
		const data = (await res.json()) as TurnstileApiResponse;
		if (data.success === true) {
			return { ok: true };
		}
		return { ok: false, errorCodes: data["error-codes"] };
	} catch {
		return { ok: false, errorCodes: ["verify-request-failed"] };
	}
}
