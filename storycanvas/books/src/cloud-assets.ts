/*
 * Pictures, ornaments and fonts are stored once in the account, not inside every saved copy.
 *
 * Each upload of a library used to carry every picture as text (up to 50 MB a copy), and every
 * save is kept as a version, so the same pictures were stored again and again (22 GB by Dec 2026).
 * Now any large embedded file is uploaded once to `<owner>/assets/<sha-256>` and the copy that is
 * saved holds a short reference instead. The name is the file's own fingerprint, so the same file
 * is never uploaded twice, and an asset never changes once written.
 *
 * Loading puts the files back before anything else sees the library. Copies saved before this
 * change contain no references and load exactly as before. Nothing is ever deleted here.
 */
export const ASSET_PREFIX = 'bibliarch-asset:';
/** Embedded files at least this long (characters of base64 text) are stored separately. */
export const ASSET_MIN = 16 * 1024;
const DATA_URL = /^data:[a-z0-9.+/-]+(;[a-z0-9=.-]+)*;base64,/i;
const REF = /^bibliarch-asset:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/assets\/([0-9a-f]{64})$/;

export const isAssetRef = (v: unknown): v is string => typeof v === 'string' && REF.test(v);
export const assetPath = (ref: string) => ref.slice(ASSET_PREFIX.length);
const shouldPack = (v: string) => v.length >= ASSET_MIN && DATA_URL.test(v);

const fingerprints = new Map<string, string>();
export async function sha256(text: string): Promise<string> {
  const known = fingerprints.get(text);
  if (known) return known;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  if (fingerprints.size > 500) fingerprints.clear();
  fingerprints.set(text, hex);
  return hex;
}

/** A copy of `value` with every embedded file swapped for a reference. Each file goes through
 * `store(path, dataUrl)` first; a reference is only written once its upload succeeded. */
export async function packAssets(value: unknown, owner: string, store: (path: string, data: string) => Promise<void>): Promise<unknown> {
  const found = new Map<string, string>();
  const collect = (v: unknown): void => {
    if (typeof v === 'string') { if (shouldPack(v)) found.set(v, ''); return; }
    if (Array.isArray(v)) { v.forEach(collect); return; }
    if (v && typeof v === 'object') for (const x of Object.values(v)) collect(x);
  };
  collect(value);
  if (!found.size) return value;
  const files = [...found.keys()];
  await runLimited(files, 4, async (data) => {
    const path = `${owner}/assets/${await sha256(data)}`;
    await store(path, data);
    found.set(data, ASSET_PREFIX + path);
  });
  const swap = (v: unknown): unknown => {
    if (typeof v === 'string') return found.get(v) || v;
    if (Array.isArray(v)) return v.map(swap);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
    return v;
  };
  return swap(value);
}

/** The library with every reference replaced by its file again. Any file that can't be fetched
 * fails the whole load, so a library is never shown (or saved back) with pictures missing. */
export async function unpackAssets(value: unknown, fetchAsset: (path: string) => Promise<string>): Promise<unknown> {
  const refs = new Set<string>();
  const collect = (v: unknown): void => {
    if (isAssetRef(v)) { refs.add(v); return; }
    if (Array.isArray(v)) { v.forEach(collect); return; }
    if (v && typeof v === 'object') for (const x of Object.values(v)) collect(x);
  };
  collect(value);
  if (!refs.size) return value;
  const files = new Map<string, string>();
  await runLimited([...refs], 6, async (ref) => {
    const path = assetPath(ref);
    const data = await fetchAsset(path);
    if (typeof data !== 'string' || !DATA_URL.test(data) || (await sha256(data)) !== path.split('/').pop())
      throw new Error('A picture in your saved library could not be loaded. Nothing has been changed; try again in a moment.');
    files.set(ref, data);
  });
  const swap = (v: unknown): unknown => {
    if (typeof v === 'string') return files.get(v) ?? v;
    if (Array.isArray(v)) return v.map(swap);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
    return v;
  };
  return swap(value);
}

async function runLimited<T>(items: T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const lane = async () => { while (next < items.length) { const item = items[next++]!; await work(item); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
}
