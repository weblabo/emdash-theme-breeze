import { definePlugin } from "emdash";
import { auditOptions, pluginId } from "./settings";
const toggle = (label: string, enabled = true) => ({ type: "boolean" as const, label, default: enabled });

export function createPlugin() {
	return definePlugin({
		id: pluginId, version: "1.0.0",
		routes: {
            start: {
                permission: "plugins:manage", methods: ["POST"],
                handler: async (ctx) => {
                    const { env } = await import("cloudflare:workers");
                    const db = (env as unknown as { DB:D1Database }).DB;
                    const settings = Object.fromEntries((await ctx.settings.list()).map(({key,value})=>[key,value]));
                    const options = auditOptions(settings);
                    if (!options.scan.length) throw new Error("スキャン対象を選択してください");
                    const run = crypto.randomUUID();
                    await db.batch([
                        db.prepare("INSERT INTO audit_batch(id,run,options) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET run=excluded.run,options=excluded.options,lease=0,owner=NULL WHERE remaining=0").bind(run,JSON.stringify(options)),
                        db.prepare("DELETE FROM audit_page WHERE EXISTS(SELECT 1 FROM audit_batch WHERE run=?)").bind(run),
                        db.prepare("INSERT INTO audit_page(collection,slug,title) SELECT collection,slug,title FROM (SELECT 'posts' AS collection,slug,title FROM ec_posts WHERE status='published' AND deleted_at IS NULL UNION ALL SELECT 'pages',slug,title FROM ec_pages WHERE status='published' AND deleted_at IS NULL) WHERE EXISTS(SELECT 1 FROM audit_batch WHERE run=?) ORDER BY collection,slug").bind(run),
                        db.prepare("UPDATE audit_batch SET remaining=(SELECT count(*) FROM audit_page) WHERE run=?").bind(run)
                    ]);
                    return { accepted:true };
                }
            },
            findings: {
                permission:"plugins:manage", methods:["GET"],
                handler:async (ctx) => {
                    const { env } = await import("cloudflare:workers");
                    const db=(env as unknown as { DB:D1Database }).DB;
                    const params=new URL(ctx.request.url).searchParams;
                    const row=await db.prepare("SELECT findings FROM audit_page WHERE id=? AND done=1 AND EXISTS(SELECT 1 FROM audit_batch WHERE run=?)").bind(Number(params.get("id")),params.get("run")).first<{findings:string}>();
                    if (!row) throw new Error("診断結果が更新されました");
                    return {findings:JSON.parse(row.findings)};
                }
            },
            progress: {
                permission:"plugins:manage", methods:["GET"],
                handler:async (ctx) => {
                    const { env } = await import("cloudflare:workers");
                    const db = (env as unknown as { DB:D1Database }).DB;
                    const params=new URL(ctx.request.url).searchParams;
                    const filter=params.get("filter");
                    const condition=filter==="violations"?" AND violations>0":filter==="review"?" AND review>0":filter==="none"?" AND violations=0 AND error IS NULL":"";
                    const [state,counts,matched,rows] = await db.batch([
                        db.prepare("SELECT b.run,b.remaining,b.lease,t.started,t.finished FROM audit_batch b LEFT JOIN audit_times t ON t.run=b.run WHERE b.id=1"),
                        db.prepare("SELECT count(*) AS total,count(CASE WHEN done=1 THEN 1 END) AS completed,count(error) AS failures FROM audit_page"),
                        db.prepare("SELECT count(*) AS n FROM audit_page WHERE done=1"+condition),
                        db.prepare("SELECT id,collection,slug,title,violations,review,error FROM audit_page WHERE done=1"+condition+" ORDER BY id LIMIT 50 OFFSET ?").bind(50*Math.max(0,(Number(params.get("page"))||1)-1))
                    ]);
                    const matchedCount = (matched.results[0] as { n?: number } | undefined)?.n ?? 0;
                    const mappedRows = (rows.results as Array<Record<string, unknown>>).map((row) => ({
                        ...row,
                        path: "/" + row.collection + "/" + encodeURIComponent(String(row.slug)),
                    }));
                    return { state: state.results[0], counts: counts.results[0], matched: matchedCount, rows: mappedRows };
                }
            },
			targets: {
				permission: "plugins:manage",
				methods: ["GET"],
				handler: async (ctx) => {
					const { env } = await import("cloudflare:workers");
					const db = (env as unknown as { DB: D1Database }).DB;
					const { results: entries } = await db.prepare(`
						SELECT 'posts' AS collection, slug, title FROM ec_posts WHERE status = 'published' AND deleted_at IS NULL
						UNION ALL
						SELECT 'pages' AS collection, slug, title FROM ec_pages WHERE status = 'published' AND deleted_at IS NULL
						ORDER BY collection, slug
					`).all();
					const settings = Object.fromEntries((await ctx.settings.list()).map(({key, value}) => [key, value]));
					return { entries, options: auditOptions(settings) };
				},
			},
		},
		admin: { entry: "./admin.tsx", pages: [{ path: "/check", label: "アクセシビリティ一括チェック", icon: "check" }], settingsSchema: {
			wcag20: toggle("スキャン対象：WCAG 2.0 A/AA"),
			wcag21: toggle("スキャン対象：WCAG 2.1 A/AA（追加分）"),
			wcag22: toggle("スキャン対象：WCAG 2.2 A/AA（追加分）"),
			practices: toggle("スキャン対象：Best Practice"),
			aaa: toggle("スキャン対象：WCAG AAA（任意）", false),
			showA: toggle("結果一覧に表示：A"),
			showAA: toggle("結果一覧に表示：AA"),
			showAAA: toggle("結果一覧に表示：AAA"),
			showPractices: toggle("結果一覧に表示：Best Practice"),
			results: { type: "select", label: "診断結果に表示する項目", default: "all", options: [
				{ value: "all", label: "違反＋要確認" }, { value: "violations", label: "違反のみ" },
			] },
		} },
	});
}
export default createPlugin;
