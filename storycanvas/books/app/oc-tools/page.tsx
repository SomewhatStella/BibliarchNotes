import type {Metadata} from 'next';
import SeoPage, {JsonLd, type Faq} from '../../src/SeoPage';
import {studio, studioSchema, StudioExamples} from '../../src/OcStudio';

const path = '/oc-tools';
const title = 'OC Activities for Writers | Chats, Maps and Character Quizzes';
const description = 'Use a free Bibliarch account to make OC profiles, relationship maps, fake chats, posts and quizzes. Sync projects across devices and keep a local copy.';
const images = [{url:'/oc-studio/share.png',width:1200,height:630,alt:'Bibliarch OC Studio and the illustrated sample cast'}];
export const metadata: Metadata = {
  title, description, alternates: {canonical: path},
  openGraph: {images, title, description, url:path, type:'website', siteName:'Bibliarch'},
  twitter: {card:'summary_large_image', title, description, images},
};

const faqs: Faq[] = [
  {q:'What does OC mean?', a:'OC stands for original character. It’s someone you invented for a story, a fandom, a drawing or just for fun.'},
  {q:'Is Bibliarch OC Studio free?', a:'Yes. Sign in with the same free Bibliarch account you use for Notes and Books. You can start with your own characters or try the sample cast.'},
  {q:'How can I make a fake social media post with my characters?', a:'Open Fake posts, choose a template or start a custom post. Assign an author to each line, type @ to mention a character, and export the thread as a PNG. It stays in your private feed.'},
  {q:'Can I turn my OC into a paper toy?', a:'Yes. Open Paper toys, customize a character, download the PDF and print it at actual size. Cut and fold along the guides.'},
  {q:'How do I move my characters to another device?', a:'Wait for Synced, then open Activities on the other device with the same account. Choose Sync now if it’s already open. Use Back up and Restore for Face Bash source photos, which stay on the original device.'},
  {q:'Can I use my book dialogue in a character quiz?', a:'Yes. Open your book in Books on this device, then choose Who said it? in Activities. Review the detected speakers, star lines for a character’s profile or play with Quotes from book.'},
  {q:'Can I connect a character to more than one book?', a:'Yes. Add your character to a story in Activities, then attach the books in the series to that story. Link their Notes card to open their background while you write.'},
  {q:'Can I work on a story with friends?', a:'Use Bibliarch Notes for shared boards. You can add images you export from OC Studio to a board. Sharing a Notes board does not share your Activities library.'},
];

export default function Page() {
  return <SeoPage path={path} name="OC Studio" kicker="Bibliarch OC Studio" title="Free tools for original characters"
    lead="Keep a profile for each OC and use the same cast across chats, relationship maps, quizzes and paper toys. Sign in with your free Bibliarch account to use Activities."
    cta={[{href:studio,label:'Open OC Studio'},{href:studio+'#/studios',label:'Browse all tools'}]} faqs={faqs}>
    <JsonLd data={{'@context':'https://schema.org',...studioSchema}}/>
    <p className="seo-note">Activities saves to this device first. Wait for <strong>Synced</strong> before switching devices. For an extra copy, choose <strong>Back up</strong> on the Characters page.</p>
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
    <section>
      <h2>More ways to develop your cast</h2>
      <p>Use the <a href="/oc-tools/oc-profile-template">OC profile template</a> for backstory questions or try these <a href="/oc-tools/things-to-do-with-your-ocs">things to do with your OCs</a>. Plan a shared story on a <a href="/note-taking-app">Notes board</a> or design a character guide in <a href="/book-creator">Books</a>.</p>
    </section>
  </SeoPage>;
}
