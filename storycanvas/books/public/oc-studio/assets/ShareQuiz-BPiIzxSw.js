import{c as e,d as t,m as n,n as r}from"./index-Bw7pp1ki.js";import{a as i,i as a}from"./ErrorBoundary-BiFyfFpM.js";import{i as o}from"./backup-ziTVn0Mc.js";import{Lr as s,xn as c,zr as l}from"./App-CyaD7dQh.js";import{l as u,u as d}from"./shell-9C4ug_zh.js";var f={name:`link`,size:24,node:[[`path`,{d:`M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71`,key:`1cjeqo`}],[`path`,{d:`M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71`,key:`19qd67`}]]};f.node;var p=i(f),m=n(e(),1),h=`/**
 * Add up the points of the chosen answers. \`picks[i]\` is the answer id chosen for question i.
 * Ties are broken, in order, by: more answers that gave the character points, the character who scored
 * on the latest question, then the order of \`characterIds\`. So the same answers always give the same result.
 */
export function scoreQuiz(characterIds, questions, picks) {
  const totals = Object.create(null), hits = Object.create(null), last = Object.create(null);
  for (const id of characterIds) { totals[id] = 0; hits[id] = 0; last[id] = -1; }
  questions.forEach((q, qi) => {
    const a = q.answers.find(x => x.id === picks[qi]);
    if (!a) return;
    for (const [id, p] of Object.entries(a.points)) {
      if (!(id in totals) || !(p > 0)) continue;
      totals[id] += p; hits[id] += 1; last[id] = qi;
    }
  });
  const order = new Map(characterIds.map((id, i) => [id, i]));
  const ranking = [...characterIds].sort((a, b) => totals[b] - totals[a] || hits[b] - hits[a] || last[b] - last[a] || order.get(a) - order.get(b));
  return {winnerId: ranking[0] ?? null, totals, ranking};
}

`,g=`// Standalone player. Bundled verbatim with quizScore.js and the quiz's public data.
const root=document.querySelector('main');
const quiz=JSON.parse(document.getElementById('quiz').textContent);
const {people,questions}=quiz;
const picks=[];
let nickname='';
document.title=quiz.title;

function el(tag,text,parent=root){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  parent.append(node);
  return node;
}
function picture(src,parent=root){
  if(typeof src!=='string'||!/^data:image\\/(png|jpeg|webp|svg\\+xml);/i.test(src))return;
  const img=el('img',null,parent);
  img.src=src;
  img.alt='';
}
function button(label,click,parent=root){
  const b=el('button',label,parent);
  b.onclick=click;
  return b;
}
function start(){
  root.replaceChildren();
  window.scrollTo(0,0);
  el('small','Personality quiz');
  picture(quiz.cover);
  el('h1',quiz.title);
  if(quiz.author)el('b','By '+quiz.author);
  el('p',quiz.intro);
  const faces=el('div');
  faces.className='faces';
  for(const c of people)picture(c.portrait,faces);
  el('p',questions.length+(questions.length===1?' question':' questions')+' · '+people.length+' possible results');
  const form=el('div');
  form.className='start';
  const input=el('input',null,el('label','Your nickname',form));
  input.placeholder='Guest';
  input.maxLength=48;
  input.value=nickname;
  const begin=()=>{nickname=input.value.trim();ask(0);};
  button('Start the quiz',begin,form);
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)begin();};
}
function ask(i){
  root.replaceChildren();
  window.scrollTo(0,0);
  const q=questions[i];
  el('small','Question '+(i+1)+' of '+questions.length);
  const bar=el('progress');
  bar.max=questions.length;
  bar.value=i+1;
  el('h1',q.text);
  picture(q.image);
  const choices=el('section');
  if(q.answers.some(a=>a.image))choices.className='pictures';
  q.answers.forEach((a,index)=>{
    const b=button('',()=>{
      picks[i]=a.id;
      if(i+1===questions.length)finish();
      else ask(i+1);
    },choices);
    b.setAttribute('aria-pressed',picks[i]===a.id);
    picture(a.image,b);
    if(a.text)el('span',a.text,b);
    else b.setAttribute('aria-label','Picture '+String.fromCharCode(65+index));
  });
  button('← Back',()=>i?ask(i-1):start()).className='secondary';
}
function finish(){
  root.replaceChildren();
  window.scrollTo(0,0);
  const result=scoreQuiz(people.map(c=>c.id),questions,picks);
  const winner=people.find(c=>c.id===result.winnerId);
  el('small',nickname?nickname+', you got':'You got');
  el('h1',winner.name);
  picture(winner.portrait);
  el('p',winner.description);
  const details=el('details');
  el('summary','Why you matched '+winner.name,details);
  questions.forEach((q,i)=>{
    const j=q.answers.findIndex(a=>a.id===picks[i]);
    const a=q.answers[j];
    if(!a.points[winner.id])return;
    el('b',q.text,details);
    el('p',a.text||'Picture '+String.fromCharCode(65+j),details);
  });
  button('Copy result',async e=>{
    const text=(nickname||'I')+' got '+winner.name+' · '+quiz.title;
    try{await navigator.clipboard.writeText(text);e.target.textContent='Copied!';}
    catch{const field=el('input');field.value=text;field.select();}
  });
  button('Take it again',()=>{picks.length=0;nickname='';start();}).className='secondary';
}
start();
`,_=`*{box-sizing:border-box}
body{margin:0;grid-template-columns:minmax(0,1fr);color:#241939;background:radial-gradient(ellipse at 10% 10%,#efbbe688,transparent 58%),radial-gradient(circle at 88% 92%,#8c7ae777,transparent 55%),#42336b;min-height:100dvh;display:grid;place-items:center;padding:clamp(10px,4vw,56px);font:17px/1.5 system-ui,sans-serif}
main{display:grid;grid-template-columns:minmax(0,1fr);gap:17px;width:min(100%,640px);min-width:0;border-radius:25px;background:white;padding:clamp(18px,5vw,46px);text-align:center;overflow-wrap:anywhere;box-shadow:0 14px 46px #190d3e35}
h1,p{margin:0;white-space:pre-wrap}
h1{font-size:clamp(27px,5vw,40px);line-height:1.12;letter-spacing:-.04em}
small{font-weight:750;text-transform:uppercase;color:#5941a5;letter-spacing:2px}
p{color:#554e67}
img{max-width:100%;max-height:300px;margin:auto;display:block;border-radius:16px}
.faces{display:flex;justify-content:center;flex-wrap:wrap}
.faces img{width:56px;height:56px;object-fit:cover;border:2px solid white;border-radius:50%;margin:0 -3px}
.start{width:min(100%,390px);margin:auto;text-align:left;font-weight:bold}
button,input{font:inherit;padding:14px;width:100%;border-radius:14px;border:1px solid #d8d5ec;background:white}
input{margin:6px 0 15px;font-weight:400}
button{cursor:pointer;background:#573ec1;color:white;font-weight:700;border-color:transparent}
button:hover{filter:brightness(.93)}
section{display:grid;gap:11px;grid-template-columns:minmax(0,1fr)}
section button,.secondary{background:#f4f2fc;color:#302257}
section button{text-align:left;border:1px solid #ded9f4;box-shadow:0 3px #ded9f4;overflow-wrap:anywhere}
section button[aria-pressed=true],section button:hover{border-color:#664ace;background:#e5defc}
.pictures{grid-template-columns:repeat(2,minmax(0,1fr))}
.pictures button{text-align:center;padding:8px}
.pictures img{aspect-ratio:1.35;width:100%;object-fit:contain}
progress{width:100%;accent-color:#744fd4;height:10px}
details{text-align:left}
summary{cursor:pointer;color:#5339ac;font-weight:bold}
details b{display:block;margin-top:12px}
`,v=t({SharedQuiz:()=>E}),y=r();async function b(e,t,n,r){let i=r?await d(n):{};return{title:e.trim()||`Which OC are you?`,intro:t.intro,author:t.author,cover:r?t.cover:void 0,people:n.map((e,n)=>({id:String(n),name:u(e),description:t.blurbs[e.id],portrait:i[e.id]})),questions:t.questions.map(e=>({text:e.text,image:r?e.image:void 0,answers:c(e).map((e,t)=>({id:String(t),text:e.text,image:r?e.image:void 0,points:n.map(t=>e.points[t.id]??0)}))}))}}function x(e){return`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'">
  <title>Personality quiz</title><style>${_}</style></head><body>
  <main aria-live="polite"></main><script type="application/json" id="quiz">${e.replaceAll(`<`,`\\u003c`)}<\/script>
  <script type="module">${h}\n${g}<\/script></body></html>`}async function S(e){let t=[...e.people.map(e=>e.portrait),e.cover,...e.questions.flatMap(e=>[e.image,...e.answers.map(e=>e.image)])],n=new Set(t.filter(e=>!!e)),r=Math.max(40,Math.min(170,Math.floor(202/Math.sqrt(n.size)))),i=new Map;for(let e of n){let t=new Image;t.src=e,await t.decode();let n=document.createElement(`canvas`),a=Math.min(1,r/Math.max(t.naturalWidth,t.naturalHeight));n.width=Math.max(1,Math.round(t.naturalWidth*a)),n.height=Math.max(1,Math.round(t.naturalHeight*a));let o=n.getContext(`2d`);o.fillStyle=`#fff`,o.fillRect(0,0,n.width,n.height),o.drawImage(t,0,0,n.width,n.height),i.set(e,n.toDataURL(`image/jpeg`,.56))}return JSON.stringify(e,(e,t)=>[`portrait`,`image`,`cover`].includes(e)?i.get(t):t)}async function C(e){let t=await new Response(new Blob([e]).stream().pipeThrough(new CompressionStream(`gzip`))).arrayBuffer();if(t.byteLength>18e3)return;let n=btoa(String.fromCharCode(...new Uint8Array(t))).replaceAll(`+`,`-`).replaceAll(`/`,`_`).replace(/=+$/,``);return location.origin+location.pathname+`#/take/`+n}function w({title:e,data:t,cast:n,close:r}){let[i,c]=(0,m.useState)(!1),[u,d]=(0,m.useState)(``),[f,h]=(0,m.useState)(!0),g=[`localhost`,`127.0.0.1`,`[::1]`].includes(location.hostname),_=async r=>{c(!0);try{let i=await b(e,t,n,!r||f);if(!r){let t=new Blob([x(JSON.stringify(i))],{type:`text/html;charset=utf-8`});o(t,(e.replace(/[\\/:*?"<>|]+/g,``).trim().slice(0,80)||`OC quiz`)+`.html`);return}let a=await C(await S(i));if(!a){l(`This quiz is too large for a link. Download the playable file instead.`,`error`);return}d(a);try{await navigator.clipboard.writeText(a),l(`Quiz link copied.`)}catch{l(`Select the link to copy it.`)}}catch{l(`Couldn’t prepare this copy. Check the quiz images and try again.`,`error`)}finally{c(!1)}};return(0,y.jsx)(s,{open:!0,title:`Share your quiz`,onClose:r,footer:(0,y.jsx)(`button`,{className:`btn`,onClick:r,children:`Done`}),children:(0,y.jsxs)(`div`,{className:`quiz-share`,children:[(0,y.jsx)(`p`,{children:`Send the HTML file to a friend. They can open it in a browser, answer every question and get their OC offline.`}),(0,y.jsxs)(`button`,{className:`btn primary`,disabled:i,onClick:()=>void _(!1),children:[(0,y.jsx)(a,{}),` Download playable quiz`]}),(0,y.jsx)(`p`,{children:`The file includes the quiz, answer key, result names, descriptions and pictures. Your library, profile notes and responses stay private.`}),(0,y.jsx)(`hr`,{}),(0,y.jsx)(`p`,{children:g?`Links here only work on this computer while the local site is running. Use the file for friends.`:`Anyone with the link can play this copy. Changes you make later won’t affect it.`}),!t.cover&&!t.questions.some(e=>e.image||e.answers.some(e=>e.image))&&(0,y.jsxs)(`label`,{children:[(0,y.jsx)(`input`,{type:`checkbox`,checked:f,onChange:e=>{h(e.target.checked),d(``)}}),` Include portraits in link`]}),(0,y.jsxs)(`button`,{className:`btn`,disabled:i,onClick:()=>void _(!0),children:[(0,y.jsx)(p,{}),g?`Copy local link`:`Copy quiz link`]}),u&&(0,y.jsx)(`input`,{className:`input`,readOnly:!0,"aria-label":`Quiz link`,value:u,onFocus:e=>e.target.select()}),(0,y.jsx)(`small`,{children:`Shared copies don’t send responses back to you.`})]})})}async function T(e){if(!e||e.length>24e3||!/^[\w-]+$/.test(e))throw Error();let t=Uint8Array.from(atob(e.replaceAll(`-`,`+`).replaceAll(`_`,`/`)),e=>e.charCodeAt(0)),n=new Blob([t]).stream().pipeThrough(new DecompressionStream(`gzip`)).getReader(),r=0,i=[];for(;;){let{done:e,value:t}=await n.read();if(e)break;if(r+=t.byteLength,r>5e5)throw await n.cancel(),Error();i.push(t)}let a=await new Blob(i).text(),o=JSON.parse(a);if(!Array.isArray(o.people)||o.people.length<2||o.people.length>16||!Array.isArray(o.questions)||!o.questions.length||o.questions.length>50||!o.questions.every(e=>Array.isArray(e.answers)&&e.answers.length>=2&&e.answers.length<=12))throw Error();return x(a)}function E({token:e}){let[t,n]=(0,m.useState)();return(0,m.useEffect)(()=>{let t=!0;return T(e).then(e=>{t&&n(e)}).catch(()=>{t&&n(``)}),()=>{t=!1}},[e]),t?(0,y.jsx)(`iframe`,{title:`Personality quiz`,sandbox:`allow-scripts`,style:{border:0,width:`100%`,height:`100dvh`,display:`block`},srcDoc:t}):(0,y.jsx)(`p`,{style:{padding:30},children:t===void 0?`Opening quiz…`:`This quiz link is incomplete or invalid.`})}export{v as n,w as t};