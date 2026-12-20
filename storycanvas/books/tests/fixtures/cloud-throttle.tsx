// Browser fixture for tests/cloud-throttle.test.ts: the real CloudPanel with a fake account client.
import {createElement, useState} from 'react';
import {createRoot} from 'react-dom/client';
import CloudPanel from '../../src/CloudPanel';
import {seed} from '../../src/model';
function App(){
 const [key,setKey]=useState(0);
 (window as any).remount=()=>setKey(k=>k+1);
 const [historyOpen,setHistoryOpen]=useState(false);
 (window as any).historyOpen=()=>setHistoryOpen(true);
 const [library,setLibrary]=useState(()=>seed());
 (window as any).initial??=library;(window as any).edit=()=>setLibrary(l=>({...l,books:l.books.map((b,i)=>i?b:{...b,title:b.title+'x'})}));
 return createElement(CloudPanel,{key,library,historyOpen,onCloseHistory:()=>setHistoryOpen(false),onRestore:b=>{(window as any).restored=b.id;},userId:'u',deviceFresh:false,onLoad:setLibrary,onStatus:s=>{(window as any).status=s;}});
}
createRoot(document.getElementById('root')!).render(createElement(App));
