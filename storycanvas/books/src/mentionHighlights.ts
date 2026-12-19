import {useEffect, useRef} from 'react';
import type {nameMatcher} from './characterMentions';

export interface Jump {scene:string;index:number;key:string}
type Match = ReturnType<typeof nameMatcher>;
type Mark = {range:Range;keys:string[]};
// Ranges are decorations only. Never wrap Lexical nodes, edit the manuscript,
// or add anything to the document that pagination and exports can see.
function marksFor(paper:HTMLElement, match:Match) {
  const groups:{group?:string;nodes:Text[]}[]=[];
  const selector='.editor :is(p,h1,h2,h3,h4,h5,h6), [aria-label="Illustration text"], .comic-bubble';
  for(const el of paper.querySelectorAll<HTMLElement>(selector)){
    const group=el.dataset.flowGroup;
    if(!group||groups.at(-1)?.group!==group)groups.push({group,nodes:[]});
    const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    for(let node=walk.nextNode();node;node=walk.nextNode())groups.at(-1)!.nodes.push(node as Text);
  }
  const result:Mark[]=[];
  for(const {nodes} of groups){
    const text=nodes.map(n=>n.data).join('');
    let i=0,offset=0;
    for(const hit of match(text)){
      const range=new Range();
      while(offset+nodes[i].length<=hit.start) offset+=nodes[i++].length;
      range.setStart(nodes[i],hit.start-offset);
      while(offset+nodes[i].length<hit.end) offset+=nodes[i++].length;
      range.setEnd(nodes[i],hit.end-offset);
      result.push({range,keys:hit.keys});
    }
  }
  return result;
}

export function useMentionHighlights(enabled:boolean,match:Match,onName:(keys:string[])=>void,jump:Jump|null){
  const show=useRef(onName);
  const locate=useRef<((target:Jump)=>void)|null>(null);
  useEffect(()=>{show.current=onName;});
  useEffect(()=>{
    const root=document.querySelector<HTMLElement>('.studio .document-scroller .pages');
    if(!enabled||!root)return;
    const Highlight=window.Highlight;
    const registry=CSS.highlights;
    const normal=Highlight&&new Highlight(),current=Highlight&&new Highlight();
    if(normal&&current){registry?.set('bib-cast',normal);registry?.set('bib-current',current);}
    const marks=new Map<HTMLElement,Mark[]>();
    const dirty=new Set<HTMLElement>();
    let frame=0,flash=0,seek=0;
    const refresh=(paper:HTMLElement)=>{
      for(const old of marks.get(paper)||[])normal?.delete(old.range);
      marks.delete(paper);
      if(!paper.isConnected)return;
      const next=marksFor(paper,match);
      for(const mark of next)normal?.add(mark.range);
      marks.set(paper,next);
    };
    const flush=()=>{frame=0;dirty.forEach(refresh);dirty.clear();};
    const observer=new MutationObserver(records=>{
      for(const r of records){
        const paper=(r.target instanceof Element?r.target:r.target.parentElement)?.closest<HTMLElement>('.paper');
        if(paper)dirty.add(paper);
        else{
          for(const n of [...r.addedNodes,...r.removedNodes])if(n instanceof HTMLElement){
            if(n.matches('.paper'))dirty.add(n);
            n.querySelectorAll<HTMLElement>('.paper').forEach(p=>dirty.add(p));
          }
        }
      }
      if(dirty.size&&!frame)frame=requestAnimationFrame(flush);
    });
    root.querySelectorAll<HTMLElement>('.paper').forEach(refresh);
    observer.observe(root,{childList:true,characterData:true,subtree:true});
    const click=(e:MouseEvent)=>{
      const paper=(e.target as Element).closest<HTMLElement>('.paper');
      if(!paper||!window.getSelection()?.isCollapsed)return;
      for(const hit of marks.get(paper)||[]){
        if([...hit.range.getClientRects()].some(r=>r.left<=e.clientX&&r.right>=e.clientX&&r.top<=e.clientY&&r.bottom>=e.clientY)){
          show.current(hit.keys);
          break;
        }
      }
    };
    root.addEventListener('click',click);
    locate.current=target=>{
      cancelAnimationFrame(seek);
      let attempts=0;
      const find=()=>{
        const paper=document.getElementById('page-'+target.scene);
        const hit=paper&&marks.get(paper)?.filter(m=>m.keys.includes(target.key))[target.index];
        const rect=hit?.range.getBoundingClientRect();
        const scroller=root.closest('.document-scroller');
        if(!rect?.height||!scroller){
          if(++attempts<30)seek=requestAnimationFrame(find);
          else paper?.scrollIntoView({block:'center'});
          return;
        }
        const bounds=scroller.getBoundingClientRect();
        scroller.scrollBy({top:rect.top-bounds.top-bounds.height*.4,left:rect.left<bounds.left||rect.right>bounds.right?rect.left-bounds.left-bounds.width/2:0});
        current?.clear();current?.add(hit!.range);clearTimeout(flash);
        flash=window.setTimeout(()=>current?.clear(),2300);
      };
      seek=requestAnimationFrame(find);
    };
    return ()=>{
      locate.current=null;observer.disconnect();root.removeEventListener('click',click);
      cancelAnimationFrame(frame);cancelAnimationFrame(seek);clearTimeout(flash);
      registry?.delete('bib-cast');registry?.delete('bib-current');
    };
  },[enabled,match]);
  useEffect(()=>{if(jump)locate.current?.(jump);},[jump]);
}
