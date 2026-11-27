import {it,expect} from 'vitest';
import JSZip from 'jszip';
import {buildPrintHtml,buildEpub,textStyle,type PublishBook} from '../src/publishing';
const run=(text:string,style:string,format=0)=>({type:'text',version:1,text,format,style,mode:'normal',detail:0});
const book=(children:any[]):PublishBook=>({title:'Book',format:{widthMm:128,heightMm:182,marginMm:14},sections:[{id:'p',title:'Page',kind:'prose',content:{root:{type:'root',version:1,children:[{type:'paragraph',version:1,format:'',indent:0,children}]}}}]});
it('keeps the font, size and colour chosen in the toolbar in PDF and EPUB',async()=>{
 const b=book([run('Big red','font-size: 24px;color: #aa0000;'),run(' plain',''),run(' times','font-family: Times New Roman;',1)]);
 const html=buildPrintHtml(b);
 expect(html).toContain('<span style="font-size:24px;color:#aa0000">Big red</span>');
 expect(html).toContain('<span style="font-family:Times New Roman"><strong> times</strong></span>');
 expect(html).toContain(' plain');
 const zip=await JSZip.loadAsync(await buildEpub(b));
 expect(await zip.file('OEBPS/section-1.xhtml')!.async('string')).toContain('<span style="font-size:24px;color:#aa0000">Big red</span>');
});
it('drops anything that is not a plain font, size or colour',()=>{
 expect(textStyle('color:inherit;font-size:inherit')).toBe('');
 expect(textStyle('background:url(http://x);color:red;position:fixed')).toBe('color:red');
 expect(textStyle('font-family:x;}</style><script>')).toBe('font-family:x');expect(textStyle('font-family:a{b}')).toBe('');
 expect(textStyle('font-family:"Bibliarch-font-abc"')).toBe('font-family:"Bibliarch-font-abc"');
 expect(buildPrintHtml(book([run('q','font-family:"A"')]))).toContain('style="font-family:&quot;A&quot;"');
});
