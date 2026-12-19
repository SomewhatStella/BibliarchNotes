// Browser tests only. Never contact production or use a real login.
export const testOwner='10000000-1111-1111-1111-111111111111';
export function activityFixture(){
  const records=new Map(),files=new Map();
  let revision=0;
  return {owner:testOwner,requests:[],offline:false,handle(route){
    const request=route.request(),url=new URL(request.url()),path=url.pathname;
    this.requests.push(path);
    if(path==='/api/books-owner')return route.fulfill({status:this.owner?200:401,json:{owner:this.owner}});
    if(!this.owner||this.offline)return route.fulfill({status:503});
    if(path==='/api/activities/file'){
      const name=url.searchParams.get('path');
      if(!name.startsWith(this.owner+'/'))return route.fulfill({status:403});
      if(request.method()==='POST')files.set(name,request.postDataBuffer());
      return route.fulfill({body:files.get(name)});
    }
    const {owner,since,changes}=request.postDataJSON();
    if(owner!==this.owner)return route.fulfill({status:403});
    if(path==='/api/activities/time')return route.fulfill({status:204});
    const library=records.get(owner)??new Map();
    records.set(owner,library);
    const ack=changes.map(c=>{
      const old=library.get(c.key);
      if(old?.ticket===c.ticket)return old;
      if(c.base!==(old?.revision??0))return {...old,conflict:true};
      const row={...c,revision:++revision};
      library.set(c.key,row);
      return row;
    });
    const rows=[...library.values()].filter(r=>r.revision>since).sort((a,b)=>a.revision-b.revision).slice(0,32);
    return route.fulfill({json:{ack,rows}});
  }};
}
