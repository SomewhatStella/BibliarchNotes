import {describe, expect, it} from 'vitest';
import {packedJSON, shareClone, unpackJSON} from '../src/packed-json';
import {addRevision, parseLibrary, type Library} from '../src/model';
import {createPresetBook} from '../src/templates';

const picture = (n: number) => 'data:image/jpeg;base64,' + String.fromCharCode(65 + n).repeat(1_400_000);

function libraryWithPictures(): Library {
  let book = createPresetBook('novel');
  const pages = book.chapters.flatMap(c => c.scenes);
  pages.slice(0, 4).forEach((s, i) => { s.image = {src: picture(i), alt: '', width: 100, align: 'center'} as any; });
  for (let i = 0; i < 12; i++) book = addRevision(book, 'Automatic');
  return {version: 1, books: [book], activeBook: book.id, activeScene: pages[0].id};
}

describe('packed library JSON', () => {
  it('writes each picture once however many earlier versions hold it, and reads back the same library', () => {
    const lib = libraryWithPictures();
    const plain = JSON.stringify(lib);
    const packed = packedJSON(lib);
    expect(plain.length).toBeGreaterThan(70_000_000); // 4 pictures × 13 copies
    expect(packed.length).toBeLessThan(6_000_000);
    const back = parseLibrary(packed);
    expect(JSON.stringify(back)).toBe(plain);
    // Every copy of a picture is one string in memory.
    const pages = (b: any) => b.chapters.flatMap((c: any) => c.scenes);
    expect(pages(back.books[0].revisions[5])[0].image.src).toBe(pages(back.books[0])[0].image.src);
    expect(packedJSON(back)).toBe(packed);
  });
  it('leaves a library without pictures exactly as JSON.stringify writes it', () => {
    const book = createPresetBook('novel');
    const lib = {version: 1, books: [book], activeBook: book.id, activeScene: book.chapters[0].scenes[0].id};
    expect(packedJSON(lib)).toBe(JSON.stringify(lib));
    expect(parseLibrary(JSON.stringify(lib))).toEqual(lib);
  });
  it('keeps text that looks like a reference, and rejects a missing file', () => {
    const odd = {a: '\u0000bibliarch-file:0', b: picture(1), c: ['x', picture(1)]};
    expect(unpackJSON(packedJSON(odd))).toEqual(odd);
    expect(() => unpackJSON('{"bibliarchPacked":1,"files":[],"value":{"a":"\\u0000bibliarch-file:3"}}')).toThrow();
  });
  it('copies data without copying its strings', () => {
    const v = {a: [{s: picture(2)}], n: 1, z: null};
    const c = shareClone(v);
    expect(c).toEqual(v);
    expect(c.a).not.toBe(v.a);
    c.a[0].s = 'changed';
    expect(v.a[0].s).toBe(picture(2));
  });
});
