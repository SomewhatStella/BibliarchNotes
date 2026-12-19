import {describe,expect,it} from 'vitest';
import {emptyDoc,parseLibrary,seed} from '../src/model';
import {keyOf,mentions,nameMatcher,peopleFromBoards} from '../src/characterMentions';
describe('Character cards',()=>{
  it('matches literal names across formatting, whole words, initials and non-English text',()=>{
    const match=nameMatcher([{key:'a',names:['Ann','Ann Reed','Zoë','A.J.','李明']},{key:'b',names:['Ann']}]);
    const text='Anna, Ann Reed, ANN’s, zoë and A.J. met 李明.';
    expect(match(text).map(m=>[text.slice(m.start,m.end),m.keys])).toEqual([
      ['Ann Reed',['a']],['ANN',['a','b']],['zoë',['a']],['A.J.',['a']],['李明',['a']]
    ]);
    const book=seed().books[0],scene=book.chapters[0].scenes[0];
    scene.content=emptyDoc(['Ann','Ann Reed']);
    const blocks=scene.content.root.children as unknown as {children:{type:string;text:string}[]}[];
    blocks[1].children=[{type:'text',text:'Ann '},{type:'text',text:'Reed, Ann.'}];
    expect(mentions(book,match,'a').map(m=>[m.index,m.word])).toEqual([[0,'Ann'],[1,'Ann Reed'],[2,'Ann']]);
  });
  it('resolves only original cards, retains links across renames and reads inner board details',()=>{
    const cards=(text:string)=>peopleFromBoards('story',[
      {canvas_type:'main',nodes:[{type:'character',id:'ref',refNodeId:'a',text},{type:'character',id:'a',text,linkedCanvasId:'bio'}]},
      {canvas_type:'bio',nodes:[{type:'table',id:'stats',tableData:[{col2:'20',col1:'Age'},{col1:'Birthday',col2:''}]},{type:'text',id:'prompt',text:'Themes',content:'What themes do they represent?'},{type:'text',id:'t',text:'History',content:'<p>Back home</p>'}]}
    ]);
    expect(cards('Ann')).toHaveLength(1);
    expect(cards('Ann')[0].notes).toEqual(['Age — 20','History\nBack home']);
    expect(keyOf(cards('Ann')[0])).toBe(keyOf(cards('Anne')[0]));
    expect(keyOf(cards('Ann')[0])).not.toBe(keyOf({storyId:'another',nodeId:'a'}));
  });
  it('keeps links out of manuscript text and validates backup aliases',()=>{
    const library=seed(),book=library.books[0],original=JSON.stringify(book.chapters);
    book.castLinks=[{storyId:'s',nodeId:'person',aliases:['Ari']}];
    expect(parseLibrary(JSON.stringify(library)).books[0].castLinks).toEqual(book.castLinks);
    expect(JSON.stringify(book.chapters)).toBe(original);
    book.castLinks[0].aliases=['a'.repeat(101)];
    expect(()=>parseLibrary(JSON.stringify(library))).toThrow();
  });
});
