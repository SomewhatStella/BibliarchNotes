import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./site-theme.css";
import "./notes-opening.css";
import "./board-theme.css";
import "./feedback.css";
import "./retention.css";
import "./prompt-dialog.css";
import { ThemeBootstrap } from "../components/ThemeToggle";
import { ActivityPing } from "../components/ActivityPing";
import { VisitPing } from "../components/VisitPing";
import { PlaytimePing } from "../components/PlaytimePing";
import { AccountMark } from "../components/AccountMark";
import { NotesUpdateNotice } from "../components/NotesUpdateNotice";
import { firstVisitGateScript } from "../lib/first-visit-gate";

// Brand-new visitors who arrive on the sign-up screen start on the homepage (lib/first-visit-gate.ts).
// (Signed-out new browsers opening /notes or /notes/dashboard are sent to /notes/signup first.)
const firstVisitGate = firstVisitGateScript(["/notes/signup"]);


export const metadata: Metadata = {
  title: { default: "Bibliarch Notes", template: "%s — Bibliarch Notes" },
  description: "Plan your characters, places and plot on one connected board. Part of Bibliarch, a home for your stories.",
  // These are app screens behind a login; the public page for search is bibliarch.com/note-taking-app.
  robots: { index: false, follow: true },
  appleWebApp: { capable: true, title: "Bibliarch", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fdfbf4" },
    { media: "(prefers-color-scheme: dark)", color: "#1c2636" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: firstVisitGate }} />
        <ThemeBootstrap />
        {/* One app for the whole site: the manifest and icons are served by Books at the site root
            (books/app/manifest.ts), not under /notes, so these are plain links rather than metadata. */}
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      </head>
      {/* suppressHydrationWarning: browser extensions (Grammarly, etc.) inject
          data-gr-* attributes onto <body> before React hydrates — a client-only
          mismatch with no fix on our end, not a real SSR bug. */}
      <body className="font-body antialiased" suppressHydrationWarning>
        {children}
        <ActivityPing />
        <VisitPing />
        <PlaytimePing />
        <AccountMark />
        <NotesUpdateNotice />
      </body>
    </html>
  );
}
