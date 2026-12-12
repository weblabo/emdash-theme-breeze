import { targets, excluded } from "./scope.js";
import puppeteer from "@cloudflare/puppeteer";
import axeSource from "axe-core/axe.min.js?raw";
import locale from "axe-core/locales/ja.json";

const reservation = 120000;
const monthlyLimit = 9 * 3600000;
export async function processAudit(env) {
  const db = env.DB;
  const now = Date.now();
  const month = new Date(now).toISOString().slice(0,7);
  const owner = crypto.randomUUID();
  const run = await db.prepare("UPDATE audit_batch SET owner=?, lease=? WHERE id=1 AND remaining>0 AND lease<? RETURNING run,options").bind(owner,now+180000,now).first();
  if (!run) return;
  const booked = await db.prepare("INSERT INTO audit_budget(month,ms) VALUES(?,?) ON CONFLICT(month) DO UPDATE SET ms=ms+excluded.ms WHERE ms+excluded.ms<=? RETURNING ms").bind(month,reservation,monthlyLimit).first();
  if (!booked) {
    const next = new Date(now);
    next.setUTCDate(1); next.setUTCMonth(next.getUTCMonth()+1); next.setUTCHours(0,0,0,0);
    await db.prepare("UPDATE audit_batch SET lease=? WHERE owner=?").bind(+next,owner).run();
    return;
  }
  let browser;
  try {
    browser = await puppeteer.launch(env.BROWSER, {keep_alive: 60000});
    const options = JSON.parse(run.options);
    const {results} = await db.prepare("SELECT id,collection,slug,attempts FROM audit_page WHERE done=0 ORDER BY id LIMIT 12").all();
    for (const item of results) {
      if (Date.now()-now > 35000) break;
      let page;
      let result;
      try {
        page = await browser.newPage();
        const siteOrigin = (env.SITE_URL || "https://example.com").replace(/\/+$/, "");
        const url = siteOrigin+"/"+item.collection+"/"+encodeURIComponent(item.slug);
        const response = await page.goto(url,{waitUntil:"load",timeout:20000});
        if (!response?.ok() || new URL(page.url()).origin !== siteOrigin) throw new Error("対象ページを読み込めません");
        await page.addScriptTag({content:axeSource});
        result = await page.evaluate(async (selector,options,locale,excluded) => {
          if (!document.querySelector(selector)) throw new Error("本文が見つかりません");
          window.axe.configure({locale});
          const report = await window.axe.run({include:[selector],exclude:excluded},{iframes:false,runOnly:{type:"tag",values:options.scan},resultTypes:["violations","incomplete"]});
          const visible = rules => rules.filter(rule=>rule.tags.some(tag=>options.display.includes(tag)));
          const violations = visible(report.violations);
          const review = options.includeReview ? visible(report.incomplete) : [];
          const findings = [];
          for (const [label,rules] of [["違反",violations],["要確認",review]]) {
            for (const rule of rules) for (const node of rule.nodes) findings.push({label,rule:rule.id,detail:node.failureSummary || rule.help,selector:typeof node.target[0]==="string"?node.target[0]:undefined});
          }
          return {violations:violations.length,review:options.includeReview?review.length:null,findings};
        },targets[item.collection],options,locale,excluded);
        if (new TextEncoder().encode(JSON.stringify(result.findings)).length>1500000) throw new Error("指摘の詳細が保存上限を超えました");
      } catch (err) {
        if (item.attempts<2) {
          await db.prepare("UPDATE audit_page SET attempts=attempts+1 WHERE id=? AND EXISTS(SELECT 1 FROM audit_batch WHERE owner=?)").bind(item.id,owner).run();
          continue;
        }
        result={error:String(err).slice(0,500),findings:[]};
      } finally { if (page) await page.close(); }
      await db.batch([
        db.prepare("UPDATE audit_page SET done=1,violations=?,review=?,error=?,findings=? WHERE id=? AND EXISTS(SELECT 1 FROM audit_batch WHERE owner=?)").bind(result.violations??null,result.review??null,result.error??null,JSON.stringify(result.findings),item.id,owner),
        db.prepare("UPDATE audit_batch SET remaining=remaining-1 WHERE owner=?").bind(owner)
      ]);
    }
  } finally {
    try {
      if (browser) await browser.close();
    } finally {
      const elapsed = Math.max(1000,Date.now()-now);
      await db.batch([db.prepare("UPDATE audit_budget SET ms=ms+? WHERE month=?").bind(elapsed-reservation,month),db.prepare("UPDATE audit_batch SET lease=0,owner=NULL WHERE owner=?").bind(owner)]);
    }
  }
}
