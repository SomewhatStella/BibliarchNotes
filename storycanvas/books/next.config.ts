import type { NextConfig } from 'next';

const notesOrigin = process.env.NOTES_ORIGIN || `http://127.0.0.1:${process.env.NOTES_PORT || '5202'}`;
// Free stand-ins for Georgia, Times New Roman, Arial and Verdana, used in server-made PDFs (src/server-fonts.ts).
const PDF_FONTS = ['gelasio', 'tinos', 'arimo', 'dejavu-sans'].flatMap(f => [`./node_modules/@fontsource/${f}/*.css`, `./node_modules/@fontsource/${f}/files/*-latin-*.woff2`, `./node_modules/@fontsource/${f}/files/*-latin-ext-*.woff2`]);
const config: NextConfig = {
  turbopack: { root: process.cwd() },
  devIndicators: false,
  // Which build this page runs, compared with /api/version by src/UpdateNotice.tsx.
  env: { NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA || 'dev' },
  // Set by `next upgrade --agent=security` (16.4.3 → 16.4.6, published security advisory).
  experimental: { agentUpgrade: 'security' },
  // The PDF and cover routes run headless Chromium; keep these out of the bundler and
  // ship the serverless Chromium binary with those functions (used on Vercel).
  serverExternalPackages: ['@sparticuz/chromium', 'playwright-core', 'playwright'],
  // playwright-core reads data files (e.g. browsers.json) at runtime that the bundler doesn't trace on its own.
  outputFileTracingIncludes: {
    '/api/pdf': ['./node_modules/@sparticuz/chromium/bin/**', './node_modules/playwright-core/**', ...PDF_FONTS],
    '/api/cover': ['./node_modules/@sparticuz/chromium/bin/**', './node_modules/playwright-core/**', ...PDF_FONTS],
  },
  // Isolate verification builds from a running studio's .next output.
  distDir: process.env.BIBLIARCH_BUILD_DIR || '.next',
  // Old storycanvas addresses (bookmarks, share links) now live under /notes.
  async headers() {
    return [{source:'/oc-studio/:path*', headers:[
      {key:'X-Robots-Tag',value:'noindex, nofollow'},
      {key:'Referrer-Policy',value:'no-referrer'},
      {key:'X-Content-Type-Options',value:'nosniff'},
      {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'},
      {key:'Content-Security-Policy',value:"object-src 'none'; base-uri 'none'; frame-ancestors 'none'; connect-src 'self' blob: data: https://accounts.spotify.com https://api.spotify.com; frame-src 'self' blob: https://open.spotify.com; img-src 'self' data: blob:; font-src 'self' data:; form-action 'self'"},
    ]}];
  },
  async redirects() {
    return [
      ...['/login', '/signup', '/dashboard', '/admin', '/admin/:path*', '/story/:id', '/join/:token'].map(source => ({ source, destination: `/notes${source}`, permanent: false })),
      { source: '/oc-studio', destination: '/oc-studio/index.html', permanent: false },
      { source: '/home', destination: '/', permanent: false },
      // The link in the TikTok bio. Temporary (307) so it can point somewhere else later; the visitor
      // tracker (src/visits.ts) reads utm_source and the admin's Visitors panel files it under "TikTok".
      ...['/tiktok', '/TikTok', '/TIKTOK'].map(source => ({ source, destination: '/?utm_source=tiktok', permanent: false })),
      ...['/llm.txt', '/LLM.txt', '/LLMs.txt', '/LLMS.txt', '/llms.md'].map(source => ({ source, destination: '/llms.txt', permanent: true })),
      // The password-reset email links to /reset-password (already allowed in Supabase); the query code carries over.
      { source: '/reset-password', destination: '/notes/reset-password', permanent: false },
      { source: '/settings', destination: '/notes/settings', permanent: false },
    ];
  },
  async rewrites() {
    // On Vercel the project's vercel.json sends /notes to the Notes service before Books sees it.
    if (process.env.VERCEL && !process.env.NOTES_ORIGIN) return [];
    return [
      { source: '/notes', destination: `${notesOrigin}/notes` },
      { source: '/notes/:path*', destination: `${notesOrigin}/notes/:path*` },
    ];
  },
};
export default config;
