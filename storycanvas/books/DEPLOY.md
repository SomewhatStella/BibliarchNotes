# How the Bibliarch website is deployed

bibliarch.com is the Vercel project **bibliarch**, linked to the GitHub repo `SomewhatStella/BibliarchNotes`
(branch `main`, Root Directory `storycanvas`). Every push to `main` deploys the site.

`storycanvas/` holds two Next.js apps that ship together as one deployment (Vercel **Services**):

- `storycanvas/books/` (this app): Home `/`, Books `/books`, and the PDF and cover export.
- `storycanvas/notes/`: Notes, under `/notes`.
- `storycanvas/vercel.json`: sends `/notes` and `/notes/...` to Notes and everything else to Books.

Both use the project's existing `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, so accounts and stories are shared.
Old storycanvas links (`/dashboard`, `/story/<id>`, `/join/<token>`, `/login`, `/settings`, `/reset-password`) redirect to the same pages under `/notes`.

The old storycanvas app is kept at the git tag `storycanvas-final`. To go back: Vercel → Deployments → pick the last old deployment → Instant Rollback.

Local work happens in `stella/bibliarch-books` and `stella/bibliarch-notes`; copy their tracked files into
`storycanvas/books` and `storycanvas/notes` of the repo to publish.

Book and cover PDFs are made on the server with headless Chromium; on Vercel this uses `@sparticuz/chromium`
(see `src/server-browser.ts`).

## Books working drafts and version history

Apply `supabase/006_books_drafts.sql` to the existing Books schema before releasing the matching client. The migration leaves existing version rows and Storage objects in place. It relies on the existing Books access checks and version-checked save function. No data backfill is needed.

The updated client saves edits locally after 450 ms of inactivity and flushes local work when leaving. It batches pending changes into one cloud sync per five minutes. The deadline survives reloads. A project’s first creation and the one-time guest import are separate operations. Closing the app before sync keeps work on that device until Books reopens.

The live project can now contain a compressed working draft with references to private assets. A backup of Storage alone misses those drafts. Preserve the project and version tables along with private files. Older clients cannot open compressed drafts. When rolling back, retain the draft reader and the database function. Old tabs still running the earlier client can use its original upload path until refreshed.

To smoke-test in staging, open a disposable account and make a minor edit on the same UTC day as its first checkpoint. Check the project version increments after five minutes and the history count stays flat. Open the same book on another device and check its text and artwork. Remove a chapter, sync, then use Review → Version history to restore the previous book as a new copy. Confirm that the current book and unrelated books stay intact.

### Compressed Books files

Large snapshots in the private Books bucket can contain gzip-compressed JSON at the original path. Browsers decode this automatically. When restoring raw objects from a backup, preserve the manifest's `content_encoding` alongside the bytes, MIME type and cache control. If restoring a decoded JSON export, omit the encoding. For an independent read after an update, include the object version in the query string to avoid stale cached bytes.

The December 19 storage repair targeted only historical versions. The recovery files under each account's `history-recovery/` path are temporary working copies retained for recovery. These files are outside the version index. Do not count them as user-created books or additional versions.
