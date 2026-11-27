import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { redirectSignedOut } from "@/lib/auth/entry-server";

export default async function NotesEntry() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) await redirectSignedOut();
  redirect("/dashboard");
}
