// The story export: every board, however deep, ends up in every format.
// Run: node --test tests/story-export.test.mjs
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';
import assert from 'node:assert/strict';
import test from 'node:test';

// Compile src/lib/<name>.ts (and the @/lib files it imports) to CommonJS in a temp folder.
// Inside node_modules so the compiled files can still find jszip.
mkdirSync('node_modules/.cache', { recursive: true });
const out = mkdtempSync(join(process.cwd(), 'node_modules/.cache/story-export-'));
function build(rel) {
  const target = join(out, rel.replace(/\.tsx?$/, '.cjs'));
  if (existsSync(target)) return;
  const src = readFileSync(join('src', rel), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
    .replace(/require\("@\/lib\/supabase\/client"\)/g, '({createClient(){throw new Error("no database in tests")}})')
    .replace(/require\("@\/([^"]+)"\)/g, (_, p) => {
      const file = existsSync(join('src', p + '.ts')) ? p + '.ts' : p + '.tsx';
      build(file);
      return `require(${JSON.stringify(join(out, file.replace(/\.tsx?$/, '.cjs')))})`;
    });
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, js);
}
build('lib/export.ts');
const require = createRequire(import.meta.url);
const { buildStoryDoc } = require(join(out, 'lib/story-doc.cjs'));
const { docToText, docToMarkdown, docToHtml, docToDocx } = require(join(out, 'lib/export.cjs'));

const board = (key, nodes) => [key, { id: key, story_id: 's', canvas_type: key, nodes, connections: [], palette: null, updated_at: '' }];
const card = (id, extra) => ({ id, x: 0, y: 0, width: 200, height: 100, text: id, ...extra });

// main → Plot folder (automatic key, no link) → Act 1 folder → Chapter folder (3 deep, all legacy keys)
//      → a list holding a character whose profile board has a table
//      → a linked folder (explicit linkedCanvasId)
const canvases = new Map([
  board('main', [
    card('plot', { type: 'folder', text: 'Plot', y: 0 }),
    card('cast', { type: 'list', text: 'Cast', y: 300, childIds: ['mira', 'note1'] }),
    card('mira', { type: 'character', text: 'Mira', parentId: 'cast', content: 'A cartographer.' }),
    card('note1', { type: 'text', text: 'Side note', content: 'Keep her quiet.', parentId: 'cast' }),
    card('lore', { type: 'folder', text: 'Lore', linkedCanvasId: 'lore-board', y: 600 }),
    card('ref', { type: 'character', text: 'Mira', refNodeId: 'mira', y: 900 }),
  ]),
  board('folder-canvas-plot', [card('act1', { type: 'folder', text: 'Act 1' })]),
  board('folder-canvas-act1', [card('ch1', { type: 'folder', text: 'Chapter 1' })]),
  board('folder-canvas-ch1', [card('scene', { type: 'text', text: 'Opening scene', content: 'Rain on the archive roof.\nMira arrives late.' })]),
  board('character-canvas-mira', [card('stats', { type: 'table', text: 'Stats', tableData: [{ Trait: 'Age', Value: '24' }, { Trait: 'Home', Value: 'Vell & <Sora>' }] })]),
  board('lore-board', [card('magic', { type: 'text', text: 'Magic', content: '<p>Costs <b>memory</b>.</p><p>Second line</p>' })]),
  // A board whose folder was deleted: must NOT come back in the export.
  board('folder-canvas-gone', [card('secret', { type: 'text', text: 'Deleted draft' })]),
]);

const doc = buildStoryDoc('The Archive', canvases);
const words = ['Plot', 'Act 1', 'Chapter 1', 'Opening scene', 'Rain on the archive roof.', 'Mira', 'A cartographer.', 'Stats', 'Vell & <Sora>', 'Lore', 'Costs memory.', 'Second line', 'Keep her quiet.'];

test('every nested folder is in the outline, deepest first-class', () => {
  const headings = doc.blocks.filter((b) => b.kind === 'heading').map((b) => `${b.level}:${b.text}`);
  assert.deepEqual(headings, ['1:Plot', '2:Act 1', '3:Chapter 1', '2:Mira', '1:Lore']);
});

test('deleted boards stay out', () => {
  assert.ok(!JSON.stringify(doc).includes('Deleted draft'));
});

test('plain text has every word', () => {
  const t = docToText(doc);
  for (const w of words) assert.ok(t.includes(w), `txt missing ${w}`);
});

test('markdown has every word and real headings', () => {
  const m = docToMarkdown(doc);
  assert.match(m, /^# The Archive/m);
  assert.match(m, /^#### Chapter 1/m);
  assert.match(m, /\| Trait \| Value \|/);
  for (const w of ['Opening scene', 'A cartographer.', 'Costs memory.']) assert.ok(m.includes(w), `md missing ${w}`);
});

test('html escapes and keeps every word', () => {
  const h = docToHtml(doc);
  assert.ok(h.includes('Vell &amp; &lt;Sora&gt;'));
  assert.ok(!h.includes('<Sora>'));
  for (const w of ['Opening scene', 'Chapter 1', 'Costs memory.']) assert.ok(h.includes(w));
});

test('docx is a valid Word package with headings, bullets and a table', async () => {
  const JSZip = require('jszip');
  const blob = await docToDocx(doc);
  const zip = await JSZip.loadAsync(Buffer.from(await blob.arrayBuffer()));
  for (const f of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels', 'docProps/core.xml']) {
    assert.ok(zip.file(f), `missing ${f}`);
  }
  const xml = await zip.file('word/document.xml').async('string');
  assert.ok(xml.includes('w:val="Heading3"'), 'Chapter 1 as Heading 3');
  assert.ok(xml.includes('<w:tbl>'), 'table');
  assert.ok(xml.includes('w:numId w:val="1"'), 'bullets');
  assert.ok(xml.includes('Vell &amp; &lt;Sora&gt;'));
  const { XMLParser } = await import('fast-xml-parser').catch(() => ({}));
  if (XMLParser) new XMLParser().parse(xml); // throws on malformed XML
  if (process.env.KEEP_DOCX) writeFileSync(process.env.KEEP_DOCX, Buffer.from(await blob.arrayBuffer()));
});

test('reading order is top to bottom, then left to right', () => {
  const c = new Map([board('main', [card('b', { text: 'Second', y: 0, x: 400 }), card('c', { text: 'Third', y: 300, x: 0 }), card('a', { text: 'First', y: 10, x: 0 })])]);
  const t = docToText(buildStoryDoc('T', c));
  assert.ok(t.indexOf('First') < t.indexOf('Second') && t.indexOf('Second') < t.indexOf('Third'));
});

test.after(() => rmSync(out, { recursive: true, force: true }));
