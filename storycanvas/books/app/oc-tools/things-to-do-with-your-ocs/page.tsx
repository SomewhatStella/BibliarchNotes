import type {Metadata} from 'next';
import SeoPage, {JsonLd, SITE_URL, type Faq} from '../../../src/SeoPage';
import {studio, studioGroups} from '../../../src/OcStudio';

const path = '/oc-tools/things-to-do-with-your-ocs';
const notes = [
  ['Build a character board', 'Start with a character card. Inside it, put the name they introduce themselves with next to the one their family still uses.'],
  ['Make a visual reference sheet', 'Pin portraits, outfits and the one object they carry everywhere. Add a sticky note about who gave it to them.'],
  ['Work backward from a secret', 'Write down what they’re hiding. Connect it with arrows to the people who know and the places where they left clues.'],
  ['Give them a hometown', 'Make location cards for the places they love, avoid and miss. Add an event that changed one of those places forever.'],
  ['Compare two sides of a friendship', 'Draw a relationship map. Give each direction its own label and decide what would make one of those labels change.'],
  ['Organize a big cast', 'Group characters in folders by household or faction. Make a table of names, roles, ages and first appearances.'],
  ['Plan their turning point', 'Use the Story planner to lay out the events before and after a decision they can’t take back. Export your notes as text.'],
  ['Swap theories with a friend', 'Invite a friend to a shared board. Each of you can leave a different explanation for the same mysterious event.'],
];
const books = [
  ['Write a scene twice', 'Give each witness a chapter. Keep the dialogue identical and change what they notice about the room.'],
  ['Make an illustrated cast guide', 'Give each OC a page with a portrait, their first line and one thing the reader should keep an eye on.'],
  ['Keep a diary in their voice', 'Choose a journal template. Write the entry they’d let someone read, then the version they’d hide.'],
  ['Check continuity while you write', 'Link a character’s Notes card to their name in Books. Keep it open beside the chapter while you check a detail.'],
  ['Try an alternate ending', 'Import a draft or start a new book. Use comments to flag the first moment your character could have chosen differently.'],
  ['Design a book you can hold', 'Lay out the cover and spine, preview it in 3D and run the print check. Export a PDF for print or an EPUB for reading on a screen.'],
];

type StudioId = typeof studioGroups[number]['tools'][number][0];
const prompts: Record<StudioId,string> = {
  'face-bash': 'Make two portraits from your photos. Change the features and colors to show your OC before and after a ten-year time skip.',
  covers: 'Design rival covers for the same story. Swap the paper doll or portrait in a preset, then apply your favorite to a Notes board or book.',
  'paper-dolls': 'Dress your OC for a job they’d be terrible at. Print the paper toy, cut it out and fold it into a little desk companion.',
  printables: 'Give your OC a fake ID with one deliberate lie. Make a matching bookmark, trading card or miniature book.',
  relationships: 'Map a love triangle where everyone thinks they’re the third wheel. Label each arrow with how that person really feels.',
  'family-tree': 'Trace a family heirloom through three generations. Add the relative everyone leaves out of the story.',
  'scale-chart': 'Line everyone up by height next to a doorway. Who has to duck, and who has been exaggerating by a few inches?',
  timeline: 'Add birthdays and the day your cast first met. Check everyone’s age when the story’s biggest secret came out.',
  chats: 'Write a group chat where someone sends a screenshot to the very person it’s about. Add reactions and export the exchange as a GIF.',
  posts: 'Have one OC post a terrible apology. Cast the others in a reply chain and see who makes the situation worse.',
  glossary: 'Invent an insult that sounds like a compliment. Record its pronunciation, roots and origin, then use it in a sentence.',
  playlists: 'Give your character a public anthem and a secret favorite. Add a song they can’t hear without thinking of someone.',
  'who-said-it': 'Pick four lines from at least two speakers. Try Quotes from book, then play again with the official quotes you starred.',
  quiz: 'Write a personality quiz about a missed train, a lost wallet and a locked door. See which OC your friend gets.',
  'tier-list': 'Rank the cast by who you’d trust to keep a secret. Rename the rows and rank them again by who actually could.',
  'prompt-dice': 'Roll a character, a place and a situation. Keep the character, reroll the setting and write the first five minutes of the scene.',
};

