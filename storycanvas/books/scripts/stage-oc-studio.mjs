// Stage only the verified website package. No deploy, upload, or access to browser data.
import {existsSync, mkdtempSync, mkdirSync, readFileSync, renameSync, writeFileSync, rmSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import JSZip from 'jszip';

const root=fileURLToPath(new URL('../',import.meta.url));
const file=process.argv[2];
if (!file) throw Error('Pass the oc-studio.zip produced by npm run build:website.');
const archive=await JSZip.loadAsync(readFileSync(resolve(file)), {checkCRC32:true});
const dest=join(root,'public/oc-studio');
const read=async name=>archive.file(name)?.async('string');
if (!(await read('index.html'))?.includes('src="/oc-studio/assets/') ||
    JSON.parse(await read('app.webmanifest')).scope!=='/oc-studio/' ||
    JSON.parse(await read('library/index.json')).faces.length ||
    !(await read('sw.js'))?.includes('"/oc-studio/index.html"')) throw Error('Expected a website build with an empty photo catalog.');
if(existsSync(dest) && !existsSync(join(dest,'app.webmanifest'))) throw Error('Unexpected existing directory.');
const temp=mkdtempSync(join(root,'.oc-stage-'));
try {
  const output=join(temp,'new');
  for(const item of Object.values(archive.files)){
    if(item.dir || ['_headers','robots.txt'].includes(item.name)) continue;
    if(item.name!==item.unsafeOriginalName || !/^[\w.-]+(\/[\w.-]+)*$/.test(item.name) || item.name.includes('..')) throw Error('Unexpected path');
    const path=join(output,item.name);
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,await item.async('nodebuffer'));
  }
  if(existsSync(dest)) renameSync(dest,join(temp,'previous'));
  try { renameSync(output,dest); }
  catch(e){if(existsSync(join(temp,'previous'))) renameSync(join(temp,'previous'),dest);throw e;}
  console.log('Staged local OC Studio in '+dest);
} finally {
  if(existsSync(dest)) rmSync(temp,{recursive:true,force:true});
}
