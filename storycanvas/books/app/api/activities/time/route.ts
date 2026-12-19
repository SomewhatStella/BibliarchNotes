import {activityOrigin} from '../../../../src/activity-origin';
import {websiteClient} from '../../../../src/website-client';

export async function POST(request:Request){
  if(!activityOrigin(request) ||
     request.headers.get('content-type')!=='application/json')return new Response(null,{status:403});
  const input=await request.json().catch(()=>null);
  if(typeof input?.owner!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(input.owner) ||
      !Number.isInteger(input.seconds)||input.seconds<0||input.seconds>180)return new Response(null,{status:400});
  const client=await websiteClient();
  // The function checks auth.uid() against the original tab's account.
  const {data,error}=await client.rpc('record_section_time',{p_owner:input.owner,p_app:'activities',p_seconds:input.seconds});
  return new Response(null,{status:error?(error.code==='42501'?401:503):data===true?204:403});
}
