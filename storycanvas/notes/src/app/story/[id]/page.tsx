import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { redirectSignedOut } from "@/lib/auth/entry-server";
import StoryBoard from "@/components/StoryBoard";
import { RememberLastUsed } from "@/components/RememberLastUsed";

// The board has its own pinch-zoom; this also stops iPhones zooming the page when a card's text is tapped.
export const viewport = { width: "device-width", initialScale: 1, maximumScale: 1 };

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("stories").select("title").eq("id", id).maybeSingle();
  return { title: data?.title || "Story" };
}

export default async function StoryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{character?:string}> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    const {character} = await searchParams;
    return redirectSignedOut(`/story/${id}` + (typeof character === 'string' ? '?character='+encodeURIComponent(character) : ''));
  }

  const { data: story, error } = await supabase.from("stories").select("*").eq("id", id).single();
  if (error || !story) redirect("/dashboard");

  return (
    <>
      <StoryBoard storyId={id} storyTitle={story.title} userId={data.user.id} />
      <RememberLastUsed storyId={id} title={story.title} />
    </>
  );
}
