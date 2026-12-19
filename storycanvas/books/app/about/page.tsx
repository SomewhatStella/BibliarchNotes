import type {Metadata} from 'next';
import SeoPage, {JsonLd, SITE_URL, type Faq} from '../../src/SeoPage';

const path = '/about';
const tiktok = 'https://www.tiktok.com/@bibliarch.com';
const xProfile = 'https://x.com/lolstella';
const description = 'Meet Stella, the creator of Bibliarch. Read why she built free tools for writers and artists, explore her plans for the game and follow along on TikTok and X.';
export const metadata: Metadata = {title: {absolute: 'About Bibliarch | A note from Stella'}, description, alternates: {canonical: path}, openGraph: {images: ['/images/vespera/Stella-Austin-Teresa.webp'], title: 'About Bibliarch', description, url: path}};

const faqs: Faq[] = [
  {q: 'What is Bibliarch?', a: 'Bibliarch is a free website for writers and artists with three workspaces under one account. In Notes you plan stories on visual boards. In Books you write, design and export books. In Activities you use your original characters in 16 studios to make things like group chats, relationship maps, quizzes and paper toys.'},
  {q: 'How much does Bibliarch cost?', a: 'Bibliarch is free to use, and it’s supported by donations. Notes, Books and Activities share one free account.'},
  {q: 'Do I need to download anything?', a: 'No. Bibliarch runs in a web browser on computers, tablets and phones.'},
  {q: 'Who is Bibliarch best for?', a: 'People planning stories, keeping track of original characters, building fictional worlds, or making and self-publishing their own books.'},
  {q: 'How do I print or sell a book I make in Bibliarch?', a: 'Download the print-ready PDF and cover PDF from Bibliarch Books, then upload them to a printing service such as Amazon KDP or IngramSpark. Bibliarch checks your book against their requirements before you download.'},
];

export default function Page() {
  return (
    <SeoPage path={path} name="About" title="About Bibliarch"
      lead="Bibliarch is an upcoming life sim for storytellers. Direct the scenes you’ve imagined, then see what your characters get up to between chapters."
      cta={[{href:tiktok, label:'TikTok · @bibliarch.com'}, {href:xProfile, label:'X · @lolstella'}]} faqs={faqs}>
      <JsonLd data={{'@context':'https://schema.org', '@type':'AboutPage', url:SITE_URL+path, name:'About Bibliarch',
        description, author:{'@type':'Person', name:'Stella', sameAs:xProfile}, mainEntity:{'@type':'WebSite', '@id':SITE_URL+'/#website', name:'Bibliarch', url:SITE_URL, sameAs:tiktok}}} />
      <section aria-labelledby="about-creator">
        <h2 id="about-creator">About the Creator</h2>
        <p>Hi, I’m Stella! I’m currently a junior in high school, and I’ve been really into original characters and stories since I was a kid.</p>
        <p>I’ve got a bunch of plots I’m really invested in, and I always have an undying urge to do something with the stories in my head. I take heaps of notes, rewrite chapters over and over, and dive into research for my stories. And with all the content I have, my thoughts and writing have become quite disorganized.</p>
        <p>But I could never quite find a good space to organize these ideas of mine or put them into action.</p>
        <p>So, I made Bibliarch as a tool for authors like me to create visually appealing <a href="/note-taking-app">notes</a>, decorate <a href="/book-creator">books</a>, and now engage in plot-based <a href="/oc-tools">activities</a>.</p>
        <p>I really hope y’all enjoy what I’ve made, because I sure do. So if you have any issues or suggestions, feel free to reach out! My DMs on <a href={tiktok} target="_blank" rel="noopener noreferrer">TikTok</a> are always open, and the website has a feedback feature.</p>
        <p>Hope to hear from you!<br/><span className="about-signature">– Stella</span></p>
      </section>
      <section className="about-next" aria-labelledby="coming-soon">
        <h2 id="coming-soon">Coming Soon…</h2>
        <p>The little 3D character visuals you see all over the site aren’t a one-off. Those are characters from my upcoming game: <em>Bibliarch</em>. (Yes, the game has the same name as the website. I do not know how to fix this issue, I fear.)</p>
        <figure>
          <img src="/images/vespera/Stella-Austin-Teresa.webp" width="1800" height="900" alt="Stella and two friends chat over coffee and cookies." loading="lazy"/>
          <figcaption>Me and my friends at a cafe in Bibliarch.</figcaption>
        </figure>
        <p>Bibliarch is still in development, and its release date is unknown. I’m currently aiming for a beta release for testers sometime in 2027. Timing is always subject to change, alongside everything else you see.</p>
        <p>Bibliarch is an AI social simulator like <em>The Sims</em> or <em>Tomodachi Life</em>. However, it is intended for authors or people with a story to tell. In-game, you will be able to create characters, take notes, and even build entire worlds. Then, you can simulate your characters in this lore-accurate environment in their day-to-day lives, or create specific scenes.</p>
        <p>All gameplay has two modes (except Life Mode, which is completely AI-powered): manual and automatic.</p>
        <h3>Manual Mode</h3>
        <p>As a player, you will be able to create everything from characters to notes to your world manually. And you can put them all together in scenes.</p>
        <h3>Automatic Mode</h3>
        <p>But you can also automate these same processes with AI. You can import a master notes document (which you can currently export easily from your existing notes on the Bibliarch website), and it will automatically get everything started for you based on it. You may need to tweak a few things to match your exact vision, but in my opinion, that’s where the fun is. If you do not have a master notes document, you can simply chat with the AI, and it will help you from there.</p>
        <h3>Life Mode</h3>
        <p>The only mode that requires AI is Life Mode. It feels like <em>The Sims</em> or <em>Tomodachi Life</em>, but every action is powered by AI to fit your established characters and lore, rather than simple personality presets. The goal is for your characters to feel like the people you’ve spent so much time imagining.</p>
        <p>I’ve personally always wanted to play a game like this, and I figured other people must too. Hence Bibliarch.</p>
        <p>I am planning to start doing dev logs now that the game is at a point where I’m not ashamed to show it. You can follow me on my TikTok (<a href={tiktok} target="_blank" rel="noopener noreferrer">@bibliarch.com</a>) or my X (<a href={xProfile} target="_blank" rel="noopener noreferrer">@lolstella</a>) to see this once I start sharing!</p>
        <p>Hope to see you there,<br/><span className="about-signature">– Stella</span></p>
      </section>
    </SeoPage>
  );
}
