// Which build is live, for components/UpdateNotice.tsx. Never cached.
export const dynamic = "force-dynamic";

export function GET() {
  const build = process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_BUILD_ID || "dev";
  return Response.json({ build }, { headers: { "cache-control": "no-store" } });
}
