// A failed access lookup must never read as "no access": that silently turned an owner's board
// view-only (no dragging, no pictures, no saving). Feedback 2026-12-01.
// Run: node --test tests/story-access.test.mjs
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import assert from 'node:assert/strict';
import test from 'node:test';

function load(client) {
  const code = ts.transpile(readFileSync('src/lib/collaboration.ts', 'utf8'), {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022});
  const exports = {};
  new Function('exports', 'require', code)(exports, (m) => (m === '@/lib/supabase/client' ? {createClient: () => client} : {}));
  return exports;
}
function client({user = {id: 'me'}, authError = null, story = {data: {id: 's', user_id: 'me'}, error: null}, collab = {data: null, error: null}} = {}) {
  const query = (result) => { const q = {select: () => q, eq: () => q, maybeSingle: async () => result, single: async () => result}; return q; };
  return {auth: {getUser: async () => ({data: {user}, error: authError})}, from: (t) => query(t === 'stories' ? story : collab)};
}

test('owner, editor, viewer and stranger are answered as before', async () => {
  assert.deepEqual(await load(client()).getStoryAccess('s'), {isOwner: true, role: 'owner'});
  const other = {data: {id: 's', user_id: 'someone'}, error: null};
  assert.deepEqual(await load(client({story: other, collab: {data: {role: 'editor', accepted_at: 'x'}, error: null}})).getStoryAccess('s'), {isOwner: false, role: 'editor'});
  assert.deepEqual(await load(client({story: other, collab: {data: {role: 'viewer', accepted_at: 'x'}, error: null}})).getStoryAccess('s'), {isOwner: false, role: 'viewer'});
  assert.deepEqual(await load(client({story: {data: null, error: null}})).getStoryAccess('s'), {isOwner: false, role: null});
  assert.deepEqual(await load(client({user: null, authError: {name: 'AuthSessionMissingError', message: 'Auth session missing!', status: 400}})).getStoryAccess('s'), {isOwner: false, role: null});
});

test('a failed lookup throws instead of answering "no access"', async () => {
  await assert.rejects(load(client({story: {data: null, error: {code: '57014', message: 'canceling statement due to statement timeout'}}})).getStoryAccess('s'));
  const other = {data: {id: 's', user_id: 'someone'}, error: null};
  await assert.rejects(load(client({story: other, collab: {data: null, error: {message: 'Failed to fetch'}}})).getStoryAccess('s'));
  await assert.rejects(load(client({user: null, authError: {name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0}})).getStoryAccess('s'));
  await assert.rejects(load(client({user: null, authError: {name: 'AuthApiError', message: 'upstream', status: 503}})).getStoryAccess('s'));
});

test('StoryBoard retries the lookup and keeps a known role when a re-check fails', () => {
  const src = readFileSync('src/components/StoryBoard.tsx', 'utf8');
  assert.match(src, /const role = checkAccess\(true\)/);
  assert.match(src, /\(\) => void checkAccess\(false\)/);
  assert.doesNotMatch(src, /getStoryAccess\(storyId\)\.then\(applyAccess\)/);
});
