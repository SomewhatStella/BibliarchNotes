// Next Link/router AND server redirect() add basePath; only raw URLs use this.
export function notesPath(path: string): string {
  if (path === '/notes' || path.startsWith('/notes/')) return path;
  return `/notes${path === '/' ? '' : path}`;
}

export function authReturnPath(value: unknown): string {
  const fallback = '/dashboard';
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\%]/.test(value)) return fallback;
  const path = notesPath(value);
  const url = new URL(path, 'http://notes.local');
  // Accept only existing Notes entrypoints; no external or dot-segment escapes.
  if (url.pathname !== path.split('?')[0] || !/^\/notes\/(join\/[^/]+|story\/[^/]+|dashboard|settings|activities)$/.test(url.pathname)) return fallback;
  return `${url.pathname.slice('/notes'.length)}${url.search}`;
}

/** "/login" or "/signup", keeping a valid returnUrl so switching forms doesn't drop an invite. */
export function authSwitchHref(page: '/login' | '/signup', returnUrl: unknown): string {
  const raw = Array.isArray(returnUrl) ? returnUrl[0] : returnUrl;
  const safe = authReturnPath(raw);
  // authReturnPath falls back to /dashboard for anything invalid; that's the default anyway.
  return safe === '/dashboard' && raw !== '/dashboard' ? page : `${page}?returnUrl=${encodeURIComponent(safe)}`;
}
