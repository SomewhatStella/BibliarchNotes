import {it,expect,vi,afterEach} from 'vitest';
import {ASSET_MIN,isAssetRef,packAssets,unpackAssets} from '../src/cloud-assets';
import {BooksCloudClient} from '../src/cloud';

const owner='0b6f2a8e-1d2c-4e5f-9a7b-3c4d5e6f7a8b';
const pic=(c:string)=>'data:image/png;base64,'+c.repeat(ASSET_MIN);
const library=()=>({books:[{title:'A',cover:{image:pic('A')},chapters:[{scenes:[{image:{src:pic('B')},images:[{src:pic('A')}],note:'data:image/png;base64,small'}]}]}]});
afterEach(()=>vi.unstubAllGlobals());

it('stores each embedded file once and keeps only a reference in the copy',async()=>{
 const put=vi.fn(async()=>{});
 const packed:any=await packAssets(library(),owner,put);
 expect(put).toHaveBeenCalledTimes(2); // A appears twice, stored once
 const text=JSON.stringify(packed);
 expect(text.length).toBeLessThan(1000);
 expect(isAssetRef(packed.books[0].cover.image)).toBe(true);
 expect(packed.books[0].cover.image).toBe(packed.books[0].chapters[0].scenes[0].images[0].src);
 expect(packed.books[0].chapters[0].scenes[0].note).toBe('data:image/png;base64,small'); // small ones stay inline
 const files=new Map((put.mock.calls as any[]).map(([p,d])=>[p,d]));
 expect(await unpackAssets(packed,async p=>files.get(p)!)).toEqual(library());
});

it('never writes a reference for a file that failed to upload',async()=>{
 await expect(packAssets(library(),owner,async()=>{throw new Error('offline');})).rejects.toThrow('offline');
});

it('loads copies saved before this change exactly as they were',async()=>{
 const old=library();const get=vi.fn();
 expect(await unpackAssets(old,get)).toEqual(old);expect(get).not.toHaveBeenCalled();
});

it('refuses to load when a stored file is missing or not the one referenced',async()=>{
 const files=new Map<string,string>();const packed=await packAssets(library(),owner,async(p,d)=>{files.set(p,d);});
 await expect(unpackAssets(packed,async()=>{throw new Error('404');})).rejects.toThrow();
 await expect(unpackAssets(packed,async()=>pic('Z'))).rejects.toThrow(/could not be loaded/);
});

it('the account client uploads a picture once across saves and puts it back on load',async()=>{
 const store=new Map<string,string>();const posts:string[]=[];let version=1;
 vi.stubGlobal('fetch',vi.fn(async(url:string,init:any)=>{
  const path=new URL(url).pathname;
  if(path.startsWith('/storage/v1/object/bibliarch-books/')&&init.method==='POST'){const key=path.slice(35);posts.push(key);if(store.has(key))return new Response('{"statusCode":"409","error":"Duplicate"}',{status:400});store.set(key,init.body);return new Response('{}');}
  if(path.startsWith('/storage/v1/object/info/authenticated/bibliarch-books/'))return store.has(path.slice(54))?new Response('{}'):new Response('{}',{status:404});
  if(path.startsWith('/storage/v1/object/authenticated/bibliarch-books/'))return new Response(store.get(path.slice(49))!);
  if(path==='/rest/v1/rpc/books_save_project'){const b=JSON.parse(init.body);store.set('row',JSON.stringify(b.p_content));version++;return new Response(JSON.stringify({id:'p',version,content:b.p_content}));}
  if(path==='/rest/v1/books_projects')return new Response(JSON.stringify([{id:'p',version,content:JSON.parse(store.get('row')!)}]));
  return new Response('{}');
 }));
 const c=new BooksCloudClient('https://test.supabase.co','public');c.session={access_token:'a',expires_at:Date.now()/1000+3600,user:{id:owner}};
 await c.saveProject('p',1,library());await c.saveProject('p',2,library());
 const assets=posts.filter(p=>p.includes('/assets/'));
 expect(new Set(assets).size).toBe(2);expect(assets.length).toBe(2); // second save uploads no pictures
 const main=[...store].filter(([k])=>k.endsWith('.json'));
 expect(main.every(([,v])=>v.length<1000)).toBe(true);
 expect((await c.loadProject('p')).content).toEqual(library());
 // A fresh client (another device) finds the files already stored and doesn't fail.
 const d=new BooksCloudClient('https://test.supabase.co','public');d.session=c.session;await d.saveProject('p',3,library());
 expect(posts.filter(p=>p.includes('/assets/')).length).toBe(4);
});

