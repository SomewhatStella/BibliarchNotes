import {DONATE_URL} from '../src/donation';
import './home.css';
import {studioSchema} from '../src/OcStudio';
import './tutorials.css';
import HomeTutorials from '../src/HomeTutorials';
import WorkspaceArt from '../src/WorkspaceArt';
import {workspaces} from '../src/workspaces';
import HomeContinue from '../src/HomeContinue';
import HomeSignupPrompt from '../src/HomeSignupPrompt';
import {JsonLd, SITE_URL} from '../src/SeoPage';

const title = 'Bibliarch | Free Story Planner, Book Creator and OC Activities';
const description = 'Plan stories on a visual board in Notes, design and export books in Books, and bring original characters to life with chats, quizzes and printable activities.';
export const metadata = {title: {absolute: title}, description, alternates: {canonical: '/'},
  openGraph: {title, description, url: '/', type: 'website', siteName: 'Bibliarch', images: ['/images/vespera/Vespera-sunset.webp']},
  twitter: {title, description, card: 'summary_large_image', images: ['/images/vespera/Vespera-sunset.webp']}};

const free = {'@type': 'Offer', price: '0', priceCurrency: 'USD'};
const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {'@type': 'WebSite', '@id': SITE_URL + '/#website', url: SITE_URL, name: 'Bibliarch', description: 'Free online tools for planning stories and original characters, and for writing and designing books.'},
    {'@type': 'WebApplication', name: 'Bibliarch Notes', url: SITE_URL + '/note-taking-app', applicationCategory: 'ProductivityApplication', operatingSystem: 'Any (web browser)', offers: free, description: 'A visual note-taking board for planning stories, fictional worlds and original characters.'},
    {'@type': 'WebApplication', name: 'Bibliarch Books', url: SITE_URL + '/book-creator', applicationCategory: 'DesignApplication', operatingSystem: 'Any (web browser)', offers: free, description: 'An online book creator for writing and designing books, with print-ready PDF and EPUB export.'},
    studioSchema,
  ],
};

const descriptions = {
  notes: 'Pin characters, places and plot ideas to a board you can rearrange as you write.',
  books: 'Write on the page, design your cover and export your book as a PDF or EPUB.',
  oc: 'Make fake chats, relationship webs, quizzes and paper toys with your cast.',
};

export default function Home() {
  return (
    <main className="site-home welcome-home">
      <JsonLd data={structuredData} />
      <HomeSignupPrompt />
      <section className="welcome-hero oc-hero" aria-labelledby="home-title">
        <img className="hero-scene" src="/images/vespera/Vespera-sunset.webp" width="2400" height="1600" fetchPriority="high"
          alt="Mara and Briony talking on a sunlit hillside above Vespera in Bibliarch." />
        <div className="welcome-inner">
          <p className="welcome-kicker">Free tools for writers and artists</p>
          <h1 id="home-title">Give your characters<span>a world of their own.</span></h1>
          <p className="welcome-lead">Map out your story, turn it into a book, or see what your characters would say in a group chat.</p>
          <HomeContinue />
        </div>
      </section>

      <div className="welcome-inner">
        <section className="welcome-tools" id="workspaces" aria-labelledby="workspaces-title">
          <header className="welcome-section-heading">
            <h2 id="workspaces-title">Choose your workspace</h2>
          </header>
          <div className="welcome-workspaces">
            {workspaces.map(({id,label,href}) => (
              <a key={id} className={`welcome-tool ${id}-tool`} href={href}>
                <WorkspaceArt id={id} />
                <h3>{label} <span aria-hidden="true">↗</span></h3>
                <p>{descriptions[id]}</p>
              </a>
            ))}
          </div>
        </section>

        <HomeTutorials />

        <section className="welcome-start" aria-labelledby="start-title">
          <img src="/images/vespera/Vespera-friends.webp" width="2400" height="800" alt="" loading="lazy" />
          <h2 id="start-title">Back to your story</h2>
          <div className="welcome-actions">
            {workspaces.map(({id,label,href})=>
              <a key={id} className="welcome-button" href={href} aria-label={'Open '+label}>
                {label} <span aria-hidden="true">→</span>
              </a>
            )}
          </div>
        </section>

        <footer className="welcome-footer">
          <div className="footer-about">
            <a href="/" className="welcome-footer-brand">Bibliarch</a>
            <p>One free account connects Notes, Books and Activities. Sign in to sync your projects across devices.</p>
          </div>
          <nav aria-label="Bibliarch">
            <a href="/about">About Bibliarch <span aria-hidden="true">↗</span></a>
            <a href={DONATE_URL} target="_blank" rel="noopener noreferrer">Donate</a>
            <a href="/notes/login">Sign in to Notes</a>
          </nav>
        </footer>
      </div>
    </main>
  );
}
