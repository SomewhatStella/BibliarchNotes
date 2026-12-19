import {startSectionClock,type Section} from './sectionClock';

type Rpc=(fn:string,args:Record<string,unknown>)=>PromiseLike<{error:unknown}>;
interface Client {
  rpc:unknown;
  auth:{onAuthStateChange(callback:(event:string,session:{user:{id:string}}|null)=>void):{data:{subscription:{unsubscribe():void}}}};
}

export function startPlaytime(getClient:()=>Client, app:Section) {
  try {
    const client=getClient();
    let owner:string|undefined, stop:(()=>void)|undefined;
    const {data}=client.auth.onAuthStateChange((_,session)=>{
      const id=session?.user.id;
      if(owner===id)return;
      owner=id;
      stop?.();
      stop=id?startSectionClock(id,app,async seconds=>{
        if(owner!==id)return false;
        const {error}=await (client.rpc as Rpc).call(client,'record_section_time',{p_owner:id,p_app:app,p_seconds:seconds});
        return !error;
      }):undefined;
    });
    return ()=>{data.subscription.unsubscribe();stop?.();};
  } catch {return ()=>{};}
}
