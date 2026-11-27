// Stale/offline edits: a card someone else saved since I last saw it is merged field by field,
// so my edit to one field can't undo their edit to another.
// Run: node --test tests/stale-merge.test.mjs
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import assert from 'node:assert/strict';
import test from 'node:test';

function load(path) {
  const code = ts.transpile(readFileSync(path, 'utf8'), {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022});
  const exports = {};
  new Function('exports', 'require', code)(exports, () => ({}));
  return exports;
}
const M = load('src/lib/node-merge.ts');

const n = (id, extra = {}) => ({id, x: 0, y: 0, width: 100, height: 50, text: id, ...extra});
const board = (nodes, connections = [], palette = null) => ({nodes, connections, palette});
const changed = (...nodeIds) => ({...M.emptyChangeSet(), nodes: new Set(nodeIds)});

test('fingerprint ignores key order (jsonb reorders keys) but not values', () => {
  assert.equal(M.fingerprint({a: 1, b: {c: 2, d: 3}}), M.fingerprint({b: {d: 3, c: 2}, a: 1}));
  assert.notEqual(M.fingerprint({a: 1}), M.fingerprint({a: 2}));
});

test('server unchanged since I loaded it: my whole card wins, exactly as before', () => {
  const origin = n('a', {text: 'old', color: 'red'});
  const server = {...origin};
  const local = n('a', {text: 'mine', color: 'red'});
  const out = M.mergeBoard(board([server]), board([local]), changed('a'), M.originsOf(board([origin])));
  assert.equal(out.nodes[0], local);
});

test('another device edited a different field while I was offline: both edits survive', () => {
  const origin = n('a', {text: 'old', color: 'red'});
  const server = n('a', {text: 'old', color: 'blue'}); // other device changed colour
  const local = n('a', {text: 'mine', color: 'red'}); // I changed text
  const out = M.mergeBoard(board([server]), board([local]), changed('a'), M.originsOf(board([origin])));
  assert.deepEqual(out.nodes[0], n('a', {text: 'mine', color: 'blue'}));
});

test('both changed the same field: mine wins that field only', () => {
  const origin = n('a', {text: 'old', x: 0});
  const server = n('a', {text: 'theirs', x: 40});
  const local = n('a', {text: 'mine', x: 0});
  const out = M.mergeBoard(board([server]), board([local]), changed('a'), M.originsOf(board([origin])));
  assert.equal(out.nodes[0].text, 'mine');
  assert.equal(out.nodes[0].x, 40);
});

test('nested settings merge per field; a field I removed is removed', () => {
  const origin = n('a', {settings: {font: 'serif', size: 12}, parentId: 'list'});
  const server = n('a', {settings: {font: 'serif', size: 18}, parentId: 'list'});
  const local = n('a', {settings: {font: 'mono', size: 12}, parentId: undefined});
  const out = M.mergeBoard(board([server]), board([local]), changed('a'), M.originsOf(board([origin])));
  assert.deepEqual(out.nodes[0].settings, {font: 'mono', size: 18});
  assert.equal('parentId' in out.nodes[0], false);
});

test('no origin known (new card, or old callers): whole card wins as before', () => {
  const server = n('a', {text: 'theirs', color: 'blue'});
  const local = n('a', {text: 'mine'});
  assert.equal(M.mergeBoard(board([server]), board([local]), changed('a')).nodes[0], local);
  assert.equal(M.mergeBoard(board([server]), board([local]), changed('a'), M.originsOf(board([]))).nodes[0], local);
});

test('cards I did not touch and new cards behave as before', () => {
  const origin = board([n('a'), n('b', {text: 'b0'})]);
  const server = board([n('a'), n('b', {text: 'b1'})]);
  const local = board([n('a', {text: 'a!'}), n('b', {text: 'b0'}), n('c')]);
  const out = M.mergeBoard(server, local, changed('a', 'c'), M.originsOf(origin));
  assert.deepEqual(out.nodes.map((x) => [x.id, x.text]), [['a', 'a!'], ['b', 'b1'], ['c', 'c']]);
});

test('arrows merge the same way', () => {
  const o = {id: 'k', from: 'a', to: 'b', type: 'relates-to', label: ''};
  const server = {...o, type: 'leads-to'};
  const local = {...o, label: 'because'};
  const out = M.mergeBoard(board([], [server]), board([], [local]), {...M.emptyChangeSet(), conns: new Set(['k'])}, M.originsOf(board([], [o])));
  assert.deepEqual(out.connections[0], {...o, type: 'leads-to', label: 'because'});
});

test('a collaborator delta becomes the origin of the cards it names', () => {
  const origins = M.originsOf(board([n('a', {text: 'old'}), n('b')]));
  M.noteDeltaOrigins(origins, {upserts: [n('a', {text: 'theirs'})], deletedNodes: ['b'], connUpserts: [], deletedConns: []});
  assert.equal(origins.nodes.get('a').text, 'theirs');
  assert.equal(origins.nodes.has('b'), false);
});
