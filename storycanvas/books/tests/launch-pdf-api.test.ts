import {it,expect,vi,beforeEach} from 'vitest';
const mocks=vi.hoisted(()=>({launch:vi.fn(),validate:vi.fn(),getUser:vi.fn()}));
vi.mock('playwright',()=>({chromium:{launch:mocks.launch}}));
vi.mock('../src/publishing',()=>({MAX_PUBLISH_BYTES:12*1024*1024,assertPublishBook:mocks.validate,buildPrintHtml:()=>'<html></html>'}));
// The real sign-in check, with Supabase's getUser(token) answered here.
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({auth:{getUser:mocks.getUser}})}));
beforeEach(()=>{
 vi.resetModules();vi.resetAllMocks();
 vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','https://test.supabase.co');vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY','public-anon');
 mocks.getUser.mockImplementation(async(token:string)=>token==='good'?{data:{user:{id:'writer-1'}},error:null}:{data:{user:null},error:Object.assign(Error('invalid JWT'),{status:401})});
});
const request=(origin?:string,token:string|null='good')=>new Request('https://books.example/api/pdf',{method:'POST',headers:{...(origin?{Origin:origin}:{}),...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify({format:{},sections:[]})});
const workingBrowser=()=>{const page={setDefaultTimeout:vi.fn(),setContent:vi.fn(),emulateMedia:vi.fn(),evaluate:vi.fn(),pdf:vi.fn(async()=>new Uint8Array([1,2,3]))};mocks.launch.mockResolvedValue({newContext:async()=>({route:vi.fn(),newPage:async()=>page}),close:vi.fn(async()=>{throw Error('already disconnected');})});};
it('rejects cross-origin rendering before launching Chromium',async()=>{const {POST}=await import('../app/api/pdf/route');const result=await POST(request('https://attacker.example'));expect(result.status).toBe(403);expect(mocks.launch).not.toHaveBeenCalled();});
it('requires a signed-in writer before launching Chromium',async()=>{
 const {POST}=await import('../app/api/pdf/route');
 const missing=await POST(request(undefined,null));expect(missing.status).toBe(401);expect((await missing.json()).error).toMatch(/log in/i);
 const invalid=await POST(request(undefined,'forged'));expect(invalid.status).toBe(401);expect((await invalid.json()).error).toMatch(/log in/i);
 expect(mocks.launch).not.toHaveBeenCalled();expect(mocks.validate).not.toHaveBeenCalled();
});
it('says so plainly (not 401) when the sign-in check itself cannot be reached',async()=>{mocks.getUser.mockImplementation(async()=>({data:{user:null},error:Object.assign(Error('fetch failed'),{name:'AuthRetryableFetchError',status:0})}));const {POST}=await import('../app/api/pdf/route');const r=await POST(request());expect(r.status).toBe(503);expect((await r.json()).error).toMatch(/try again/i);expect(mocks.launch).not.toHaveBeenCalled();});
it('does not leak internal errors for malformed input',async()=>{mocks.validate.mockImplementationOnce(()=>{throw Error('private filesystem path');});const {POST}=await import('../app/api/pdf/route');const result=await POST(request());expect(result.status).toBe(400);expect(await result.text()).not.toContain('private filesystem');});
it('releases the render lock even when browser cleanup rejects',async()=>{workingBrowser();const {POST}=await import('../app/api/pdf/route');expect((await POST(request())).status).toBe(200);expect((await POST(request())).status).toBe(200);expect(mocks.launch).toHaveBeenCalledTimes(2);});
it('limits each writer to 6 renders per 10 minutes with a plain message',async()=>{
 workingBrowser();const {POST}=await import('../app/api/pdf/route');
 for(let i=0;i<6;i++)expect((await POST(request())).status).toBe(200);
 const limited=await POST(request());expect(limited.status).toBe(429);expect((await limited.json()).error).toMatch(/wait about \d+ minute/i);
 expect(mocks.launch).toHaveBeenCalledTimes(6);
});
it('protects the cover PDF the same way',async()=>{const {POST}=await import('../app/api/cover/route');const r=await POST(new Request('https://books.example/api/cover',{method:'POST',body:'{}'}));expect(r.status).toBe(401);expect(mocks.launch).not.toHaveBeenCalled();});
