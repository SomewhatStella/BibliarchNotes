// "Continue with Google": the address Supabase sends people back to, and reading it on return.
import { authReturnPath, notesPath } from "@/lib/paths";

export const OAUTH_CALLBACK = "/auth/callback";

/** Full redirectTo for signInWithOAuth. `origin` is the site's origin (no /notes). */
export function oauthRedirectTo(origin: string, returnUrl: unknown, reminders: boolean, from: "login" | "signup" = "login"): string {
  const next = authReturnPath(returnUrl);
  return `${origin}${notesPath(OAUTH_CALLBACK)}?next=${encodeURIComponent(next)}${reminders ? "&reminders=1" : ""}${from === "signup" ? "&from=signup" : ""}`;
}

export type CallbackPlan =
  | { kind: "exchange"; code: string; next: string; reminders: boolean }
  | { kind: "error"; next: string; reason: "cancelled" | "failed"; from: "login" | "signup" };

/** What the callback should do with Supabase's ?code= / ?error= and our own ?next= / ?reminders=. */
export function callbackPlan(params: URLSearchParams): CallbackPlan {
  const next = authReturnPath(params.get("next"));
  const code = params.get("code");
  if (code && !params.get("error")) return { kind: "exchange", code, next, reminders: params.get("reminders") === "1" };
  const error = `${params.get("error") ?? ""} ${params.get("error_description") ?? ""}`.toLowerCase();
  const from = params.get("from") === "signup" ? "signup" : "login";
  return { kind: "error", next, from, reason: error.includes("access_denied") || error.includes("cancel") ? "cancelled" : "failed" };
}

/** Raw Location for the browser (the route handler's redirect doesn't add basePath). */
export function callbackLocation(next: string): string {
  return notesPath(next);
}

/** Where a failed sign-in goes: back to the form it started on, with a friendly message, keeping returnUrl. */
export function callbackErrorLocation(next: string, reason: "cancelled" | "failed" | "exchange", from: "login" | "signup" = "login"): string {
  const q = new URLSearchParams({ oauth: reason });
  if (next !== "/dashboard") q.set("returnUrl", next);
  return `${notesPath(from === "signup" ? "/signup" : "/login")}?${q}`;
}

export function oauthErrorMessage(reason: string | null): string | null {
  if (reason === "cancelled") return "Google sign-in was cancelled. You can try again, or use your email below.";
  if (reason === "failed" || reason === "exchange") return "Google sign-in didn’t finish. Please try again, or use your email below.";
  if (reason === "disabled") return "Google sign-in isn’t available yet. Please use your email for now.";
  return null;
}
