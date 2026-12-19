import {websiteClient} from '../../../src/website-client';
import {isDefiniteSignOut} from '../../../src/shared-auth';

export async function GET(){
  const headers={'Cache-Control':'private, no-store'};
  const client=await websiteClient();
  const {data:{user},error}=await client.auth.getUser();
  if(error||!user||user.is_anonymous){
    const status=error&&!isDefiniteSignOut(error)?503:401;
    return Response.json({owner:null},{status,headers});
  }
  return Response.json({owner:user.id},{headers});
}
