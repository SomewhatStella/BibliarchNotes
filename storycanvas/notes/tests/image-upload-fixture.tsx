import React from 'react';
import {createRoot} from 'react-dom/client';
import NodeCard from '../src/components/NodeCard';
import {uploadNodeImage} from '../src/lib/storage';
import type {StoryNode} from '../src/lib/types';
// Two empty picture cards: one on a board that can be edited, one on a view-only board.
const nodes: StoryNode[] = [
  {id:'open',type:'image',text:'',x:20,y:20,width:240,height:160},
  {id:'locked',type:'image',text:'',x:300,y:20,width:240,height:160},
];
const state = {explained:0, notices:[] as string[], edits:[] as unknown[], uploading:false};
(window as any).state = state;
let release: (() => void) | null = null;
(window as any).finishUpload = () => release?.();
const actions:any = {
  lockNode(){}, unlockNode(){}, openNode(){},
  editNode:(id:string,patch:unknown)=>state.edits.push({id,patch}),
  explainReadOnly:()=>state.explained++,
  // Same shape as StoryBoard's: the real checks in lib/storage, the answer shown as a notice.
  async uploadNodeImage(nodeId:string,file:File){
    state.uploading=true;
    if((window as any).holdUpload) await new Promise<void>(r=>{release=r;});
    const result = await uploadNodeImage(file,nodeId);
    state.uploading=false;
    if('path' in result) actions.editNode(nodeId,{imageUrl:result.path}); else state.notices.push(result.problem);
  },
};
createRoot(document.getElementById('root')!).render(<>{nodes.map(node=><NodeCard key={node.id} node={node} allNodes={nodes} allCharacters={[]} selected={false} actions={actions} readOnly={node.id==='locked'} onMouseDownMove={()=>{}} onMouseDownResize={()=>{}} onSelect={()=>{}} onStartConnect={()=>{}} onOpenInspector={()=>{}}/>)}</>);
