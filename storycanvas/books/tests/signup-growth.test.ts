import {describe,it,expect,vi,beforeEach} from 'vitest';

const rpc=vi.fn();
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({rpc})}));

const TOKEN='3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
beforeEach(()=>{
 rpc.mockReset();
 process.env.NEXT_PUBLIC_SUPABASE_URL='https://example.supabase.co';
 process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='anon';
});

describe('/tiktok',()=>{
 it('redirects (307) to the home page tagged utm_source=tiktok',async()=>{
  const config=(await import('../next.config')).default;
  const all=await config.redirects!();
  const r=all.find(x=>x.source==='/tiktok');
  expect(r).toMatchObject({destination:'/?utm_source=tiktok',permanent:false});
 });
});

describe('unsubscribe',()=>{
 it('accepts only uuid tokens',async()=>{
  const {parseUnsubscribeToken}=await import('../app/unsubscribe/unsubscribe');
  expect(parseUnsubscribeToken(TOKEN.toUpperCase())).toBe(TOKEN);
  expect(parseUnsubscribeToken([TOKEN])).toBe(TOKEN);
  for(const bad of [undefined,'',"x' or 1=1",'123',TOKEN+'0'])expect(parseUnsubscribeToken(bad)).toBeNull();
 });
 it('one-click POST calls unsubscribe_email with the anon client and answers 200',async()=>{
  rpc.mockResolvedValue({data:true,error:null});
  const {POST}=await import('../app/api/unsubscribe/route');
  const res=await POST(new Request(`https://bibliarch.com/api/unsubscribe?token=${TOKEN}`,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:'List-Unsubscribe=One-Click'}));
  expect(res.status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('unsubscribe_email',{p_token:TOKEN});
 });
 it('POST without a valid token is 400 and never reaches the database; a database error is retryable',async()=>{
  const {POST}=await import('../app/api/unsubscribe/route');
  expect((await POST(new Request('https://bibliarch.com/api/unsubscribe?token=nope',{method:'POST'}))).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValue({data:null,error:{message:'down'}});
  expect((await POST(new Request(`https://bibliarch.com/api/unsubscribe?token=${TOKEN}`,{method:'POST'}))).status).toBe(503);
 });
 it('GET never unsubscribes (mail scanners open links); it goes to the confirmation page',async()=>{
  const {GET}=await import('../app/api/unsubscribe/route');
  const res=GET(new Request(`https://bibliarch.com/api/unsubscribe?token=${TOKEN}`));
  expect(res.status).toBe(303);
  expect(res.headers.get('location')).toBe(`/unsubscribe?token=${TOKEN}`);
  expect(rpc).not.toHaveBeenCalled();
 });
});
