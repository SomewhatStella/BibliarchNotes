import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const root = new URL('../', import.meta.url);
// Loads a TS module; "@/lib/..." imports resolve to src/lib/... (also transpiled).
function load(path) {
  const code = ts.transpileModule(readFileSync(new URL(path, root), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  const require = (spec) => load(spec.startsWith('@/') ? `src/${spec.slice(2)}.ts` : spec.startsWith('./') ? `${path.replace(/[^/]+$/, '')}${spec.slice(2)}.ts` : spec);
  new Function('exports', 'require', code)(exports, require);
  return exports;
}
const E = load('src/lib/auth/entry.ts');
const O = load('src/lib/auth/oauth.ts');

test('signed-out visitors: new browsers get signup, returning browsers get login', () => {
  assert.equal(E.signedOutEntry(false), '/signup');
  assert.equal(E.signedOutEntry(true), '/login');
  assert.equal(E.signedOutEntry(false, '/dashboard'), '/signup');
  assert.equal(E.signedOutEntry(false, '/join/abc'), '/signup?returnUrl=%2Fjoin%2Fabc');
  assert.equal(E.signedOutEntry(true, '/story/s1'), '/login?returnUrl=%2Fstory%2Fs1');
});

test('the has-account cookie, or a leftover Supabase session cookie, means "has an account"', () => {
  assert.equal(E.browserHasAccount([]), false);
  assert.equal(E.browserHasAccount([{ name: 'bibliarch_has_account', value: '1' }]), true);
  assert.equal(E.browserHasAccount([{ name: 'bibliarch_has_account', value: '0' }]), false);
  assert.equal(E.browserHasAccount([{ name: 'sb-abc-auth-token', value: 'base64-x' }]), true);
  assert.equal(E.browserHasAccount([{ name: 'sb-abc-auth-token.0', value: 'x' }]), true);
  // The PKCE verifier is set before Google sign-in finishes; it says nothing about an account.
  assert.equal(E.browserHasAccount([{ name: 'sb-abc-auth-token-code-verifier', value: 'x' }]), false);
  assert.match(E.hasAccountCookieString(true), /^bibliarch_has_account=1; Path=\/; Max-Age=\d+; SameSite=Lax; Secure$/);
});

test('Google redirectTo goes to the Notes callback with a safe next', () => {
  assert.equal(O.oauthRedirectTo('https://bibliarch.com', null, false), 'https://bibliarch.com/notes/auth/callback?next=%2Fdashboard');
  assert.equal(O.oauthRedirectTo('https://bibliarch.com', '/join/tok', true, 'signup'), 'https://bibliarch.com/notes/auth/callback?next=%2Fjoin%2Ftok&reminders=1&from=signup');
  assert.equal(O.oauthRedirectTo('https://bibliarch.com', 'https://evil.example', false), 'https://bibliarch.com/notes/auth/callback?next=%2Fdashboard');
});

test('callback: next is only ever a known local Notes path', () => {
  const plan = (q) => O.callbackPlan(new URLSearchParams(q));
  assert.deepEqual(plan('code=c1&next=%2Fstory%2Fs1&reminders=1'), { kind: 'exchange', code: 'c1', next: '/story/s1', reminders: true });
  for (const bad of ['//evil.example', 'https://evil.example', '/notes/../admin', '/%2e%2e/x', '/\\evil.example', '/admin']) {
    assert.equal(plan(`code=c&next=${encodeURIComponent(bad)}`).next, '/dashboard', bad);
  }
  assert.equal(plan('code=c').reminders, false);
  assert.equal(O.callbackLocation('/dashboard'), '/notes/dashboard');
  assert.equal(O.callbackLocation('/join/tok'), '/notes/join/tok');
});

test('callback errors go back to the form they came from, with a friendly message', () => {
  const p = O.callbackPlan(new URLSearchParams('error=access_denied&error_description=User+cancelled&from=signup&next=%2Fjoin%2Ft'));
  assert.deepEqual(p, { kind: 'error', next: '/join/t', from: 'signup', reason: 'cancelled' });
  assert.equal(O.callbackErrorLocation(p.next, p.reason, p.from), '/notes/signup?oauth=cancelled&returnUrl=%2Fjoin%2Ft');
  assert.equal(O.callbackErrorLocation('/dashboard', 'exchange'), '/notes/login?oauth=exchange');
  assert.equal(O.callbackPlan(new URLSearchParams('error=server_error')).reason, 'failed');
  assert.match(O.oauthErrorMessage('disabled'), /isn’t available/);
  assert.equal(O.oauthErrorMessage(null), null);
});

test('a taken username at signup says so (trigger failure surfaces as "Database error saving new user")', () => {
  const { authErrorMessage } = load('src/lib/auth/errors.ts');
  assert.equal(authErrorMessage({ status: 500, code: 'unexpected_failure', message: 'Database error saving new user' }), 'That username is already taken. Try another.');
});

test('Activities returns to the studio after Google login or signup and retains its destination on cancellation', () => {
  for (const from of ['login', 'signup']) {
    const url = new URL(O.oauthRedirectTo('https://bibliarch.com', '/activities', false, from));
    assert.equal(url.pathname, '/notes/auth/callback');
    url.searchParams.set('code', 'test-code');
    const plan = O.callbackPlan(url.searchParams);
    assert.equal(plan.kind, 'exchange');
    assert.equal(O.callbackLocation(plan.next), '/notes/activities');
    url.searchParams.delete('code');
    url.searchParams.set('error', 'access_denied');
    const cancelled = O.callbackPlan(url.searchParams);
    assert.equal(O.callbackErrorLocation(cancelled.next, cancelled.reason, cancelled.from),
      '/notes/' + from + '?oauth=cancelled&returnUrl=%2Factivities');
  }
  const response = load('src/app/activities/route.ts').GET();
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('Location'), '/oc-studio/index.html');
  assert.match(response.headers.get('Cache-Control'), /no-store/);
});
