// Keep the JSON byte order intact for the cross-device baseline fingerprint.
export const DRAFT_FORMAT='books-draft-gzip-v1';
export async function gzipJSON(json:string):Promise<ArrayBuffer>{
  const stream=new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}
export async function encodeDraft(value:unknown):Promise<string>{
  const bytes=new Uint8Array(await gzipJSON(JSON.stringify(value)));
  let binary='';
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}
export async function decodeDraft(data:string):Promise<unknown>{
  const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}
