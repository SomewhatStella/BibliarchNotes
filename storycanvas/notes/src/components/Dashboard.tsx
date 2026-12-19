"use client";
import ActivityCovers, {ApplyActivityCover} from "./ActivityCovers";
import type { Json } from "@/types/supabase";
import NotesLoading from "./NotesLoading";
import OverviewNavigation from "./OverviewNavigation";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Ellipsis, Image as Picture, ImageOff, BookOpen, LayoutTemplate, Square, Sparkles, Plus, LogOut, Shield, Mail, Check, X, Settings, Trash2, LogOut as LeaveIcon, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { storyTemplates } from "@/lib/story-templates";
import { tidyTemplateNodes } from "@/lib/board-templates";
import { signOut } from "@/lib/auth/actions";
import { getMyInvitations, acceptInvitation, declineInvitation, leaveCollaboration, type MyInvitation } from "@/lib/collaboration";
import type { Story } from "@/lib/types";
import { readLastUsed, saveProgress, type Prompt } from "@/lib/retention";
import { AccountStreak, DailyPrompt } from "./Streak";
import WelcomeTour from "./WelcomeTour";
import AddPromptDialog from "./AddPromptDialog";

function coverOf(story: Story) {
  const value = (story.settings as { boardCover?: unknown } | null)?.boardCover;
  return typeof value === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(value) ? value : "";
}

