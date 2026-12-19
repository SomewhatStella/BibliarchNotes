import {DONATE_URL} from '../../src/donation';

// Keep existing bookmarks working without forwarding query strings to checkout.
export function GET() {
  return Response.redirect(DONATE_URL, 302);
}
