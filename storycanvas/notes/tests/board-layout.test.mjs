import {readFileSync} from 'node:fs';
import ts from 'typescript';
import assert from 'node:assert/strict';
import test from 'node:test';
function load(path){const exports={};new Function('exports',ts.transpile(readFileSync(path,'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}))(exports);return exports;}
const layout=load('src/lib/board-layout.ts'),views=load('src/lib/view-memory.ts'),shapes=load('src/lib/shapes.ts');
const card=(id,x,y,extra={})=>({id,x,y,width:200,height:100,text:id,content:'',type:'text',...extra});

// ── stacking ──
test('a new card goes on top of its board, capped below lines and controls',()=>{
  assert.equal(layout.nextZIndex([]),1);
  assert.equal(layout.nextZIndex([card('a',0,0,{zIndex:3}),card('b',0,0,{zIndex:7})]),8);
  assert.equal(layout.nextZIndex([card('a',0,0)]),1); // no saved zIndex
  assert.equal(layout.nextZIndex([card('a',0,0,{zIndex:39})]),40);
  assert.equal(layout.nextZIndex([card('a',0,0,{zIndex:500})]),40);
  // cards inside a list don't count
  assert.equal(layout.nextZIndex([card('a',0,0,{zIndex:2}),card('b',0,0,{zIndex:30,parentId:'l'})]),3);
  assert.ok(layout.MAX_CARD_Z<45);
});
test('saved high zIndex values are only drawn lower, never rewritten',()=>{
  assert.equal(layout.displayZIndex(undefined),1);
  assert.equal(layout.displayZIndex(12),12);
  assert.equal(layout.displayZIndex(300),40);
  assert.equal(shapes.shapeZIndex({type:'shape',shape:{kind:'rect',layer:'front'},zIndex:300}),40);
});

// ── click vs drag ──
test('a press only becomes a drag past a few pixels',()=>{
  assert.equal(layout.pastDragThreshold(0,0),false);
  assert.equal(layout.pastDragThreshold(1,1),false);
  assert.equal(layout.pastDragThreshold(3,2),false);
  assert.equal(layout.pastDragThreshold(4,0),true);
  assert.equal(layout.pastDragThreshold(-3,-3),true);
});

// ── dropping into lists and boards ──
test('any normal card drops into a list; decorations and lists do not',()=>{
  const list=card('L',400,0,{type:'list',width:300,height:300,childIds:[]});
  for(const type of ['text','compact-text','character','folder','table','image','event']){
    const n=card('n',0,0,{type});
    assert.deepEqual(layout.findDropTarget(n,450,100,[list,n]),{id:'L',kind:'list'},type);
  }
  for(const type of ['shape','drawing','line','list']){
    const n=card('n',0,0,{type});
    assert.equal(layout.findDropTarget(n,450,100,[list,n]),null,type);
  }
});
test('the center must land on the target, and a target the card started on is ignored',()=>{
  const list=card('L',400,0,{type:'list',width:300,height:300});
  const n=card('n',0,0);
  assert.equal(layout.findDropTarget(n,250,0,[list,n]),null); // only the edge overlaps
  const sitting=card('n',450,50);
  assert.equal(layout.findDropTarget(sitting,460,60,[list,sitting]),null);
});
test('a near miss that left the card overlapping a list can be dragged in afterwards',()=>{
  const list=card('L',400,0,{type:'list',width:300,height:300});
  const nearMiss=card('n',250,0); // overlaps the list, center (350,50) outside it
  assert.deepEqual(layout.findDropTarget(nearMiss,350,0,[list,nearMiss]),{id:'L',kind:'list'});
});
test('a list can still be dropped onto a folder board',()=>{
  const folder=card('F',400,0,{type:'folder',width:300,height:300});
  const l=card('l',0,0,{type:'list'});
  assert.deepEqual(layout.findDropTarget(l,450,100,[folder,l]),{id:'F',kind:'board'});
});

// ── placing a moved card ──
test('a moved card lands at the top-left free spot of the target board',()=>{
  assert.deepEqual(layout.topLeftFreeSpot([],200,100),{x:80,y:80});
  const busy=[card('a',80,80)];
  const spot=layout.topLeftFreeSpot(busy,200,100);
  assert.equal(spot.y,80);
  assert.ok(spot.x>=80+200+16);
  // frames and list members don't take space
  assert.deepEqual(layout.topLeftFreeSpot([card('f',0,0,{type:'shape',shape:{kind:'frame'},width:2000,height:2000}),card('m',80,80,{parentId:'L'})],200,100),{x:80,y:80});
});

// ── remembered zoom and scroll ──
test('board views are remembered per story and board, and survive a reload',()=>{
  const stored={};
  const storage={getItem:(k)=>stored[k]??null,setItem:(k,v)=>{stored[k]=v;}};
  views.resetViewMemory();
  const a=views.viewKey('s1','main'),b=views.viewKey('s1','folder-1'),c=views.viewKey('s2','main');
  views.rememberView(a,{zoom:0.8,left:120,top:300},storage);
  views.rememberView(b,{zoom:1.4,left:0,top:10},storage);
  assert.deepEqual(views.recallView(a,storage),{zoom:0.8,left:120,top:300});
  assert.equal(views.recallView(c,storage),null);
  views.resetViewMemory(); // a reload
  assert.deepEqual(views.recallView(b,storage),{zoom:1.4,left:0,top:10});
  views.rememberView(a,{zoom:NaN,left:0,top:0},storage); // ignored
  assert.equal(views.recallView(a,storage).zoom,0.8);
});
test('broken or blocked storage never throws',()=>{
  views.resetViewMemory();
  const throwing={getItem:()=>{throw new Error('blocked');},setItem:()=>{throw new Error('full');}};
  views.rememberView('k',{zoom:1,left:5,top:5},throwing);
  assert.deepEqual(views.recallView('k',throwing),{zoom:1,left:5,top:5});
  views.resetViewMemory();
  assert.equal(views.recallView('k',{getItem:()=>'not json',setItem(){}}),null);
  views.resetViewMemory();
  assert.equal(views.recallView('k',null),null);
});