function StoryActions({story, owner, onCover, onDelete}: {
  story: Story;
  owner: boolean;
  onCover: (blob?: Blob) => Promise<void>;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector(".story-options")?.scrollIntoView({block:"nearest"});
    const away = (event: Event) => {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  useEffect(() => { if (picking) picker.current?.showModal(); }, [picking]);
  async function removeCover() {
    setBusy(true);
    try { await onCover(); setOpen(false); trigger.current?.focus(); }
    catch { setError("Couldn’t remove the cover. Refresh and try again."); }
    finally { setBusy(false); }
  }
  return <div className="story-actions" ref={menu}>
    <button type="button" ref={trigger} aria-expanded={open} aria-label={`Options for ${story.title}`}
      onClick={() => { setError(""); setOpen(!open); }}><Ellipsis size={21} /></button>
    {open && <div className="story-options">
      {owner && <button disabled={busy} onClick={() => { setOpen(false); setPicking(true); }}>
        <Picture size={16} />Change cover
      </button>}
      {owner && coverOf(story) && <button disabled={busy} onClick={removeCover}>
        <ImageOff size={16} />Remove cover
      </button>}
      {error && <p role="alert">{error}</p>}
      <button className="story-delete" disabled={busy} onClick={() => { setOpen(false); onDelete(); }}>
        {owner ? <><Trash2 size={16} />Delete story</> : <><LeaveIcon size={16} />Leave story</>}
      </button>
    </div>}
    {picking && <dialog ref={picker} aria-label="Change cover" className="story-cover-picker"
      onClose={() => { setPicking(false); trigger.current?.focus(); }}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-xl">Change cover</h2>
        <button aria-label="Close covers" className="p-2" onClick={() => picker.current?.close()}><X size={18} /></button>
      </div>
      <ActivityCovers owner={story.user_id} target={story.id} board
        onPick={async ({blob}) => { await onCover(blob); picker.current?.close(); }}/>
    </dialog>}
  </div>;
}

export default function Dashboard({ userId, username, profileId }: { userId: string; username: string; profileId?: string }) {
  const storyUrl = (id:string) => "/story/"+id+(profileId ? "?linkProfile="+encodeURIComponent(profileId) : "");
  const router = useRouter();
  const [stories, setStories] = useState<Story[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  // The story planner by default: new writers who started blank mostly left with an empty board.
  const [templateId, setTemplateId] = useState("basic");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invitations, setInvitations] = useState<MyInvitation[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  // The story waiting on "are you sure?" — a real dialog, not a hover-only link nobody found.
  const [confirmDelete, setConfirmDelete] = useState<Story | null>(null);
  const [deleting, setDeleting] = useState(false);
  // Today's prompt waiting on "which story, which section?".
  const [addingPrompt, setAddingPrompt] = useState<Prompt | null>(null);

  async function refresh() {
    const supabase = createClient();
    // RLS returns owned stories + anything shared with this user — no
    // explicit .eq('user_id', ...) filter needed or wanted.
    const { data, error } = await supabase.from("stories").select("*").order("updated_at", { ascending: false });
    if (error) {
      setError(error.message);
      return;
    }
    setStories(data ?? []);
    // For the "First story" badge (kept on this device; it only ever goes up).
    saveProgress({ stories: (data ?? []).filter((s) => s.user_id === userId).length });
  }

  async function setCover(story: Story, blob?: Blob) {
    if (story.user_id !== userId) throw Error("Only the owner can change this cover.");
    const original = story.settings ?? {};
    if (typeof original !== "object" || Array.isArray(original)) throw Error("This story has incompatible settings.");
    const settings = { ...original } as Record<string, Json>;
    // Only the small display thumbnail goes into the existing story settings.
    // The full editable artwork stays in the owner's Activities library.
    if (blob) {
      if (blob.size > 96000) throw Error("This thumbnail is too large. Try a simpler cover.");
      settings.boardCover = await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(String(reader.result));
        reader.onerror=()=>reject(Error("Couldn’t read the thumbnail."));
        reader.readAsDataURL(blob);
      });
    } else delete settings.boardCover;
    const { data, error } = await createClient().from("stories")
      .update({ settings, updated_at: new Date().toISOString() }).eq("id",story.id)
      .eq("user_id",userId).eq("updated_at",story.updated_at).select("*").maybeSingle();
    if (error || !data) throw Error("Couldn’t save the cover. Refresh your stories and try again.");
    setStories(rows=>rows?.map(s=>s.id===data.id?data:s)??null);
  }

  async function refreshInvitations() {
    try {
      setInvitations(await getMyInvitations());
    } catch {
      /* non-fatal */
    }
  }

  useEffect(() => {
    refresh();
    refreshInvitations();
    createClient()
      .from("profiles")
      .select("is_admin")
      .eq("id", userId)
      .single()
      .then(({ data }) => setIsAdmin(!!data?.is_admin));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleAccept(inv: MyInvitation) {
    try {
      await acceptInvitation(inv.id);
      setInvitations((prev) => prev.filter((i) => i.id !== inv.id));
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't accept invitation");
    }
  }
  async function handleDecline(inv: MyInvitation) {
    try {
      await declineInvitation(inv.id);
      setInvitations((prev) => prev.filter((i) => i.id !== inv.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't decline invitation");
    }
  }

  async function createStory(opts?: { title?: string; templateId?: string }) {
    if (starting) return;
    // A title is optional; an empty one used to make the Create button silently do nothing.
    const trimmed = (opts?.title ?? title).trim() || (stories?.length ? "Untitled story" : "My first story");
    const chosen = opts?.templateId ?? templateId;
    setStarting(true);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("stories")
      .insert({ title: trimmed, bio: "", user_id: userId })
      .select()
      .single();
    if (error) {
      setError(error.message);
      setStarting(false);
      return;
    }
    // Same as storycanvas: a template's boards are written before the story opens.
    const template = storyTemplates.find((t) => t.id === chosen);
    if (template && template.nodes.length) {
      const rows = [
        // Tidied for the new Notes card sizes, and without linking arrows.
        { story_id: data.id, canvas_type: "main", nodes: tidyTemplateNodes(template.nodes), connections: [] },
        ...Object.entries(template.subCanvases ?? {}).map(([canvas_type, c]) => ({ story_id: data.id, canvas_type, nodes: tidyTemplateNodes(c.nodes), connections: [] })),
      ];
      const { error: tplError } = await supabase.from("canvas_data").upsert(rows as never, { onConflict: "story_id,canvas_type", ignoreDuplicates: true });
      if (tplError) setError("The story was made, but its template couldn't be added. You can still use it as a blank story.");
    }
    router.push(storyUrl(data.id));
  }

  async function deleteStory(story: Story) {
    setDeleting(true);
    try {
      if (story.user_id === userId) {
        // .select() so a delete RLS quietly refused shows as an error instead of a story that comes back on refresh.
        const { data, error } = await createClient().from("stories").delete().eq("id", story.id).select("id");
        if (error) throw error;
        if (!data?.length) throw new Error("The database refused to delete this story.");
      } else {
        // Only the owner can delete a shared story; for everyone else this removes it from their list.
        await leaveCollaboration(story.id);
      }
      setStories((prev) => prev?.filter((s) => s.id !== story.id) ?? null);
      setConfirmDelete(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete that story");
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  if (!stories && !error) return <NotesLoading />;
  return (
    <div className="notes-overview-shell">
    <OverviewNavigation />
    {stories && <ApplyActivityCover owner={userId} board
      choices={stories.filter(s=>s.user_id===userId).map(s=>({id:s.id,title:s.title||"Untitled board",covered:!!coverOf(s)}))}
      onApply={async(id,{blob})=>{
        const story=stories.find(s=>s.id===id);
        if(!story)throw Error("Choose an available board.");
        await setCover(story,blob);
      }}/>}
    {stories && <WelcomeTour app="notes" getClient={createClient} />}
    <main className="min-h-0 flex-1 overflow-y-auto px-6 py-10 md:px-12">
      <div className="mx-auto max-w-5xl">
        {profileId && <p className="mb-4 rounded-xl border border-ink-200 p-4 text-sm">Choose a story, then select the character to link to your Activities profile. <Link href="/dashboard" className="underline">Cancel</Link></p>}
        <header className="mb-10 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-500">bibliarch · notes</p>
            <h1 className="mt-1 font-display text-4xl font-semibold text-ink-900">
              {username}&rsquo;s stories
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <AccountStreak getClient={createClient} showPrompt={false} />
            {isAdmin && (
              <Link href="/admin" className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] text-ink-500 hover:bg-ink-900/5">
                <Shield size={14} /> Admin
              </Link>
            )}
            <Link href="/settings" className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] text-ink-500 hover:bg-ink-900/5">
              <Settings size={14} /> Settings
            </Link>
            <form action={signOut}>
              <button className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] text-ink-500 hover:bg-ink-900/5">
                <LogOut size={14} /> Log out
              </button>
            </form>
          </div>
        </header>

        {error && <p className="mb-6 text-[14px] text-bibliarch-rose">{error}</p>}

        {invitations.length > 0 && (
          <div className="mb-8 flex flex-col gap-2">
            {invitations.map((inv) => (
              <div key={inv.id} className="emboss flex items-center gap-3 rounded-xl px-4 py-3">
                <Mail size={16} className="flex-none text-bibliarch-blue" />
                <p className="flex-1 text-[13px] text-ink-700">
                  <span className="font-semibold text-ink-900">{inv.inviter?.username ?? inv.inviter?.email ?? "Someone"}</span> invited you
                  to <span className="font-semibold text-ink-900">{inv.story.title}</span> as {inv.role}
                </p>
                <button onClick={() => handleAccept(inv)} className="flex items-center gap-1 rounded-full bg-bibliarch-blue px-3 py-1 text-[12px] font-semibold text-white">
                  <Check size={12} /> Accept
                </button>
                <button onClick={() => handleDecline(inv)} className="flex items-center gap-1 rounded-full bg-ink-900/5 px-3 py-1 text-[12px] text-ink-700">
                  <X size={12} /> Decline
                </button>
              </div>
            ))}
          </div>
        )}

        {stories && stories.length > 0 && (
          <div className="mb-8 grid gap-4 md:grid-cols-2">
            {(() => {
              // The story last opened on this device, else the most recently edited one.
              const last = readLastUsed();
              const lastId = last?.app === "notes" ? decodeURIComponent(last.path.split("/").pop() ?? "") : "";
              const story = stories.find((s) => s.id === lastId) ?? stories[0]!;
              return (
                <button type="button" onClick={() => router.push(storyUrl(story.id))} className="continue-card emboss flex flex-col justify-between gap-4 rounded-2xl p-5 text-left">
                  <span>
                    <span className="block font-mono text-[11px] uppercase tracking-[0.16em] text-ink-500">Continue where you left off</span>
                    <span className="mt-1.5 block font-display text-xl font-semibold text-ink-900 [overflow-wrap:anywhere]">{story.title}</span>
                    <span className="mt-0.5 block text-[12.5px] text-ink-500">Edited {new Date(story.updated_at).toLocaleDateString()}</span>
                  </span>
                  <span className="retention-btn is-primary self-start">
                    Continue <ArrowRight size={14} />
                  </span>
                </button>
              );
            })()}
            <DailyPrompt
              action={(p) => (
                <button type="button" className="retention-btn is-primary" aria-haspopup="dialog" onClick={() => setAddingPrompt(p)}>
                  <Plus size={14} /> Add to a story
                </button>
              )}
            />
          </div>
        )}

        {stories?.length === 0 && !creating && (
          <section className="welcome-panel emboss mb-8 rounded-2xl p-6 md:p-8" aria-labelledby="welcome-title">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-500">
              <Sparkles size={13} /> Welcome
            </p>
            <h2 id="welcome-title" className="mt-1 font-display text-2xl font-semibold text-ink-900">
              Let&rsquo;s start your first story
            </h2>
            <p className="mt-1 max-w-xl text-[14px] text-ink-500">
              Pick how you&rsquo;d like to begin. It opens straight away, and you can change everything later.
            </p>
            <div className="mt-5 grid gap-3 md:grid-cols-2">
              <button type="button" disabled={starting} onClick={() => createStory({ templateId: "basic" })} className="welcome-choice is-recommended">
                <span className="welcome-badge">Recommended</span>
                <LayoutTemplate size={22} />
                <strong>Story planner</strong>
                <span>Ready-made folders for your characters, plot and world, a story-development checklist and a plot timeline. Just fill in the blanks.</span>
              </button>
              <button type="button" disabled={starting} onClick={() => createStory({ templateId: "blank" })} className="welcome-choice">
                <Square size={22} />
                <strong>Blank board</strong>
                <span>An empty board with every tool. For when you already know how you want to lay things out.</span>
              </button>
            </div>
            {starting && <p className="mt-3 text-[13px] text-ink-500">Opening your story…</p>}
          </section>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stories?.map((s) => (
            <div key={s.id} className="emboss relative min-w-0 rounded-2xl p-4 text-left">
              <button onClick={() => router.push(storyUrl(s.id))} className="flex w-full flex-col gap-3 text-left">
                {coverOf(s) ? <img className="aspect-[2/1] w-full rounded-xl object-cover" src={coverOf(s)} alt="" /> :
                <div className="flex aspect-[2/1] w-full items-center justify-center rounded-xl bg-bibliarch-blue/8">
                  <BookOpen size={28} className="text-bibliarch-blue/50" />
                </div>}
                <div className="w-full pr-11">
                  <h2 className="truncate font-display text-lg font-semibold text-ink-900" title={s.title}>{s.title}</h2>
                  <p className="mt-0.5 text-[12.5px] text-ink-500">Edited {new Date(s.updated_at).toLocaleDateString()}</p>
                </div>
              </button>
              <StoryActions story={s} owner={s.user_id===userId} onCover={blob=>setCover(s,blob)} onDelete={()=>setConfirmDelete(s)}/>
            </div>
          ))}

          {creating ? (
            <div className="emboss flex flex-col gap-3 rounded-2xl p-5">
              <input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && createStory()}
                placeholder="Story title (you can leave this blank)"
                className="rounded-lg border border-ink-900/10 bg-white px-3 py-2 text-[15px] outline-none focus:border-bibliarch-blue"
              />
              <div role="radiogroup" aria-label="Start from" className="flex flex-col gap-1.5">
                {[...storyTemplates].sort((a, b) => Number(b.id === "basic") - Number(a.id === "basic")).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={templateId === t.id}
                    onClick={() => setTemplateId(t.id)}
                    className={`rounded-lg border px-3 py-2 text-left ${templateId === t.id ? "border-bibliarch-blue bg-bibliarch-blue/8" : "border-ink-900/10 hover:border-ink-900/25"}`}
                  >
                    <span className="block text-[13px] font-semibold text-ink-900">{t.id === "blank" ? "Blank board" : "Story planner (recommended)"}</span>
                    <span className="block text-[11.5px] leading-snug text-ink-500">{t.id === "blank" ? "Start from nothing" : "Ready-made folders for characters, plot and world, a story-development list and a plot timeline"}</span>
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <button onClick={() => createStory()} disabled={starting} className="flex-1 rounded-lg bg-bibliarch-blue px-3 py-2 text-[13px] font-semibold text-white disabled:opacity-60">
                  {starting ? "Opening…" : "Create"}
                </button>
                <button onClick={() => setCreating(false)} className="rounded-lg px-3 py-2 text-[13px] text-ink-500">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              data-tour="new-story"
              onClick={() => setCreating(true)}
              className="flex min-h-[148px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gold-500/40 text-ink-500 hover:border-gold-500 hover:text-ink-900"
            >
              <Plus size={22} />
              <span className="text-[13.5px] font-semibold">New story</span>
            </button>
          )}
        </div>


        {addingPrompt && stories && (
          <AddPromptDialog
            prompt={addingPrompt}
            stories={stories}
            onClose={() => setAddingPrompt(null)}
            // Relative to the Notes basePath, like every other router.push here.
            onConfirm={(href) => router.push(href)}
          />
        )}

        {confirmDelete && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center bg-ink-900/15" onClick={() => !deleting && setConfirmDelete(null)}>
            <div role="alertdialog" aria-label="Confirm delete" onClick={(e) => e.stopPropagation()} className="pop-in emboss w-80 rounded-2xl p-5">
              {confirmDelete.user_id === userId ? (
                <>
                  <p className="font-display text-[16px] font-semibold text-ink-900">Delete &ldquo;{confirmDelete.title}&rdquo;?</p>
                  <p className="mt-1.5 text-[12.5px] text-ink-500">
                    Every board in it is deleted, for you and for anyone you shared it with. This can&rsquo;t be undone.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-display text-[16px] font-semibold text-ink-900">Leave &ldquo;{confirmDelete.title}&rdquo;?</p>
                  <p className="mt-1.5 text-[12.5px] text-ink-500">It&rsquo;s shared with you, so only its owner can delete it. Leaving removes it from your stories.</p>
                </>
              )}
              <div className="mt-4 flex gap-2">
                <button
                  disabled={deleting}
                  onClick={() => deleteStory(confirmDelete)}
                  className="flex-1 rounded-lg bg-bibliarch-rose px-3 py-2 text-[13px] font-semibold text-white disabled:opacity-50"
                >
                  {deleting ? "Working…" : confirmDelete.user_id === userId ? "Delete story" : "Leave story"}
                </button>
                <button disabled={deleting} onClick={() => setConfirmDelete(null)} className="rounded-lg px-3 py-2 text-[13px] text-ink-500">
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
    </div>
  );
}
