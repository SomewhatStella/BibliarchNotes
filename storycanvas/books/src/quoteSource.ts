import type {Book} from './model';
import {sceneText, keyOf, type Person} from './characterMentions';

// Pass only the current manuscript and linked names to the Activities tab.
// Never include revisions, images, Notes cards or the rest of the library.
export function quoteSource(book:Book, people:Map<string,Person>){
  return {
    id:book.id,title:book.title,
    castLinks:book.castLinks?.map(link=>({...link,name:people.get(keyOf(link))?.name})),
    chapters:book.chapters.map(ch=>({title:ch.title,scenes:ch.scenes.map(scene=>({
      id:scene.id,title:scene.title,...(scene.template==='comic'
        ? {speech:scene.comic?.panels.flatMap(panel=>panel.bubbles?.filter(b=>b.kind==='speech').map(b=>b.text)??[])??[]}
        : {text:sceneText(scene)})
    }))}))
  };
}

export function openBookQuotes(book:Book,people:Map<string,Person>,owner:string){
  const token=crypto.randomUUID();
  const channel=new BroadcastChannel('bibliarch-quotes-'+owner+':'+token);
  const timeout=window.setTimeout(()=>channel.close(),60000);
  channel.onmessage=event=>{
    if(event.data!=='ready')return;
    channel.postMessage(quoteSource(book,people));
    window.clearTimeout(timeout);
    channel.close();
  };
  window.open('/oc-studio/index.html#/studio/who-said-it?quotes=1&scan='+token,'_blank','noopener');
}
