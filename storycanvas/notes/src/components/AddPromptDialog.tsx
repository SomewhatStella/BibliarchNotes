"use client";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ArrowLeft, BookOpen, Flag, Folder, LayoutDashboard, MapPin, User, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useEscape } from "@/lib/use-escape";
import { buildSectionTree, promptHref, type Section, type SectionKind, type SectionRow } from "@/lib/prompt-target";
import { addDays, chicagoDay, promptForDay, type Prompt } from "@/lib/retention";

/** The day this prompt was "today" (the card may have been open since before midnight). */
function promptDay(prompt: Prompt): string {
  const today = chicagoDay();
  return [today, addDays(today, -1)].find((d) => promptForDay(d).text === prompt.text) ?? today;
}
import type { Story } from "@/lib/types";

const KIND_ICON: Record<SectionKind, typeof Folder> = { main: LayoutDashboard, folder: Folder, character: User, location: MapPin, event: Flag };
const KIND_NAME: Record<SectionKind, string> = { main: "Main board", folder: "Folder", character: "Character", location: "Place", event: "Event" };

type Sections = { status: "loading" } | { status: "ready"; sections: Section[] } | { status: "denied" } | { status: "error"; message: string };

/**
 * "Add to a story" for today's prompt: pick a story, then a section of it (its main board or any
 * folder, character, place or event board). Confirming opens the story there with the prompt.
 */
export default function AddPromptDialog({ prompt, stories, onClose, onConfirm }: { prompt: Prompt; stories: Story[]; onClose: () => void; onConfirm: (href: string) => void }) {
  const [story, setStory] = useState<Story | null>(null);
  const [sections, setSections] = useState<Sections>({ status: "loading" });
  const [chosen, setChosen] = useState<string>("main");
  const [retry, setRetry] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEscape(onClose);

  // Focus moves into the dialog, and back to what opened it on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    return () => opener?.focus?.();
  }, []);
  useEffect(() => {
    const target = ref.current?.querySelector<HTMLElement>("[data-autofocus]");
    if (target) target.focus();
    else ref.current?.focus();
  }, [story, sections.status]);

  useEffect(() => {
    if (!story) return;
    let live = true;
    setSections({ status: "loading" });
    setChosen("main");
    createClient()
      .rpc("story_sections" as never, { p_story: story.id } as never)
      .then(({ data, error }: { data: unknown; error: { code?: string; message?: string } | null }) => {
        if (!live) return;
        if (error) {
          const denied = error.code === "42501" || /no access/i.test(error.message ?? "");
          setSections(denied ? { status: "denied" } : { status: "error", message: error.message || "Couldn’t load this story’s sections." });
          return;
        }
        setSections({ status: "ready", sections: buildSectionTree(Array.isArray(data) ? (data as SectionRow[]) : []) });
      }, (e: unknown) => live && setSections({ status: "error", message: e instanceof Error ? e.message : "Couldn’t load this story’s sections." }));
    return () => {
      live = false;
    };
  }, [story, retry]);

  // Tab and Shift+Tab stay inside the dialog.
  function trapTab(e: ReactKeyboardEvent) {
    if (e.key !== "Tab" || !ref.current) return;
    const items = [...ref.current.querySelectorAll<HTMLElement>("button:not([disabled]), [href], input, [tabindex]:not([tabindex='-1'])")].filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0]!, last = items[items.length - 1]!;
    if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  const ready = sections.status === "ready" ? sections.sections : null;
  return (
    <div className="prompt-dialog-backdrop" onClick={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="prompt-dialog-title" tabIndex={-1} className="prompt-dialog pop-in" onClick={(e) => e.stopPropagation()} onKeyDown={trapTab}>
        <div className="prompt-dialog-head">
          {story && (
            <button type="button" className="prompt-dialog-icon" aria-label="Back to your stories" onClick={() => setStory(null)}>
              <ArrowLeft size={16} />
            </button>
          )}
          <div className="prompt-dialog-titles">
            <p className="prompt-dialog-step">{story ? "Step 2 of 2 · Choose a section" : "Step 1 of 2 · Choose a story"}</p>
            <h2 id="prompt-dialog-title">{story ? story.title : "Add today’s prompt to a story"}</h2>
          </div>
          <button type="button" className="prompt-dialog-icon" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <p className="prompt-dialog-quote">&ldquo;{prompt.text}&rdquo;</p>

        {!story ? (
          <ul className="prompt-dialog-list" aria-label="Your stories">
            {stories.map((s, i) => (
              <li key={s.id}>
                <button type="button" className="prompt-dialog-row" onClick={() => setStory(s)} {...(i === 0 ? { "data-autofocus": "" } : {})}>
                  <BookOpen size={15} aria-hidden />
                  <span className="prompt-dialog-label">{s.title || "Untitled story"}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : sections.status === "loading" ? (
          <p className="prompt-dialog-state" role="status">Loading sections&hellip;</p>
        ) : sections.status === "denied" ? (
          <div className="prompt-dialog-state" role="alert">
            <p>You can only view this story, so you can&rsquo;t add to it.</p>
            <button type="button" className="retention-btn" data-autofocus onClick={() => setStory(null)}>Pick another story</button>
          </div>
        ) : sections.status === "error" ? (
          <div className="prompt-dialog-state" role="alert">
            <p>Couldn&rsquo;t load this story&rsquo;s sections: {sections.message}</p>
            <button type="button" className="retention-btn" data-autofocus onClick={() => setRetry((n) => n + 1)}>Try again</button>
          </div>
        ) : (
          <ul className="prompt-dialog-list" aria-label="Sections">
            {ready!.map((s) => {
              const Icon = KIND_ICON[s.kind];
              const on = chosen === s.canvasType;
              return (
                <li key={s.canvasType}>
                  <button
                    type="button"
                    aria-pressed={on}
                    className={`prompt-dialog-row${on ? " is-on" : ""}`}
                    style={{ paddingLeft: 10 + Math.min(s.depth, 8) * 16 }}
                    onClick={() => setChosen(s.canvasType)}
                    {...(on ? { "data-autofocus": "" } : {})}
                  >
                    <Icon size={15} aria-label={KIND_NAME[s.kind]} />
                    <span className="prompt-dialog-label">{s.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="prompt-dialog-foot">
          <button type="button" className="retention-btn" onClick={onClose}>Cancel</button>
          {story && (
            <button type="button" className="retention-btn is-primary" disabled={!ready} onClick={() => onConfirm(promptHref(story.id, prompt, chosen, promptDay(prompt)))}>
              Add prompt here
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
