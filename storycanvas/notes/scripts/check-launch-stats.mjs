// Isolated admin UI with fictional counts. No account, network or live data.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright";

const bundle = await build({
  write: false, bundle: true, jsx: "automatic", define: {"process.env.NODE_ENV": '"production"'},
  stdin: {resolveDir: process.cwd(), loader:"tsx", contents:`
    import {createRoot} from "react-dom/client";
    import Admin from "./src/app/admin/page";
    createRoot(document.getElementById("app")).render(<Admin/>);
  `},
  plugins: [{name:"fixtures",setup(b){
    b.onResolve({filter:/^(next\/link|@\/(lib\/(supabase\/client|use-admin-gate)|components\/SiteHealth))$/},
      args=>({path:args.path,namespace:"fixture"}));
    b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:`
      export const useAdminGate=()=>"admin", SiteHealth=()=>null;
      export default "a";
      export const createClient=()=>({
        from(){return {select(){return this},order(){return this},range(){return {data:[]}},in(){return Promise.resolve({count:0})}}},
        rpc(name,{p_days}){
          window.calls.push([name,p_days]);
          const dates=Array.from({length:p_days},(_,i)=>new Date(Date.now()-(p_days-1-i)*86400000).toISOString().slice(0,10));
          if(name==="admin_visitor_summary")return Promise.resolve({data:{
            tracking_since:"2026-11-15", sources:[], pages:[], unique_visitors:1,all_signups:0,
            days:dates.map(day=>({day,visitors:day<"2026-11-15"?0:1,new:0,signups:0}))
          }});
          const data=dates.flatMap(day=>{
            if(name==="admin_section_time")return day<"2026-11-20"?[]:[{day,user_id:"a",app:"notes",seconds:60}];
            if(name==="admin_daily_signups")return [];
            const count=day>="2026-11-05"&&day<"2026-11-12"||day>="2026-12-19"?2:1;
            return Array.from({length:count},(_,i)=>({day,user_id:String(i)}));
          });
          return {range:(a,b)=>({data:data.slice(a,b+1)})};
        }
      });
    `}));
  }}]
});
const browser=await chromium.launch();
try {
  for(const [date,width] of [["2026-12-19",375],["2026-12-22",1200]]){
    const page=await browser.newPage({viewport:{width,height:800}});
    page.setDefaultTimeout(4000);
    await page.clock.setFixedTime(new Date(date+"T18:00:00Z"));
    await page.route("**/*",r=>r.abort());
    await page.setContent('<main class="admin-shell"><div id="app"></div></main>');
    await page.evaluate(()=>{window.calls=[];document.documentElement.dataset.uiTheme="light"});
    for(const path of ["src/app/site-theme.css","src/app/admin/admin.css"])await page.addStyleTag({path});
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    const releases=page.locator(".admin-launches");
    const players=page.locator("#panel-players");
    const compare=page.locator(".admin-launch-summary");
    const marker=players.locator(".admin-launch-mark");
    await marker.waitFor();
    assert.equal(await marker.getAttribute("data-launch"),"Activities");
    await releases.getByText("Activities").click();
    const summary=players.locator(".admin-launch-summary");
    assert.match(await summary.innerText(),/1 → 2/);
    if(date==="2026-12-19"){
      assert.match(await summary.innerText(),/today so far/);
      assert.doesNotMatch(await summary.innerText(),/%/);
    }else{
      assert.match(await summary.innerText(),/Dec 16 – Dec 18 vs Dec 19 – Dec 21/);
      assert.match(await summary.innerText(),/\+100%/);
      assert.match(await summary.innerText(),/No change/);
    }
    await releases.getByText("Books").click();
    await page.locator(".admin-segment .is-on",{hasText:"90 days"}).waitFor();
    await page.waitForFunction(()=>document.querySelectorAll(".admin-launch-mark").length===6);
    assert.match(await summary.innerText(),/Oct 29 – Nov 4 vs Nov 5 – Nov 11/);
    assert.match(await summary.innerText(),/estimates/);
    assert.equal((await compare.allTextContents()).filter(s=>s.includes("enough recorded history")).length,2);
    await players.getByRole("button",{name:"Show as a table"}).click();
    assert.deepEqual(await players.locator("td .admin-launch-tag").allTextContents(),["Activities launch · Day 1","Books launch · Day 1"]);
    assert.equal(await releases.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    const calls=await page.evaluate(()=>window.calls.length);
    await releases.getByText("Activities").click();
    await releases.getByText("Books").click();
    assert.equal(await page.evaluate(()=>window.calls.length),calls);
    await page.getByRole("button",{name:"7 days",exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll(".admin-launch-mark").length===3);
    assert.equal(await compare.count(),0);
    await page.close();
  }
  console.log("Passed launch dates, ranges, matched days, missing history, tables and request reuse.");
}finally{await browser.close();}
