'use client';
/** What the studio tells its account gate while someone writes without an account. */
export type GuestHooks={
 /** A feature that needs an account was asked for (PDF export, cover download). */
 onAccount:(why:'pdf'|'cover')=>void;
 /** An EPUB was exported (EPUBs are built in the browser, so guests can have them). */
 onExport?:()=>void;
 /** Total words in the guest's library, whenever it changes. */
 onWords?:(words:number)=>void;
};
export type GuestNudge='intro'|'words'|'export';
const copy:Record<GuestNudge,string>={
 intro:'You’re writing as a guest. Your book is saved on this device only. Create a free account to keep it safe and use it anywhere.',
 words:'Nice, that’s 200 words! Right now they’re saved on this device only. Create a free account to keep them safe.',
 export:'Your e-book is on its way. Create a free account to keep this book safe, open it on any device, and export PDFs too.',
};
/** Friendly, non-blocking: one line above the studio, easy to close. */
export default function GuestBanner({nudge,onSignup,onLogin,onClose}:{nudge:GuestNudge;onSignup:()=>void;onLogin:()=>void;onClose:()=>void}){
 return <div className={`guest-banner guest-banner-${nudge}`} role="status">
  <p>{copy[nudge]}</p>
  <div className="guest-banner-actions">
   <button className="guest-banner-primary" onClick={onSignup}>Create account</button>
   <button className="guest-banner-link" onClick={onLogin}>Log in</button>
   <button className="guest-banner-close" onClick={onClose} aria-label="Hide this message" title="Hide this message">×</button>
  </div>
 </div>;
}
