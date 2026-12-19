// Exercise the admin panel with synthetic counts only, without a live server.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';
const result=await build({
  write:false,bundle:true,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},
  stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client';
    import {PlaytimePanel} from './src/components/PlaytimePanel';
    const root=createRoot(document.querySelector('#app'));
    window.calls=[];
    window.show=range=>root.render(<PlaytimePanel range={range} who={new Map()} hideMarked={false}/>);
    window.show(30);
  `},
  plugins:[{name:'synthetic-data',setup(b){
    b.onResolve({filter:/supabase[/]client$/},()=>({path:'fake',namespace:'fake'}));
    b.onLoad({filter:/.*/,namespace:'fake'},()=>({contents:`
      export const createClient=()=>({rpc(name,args){
        window.calls.push([name,args.p_days]);
        const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago'}).format(new Date());
        return {range:()=>({data:['home','notes','books','activities','legacy'].map((app,i)=>({
          user_id:'a',app,day,seconds:60*(i+1)
        }))})};
      }});
    `}));
  }}]
});
const browser=await chromium.launch();
try{
  const page=await browser.newPage();
  await page.route('**/*',r=>r.abort());
  await page.setContent('<main class="admin-shell"><section id="app" class="admin-page admin-wide"></section></main>');
  await page.addStyleTag({path:'src/app/admin/admin.css'});
  await page.addScriptTag({content:result.outputFiles[0].text});
  await page.locator('.admin-activities-bar').waitFor({timeout:5000});
  assert.deepEqual((await page.locator('table').first().locator('tbody th').allTextContents()).map(t=>t.trim()),
    ['Home','Notes','Books','Activities']);
  assert.deepEqual(await page.locator('table').first().locator('tbody tr').nth(2).locator('td').allTextContents(),['1','1','8m','8m']);
  assert.equal(await page.locator('.admin-section-bar').count(),4);
  assert.equal(await page.locator('.admin-books-bar').count(),1);
  assert.match(await page.locator('main').innerText(),/1 used two or more sections/);
  await page.evaluate(()=>window.show(7));
  await page.locator('.admin-chart-hit').nth(8).waitFor({state:'detached'});
  await page.evaluate(()=>window.show(90));
  await page.waitForFunction(()=>window.calls.length===2);
  assert.deepEqual(await page.evaluate(()=>window.calls),[['admin_section_time',31],['admin_section_time',91]]);
  await page.getByRole('button',{name:'Show as a table'}).click({timeout:2000});
  assert.equal(await page.locator('table').count(),3);
  assert.deepEqual((await page.locator('.admin-activity-table tbody tr').first().locator('td').allTextContents()).slice(1),
    ['15m','1m','2m','8m','4m','1','15m']);
  console.log('Passed section rows, chart, multi-section usage, date range caching and daily table.');
}finally{await browser.close();}
