import { processAudit } from "./plugins/preview-audit/runner";
import handler, {
	createScheduledHandler,
	EmDashRoom,
	EmDashRoomSite,
	PluginBridge,
} from "@emdash-cms/cloudflare/worker";

export { EmDashRoom, EmDashRoomSite, PluginBridge };

export default {
	...handler,
	async fetch(request, env, ctx) {
		const url = new URL(request.url);
		if (
			url.pathname === "/.well-known/security.txt" &&
			(request.method === "GET" || request.method === "HEAD")
		) {
			const configuredOrigin =
				typeof (env as Env & { SITE_URL?: string }).SITE_URL === "string"
					? (env as Env & { SITE_URL?: string }).SITE_URL!.trim().replace(/\/+$/, "")
					: "";
			const origin = configuredOrigin || url.origin;
			const body = [
				`Contact: ${origin}/contact`,
				"Expires: 2027-12-31T14:59:59.000Z",
				"Preferred-Languages: ja, en",
				`Canonical: ${origin}/.well-known/security.txt`,
				"",
			].join("\n");
			return new Response(request.method === "HEAD" ? null : body, {
				status: 200,
				headers: {
					"Content-Type": "text/plain; charset=utf-8",
					"Cache-Control": "public, max-age=86400",
				},
			});
		}

		const match = /^\/hero\/random-(640|960|1280|1440|1792|2172)\.webp$/.exec(url.pathname);
		if (!match || (request.method !== "GET" && request.method !== "HEAD")) {
			return handler.fetch(request, env, ctx);
		}

		const names = ["desk-hd", "window-prism", "lightning"];
		const name = names[Math.floor(Math.random() * names.length)];
		url.pathname = "/hero/" + name + "-" + match[1] + ".webp";
		const asset = await (env as Env & { ASSETS: Fetcher }).ASSETS.fetch(new Request(url, { method: request.method }));
		const response = new Response(asset.body, asset);
		response.headers.set("Cache-Control", "private, no-store");
		return response;
	},
	async scheduled(event, env, ctx) {
        ctx.waitUntil(processAudit(env));
        await createScheduledHandler()(event, env, ctx);
    },
} satisfies ExportedHandler<Env>;
