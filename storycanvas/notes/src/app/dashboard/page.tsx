import { createClient } from "@/lib/supabase/server";
import { redirectSignedOut } from "@/lib/auth/entry-server";
import Dashboard from "@/components/Dashboard";

export const metadata = { title: "Your stories" };

export default async function DashboardPage({searchParams}: {searchParams: Promise<{linkProfile?:string}>}) {
  const {linkProfile} = await searchParams;
  const profileId = typeof linkProfile === "string" ? linkProfile : undefined;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return redirectSignedOut(profileId ? "/dashboard?linkProfile="+encodeURIComponent(profileId) : undefined);

  const { data: profile } = await supabase.from("profiles").select("username").eq("id", data.user.id).single();

  return <Dashboard profileId={profileId} userId={data.user.id} username={profile?.username ?? "Storyteller"} />;
}
