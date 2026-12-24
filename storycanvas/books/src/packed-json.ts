/*
 * JSON for a library that holds each picture once.
 *
 * Every earlier version of a book (up to 17) keeps its own copy of the pages, pictures included.
 * In memory those copies can share one picture, but plain JSON.stringify writes the picture out
 * again for every copy: a 10,000-word book with 39 pictures (30 MB) came to 394 MB of text, and
 * each save built that text more than once, so Chrome ran out of memory (Dec 2026).
 *
 * `packedJSON` writes every large embedded file once, in `files`, and puts a short reference
 * where it was used. A value without large files is written exactly as JSON.stringify would, so
 * libraries without pictures are stored byte for byte as before. `unpackJSON` reads both forms
 * and gives every use of the same file the same string, so memory holds each picture once.
 */
const MIN = 16 * 1024;
const DATA_URL = /^data:[a-z0-9.+/-]+(;[a-z0-9=.-]+)*;base64,/i;
const PREFIX = '\u0000bibliarch-file:';
const TOKEN = /^\u0000bibliarch-file:(\d+)$/;
type Packed = {bibliarchPacked: 1; files: string[]; value: unknown};

const isPacked = (v: any): v is Packed => !!v && typeof v === 'object' && v.bibliarchPacked === 1 && Array.isArray(v.files) && 'value' in v && Object.keys(v).length === 3;

export function packedJSON(value: unknown): string {
  const index = new Map<string, number>(), files: string[] = [];
  const json = JSON.stringify(value, (_k, v) => {
    // A string that happens to look like a reference is stored as a file too, so it reads back unchanged.
    if (typeof v !== 'string' || !((v.length >= MIN && DATA_URL.test(v)) || v.startsWith(PREFIX))) return v;
    let i = index.get(v);
    if (i === undefined) { i = files.length; files.push(v); index.set(v, i); }
    return PREFIX + i;
  });
  if (!files.length) return json;
  return `{"bibliarchPacked":1,"files":${JSON.stringify(files)},"value":${json}}`;
}

/** Parse plain or packed JSON. Repeated large strings come back as one shared string. */
export function unpackJSON(raw: string): any {
  const shared = new Map<string, string>();
  const share = (v: string) => { const known = shared.get(v); if (known !== undefined) return known; shared.set(v, v); return v; };
  const outer = JSON.parse(raw, (_k, v) => typeof v === 'string' && v.length >= MIN ? share(v) : v);
  if (!isPacked(outer)) return outer;
  const files = outer.files;
  if (!files.every(f => typeof f === 'string')) throw Error('Invalid Bibliarch backup. No existing writing was changed.');
  const swap = (v: unknown): unknown => {
    if (typeof v === 'string') {
      const m = TOKEN.exec(v);
      if (!m) return v;
      const f = files[Number(m[1])];
      if (f === undefined) throw Error('Invalid Bibliarch backup. No existing writing was changed.');
      return f;
    }
    if (Array.isArray(v)) return v.map(swap);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
    return v;
  };
  return swap(outer.value);
}

/** A deep copy of JSON data that shares strings (they never change) instead of copying them. */
export function shareClone<T>(value: T): T {
  const copy = (v: any): any => {
    if (Array.isArray(v)) return v.map(copy);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)]));
    return v;
  };
  return copy(value);
}
