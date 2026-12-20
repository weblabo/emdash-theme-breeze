import "../admin-controls.css";
import { CheckHeader, ScanButton, ResultFilter } from "../check-controls";
import React, { useEffect, useState } from "react";
import { pluginId } from "./settings";

type Finding = {label:string; rule:string; detail:string; selector?:string};
type Row = {id?:number; collection:string; title:string; path:string; error?:string; violations?:number; review?:number; findings?:Finding[]};
type AuditProgress = {
    state?: { run?: string; started?: number; finished?: number; remaining: number; lease?: number };
    counts?: { total: number; completed: number; failures?: number };
    matched?: number;
    rows?: Row[];
};
async function request<T>(path:string, method="GET"): Promise<T> {
    const response=await fetch("/_emdash/api/plugins/"+pluginId+"/"+path,{method,headers:{"X-EmDash-Request":"1"},cache:"no-store"});
    if (!response.ok) throw new Error("診断情報の取得に失敗しました ("+response.status+")");
    const body = (await response.json()) as { data?: T } & T;
    return (body.data ?? body) as T;
}
function Details({row,run}:{row:Row; run?:string}) {
    const [items,setItems]=useState<Finding[]|undefined>(row.findings);
    const [error,setError]=useState("");
    async function open(event:React.SyntheticEvent<HTMLDetailsElement>) {
        if (!event.currentTarget.open || items || !run) return;
        try {
            const result = await request<{ findings?: Finding[] }>("findings?id="+row.id+"&run="+encodeURIComponent(run));
            setItems(result.findings);
            setError("");
        } catch(err){setError(String(err));}
    }
    return <details onToggle={open}><summary>指摘箇所</summary>
        {error && <p role="alert">{error}</p>}
        {!items && !error && <p>読み込み中…</p>}
        <ul>{items?.map((f,i)=><li key={i}><strong>{f.label} ・ {f.rule}</strong><p>{f.detail}</p>
            {f.selector && <a href={row.path+"#audit-target="+encodeURIComponent(f.selector)} target="_blank" rel="noreferrer">該当箇所へ移動</a>}</li>)}</ul>
    </details>;
}
const japanTime = new Intl.DateTimeFormat("ja-JP", {
    timeZone:"Asia/Tokyo", dateStyle:"short", timeStyle:"medium"
});
function ScanTiming({state}: {state:{started?:number; finished?:number; remaining:number}}) {
    const {started,finished,remaining}=state;
    return <div className="audit-timing">
        <p>開始日時（日本時間）　{started ? japanTime.format(started) : "未記録"}</p>
        <p>終了日時（日本時間）　{finished ? japanTime.format(finished) : remaining>0 ? "実行中" : "未記録"}</p>
    </div>;
}
function BatchAudit() {
    const [page,setPage]=useState(1);
    const [filter,setFilter]=useState("all");
    const [revision,refresh]=useState(0);
    const [starting,setStarting]=useState(false);
    const [data,setData]=useState<AuditProgress | null>(null);
    const [error,setError]=useState("");
    useEffect(()=>{
        let active=true;
        let timer:ReturnType<typeof setTimeout>;
        async function poll(){
            try {
                const next = await request<AuditProgress>("progress?page="+page+"&filter="+filter);
                if (active) {setData(next);setError("");}
            } catch(err) {if(active)setError(String(err));}
            if(active)timer=setTimeout(poll,10000);
        }
        void poll();
        return ()=>{active=false;clearTimeout(timer);};
    },[page,filter,revision]);
    async function scan(){
        setStarting(true);
        try {await request<unknown>("start","POST");setPage(1);setData(old=>({...old,state:{remaining:1}}));refresh(n=>n+1);}
        catch(err){setError(String(err));}
        finally{setStarting(false);}
    }
    const [legacy]=useState(()=>{try{return JSON.parse(localStorage.getItem("preview-audit:results:v1")||"null");}catch{return null;}});
    const oldRows:Row[]=!data?.state && Array.isArray(legacy?.rows)?legacy.rows:[];
    const oldFiltered=oldRows.filter(row=>filter==="all" || (!row.error && (filter==="none"?row.violations===0:filter==="review"?Number(row.review)>0:Number(row.violations)>0)));
    const total=data?.counts?.total || oldRows.length;
    const completed=data?.counts?.completed || oldRows.length;
    const matched=data?.state?(data.matched ?? 0):oldFiltered.length;
    const pageCount=Math.max(1,Math.ceil(matched/50));
    const currentPage=Math.min(page,pageCount);
    const pageRows:Row[]=data?.state?data.rows??[]:oldFiltered.slice((page-1)*50,page*50);
    const busy=starting || (data?.state?.remaining ?? 0)>0;
    const status=error || (data?.state ? ((data.state.lease ?? 0)>Date.now()+180000?"月間利用枠で一時停止中":busy?"バックグラウンドで診断中":"診断完了")+" ・ "+completed+" / "+total+" 件 ・ 診断失敗 "+(data.counts?.failures??0)+" 件":legacy?.status||"");
return <section className="plugin-admin audit-batch plugin-workspace">
		<link rel="stylesheet" href="/preview-audit/admin-v1.css" />
		<CheckHeader><div><h1>アクセシビリティ一括チェック</h1>
		<p>公開済みの記事と固定ページを順に診断します。開始後は画面を閉じても診断が続きます。</p>
		</div><ScanButton running={!!busy} hasResults={!!data?.state || oldRows.length > 0} disabled={!data} onClick={scan} /></CheckHeader>
		<p role="status">{status}</p>
        {data?.state?.run && <ScanTiming state={data.state} />}
		
		{total > 0 && <div className="plugin-check-results-bar"><h2>診断結果（{matched} / {completed} 件）</h2><ResultFilter label="診断結果を絞り込み" value={filter} onChange={event => { setFilter(event.target.value); setPage(1); }}>
			<option value="all">すべて表示 ({completed})</option><option value="none">違反なし</option>
			<option value="violations">違反</option><option value="review">要確認</option>
		</ResultFilter></div>}
		{total > 0 && !matched && <p>該当するページはありません。</p>}
		{total > 0 && <div className="plugin-panel plugin-table-scroll">
			
			<table className="audit-results" aria-label="アクセシビリティ診断結果">
				<thead><tr><th scope="col">種別</th><th scope="col">ページ名</th><th scope="col" className="count">違反</th><th scope="col" className="count">要確認</th></tr></thead>
				<tbody>{pageRows.map(row => <tr key={row.path}>
					<td>{row.collection === "posts" ? "記事" : "固定ページ"}</td>
					<th scope="row">
						<a href={row.path} target="_blank" rel="noreferrer">{row.title}</a>
						{row.error && <p>{row.error}</p>}
						{(Number(row.violations)>0 || Number(row.review)>0) && <Details key={(data?.state?.run??"legacy")+row.path} row={row} run={data?.state?.run} />}
					</th>
					<td className="count">{row.error ? "—" : row.violations}</td>
					<td className="count">{row.error ? "—" : row.review ?? "対象外"}</td>
				</tr>)}</tbody>
			</table>
		</div>}
		{pageCount > 1 && <nav aria-label="診断結果のページ">
			<button className="plugin-button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>前へ</button>
			<span aria-live="polite"> {currentPage} / {pageCount} ページ </span>
			<button className="plugin-button" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>次へ</button>
		</nav>}
		
	</section>;
}
export const pages = { "/check": BatchAudit };

