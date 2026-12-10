import './globals.css';
import './theme.css';
import './site.css';
import './loading.css';
import './feedback.css';
import './retention.css';
import {ThemeBootstrap} from '../src/ThemeToggle';
import SiteNavigation from '../src/SiteNavigation';
import AskHost from '../src/AskDialog';
import VisitPing from '../src/VisitPing';
import PlaytimePing from '../src/PlaytimePing';
import UpdateNotice from '../src/UpdateNotice';
import {firstVisitGateScript} from '../src/first-visit-gate';
// Brand-new visitors who arrive on the book editor start on the homepage (src/first-visit-gate.ts).
const firstVisitGate=firstVisitGateScript(['/books']);
export const metadata:import('next').Metadata={metadataBase:new URL('https://bibliarch.com'),applicationName:'Bibliarch',title:{default:'Bibliarch: Visual Notes, Book Creator and OC Tools for Writers',template:'%s — Bibliarch'},description:'Free online tools for writers: plan stories and original characters on a visual note-taking board, then write, design and export your book as a PDF or EPUB.',openGraph:{type:'website',siteName:'Bibliarch',locale:'en_US',url:'/',images:[{url:'/og.png',width:1200,height:630,alt:'Bibliarch: plan your story, then make the book'}]},twitter:{card:'summary_large_image',images:['/og.png']},manifest:'/manifest.webmanifest',appleWebApp:{capable:true,title:'Bibliarch',statusBarStyle:'default'}};
export const viewport:import('next').Viewport={themeColor:[{media:'(prefers-color-scheme: light)',color:'#fdfbf4'},{media:'(prefers-color-scheme: dark)',color:'#1c2636'}]};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:firstVisitGate}}/><ThemeBootstrap /></head><body suppressHydrationWarning><div className="site-shell"><SiteNavigation/><div className="site-workspace">{children}</div></div><AskHost/><VisitPing/><PlaytimePing/><UpdateNotice versionUrl="/api/version"/></body></html>}
