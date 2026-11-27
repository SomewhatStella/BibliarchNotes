import {readFileSync} from 'node:fs';
import ts from 'typescript';
import assert from 'node:assert/strict';
import test from 'node:test';
function load(path){const exports={};new Function('exports',ts.transpile(readFileSync(path,'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}))(exports);return exports;}
const P=load('src/lib/prompt-target.ts');
const row=(canvas_type,parent,kind='folder',label=canvas_type)=>({canvas_type,label,parent,kind});
const MAIN={canvas_type:'main',label:null,parent:null,kind:'main'};
const flat=t=>t.map(s=>`${'-'.repeat(s.depth)}${s.canvasType}`);

test('section tree: main first, children indented depth first in row order',()=>{
  const t=P.buildSectionTree([MAIN,row('a','main'),row('a1','a','character','Ana'),row('b','main','location'),row('a2','a','event'),row('a1x','a1')]);
  assert.deepEqual(flat(t),['main','-a','--a1','---a1x','--a2','-b']);
  assert.deepEqual(t[0],{canvasType:'main',label:'Main board',kind:'main',depth:0});
  assert.equal(t[2].label,'Ana');assert.equal(t[2].kind,'character');assert.equal(t.at(-1).kind,'location');
});
test('section tree: rows not reachable from main are left out',()=>{
  const t=P.buildSectionTree([MAIN,row('a','main'),row('orphan','gone'),row('orphan-child','orphan'),row('island','island2'),row('island2','island')]);
  assert.deepEqual(flat(t),['main','-a']);
});
test('section tree: a cycle back up the tree and duplicate boards show once',()=>{
  const t=P.buildSectionTree([MAIN,row('a','main'),row('b','a'),row('a','b'),row('main','b'),row('b','main'),row('a','main')]);
  assert.deepEqual(flat(t),['main','-a','--b']);
  assert.equal(new Set(t.map(s=>s.canvasType)).size,t.length);
});
test('section tree: works without the main row, blank labels and odd kinds are tidied',()=>{
  const t=P.buildSectionTree([row('a','main','weird','  '),null,{canvas_type:'',parent:'main',kind:'folder',label:'x'}]);
  assert.deepEqual(t.map(s=>[s.canvasType,s.label,s.kind]),[['main','Main board','main'],['a','Untitled','folder']]);
});

const n=(id,type,linkedCanvasId)=>({id,type,...(linkedCanvasId?{linkedCanvasId}:{})});
test('board target follows the openNode rule',()=>{
  assert.equal(P.boardTargetOf(n('1','folder')),'folder-canvas-1');
  assert.equal(P.boardTargetOf(n('1','character','char-x')),'char-x');
  assert.equal(P.boardTargetOf(n('1','location')),'location-canvas-1');
  assert.equal(P.boardTargetOf(n('1','event')),null);
  assert.equal(P.boardTargetOf(n('1','event','ev-board')),'ev-board');
  assert.equal(P.boardTargetOf(n('1','text')),null);
});
test('path from main to a board, through each parent card',()=>{
  const canvases={
    main:{nodes:[n('t','text'),n('f','folder'),n('c','character','hero')]},
    'folder-canvas-f':{nodes:[n('l','location'),n('e','event','ev')]},
    'location-canvas-l':{nodes:[n('deep','folder')]},
  };
  assert.deepEqual(P.findBoardPath(canvases,'main'),[]);
  assert.deepEqual(P.findBoardPath(canvases,'hero').map(x=>x.id),['c']);
  assert.deepEqual(P.findBoardPath(canvases,'folder-canvas-deep').map(x=>x.id),['f','l','deep']);
  assert.deepEqual(P.findBoardPath(canvases,'ev').map(x=>x.id),['f','e']);
  assert.equal(P.findBoardPath(canvases,'deleted-board'),null);
  assert.equal(P.findBoardPath({},'hero'),null);
});
test('path finding survives cycles and boards that point back up',()=>{
  const canvases={main:{nodes:[n('a','folder','A')]},A:{nodes:[n('b','folder','B'),n('up','folder','main')]},B:{nodes:[n('back','folder','A')]}};
  assert.deepEqual(P.findBoardPath(canvases,'B').map(x=>x.id),['a','b']);
  assert.equal(P.findBoardPath(canvases,'nowhere'),null);
});
test('link and guard key',()=>{
  assert.equal(P.promptHref('s1',{text:'A & B?',kind:'Character'},'folder-canvas-1'),'/story/s1?prompt=A%20%26%20B%3F&promptKind=Character&board=folder-canvas-1');
  assert.equal(P.promptNoteTitle('Character'),'Writing prompt (character)');assert.equal(P.promptNoteTitle('Character','2026-11-27'),'Prompt for November 27, 2026 (character)');assert.equal(P.promptNoteTitle('World','nope'),'Writing prompt (world)');assert.match(P.promptHref('s',{text:'a b',kind:'Plot'},'main','2026-11-27'),/promptDay=2026-11-27$/);
  assert.equal(P.promptGuardKey('s','b','x'),P.promptGuardKey('s','b','x'));
  assert.notEqual(P.promptGuardKey('s','b','x'),P.promptGuardKey('s','b','y'));
  assert.notEqual(P.promptGuardKey('s','b','x'),P.promptGuardKey('s','c','x'));
});
