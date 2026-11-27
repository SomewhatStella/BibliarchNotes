"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, FileText, FileType2, Hash, ImageDown, Loader2, Printer } from "lucide-react";
import type { ExportFormat } from "@/lib/export";
import "./export-menu.css";
import { useEscape } from "@/lib/use-escape";

const STORY_FORMATS: { format: ExportFormat; icon: typeof FileText; title: string; hint: string }[] = [
  { format: "docx", icon: FileType2, title: "Word document", hint: ".docx with headings, lists and tables. Opens in Word, Google Docs and Pages" },
  { format: "pdf", icon: Printer, title: "PDF", hint: "Formatted and ready to print. Choose “Save as PDF” in the print window" },
  { format: "md", icon: Hash, title: "Markdown", hint: ".md for Obsidian, Notion, GitHub and other writing apps" },
  { format: "txt", icon: FileText, title: "Plain text", hint: ".txt that opens anywhere" },
];

/** The toolbar's Export button: a picture of this board (to post anywhere) or the whole story as a document. */
export default function ExportMenu({ onPicture, onStory }: { onPicture: () => Promise<string | null>; onStory?: (format: ExportFormat) => Promise<string> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<ExportFormat | "png" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  // The menu is portaled to <body>: the toolbar's backdrop blur makes it its own layer, so a
  // dropdown inside it was drawn underneath the board.
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  useEscape(() => setOpen(false), open);
  useLayoutEffect(() => {
    if (!open && !note) return;
    const place = () => {
      const r = root.current?.getBoundingClientRect();
      if (r) setAt({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, note]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 3500);
    return () => clearTimeout(t);
  }, [note]);

  async function picture() {
    setBusy("png");
    try {
      setNote(await onPicture());
      setOpen(false);
    } catch {
      setNote("Couldn't make the picture. Try again in a moment.");
    } finally {
      setBusy(null);
    }
  }

  async function story(format: ExportFormat) {
    if (!onStory) return;
    setBusy(format);
    try {
      setNote(await onStory(format));
      setOpen(false);
    } catch {
      setNote("Couldn't export the story. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div ref={root} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        title="Export"
        aria-label="Export"
        aria-expanded={open}
        aria-haspopup="menu"
        className="rounded-full p-1.5 text-ink-500 hover:bg-ink-900/5 hover:text-ink-900"
      >
        <Download size={16} />
      </button>
      {open && at && createPortal(
        <div ref={menu} role="menu" style={{ position: "fixed", top: at.top, right: at.right }} className="pop-in emboss z-[300] w-72 rounded-xl p-1.5">
          <p className="export-group">This board</p>
          <button role="menuitem" disabled={!!busy} onClick={picture} className="export-item">
            {busy === "png" ? <Loader2 size={16} className="animate-spin" /> : <ImageDown size={16} />}
            <span>
              <strong>Picture</strong>
              <small>A PNG of this board, ready to post or send</small>
            </span>
          </button>
          {onStory && (
            <>
              <p className="export-group">The whole story, every board and folder</p>
              {STORY_FORMATS.map(({ format, icon: Icon, title, hint }) => (
                <button key={format} role="menuitem" disabled={!!busy} onClick={() => story(format)} className="export-item">
                  {busy === format ? <Loader2 size={16} className="animate-spin" /> : <Icon size={16} />}
                  <span>
                    <strong>{title}</strong>
                    <small>{hint}</small>
                  </span>
                </button>
              ))}
            </>
          )}
        </div>,
        document.body,
      )}
      {note && at && createPortal(
        <p role="status" style={{ position: "fixed", top: at.top, right: at.right }} className="solid-chip z-[300] w-max max-w-[260px] rounded-lg px-3 py-2 text-[12px] shadow-card">
          {note}
        </p>,
        document.body,
      )}
    </div>
  );
}
