'use client';

import { useEffect, useRef, useState } from 'react';
import {workspaces} from './workspaces';

/*
 * Home-page mini tutorials: short silent screen recordings of the real Notes, Books and Activities
 * apps, one per feature. Videos live in /public/tutorials (recorded by
 * bibliarch-promo/tutorials.cjs, encoded by tut-encode.cjs). Nothing downloads until
 * the section scrolls near the screen, and only the selected clip ever loads.
 */
type Tutorial = { id: string; title: string; caption: string };
const tabs = workspaces.map(w=>w.id);
type Tab = typeof tabs[number];
const TUTORIALS: Record<Tab, Tutorial[]> = {
  oc: [
    { id: 'oc-relationships', title: 'Map a relationship', caption: 'Open Relationship web and pick two portraits. Choose a relationship, then drag either character to rearrange the web.' },
    { id: 'oc-chats', title: 'Write a fake chat', caption: 'Choose New chat and add two characters. Pick a speaker above the message box, type a line and press Enter to send it.' },
    { id: 'oc-posts', title: 'Post and reply', caption: 'Choose Custom post in Fake posts. Pick a character and write a post. Click Reply and switch characters to write the response.' },
    { id: 'oc-paper-dolls', title: 'Style a paper toy', caption: 'Choose Just play in Paper toys. Open Hair, pick the bangs and the back separately, then turn the toy to check both sides.' },
  ],
  notes: [
    { id: 'n-story', title: 'Start a story', caption: 'Click New story, give it a name, and start from a blank board or the ready-made Story planner.' },
    { id: 'n-cards', title: 'Add cards to your board', caption: 'Use the buttons down the left side to add text, characters, places and stickies. Double-click a card to write in it, and drag it wherever you like.' },
    { id: 'n-characters', title: 'Give each character a profile', caption: 'Click Open on a character card to see their own board: picture, details, backstory and arc. The trail at the top takes you back.' },
    { id: 'n-folders', title: 'Keep things in folders', caption: 'A folder holds a whole board of its own. Click Open to step inside, then use the trail at the top to go back.' },
    { id: 'n-lists', title: 'Lists and tables', caption: 'Drag any card onto a list to add it there. Tables keep track of the details, row by row.' },
    { id: 'n-relmap', title: 'Map who’s who', caption: 'In a relationship map, click Tie, pick two people and say how they’re connected: friends, family, rivals and more.' },
    { id: 'n-share', title: 'Share with a friend', caption: 'Click the Share button at the top right to invite someone by name, or make a link. Editors can change things; viewers can only look.' },
  ],
  books: [
    { id: 'b-start', title: 'Start a book', caption: 'Pick a ready-made book (novel, light novel, journal, poetry) or a blank one. Your pages are listed on the left.' },
    { id: 'b-write', title: 'Write on real pages', caption: 'Click a chapter and type. Use the Normal text menu for headings, and the toolbar for bold, italic and alignment. New pages appear on their own.' },
    { id: 'b-design', title: 'Design the whole book', caption: 'Click Design to choose fonts and the book’s size. Format › Book themes changes the whole look in one click.' },
    { id: 'b-pictures', title: 'Pictures and ornaments', caption: 'Use Ornaments, Text box and Picture on the right. Drag an ornament onto any page.' },
    { id: 'b-cover', title: 'Design your cover', caption: 'Click Cover & spine at the top of the page list. Choose a style and colours for the front, spine and back.' },
    { id: 'b-import', title: 'Bring in a manuscript', caption: 'Click Import a manuscript and choose a Word or text file. Bibliarch finds your chapters for you.' },
    { id: 'b-export', title: 'Preview and download', caption: 'View › 3D book shows it as a real book. Preview & export downloads a print-ready PDF for Amazon KDP or IngramSpark, or an e-book.' },
  ],
};
const SRC = (id: string) => `/tutorials/${id}.mp4`;
const POSTER = (id: string) => `/tutorials/${id}.jpg`;

