import {activityOrigin} from '../../../../src/activity-origin';
import {websiteClient} from '../../../../src/website-client';

export async function POST(request:Request){
  if(!activityOrigin(request) ||
     request.headers.get('content-type')!=='application/json')return new Response(null,{status:403});
  const input=await request.json().catch(()=>null);
  if(typeof input?.owner!=='string'||!Number.isSafeInteger(input.since)||!Array.isArray(input.changes)||input.changes.length>24)
    return new Response(null,{status:400});
  const client=await websiteClient();
  const {data,error}=await client.rpc('activity_exchange',{p_owner:input.owner,p_since:input.since,p_changes:input.changes});
  if(error)return new Response(null,{status:error.code==='42501'?403:503});
  return Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
}
