import {activityFixture} from './activity-fixture.mjs';
const fixture=activityFixture();
// Check the rendered site without contacting the live host or touching a real library.
import {chromium} from 'playwright';
import {existsSync, mkdirSync, readFileSync, statSync} from 'node:fs';
import assert from 'node:assert/strict';

const root = process.env.BIBLIARCH_BUILD_DIR || '.next-verify';
const origin = 'https://bibliarch.invalid';
const routes = JSON.parse(readFileSync(root+'/routes-manifest.json','utf8'));
const headers = Object.fromEntries(routes.headers.find(r=>r.source==='/oc-studio/:path*').headers.map(h=>[h.key,h.value]));
const sitemap = readFileSync(root+'/server/app/sitemap.xml.body','utf8');
const manifest = JSON.parse(readFileSync('public/oc-studio/app.webmanifest','utf8'));
assert.equal(manifest.scope, '/oc-studio/');
assert.equal(manifest.start_url, '/oc-studio/index.html');
const shell = JSON.parse(readFileSync('public/oc-studio/sw.js','utf8').match(/const shell = (\[.*?\]);/)[1]);
for(const asset of shell) assert.ok(asset.startsWith(manifest.scope) && existsSync('public'+asset),asset);
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce'});
  const issues = [];
  const summary = readFileSync('public/llms.txt','utf8');
  const reference = readFileSync('public/llms-full.txt','utf8');
  const descriptions = [];
  let directory;
  await ctx.route('**/*',async route=>{
    const url = new URL(route.request().url()),path=url.pathname;
    if(url.origin===origin && (path==='/api/books-owner'||path.startsWith('/api/activities/')))return fixture.handle(route);
    if(url.origin!==origin||path.startsWith('/api/'))return route.abort();
    let src=path.startsWith('/_next/static/')?root+path.slice(6):'public'+path;
    if(!existsSync(src)||!statSync(src).isFile())src=root+'/server/app'+(path==='/'?'/index':path)+'.html';
    if(!existsSync(src)){issues.push('Missing '+path);return route.abort();}
    return route.fulfill({path:src, headers:path.startsWith('/oc-studio/')?headers:{}});
  });
  const p=await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror',e=>issues.push(e.message));
  mkdirSync('artifacts/oc-review',{recursive:true});
  for(const [path,tag] of [['/','home'],['/oc-tools','guide'],['/oc-tools/oc-profile-template','profile'],['/oc-tools/things-to-do-with-your-ocs','ideas'],['/about','about'],['/note-taking-app','notes'],['/book-creator','books']]){
    await p.goto(origin+path);
    await p.evaluate(()=>document.fonts.ready);
    const result=await p.evaluate(()=>({
      canonical:document.querySelector('link[rel="canonical"]').href,
      h1:document.querySelectorAll('h1').length,
      data:[...document.querySelectorAll('script[type="application/ld+json"]')].flatMap(s=>{const j=JSON.parse(s.textContent);return j['@graph']??[j]}),
      faq:[...document.querySelectorAll('.seo-faq dd')].map(d=>d.textContent),
    }));
    assert.equal(result.canonical,'https://bibliarch.com'+path);
    assert.ok(sitemap.includes('<loc>'+result.canonical.replace(/\/$/,'')+'</loc>'));
    assert.equal(result.h1,1);
    if(result.faq.length)assert.deepEqual(result.data.find(d=>d['@type']==='FAQPage').mainEntity.map(d=>d.acceptedAnswer.text),result.faq);
    if(['home','guide'].includes(tag)){
      const app=result.data.find(d=>d['@id']==='https://bibliarch.com/oc-tools#app');
      assert.equal(app.name,'Bibliarch Activities');
      assert.equal(app.alternateName,'Bibliarch OC Studio');
      descriptions.push(app);
    }
    if(tag==='guide'){
      directory=await p.locator('#studios li').evaluateAll(items=>items.map(item=>[
        item.querySelector('a').textContent,item.querySelector('a').getAttribute('href'),item.id
      ]));
    }
    if(tag==='ideas'){
      const list=result.data.find(d=>d['@type']==='ItemList');
      const entries=await p.locator('.oc-ideas li').evaluateAll(nodes=>nodes.map(el=>({
        id:el.id,text:el.textContent,href:el.querySelector('a')?.getAttribute('href')
      })));
      assert.equal(list.numberOfItems,entries.length);
      assert.equal(new Set(entries.map(entry=>entry.id)).size,entries.length);
      assert.deepEqual(entries.filter(entry=>entry.href).map(entry=>entry.href),directory.map(([,href])=>href));
      for(const [i,entry] of entries.entries()){
        const item=list.itemListElement[i];
        assert.equal(item.url,result.canonical+'#'+entry.id);
        assert.ok(entry.text.includes(item.name) && entry.text.includes(item.description));
      }
      assert.deepEqual(await p.locator('.oc-ideas').evaluateAll(nodes=>nodes.map(n=>n.id)),['notes','books','activities']);
    }
    const utilities=p.locator('.site-controls a');
    assert.deepEqual(await utilities.evaluateAll(links=>links.map(a=>a.getAttribute('href'))),['/about','https://pay.zaprite.com/pl_mTYYPoOo2S']);
    for(const link of await p.getByRole('link',{name:'Donate',exact:true}).all()){
      assert.equal(await link.getAttribute('href'),'https://pay.zaprite.com/pl_mTYYPoOo2S');
      assert.equal(await link.getAttribute('target'),'_blank');
    }
    if(tag==='home'){
      assert.equal(await p.locator('main a:is([href^="/oc-tools"],[href="/book-creator"],[href="/note-taking-app"])').count(),0);
      assert.equal(await p.locator('footer a[href="/about"]').count(),1);
    }
    assert.doesNotMatch(await p.locator('main').innerText(),/two tools under one account|other half of the site/i);
    if(['home','about'].includes(tag)){
      const overview=tag==='home' ? await p.locator('footer').innerText() : result.faq[0];
      assert.match(overview,/three workspaces.*Notes.*Books.*Activities/is);
    }
    if(tag==='about'){
      assert.ok(result.data.find(d=>d['@type']==='AboutPage'));
      assert.ok(await p.locator('article a[href="https://www.tiktok.com/@bibliarch.com"]').count());
    }
    for(const width of [1440,1056,920,825,720,390,320]){
      await p.setViewportSize({width,height:1000});
      await p.evaluate(()=>document.querySelectorAll('img').forEach(i=>i.loading='eager'));
      await p.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
      const overflow=await p.evaluate(()=>[...document.querySelectorAll('main,header.site-navigation,body,.site-shell,.oc-hero,.welcome-inner,.oc-examples')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.className));
      assert.deepEqual(overflow,[],tag+' at '+width);
      if(tag==='home'){
        const gap=await p.locator('.oc-hero').evaluate(el=>window.innerHeight-el.getBoundingClientRect().bottom);
        assert.ok(Math.abs(gap)<1,'Banner should fill the space under navigation at '+width);
      }
      if(tag==='ideas' && [1440,390].includes(width)){
        await p.locator('.seo-actions a[href="#activities"]').click();
        await p.waitForURL('**#activities');
        await p.waitForFunction(()=>document.querySelector('#activities').getBoundingClientRect().top<160);
        const pos=await p.locator('#activities').boundingBox();
        assert.ok(pos.y>=(await p.locator('.site-navigation').boundingBox()).height-1);
        await p.screenshot({path:'artifacts/oc-review/ideas'+width+'.png'});
        await p.goto(origin+path);
      }
      if(['home','guide'].includes(tag)&&[1440,390].includes(width))await p.screenshot({path:'artifacts/oc-review/'+tag+width+'.png'});
    }
  }
  await p.setViewportSize({width:1280,height:900});
  await p.goto(origin+'/');
  const nav=p.getByRole('navigation',{name:'Workspaces'});
  assert.deepEqual(await nav.getByRole('link').allTextContents(),['Home','Notes','Books','Activities']);
  const destinations=['/notes/dashboard','/books',manifest.start_url+'#/studios'];
  for(const selector of ['.welcome-workspaces a','.welcome-start .welcome-actions a']){
    assert.deepEqual(await p.locator(selector).evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href'))),destinations);
  }
  assert.equal(await p.locator('#gameplay, a[href="#gameplay"], video[src*="last-ferry"]').count(),0);
  assert.equal(new Set(await p.locator('.activity-cast img').evaluateAll(nodes=>nodes.map(n=>n.src))).size,4);
  const header=p.locator('.site-navigation');
  for(const [width,height] of [[640,320],[320,740],[390,850],[1280,850]]){
    await p.setViewportSize({width,height});
    const clipped=await header.locator('.site-controls a,.ui-theme-toggle').evaluateAll(controls=>controls.some(el=>{
      const r=el.getBoundingClientRect();
      return r.width===0 || r.right>innerWidth || !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }));
    assert.equal(clipped,false,'Header links at '+width);
  }
  for(const width of [1280,390]){
    await p.setViewportSize({width,height:850});
    const hero=p.locator('.oc-hero');
    assert.equal((await hero.boundingBox()).y,0,'The landscape should extend behind the navigation');
    await p.locator('#workspaces').evaluate(el=>el.scrollIntoView({behavior:'instant'}));
    await p.locator('.site-navigation[data-past-hero]').waitFor();
    const title=p.getByRole('heading',{name:'Choose your workspace',level:2});
    assert.ok((await title.boundingBox()).y >= (await header.boundingBox()).height);
    await p.locator('.welcome-home').evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));
    await p.locator('.site-navigation:not([data-past-hero])').waitFor();
  }
  await p.setViewportSize({width:1280,height:900});
  const tabs=p.getByRole('tab');
  assert.deepEqual(await tabs.allTextContents(),['Notes','Books','Activities']);
  assert.equal(await tabs.first().getAttribute('aria-selected'),'true');
  await nav.getByRole('link',{name:'Activities',exact:true}).click();
  await p.locator('.directory-card').first().waitFor();
  assert.equal(p.url(),origin+manifest.start_url+'#/studios');
  // Compare against the shipped app so new studios cannot silently drop out of the guide.
  const studios=await p.locator('.directory-card .open-studio').evaluateAll(links=>links.map(a=>[
    a.querySelector('h3').textContent,a.getAttribute('href')
  ]));
  assert.deepEqual(directory.map(([name,url])=>[name,url]).sort(),
    studios.map(([name,hash])=>[name,manifest.start_url+hash]).sort());
  assert.deepEqual({'@context':'https://schema.org',...descriptions[0]},descriptions[1]);
  assert.deepEqual(descriptions[0].featureList,['Original character profiles',...directory.map(([name])=>name)]);
  for(const [name,,id] of directory){
    assert.ok(summary.includes(name),name+' missing from llms.txt');
    assert.ok(reference.includes('['+name+'](https://bibliarch.com/oc-tools#'+id+')'),name+' missing from llms-full.txt');
  }
  for(const text of [summary,reference,descriptions[0].description]){
    assert.ok(text.includes(studios.length+' studios')||text.includes(studios.length+' tools'));
  }
  await p.goto(origin+manifest.start_url);
  const button=name=>p.getByRole('button',{name,exact:true});
  await button('Meet the sample cast').click();
  await button('Add story').click();
  await p.locator('.cast-card img').first().waitFor();
  for(const id of ['posts','relationships','paper-dolls','quiz','tier-list','who-said-it','scale-chart','chats']){
    await p.goto(origin+manifest.start_url+'#/studio/'+id);
    await p.waitForFunction(()=>document.querySelector('main')?.innerText.trim().length>20 && !document.querySelector('.studio-loading'));
    assert.doesNotMatch(await p.locator('main').innerText(),/something went wrong|try again later/i);
  }
  const png=await p.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=640;canvas.height=460;
    const g=canvas.getContext('2d');
    g.fillStyle='#101010';g.fillRect(0,0,640,460);g.font='26px Arial';
    ['Where are you?','Almost there','Save me a seat'].forEach((s,i)=>{
      const w=Math.ceil(g.measureText(s).width)+48,x=i===1?610-w:28,y=50+i*110;
      g.fillStyle=i===1?'#0677ed':'#323237';
      g.beginPath();g.roundRect(x,y,w,68,26);g.fill();
      g.fillStyle='white';g.fillText(s,x+24,y+43);
    });
    return canvas.toDataURL().split(',')[1];
  });
  await button('Import screenshot').click();
  await p.getByLabel('Chat screenshot').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await button('Read screenshot').click();
  const rows=p.locator('.remix-review textarea');
  await rows.nth(2).waitFor();
  assert.match(await rows.nth(1).inputValue(),/Almost there/i);
  assert.deepEqual(issues,[]);
  console.log('Passed homepage, guide, sitemap, structured answers, seven widths, studio links, offline file list and local OCR.');
} finally {
  await browser.close();
}
