import {activityOrigin} from '../../../../src/activity-origin';
import {websiteClient} from '../../../../src/website-client';

const headers={'Cache-Control':'private, no-store','Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff'};
async function part(request:Request){
  const path=new URL(request.url).searchParams.get('path')??'';
  if(!/^[a-f0-9-]{36}\/[a-f0-9]{64}\/\d{1,5}$/.test(path))return new Response(null,{status:400});
  const store=(await websiteClient()).storage.from('activity-files');
  if(request.method==='GET'){
    const {data,error}=await store.download(path);
    return new Response(data,{status:error?404:200,headers});
  }
  if(!activityOrigin(request)||
    request.headers.get('content-type')!=='application/octet-stream')return new Response(null,{status:403});
  const bytes=await request.arrayBuffer();
  if(!bytes.byteLength||bytes.byteLength>2097152)return new Response(null,{status:413});
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  if(digest!==path.split('/')[1])return new Response(null,{status:400});
  const {error}=await store.upload(path,bytes,{contentType:'application/octet-stream',upsert:false});
  // Replaying an immutable part after a lost response is safe.
  const duplicate=error && (('statusCode' in error && String(error.statusCode)==='409') ||
    ('error' in error && error.error==='Duplicate') || error.message==='The resource already exists');
  return new Response(null,{status:error&&!duplicate?503:204,headers});
}
export {part as GET,part as POST};
