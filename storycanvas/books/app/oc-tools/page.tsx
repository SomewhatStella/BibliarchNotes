import type {Metadata} from 'next';
import SeoPage, {JsonLd, type Faq} from '../../src/SeoPage';
import {studio, studioSchema, studioDescription, StudioDirectory, StudioExamples} from '../../src/OcStudio';

const path = '/oc-tools';
const title = 'Activities for Original Characters | OC Studio';
const description = 'Explore Bibliarch Activities, a free set of OC tools for making fake chats and posts, relationship maps, portraits, printable paper toys, book covers and quizzes.';
const images = [{url:'/oc-studio/share.png',width:1200,height:630,alt:'Bibliarch OC Studio and the illustrated sample cast'}];
export const metadata: Metadata = {
  title, description, alternates: {canonical: path},
  openGraph: {images, title, description, url:path, type:'website', siteName:'Bibliarch'},
  twitter: {card:'summary_large_image', title, description, images},
};

const faqs: Faq[] = [
  {q:'What does OC mean?', a:'OC stands for original character. It’s someone you invented for a story, a fandom, a drawing or just for fun.'},
  {q:'Is Bibliarch Activities the same as OC Studio?', a:'Yes. Activities is the tab that opens OC Studio. Characters holds your cast, Studios is where you choose a tool, and Projects is where you reopen saved work.'},
  {q:'Is Bibliarch OC Studio free?', a:'Yes. Sign in with the same free Bibliarch account you use for Notes and Books. You can start with your own characters or try the sample cast.'},
  {q:'How do I make a cover with my own characters?', a:'In Cover maker, choose a book or Notes board format. Start with a blank canvas or replace the artwork in a preset with your own portraits or paper dolls. Choose Apply to book for the front cover or Apply to board for a story in Notes. You can also download a PNG.'},
  {q:'Can I turn a screenshot into a fictional text conversation?', a:'Yes. In Fake chats, choose Import screenshot, review the detected messages and assign the speakers to your characters. You can also write your own texts or recast a template.'},
  {q:'How can I make a fake social media post with my characters?', a:'Open Fake posts, choose a template or start a custom post. Assign an author to each line, type @ to mention a character, and export the thread as a PNG. It stays in your private feed.'},
  {q:'Can I turn my OC into a paper toy?', a:'Yes. Open Paper toys, customize a character, download the PDF and print it at actual size. Cut and fold along the guides.'},
  {q:'How do I move my characters to another device?', a:'Wait for Synced, then open Activities on the other device with the same account. Choose Sync now if it’s already open. Use Back up and Restore for Face Bash source photos, which stay on the original device.'},
  {q:'Can I use my book dialogue in a character quiz?', a:'Yes. Open your book in Books on this device, then choose Who said it? in Activities. Review the detected speakers and choose Quotes from book, or star lines for a character’s official quotes. You need at least four lines from two or more speakers.'},
  {q:'Can I connect a character to more than one book?', a:'Yes. Add your character to a story in Activities, then attach the books in the series to that story. Link their Notes card to open their background while you write.'},
  {q:'Can I work on a story with friends?', a:'Use Bibliarch Notes for shared boards. You can add images you export from OC Studio to a board. Sharing a Notes board does not share your Activities library.'},
];

export default function Page() {
  return <SeoPage path={path} name="Activities" kicker="Bibliarch Activities" title="Free tools for original characters"
    lead={studioDescription}
    cta={[{href:studio+'#/studios',label:'Open Activities'},{href:'#studios',label:'Explore the tools'}]} faqs={faqs}>
    <JsonLd data={{'@context':'https://schema.org',...studioSchema}}/>
    <p className="seo-note">Sign in with your free Bibliarch account to use Activities. Your edits save on this device first. Wait for <strong>Synced</strong> before switching devices. For an extra copy, choose <strong>Back up</strong> on the Characters page.</p>
    <section>
      <h2>Choose something to make</h2>
      <StudioExamples/>
    </section>
    <section>
      <h2>How do I start a character?</h2>
      <ol>
        <li>Open <a href={studio}>Characters</a> and choose <strong>New character</strong>. Add a name, a portrait or a line they would say. You can fill in the rest later.</li>
        <li>Try a conversation in <a href={studio+'#/studio/posts'}>Fake posts</a>. Cast the speakers in a template or write your own thread.</li>
        <li>Give two characters four quotes between them and play <a href={studio+'#/studio/who-said-it'}>Who said it?</a> to see how distinct their voices are.</li>
      </ol>
    </section>
    <StudioDirectory/>
    <section>
      <h2>More ways to develop your cast</h2>
      <p>Use the <a href="/oc-tools/oc-profile-template">OC profile template</a> for backstory questions or try these <a href="/oc-tools/things-to-do-with-your-ocs">things to do with your OCs</a>. Plan a shared story on a <a href="/note-taking-app">Notes board</a> or design a character guide in <a href="/book-creator">Books</a>.</p>
    </section>
  </SeoPage>;
}
