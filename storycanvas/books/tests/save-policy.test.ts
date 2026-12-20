import {expect,it} from 'vitest';
import {seed,emptyDoc,addRevision,newBook} from '../src/model';
import {largeRemoval,savePlan,wordDelta} from '../src/save-policy';
import {decodeDraft,encodeDraft} from '../src/draft-codec';

const date='2026-12-19T11:30:00Z';
const now=new Date(date);
const manuscript=(text:string)=>{
 const library=seed();
 library.books[0].chapters[0].scenes[0].content=emptyDoc([text]);
 return library;
};
it('accumulates edits across drafts and counts a rewrite only once',()=>{
 const a=manuscript('cat'),b=structuredClone(a);
 b.books[0].chapters[0].scenes[0].content=emptyDoc(['dog']);
 expect(savePlan(a,b,0,date,now)).toEqual({words:1,protect:false});
 expect(savePlan(a,b,499,date,now).reason).toBe('500+ words edited');
 expect(savePlan(a,b,0,'2026-12-18T23:59:00Z',now).reason).toBe('Daily checkpoint');
 const middle=' and '.repeat(1100);
 expect(wordDelta('cat'+middle+'mouse','dog'+middle+'mouse!').changed).toBe(1);
 const original='cat '.repeat(500),replacement='dog '.repeat(500);
 expect(largeRemoval(original,replacement)).toBe(true);
 expect(largeRemoval(original,original+'!')).toBe(false);
 expect(wordDelta(original,replacement)).toEqual({changed:500,removed:500});
});
it('requests a checkpoint on import, structure, manual and cover changes and protects removals',()=>{
 const a=seed(),b=structuredClone(a);
 b.books.push(newBook('Imported'));
 expect(savePlan(a,b,0,date,now).reason).toMatch(/import/);
 expect(savePlan(b,a,0,date,now).protect).toBe(true);
 b.books.pop();
 b.books[0].chapters.push(newBook('Other').chapters[0]);
 expect(savePlan(a,b,0,date,now).reason).toBe('Chapter added');
 expect(savePlan(b,a,0,date,now).protect).toBe(true);
 b.books[0].chapters.pop();
 b.books[0].cover={} as any;
 expect(savePlan(a,b,0,date,now).reason).toBe('Cover changed');
 b.books[0]=addRevision(b.books[0],'Manual review snapshot');
 expect(savePlan(a,b,0,date,now).reason).toBe('Saved manually');
});
it('compresses a rolling draft and preserves exact JSON order, Unicode and formatting',async()=>{
 const a=manuscript('“I’m here!” 🌻 漢字 '.repeat(2000));
 const compressed=await encodeDraft(a);
 expect(compressed.length).toBeLessThan(JSON.stringify(a).length/2);
 expect(JSON.stringify(await decodeDraft(compressed))).toBe(JSON.stringify(a));
 await expect(decodeDraft('invalid')).rejects.toThrow();
});

it('restores a book as a copy whose own earlier versions cannot collide with the original',async()=>{
 const {freshCopy}=await import('../src/guest-library');
 const {parseLibrary,restoreRevision}=await import('../src/model');
 const l=seed();
 const original=addRevision(l.books[0],'Manual review snapshot');
 const copy=freshCopy(original,'restored');
 const earlier=restoreRevision(copy,copy.revisions[0].id);
 expect(earlier.id).not.toBe(original.id);
 expect(earlier.chapters[0].scenes[0].id).toBe(copy.chapters[0].scenes[0].id);
 expect(parseLibrary(JSON.stringify({...l,books:[original,earlier]})).books).toHaveLength(2);
});
