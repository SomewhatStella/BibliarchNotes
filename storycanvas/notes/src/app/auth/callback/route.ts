import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/types/supabase";
import { callbackErrorLocation, callbackLocation, callbackPlan } from "@/lib/auth/oauth";
import { HAS_ACCOUNT_COOKIE, HAS_ACCOUNT_COOKIE_OPTIONS } from "@/lib/auth/entry";

/*
 * Google (and any other OAuth provider) sends people back here with ?code=. Swap it for a
 * session (PKCE: the verifier cookie was set by the browser that pressed the button), then go to
 * `next`, which is only ever a known Notes path. Redirects use a relative Location so they stay on
 * whatever host the browser used (bibliarch.com, or the Books dev server proxying /notes).
 */
export const dynamic = "force-dynamic";

function go(location: string) {
  return new NextResponse(null, { status: 303, headers: { Location: location, "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const plan = callbackPlan(params);
  if (plan.kind === "error") return go(callbackErrorLocation(plan.next, plan.reason, plan.from));

  const pending: { name: string; value: string; options: Record<string, unknown> }[] = [];
  const supabase = createServerClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => { pending.push(...list); },
    },
  });

  const { error } = await supabase.auth.exchangeCodeForSession(plan.code);
  if (error) {
    console.error("OAuth code exchange failed", error.message);
    const res = go(callbackErrorLocation(plan.next, "exchange", params.get("from") === "signup" ? "signup" : "login"));
    for (const c of pending) res.cookies.set(c.name, c.value, c.options);
    return res;
  }
  if (plan.reminders) {
    // The signup box was ticked before going to Google. Not fatal if it fails: Settings has the switch.
    const { error: prefError } = await supabase.rpc("set_email_reminders" as never, { p_on: true } as never);
    if (prefError) console.error("set_email_reminders failed", prefError.message);
  }

  const res = go(callbackLocation(plan.next));
  for (const c of pending) res.cookies.set(c.name, c.value, c.options);
  res.cookies.set(HAS_ACCOUNT_COOKIE, "1", { ...HAS_ACCOUNT_COOKIE_OPTIONS, secure: request.nextUrl.protocol === "https:" });
  return res;
}