export default function HomeTutorials() {
  const [tab, setTab] = useState<Tab>(tabs[0]);
  const [index, setIndex] = useState(0);
  // Clips play one after another until someone picks one; then that one loops.
  const [picked, setPicked] = useState(false);
  const [near, setNear] = useState(false);
  const [reduced, setReduced] = useState(false);
  const section = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const list = TUTORIALS[tab];
  const current = list[index] ?? list[0];

  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(m.matches);
    const el = section.current;
    if (!el || !('IntersectionObserver' in window)) { setNear(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: '300px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Pause when the player scrolls out of view; resume when it comes back.
  useEffect(() => {
    const v = video.current;
    if (!v || !near || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { if (!reduced) v.play().catch(() => {}); } else v.pause(); }, { threshold: 0.25 });
    io.observe(v);
    return () => io.disconnect();
  }, [near, reduced, current.id]);

  function choose(i: number) {
    setIndex(i); setPicked(true);
    // On phones the list sits under the player: bring the player back into view so the pick is seen playing.
    const frame = section.current?.querySelector('.tut-frame');
    const r = frame?.getBoundingClientRect();
    if (frame && r && (r.top < 0 || r.bottom > window.innerHeight)) frame.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  }
  function switchTab(t: Tab) { if (t !== tab) { setTab(t); setIndex(0); setPicked(false); } }
  function onTabKey(e: React.KeyboardEvent) {
    const i = tabs.indexOf(tab);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1
      : e.key === 'ArrowRight' ? (i + 1) % tabs.length
      : e.key === 'ArrowLeft' ? (i + tabs.length - 1) % tabs.length : -1;
    if (next < 0) return;
    e.preventDefault();
    switchTab(tabs[next]);
    document.getElementById('tut-tab-' + tabs[next])?.focus();
  }

  return (
    <section className="welcome-tutorials" id="how-it-works" aria-labelledby="tutorials-title" ref={section}>
      <header className="welcome-section-heading">
        <h2 id="tutorials-title">Tool tutorials</h2>
      </header>
      <div className="tut-tabs" role="tablist" aria-label="Choose an app" onKeyDown={onTabKey}>
        {workspaces.map(({id:t,label}) => (
          <button key={t} id={`tut-tab-${t}`} role="tab" type="button" aria-selected={tab === t} aria-controls="tut-panel" tabIndex={tab === t ? 0 : -1} className="tut-tab" onClick={() => switchTab(t)}>
            {t === 'oc'
              ? <svg aria-hidden="true" viewBox="0 0 40 40" fill="none"><circle cx="20" cy="13" r="8"/><path d="M5 35a15 12 0 0 1 30 0Z"/></svg>
              : t === 'notes'
              ? <svg aria-hidden="true" viewBox="0 0 40 40" fill="none"><rect x="3" y="4" width="14" height="12" rx="2" /><rect x="23" y="24" width="14" height="12" rx="2" /><path d="M10 16v14h13M17 10h13v14" /></svg>
              : <svg aria-hidden="true" viewBox="0 0 40 40" fill="none"><path d="M20 9C14 5 8 5 3 6v27c6-1 11-1 17 3 6-4 11-4 17-3V6c-5-1-11-1-17 3Zm0 0v27" /></svg>}
            {label}
          </button>
        ))}
      </div>
      <div className="tut-body" id="tut-panel" role="tabpanel" aria-labelledby={`tut-tab-${tab}`}>
        <figure className="tut-player">
          <div className="tut-frame">
            <video
              key={current.id}
              ref={video}
              src={near ? SRC(current.id) : undefined}
              poster={POSTER(current.id)}
              muted
              playsInline
              autoPlay={near && !reduced}
              loop={picked}
              controls
              preload="none"
              aria-label={`Video: ${current.title}`}
              onEnded={() => { if (!picked) setIndex(i => (i + 1) % list.length); }}
            />
          </div>
          <figcaption>
            <strong>{current.title}</strong>
            <span>{current.caption}</span>
          </figcaption>
        </figure>
        <ol className="tut-list">
          {list.map((t, i) => (
            <li key={t.id}>
              <button type="button" className="tut-item" aria-current={i === index ? 'true' : undefined} onClick={() => choose(i)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={POSTER(t.id)} alt="" loading="lazy" width="96" height="54" />
                <span className="tut-item-text">
                  <span className="tut-item-title"><span className="tut-num">{i + 1}</span>{t.title}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
