import {createClient} from "@supabase/supabase-js";

/**
 * Making a PDF starts a headless Chromium for up to a minute, so only signed-in writers may ask for
 * one, and each writer only a few times in a while. The browser sends its Supabase access token as
 * `Authorization: Bearer …`; it is checked with Supabase using only the public anon key.
 */
export const RENDER_LIMIT = 6;
export const RENDER_WINDOW_MS = 10 * 60 * 1000;
const recent = new Map<string, number[]>();

const plain = (status: number, error: string) =>
  Response.json({error}, {status, headers: {"Cache-Control": "no-store"}});

function bearer(request: Request): string {
  const header = request.headers.get("authorization") || "";
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : "";
}

/** Who is asking, or a ready-to-send 401/503 response. */
export async function renderUser(request: Request): Promise<{userId: string} | Response> {
  const token = bearer(request);
  if (!token) return plain(401, "Please log in to make a PDF. If you are logged in, reload the page and try again.");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return plain(503, "PDF making isn’t available right now. Please try again later.");
  try {
    const auth = createClient(url, key, {auth: {persistSession: false, autoRefreshToken: false, detectSessionInUrl: false}}).auth;
    const {data, error} = await auth.getUser(token);
    if (error) {
      const status = (error as {status?: number}).status ?? 0;
      // A 4xx from Supabase means the token itself was refused; anything else means we couldn't check.
      if (status >= 400 && status < 500 && status !== 429)
        return plain(401, "Your sign-in has expired. Please log in again, then make the PDF again.");
      return plain(503, "We couldn’t check your sign-in just now. Please try again in a minute.");
    }
    if (!data.user?.id) return plain(401, "Your sign-in has expired. Please log in again, then make the PDF again.");
    return {userId: data.user.id};
  } catch {
    return plain(503, "We couldn’t check your sign-in just now. Please try again in a minute.");
  }
}

/** Counts one render for this writer; a 429 response when they've made too many recently. */
export function takeRender(bucket: string, userId: string, now = Date.now()): Response | null {
  const id = `${bucket}:${userId}`;
  const times = (recent.get(id) || []).filter((t) => now - t < RENDER_WINDOW_MS);
  if (times.length >= RENDER_LIMIT) {
    recent.set(id, times);
    const minutes = Math.max(1, Math.ceil((RENDER_WINDOW_MS - (now - times[0])) / 60000));
    return plain(429, `You’ve made a lot of PDFs in the last few minutes. Please wait about ${minutes} minute${minutes === 1 ? "" : "s"} and try again.`);
  }
  times.push(now);
  recent.set(id, times);
  // Forget writers whose renders are all old, so the map can't grow without end.
  if (recent.size > 5000) for (const [k, v] of recent) if (!v.some((t) => now - t < RENDER_WINDOW_MS)) recent.delete(k);
  return null;
}

/** Test helper: forget all counted renders. */
export function resetRenderLimits() { recent.clear(); }
