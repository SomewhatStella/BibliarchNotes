/**
 * What this device last agreed with the account copy. New markers keep only a short fingerprint
 * (`hash`) of the library text, never the whole library: a full copy in localStorage on every save
 * could fill the browser's storage once a book has pictures. Older markers stored the full text as
 * `snapshot`; they are still understood until the next successful save replaces them.
 */
export type CloudBaseline={version:number;hash?:string;snapshot?:string};
/** Fast 53-bit fingerprint (cyrb53) plus the length. Only used to notice "is this the same text". */
export function syncHash(text:string):string{
 let h1=0xdeadbeef,h2=0x41c6ce57;
 for(let i=0;i<text.length;i++){const ch=text.charCodeAt(i);h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677);}
 h1=Math.imul(h1^(h1>>>16),2246822507);h1^=Math.imul(h2^(h2>>>13),3266489909);
 h2=Math.imul(h2^(h2>>>16),2246822507);h2^=Math.imul(h1^(h1>>>13),3266489909);
 return `${text.length.toString(36)}-${(4294967296*(2097151&h2)+(h1>>>0)).toString(36)}`;
}
export function sameAsBaseline(baseline:CloudBaseline|null|undefined,text:string):boolean{
 if(!baseline)return false;
 if(typeof baseline.hash==='string')return baseline.hash===syncHash(text);
 return typeof baseline.snapshot==='string'&&baseline.snapshot===text;
}
export function cloudOpenDecision(fresh:boolean,unchanged:boolean,local:string,remote:string,baseline:CloudBaseline|null,version:number):'load'|'save'|'conflict'{
 if(local===remote)return 'load';
 if(!unchanged)return 'conflict';
 if(fresh||sameAsBaseline(baseline,local))return 'load';
 if(baseline?.version===version)return 'save';
 return 'conflict';
}