const ideas = [
  ...notes.map(([name,description],i)=>({id:'note-'+(i+1),name,description})),
  ...books.map(([name,description],i)=>({id:'book-'+(i+1),name,description})),
  ...studioGroups.flatMap(group=>group.tools.map(([id,name])=>({id,name,description:prompts[id]}))),
];
const title = ideas.length+' Things to Do With Your OCs';
const description = 'Try original character ideas in Bibliarch Notes, Books and Activities. Make a fake group chat, write a diary, design a cover or print a paper doll.';
export const metadata: Metadata = {
  title, description, alternates: {canonical:path},
  openGraph: {images:['/oc-studio/share.png'],title,description,url:path,type:'article'},
  twitter: {card:'summary_large_image',title,description,images:['/oc-studio/share.png']},
};

const faqs: Faq[] = [
  {q:'Can I try these ideas without a finished story?',a:'Yes. Start with one OC and a portrait, or try the sample cast in Activities. You can make a playlist, design a paper toy or roll a writing prompt before you have a plot.'},
  {q:'Can I use the same characters across several books?',a:'Yes. In Activities, open Characters and choose a story. Use Add characters to select your cast and Attach books to connect the books in your series.'},
  {q:'How can I play with dialogue from my book?',a:'Open the book in Books on this device. Review detected speakers in Activities, then play Who said it? with Quotes from book. Star lines you want to keep on a character’s profile.'},
  {q:'Is Bibliarch free?',a:'Yes. One free account connects Notes, Books and Activities. Sign in to use the studios and sync projects. Wait for Synced before switching devices.'},
];

export default function Page() {
  return <SeoPage path={path} name="Things to do with your OCs" kicker="Bibliarch ideas"
    title={ideas.length+' things to do with your OCs'}
    lead="What would your original character type into the wrong group chat? Start with a scene, turn it into a chapter or make something you can put on your desk. Jump to a workspace to pick an idea."
    cta={[{href:'#notes',label:'Notes'},{href:'#books',label:'Books'},{href:'#activities',label:'Activities'}]} faqs={faqs}>
    <JsonLd data={{'@context':'https://schema.org','@type':'ItemList',name:title,numberOfItems:ideas.length,
      itemListElement:ideas.map(({id,name,description},i)=>({'@type':'ListItem',position:i+1,name,description,url:SITE_URL+path+'#'+id}))}}/>
    <section className="oc-ideas" id="notes">
      <h2>Build your cast in Notes</h2>
      <p><a href="/notes/dashboard">Open a Notes board</a> or copy the <a href="/oc-tools/oc-profile-template">OC profile template</a> if you need a starting point.</p>
      <ul className="seo-features">{notes.map(([name,text],i)=><li key={name} id={'note-'+(i+1)}><strong>{name}</strong>{text}</li>)}</ul>
    </section>
    <section className="oc-ideas" id="books">
      <h2>Tell their story in Books</h2>
      <p><a href="/books">Open Books</a> to start from a template or bring in a manuscript you’ve already written.</p>
      <ul className="seo-features">{books.map(([name,text],i)=><li key={name} id={'book-'+(i+1)}><strong>{name}</strong>{text}</li>)}</ul>
    </section>
    <section className="oc-ideas" id="activities">
      <h2>Try every studio in Activities</h2>
      <p>Sign in and <a href={studio}>create a character</a> or try the sample cast. Each idea opens its studio. You can return to saved work in <a href={studio+'#/projects'}>Projects</a>.</p>
      {studioGroups.map(({title,tools})=><div key={title}>
        <h3>{title}</h3>
        <ul className="oc-prompts">{tools.map(([id,name])=><li key={id} id={id}>
          <a href={studio+'#/studio/'+id}>
            <img src={'/oc-studio/art/cover-'+id+'.svg'} width="360" height="192" alt="" loading="lazy"/>
            <strong>{name} <span aria-hidden="true">↗</span></strong>
            <span>{prompts[id]}</span>
          </a>
        </li>)}</ul>
      </div>)}
      <p>For instructions and export options, see the <a href="/oc-tools">Activities guide</a>.</p>
    </section>
  </SeoPage>;
}
