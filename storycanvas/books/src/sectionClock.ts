// Same module in each separately built workspace. A hidden tab never hands its
// seconds to another section or another account. Analytics never blocks a save.
export type Section = 'home' | 'notes' | 'books' | 'activities';
export function startSectionClock(owner:string, section:Section, report:(seconds:number)=>Promise<boolean>) {
  const key='bibliarch.section.v1:'+owner+':'+section;
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago'});
  const events=['pointerdown','pointermove','keydown','wheel','touchstart','scroll'] as const;
  let input=Date.now(), last=input, sent=input, pending=0, busy=false, marked='', stopped=false;
  try { marked=localStorage.getItem(key)??''; } catch {}
  async function flush(open=false) {
    const seconds=Math.min(180,Math.floor(pending/1000));
    if (busy || (!seconds && !open)) return;
    busy=true;
    sent=Date.now();
    const stamp=day.format(sent);
    pending-=seconds*1000;
    try {
      if(await report(seconds)){
        marked=stamp;
        try {localStorage.setItem(key,stamp);} catch {}
      }
    } catch { /* Best effort. Replaying an unconfirmed interval could double count it. */ }
    finally {busy=false;}
  }
  function tick(leaving=false){
    const now=Date.now();
    if(leaving || document.visibilityState==='visible'){
      const active=Math.min(input+180000,now)-last;
      pending+=Math.max(0,Math.min(active,10000));
      if(leaving || (pending>=1000 && now-sent>=180000))void flush();
    }
    last=now;
  }
  const touch=()=>{input=Date.now();};
  function visibility(){
    if(document.visibilityState==='hidden')tick(true);
    else {
      last=input=Date.now();
      if(marked!==day.format(last) && last-sent>=180000)void flush(true);
    }
  }
  // Defer the first check so React's development remount doesn't send twice.
  queueMicrotask(()=>{if(!stopped && document.visibilityState==='visible' && marked!==day.format(Date.now()))void flush(true);});
  const timer=setInterval(()=>tick(),5000);
  for(const e of events)window.addEventListener(e,touch,{passive:true,capture:true});
  document.addEventListener('visibilitychange',visibility);
  return ()=>{
    stopped=true;
    clearInterval(timer);
    for(const e of events)window.removeEventListener(e,touch,true);
    document.removeEventListener('visibilitychange',visibility);
    if(document.visibilityState==='visible')tick(true);
  };
}
