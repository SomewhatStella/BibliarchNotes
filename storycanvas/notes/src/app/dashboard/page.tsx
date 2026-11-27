import { createClient } from "@/lib/supabase/server";
import { redirectSignedOut } from "@/lib/auth/entry-server";
import Dashboard from "@/components/Dashboard";

export const metadata = { title: "Your stories" };

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return redirectSignedOut();

  const { data: profile } = await supabase.from("profiles").select("username").eq("id", data.user.id).single();

  return <Dashboard userId={data.user.id} username={profile?.username ?? "Storyteller"} />;
}
