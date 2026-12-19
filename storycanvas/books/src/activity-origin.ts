// Next may construct request.url using its internal listener (localhost).
// Match the browser-facing authority, including the port. Only accept a
// rewritten host for the site's known HTTPS origins.
export function activityOrigin(request: Request): boolean {
  const headers = request.headers;
  const site = headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  const origin = headers.get('origin');
  if (!origin) return false;
  const url = new URL(request.url);
  const host = headers.get('host') ?? url.host;
  if (origin === 'https://' + host) return true;
  if (origin === 'https://bibliarch.com' || origin === 'https://www.bibliarch.com') {
    return headers.get('x-forwarded-host') === new URL(origin).host;
  }
  return url.protocol === 'http:' && /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)
    && origin === 'http://' + host;
}