it('round-trips rolling drafts, assets and checkpoint previews on another client',async()=>{
 const blobs=new Map<string,string>();
 const history=new Map<number,any>();
 let version=1,content:any;
 vi.stubGlobal('fetch',vi.fn(async(url:string,init:any)=>{
  const {pathname,searchParams}=new URL(url);
  if(pathname.startsWith('/storage/v1/object/')){
   const key=pathname.split('/bibliarch-books/')[1];
   if(init.method==='POST'){
    blobs.set(key,init.body);
    return Response.json({});
   }
   return new Response(blobs.get(key));
  }
  if(pathname==='/rest/v1/rpc/books_sync_project'){
   const body=JSON.parse(init.body);
   expect(body.p_expected_version).toBe(version);
   content=body.p_content;
   if(content.storage_path)history.set(version+1,content);
   return Response.json({id:'p',version:++version,updated_at:new Date().toISOString()});
  }
  if(pathname==='/rest/v1/books_projects')return Response.json([{id:'p',version,content}]);
  if(pathname==='/rest/v1/books_project_versions'){
   const v=Number(searchParams.get('version')?.slice(3));
   return Response.json([{content:history.get(v)}]);
  }
  throw Error('Unexpected request '+pathname);
 }));
 const writer=new BooksCloudClient('https://test.supabase.co','public');
 const reader=new BooksCloudClient('https://test.supabase.co','public');
 writer.session=reader.session={access_token:'a',expires_at:Date.now()/1000+3600,user:{id:owner}};
 const project={id:'p',version:1,owner_id:owner,name:'Library',updated_at:'',content:{}};
 await writer.syncProject(project,library(),{words:124,protect:false});
 const other=await reader.loadProject('p');
 expect(other.content).toEqual(library());
 expect(other.changedWords).toBe(124);
 expect(blobs.size).toBe(2);
 expect(history.size).toBe(0);
 await writer.syncProject(other,library(),{words:0,reason:'500+ words edited',protect:false});
 expect(blobs.size).toBe(3);
 expect(await reader.versionContent('p',3)).toEqual(library());
});

it('compresses large cloud versions without changing JSON bytes and checks encoding before committing',async()=>{
 const book={version:1,books:[{title:'An author’s notebook',text:'星 ✍️ Chapter one\n'.repeat(3000)}]};
 let uploaded:ArrayBuffer|null=null, commits=0, encoding:string|null='gzip';
 vi.stubGlobal('fetch',vi.fn(async(url:string,init:any)=>{
  const path=new URL(url).pathname;
  if(path.startsWith('/storage/v1/object/bibliarch-books/')){
   expect(init.headers['Content-Encoding']).toBe('gzip');
   uploaded=init.body;
   return Response.json({});
  }
  expect(init.headers['Content-Encoding']).toBeUndefined();
  if(path.startsWith('/storage/v1/object/info/authenticated/bibliarch-books/')){
   return Response.json({name:path.split('bibliarch-books/')[1],size:uploaded!.byteLength,content_encoding:encoding});
  }
  if(path==='/rest/v1/rpc/books_sync_project'){
   commits++;
   expect(JSON.parse(init.body).p_content.storage_path).toMatch(/\.json$/);
   return Response.json({id:'p',version:2,updated_at:new Date().toISOString()});
  }
  throw Error('Unexpected request');
 }));
 const c=new BooksCloudClient('https://test.supabase.co','public');
 c.session={access_token:'test',expires_at:Date.now()/1000+3600,user:{id:owner}};
 const project={id:'p',version:1,owner_id:owner,name:'Library',updated_at:'',content:{}};
 const plan={reason:'Daily checkpoint',words:0,protect:false};
 await c.syncProject(project,book,plan);
 const blob=new Blob([uploaded!]);
 const text=await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
 expect(text).toBe(JSON.stringify(book));
 expect(blob.size).toBeLessThan(text.length);
 encoding=null;
 await expect(c.syncProject(project,book,plan)).rejects.toThrow(/compression/);
 expect(commits).toBe(1);
});