type PreviewColumnCellProps = {
	collection: string;
	item: {
		id: string;
		data?: Record<string, unknown>;
	};
};

function PreviewCell({ collection, item }: PreviewColumnCellProps) {
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const title = typeof item.data?.title === "string" && item.data.title.trim() ? item.data.title : item.id;

	async function openPreview() {
		if (loading) return;
		setLoading(true);
		setError("");
		const previewWindow = window.open("", "_blank");
		if (previewWindow) previewWindow.opener = null;
		try {
			const response = await fetch(
				`/_emdash/api/content/${encodeURIComponent(collection)}/${encodeURIComponent(item.id)}/preview-url`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"X-EmDash-Request": "1",
					},
					body: JSON.stringify({}),
				},
			);
			if (!response.ok) {
				throw new Error(`HTTP ${response.status}`);
			}
			const body = (await response.json()) as { data?: { url?: string }; url?: string };
			const url = body.data?.url ?? body.url;
			if (!url) {
				throw new Error("プレビューURLを取得できませんでした");
			}
			if (previewWindow && !previewWindow.closed) {
				previewWindow.location.href = url;
			} else {
				window.open(url, "_blank", "noopener,noreferrer");
			}
		} catch (err) {
			previewWindow?.close();
			setError(err instanceof Error ? err.message : "取得失敗");
		} finally {
			setLoading(false);
		}
	}

	return (
		<span
			style={{
				display: "inline-flex",
				alignItems: "center",
				justifyContent: "center",
				width: "3.75rem",
				gap: "0.375rem",
				whiteSpace: "nowrap",
			}}
		>
			<button
				type="button"
				className="emdash-list-preview-btn"
				onClick={openPreview}
				disabled={loading}
				title="プレビュー（新しいタブで開く）"
				aria-label={`${title} をプレビュー（新しいタブで開く）`}
			>
				{loading ? (
					<span aria-hidden="true" style={{ fontSize: "0.75rem", lineHeight: 1 }}>…</span>
				) : (
					<svg
						aria-hidden="true"
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="2"
						strokeLinecap="round"
						strokeLinejoin="round"
					>
						<path d="M15 3h6v6" />
						<path d="M10 14 21 3" />
						<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
					</svg>
				)}
			</button>
			{error && (
				<span role="alert" style={{ fontSize: "0.75rem", color: "var(--kumo-text-danger, #b91c1c)" }}>
					{error}
				</span>
			)}
		</span>
	);
}

export const contentListColumns = [
	{
		id: "preview",
		label: "プレビュー",
		cell: PreviewCell,
		collections: ["posts", "pages"],
		align: "end" as const,
		order: 10,
	},
];
