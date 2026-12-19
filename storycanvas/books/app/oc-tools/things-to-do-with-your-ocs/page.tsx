import type {Metadata} from 'next';
import SeoPage, {type Faq} from '../../../src/SeoPage';

const path = '/oc-tools/things-to-do-with-your-ocs';
const description = 'Try a group chat, design a book cover, print a paper toy or turn dialogue into a guessing game with your original characters in Bibliarch Activities.';
export const metadata: Metadata = {title: 'Things to Do With Your OCs | Writing and Art Ideas', description, alternates: {canonical: path}, openGraph: {images: ['/og.png'], title: 'Things to Do With Your OCs — Bibliarch', description, url: path, type: 'article'}};

const faqs: Faq[] = [
  {q: 'Where can I keep notes on my OCs?', a: 'Bibliarch Notes is a free website for this. Each OC gets a card on your board that opens into their own page for notes, backstory and images.'},
  {q: 'How do I organize a lot of OCs?', a: 'Give each character a card, then group them with folders, for example by story, world or friend group. A list or table works well for a full cast.'},
  {q: 'Can I keep my OC’s art with their notes?', a: 'Yes. You can add reference images to a character’s board, right next to their notes.'},
  {q: 'Is it free?', a: 'Yes. Bibliarch is free to use. Sign in with your free account to save characters and sync Activities across devices. Use Notes for shared boards.'},
];

const THINGS: {title: string; text: string}[] = [
  {title: 'Take notes on them', text: 'Every OC gets a card on your board. Open it and you have a whole page just for that character, so their details stop getting lost in your phone notes.'},
  {title: 'Write down their backstory', text: 'Keep their history, motivations, fears and secrets together, and add to them whenever you think of something new.'},
  {title: 'Keep their art and references together', text: 'Put drawings, outfits, face claims and mood boards right next to their notes.'},
  {title: 'Map who they know', text: 'Use a relationship map to show how your OCs are connected. Each direction is separate, so one can be in love while the other has no idea.'},
  {title: 'Sort them into groups', text: 'Use folders to keep characters together by story, world, family or friend group.'},
  {title: 'Make a cast list', text: 'Use a list or table to see your whole cast at a glance, with ages, roles, or whatever you want to compare.'},
  {title: 'Build the world around them', text: 'Add locations and events so you know where your OCs live and what has happened to them.'},
  {title: 'Plan their story', text: 'Start with the Story planner and you get sections for characters, plot and worldbuilding already set up.'},
  {title: 'Share them with friends', text: 'Invite friends to your board to build a shared world or swap characters. Everyone can edit together, live.'},
  {title: 'Turn them into a book', text: 'When you’re ready, write their story or a character guide in Bibliarch Books and download it as a PDF or EPUB.'},
];

export default function Page() {
  return (
    <SeoPage path={path} name="Things to do with your OCs" kicker="For your OCs" title="Things to do with your OCs on Bibliarch" lead="Pick two original characters who remember the same day differently. Write their texts in Activities, save the backstory in Notes and turn the scene into a chapter in Books." cta={[{href: '/oc-tools', label: 'Explore Activities'}, {href: '/oc-tools/oc-profile-template', label: 'Get the OC template'}]} faqs={faqs}>
      <section>
        <h2>Try a scene in OC Studio</h2>
        <p>Write a group chat where everyone has a different version of the same event. Start with <a href="/oc-studio/index.html#/studio/chats">Fake chats</a>, then turn one character’s version into a <a href="/oc-studio/index.html#/studio/posts">post with replies</a>.</p>
        <p>For a visual comparison, put your cast on a <a href="/oc-studio/index.html#/studio/scale-chart">height chart</a> or rank their powers on a <a href="/oc-studio/index.html#/studio/tier-list">tier list</a>.</p>
      </section>
      <section>
        <h2>What else can I make with my OCs?</h2>
        <ul>
          <li>Make a <a href="/oc-tools#covers">book cover</a> twice, once from each character’s point of view. Keep the title and swap the portrait and colors.</li>
          <li>Write a scene without dialogue tags. Try <a href="/oc-tools#who-said-it">Who said it?</a> with the lines you’ve assigned to each speaker and see whose voice you recognize.</li>
          <li>Give each character a <a href="/oc-tools#printables">printable ID card</a>. Decide which detail they would lie about.</li>
        </ul>
      </section>
      <section>
        <h2>Organize your cast in Notes</h2>
        <ol className="seo-steps">
          {THINGS.map(t => <li key={t.title}><strong>{t.title}.</strong> {t.text}</li>)}
        </ol>
      </section>
      <section>
        <h2>How to start</h2>
        <ol>
          <li><a href="/notes/dashboard">Open Bibliarch Notes</a> and make a new story.</li>
          <li>Press the Character button on the left to add your OC.</li>
          <li>Open their card and start writing down what you know.</li>
        </ol>
        <p>Not sure what to write? Use our free <a href="/oc-tools/oc-profile-template">OC profile template</a>.</p>
      </section>
    </SeoPage>
  );
}
