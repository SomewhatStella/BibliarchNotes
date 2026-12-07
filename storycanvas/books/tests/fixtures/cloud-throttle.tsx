// Browser fixture for tests/cloud-throttle.test.ts: the real CloudPanel with a fake account client.
import {createElement, useState} from 'react';
import {createRoot} from 'react-dom/client';
import CloudPanel from '../../src/CloudPanel';
import {seed} from '../../src/model';
function App(){
 const [library,setLibrary]=useState(()=>seed());
 (window as any).initial??=library;(window as any).edit=()=>setLibrary(l=>({...l,books:l.books.map((b,i)=>i?b:{...b,title:b.title+'x'})}));
 return createElement(CloudPanel,{library,userId:'u',deviceFresh:false,onLoad:setLibrary,onStatus:s=>{(window as any).status=s;}});
}
createRoot(document.getElementById('root')!).render(createElement(App));
