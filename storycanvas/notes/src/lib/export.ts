// Exports the WHOLE story (every board, every folder inside folders) in the format the writer
// picks: Word (.docx), PDF (through the browser's print window), Markdown or plain text.
// What goes in is decided once, in lib/story-doc.ts; this file only writes it out.
import { createClient } from "@/lib/supabase/client";
import type { CanvasRow, StoryNode } from "@/lib/types";
import { findMaps, migrateLegacy, readRegistry } from "@/lib/relationship-registry";
import { buildStoryDoc, type Block, type StoryDoc } from "@/lib/story-doc";

export type ExportFormat = "docx" | "pdf" | "md" | "txt";

async function loadAllCanvases(storyId: string): Promise<Map<string, CanvasRow>> {
  const supabase = createClient();
  const { data, error } = await supabase.from("canvas_data").select("*").eq("story_id", storyId);
  if (error) throw error;
  const map = new Map<string, CanvasRow>();
  for (const row of data ?? []) {
    map.set(row.canvas_type, {
      id: row.id,
      story_id: row.story_id,
      canvas_type: row.canvas_type,
      nodes: (row.nodes as unknown as StoryNode[]) ?? [],
      connections: (row.connections as unknown as CanvasRow["connections"]) ?? [],
      palette: row.palette,
      updated_at: row.updated_at,
    });
  }
  return map;
}

/**
 * The story as saved, with any boards open in this tab laid over it (they may hold edits that
 * haven't reached the database yet).
 */
export async function loadStoryDoc(storyId: string, title: string, live?: Record<string, { nodes: StoryNode[] } | undefined>): Promise<StoryDoc> {
  const canvases = await loadAllCanvases(storyId);
  for (const [key, board] of Object.entries(live ?? {})) {
    if (!board) continue;
    const saved = canvases.get(key);
    canvases.set(key, { ...(saved ?? { id: "", story_id: storyId, canvas_type: key, connections: [], palette: null, updated_at: "" }), nodes: board.nodes } as CanvasRow);
  }
  const all = Object.fromEntries(canvases);
  const { registry } = migrateLegacy(readRegistry(all), findMaps(all).map((m) => m.node));
  return buildStoryDoc(title, canvases, registry);
}

/* ---------- Plain text ---------- */

export function docToText(doc: StoryDoc): string {
  const out: string[] = [doc.title, "=".repeat(Math.max(3, doc.title.length)), ""];
  const pad = (b: Block) => "  ".repeat(b.depth);
  const indent = (text: string, p: string) => text.split("\n").map((l) => p + l).join("\n");
  for (const b of doc.blocks) {
    const p = pad(b);
    switch (b.kind) {
      case "heading":
        if (out[out.length - 1] !== "") out.push("");
        out.push(p + b.text, p + (b.level === 1 ? "=" : "-").repeat(Math.max(3, b.text.length)));
        break;
      case "label":
        out.push(`${p}${b.text}:`);
        break;
      case "para":
        out.push(b.label ? `${p}${b.label}:\n${indent(b.text, p + "  ")}` : indent(b.text, p));
        break;
      case "bullets":
        for (const i of b.items) out.push(indent(`- ${i.label ? `${i.label}: ` : ""}${i.text}`, p).replace(/\n/g, "\n  "));
        break;
      case "table": {
        const widths = b.columns.map((c, i) => Math.min(40, Math.max(c.length, ...b.rows.map((r) => (r[i] ?? "").replace(/\n/g, " ").length))));
        const line = (cells: string[]) => p + cells.map((c, i) => c.replace(/\n/g, " ").padEnd(widths[i]!)).join(" | ").trimEnd();
        out.push(line(b.columns), p + widths.map((w) => "-".repeat(w)).join("-+-"), ...b.rows.map(line));
        break;
      }
      case "note":
        out.push(indent(`(${b.text})`, p));
        break;
    }
    if (b.kind !== "heading") out.push("");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

/* ---------- Markdown ---------- */

const md = (s: string) => s.replace(/([\\`*_[\]#|<>])/g, "\\$1");
const mdLines = (s: string) => md(s).replace(/\n/g, "  \n");

export function docToMarkdown(doc: StoryDoc): string {
  const out: string[] = [`# ${md(doc.title)}`, ""];
  for (const b of doc.blocks) {
    switch (b.kind) {
      case "heading":
        out.push(`${"#".repeat(Math.min(6, b.level + 1))} ${md(b.text)}`);
        break;
      case "label":
        out.push(`**${md(b.text)}**`);
        break;
      case "para":
        out.push(b.label ? `**${md(b.label)}**  \n${mdLines(b.text)}` : mdLines(b.text));
        break;
      case "bullets":
        out.push(b.items.map((i) => `- ${i.label ? `**${md(i.label)}:** ` : ""}${md(i.text).replace(/\n/g, "  \n  ")}`).join("\n"));
        break;
      case "table": {
        const cell = (s: string) => md(s).replace(/\n/g, "<br>") || " ";
        out.push(`| ${b.columns.map(cell).join(" | ")} |`, `| ${b.columns.map(() => "---").join(" | ")} |`, ...b.rows.map((r) => `| ${b.columns.map((_, i) => cell(r[i] ?? "")).join(" | ")} |`));
        break;
      }
      case "note":
        out.push(`*${mdLines(b.text)}*`);
        break;
    }
    out.push("");
  }
  return out.join("\n").trim() + "\n";
}

/* ---------- HTML (for PDF) ---------- */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const escLines = (s: string) => esc(s).replace(/\n/g, "<br>");

export function docToHtml(doc: StoryDoc): string {
  const body: string[] = [`<h1 class="title">${esc(doc.title)}</h1>`];
  for (const b of doc.blocks) {
    switch (b.kind) {
      case "heading": {
        const h = Math.min(6, b.level + 1);
        body.push(`<h${h}>${esc(b.text)}</h${h}>`);
        break;
      }
      case "label":
        body.push(`<p class="label">${esc(b.text)}</p>`);
        break;
      case "para":
        body.push(b.label ? `<p><strong>${esc(b.label)}</strong><br>${escLines(b.text)}</p>` : `<p>${escLines(b.text)}</p>`);
        break;
      case "bullets":
        body.push(`<ul>${b.items.map((i) => `<li>${i.label ? `<strong>${esc(i.label)}:</strong> ` : ""}${escLines(i.text)}</li>`).join("")}</ul>`);
        break;
      case "table":
        body.push(
          `<table><thead><tr>${b.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${b.rows
            .map((r) => `<tr>${b.columns.map((_, i) => `<td>${escLines(r[i] ?? "")}</td>`).join("")}</tr>`)
            .join("")}</tbody></table>`,
        );
        break;
      case "note":
        body.push(`<p class="note">${escLines(b.text)}</p>`);
        break;
    }
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(doc.title)}</title><style>
@page { margin: 2.2cm 2cm; }
body { margin: 0; color: #1f1b16; font: 11.5pt/1.55 Georgia, "Times New Roman", serif; }
h1.title { margin: 0 0 1.2em; padding-bottom: .3em; border-bottom: 2px solid #1f1b16; font-size: 26pt; line-height: 1.15; }
h2, h3, h4, h5, h6 { margin: 1.4em 0 .4em; line-height: 1.25; break-after: avoid; page-break-after: avoid; }
h2 { font-size: 18pt; border-bottom: 1px solid #d6cfc2; padding-bottom: .15em; }
h3 { font-size: 14.5pt; } h4 { font-size: 12.5pt; } h5 { font-size: 11.5pt; } h6 { font-size: 11pt; color: #5c544a; }
p { margin: 0 0 .7em; orphans: 3; widows: 3; }
p.label { margin: 1em 0 .3em; font-weight: bold; letter-spacing: .02em; }
p.note { color: #6f675c; font-style: italic; font-size: 10.5pt; }
ul { margin: 0 0 .8em; padding-left: 1.4em; } li { margin: 0 0 .25em; }
table { width: 100%; margin: 0 0 1em; border-collapse: collapse; font-size: 10.5pt; break-inside: auto; }
th, td { padding: 4px 8px; border: 1px solid #c9c1b3; text-align: left; vertical-align: top; }
th { background: #efe9de; } tr { break-inside: avoid; }
</style></head><body>${body.join("\n")}</body></html>`;
}

/** Opens the browser's print window on the formatted story, where "Save as PDF" is one click. */
export function printAsPdf(doc: StoryDoc): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    frame.onload = () => {
      const win = frame.contentWindow;
      if (!win) return reject(new Error("no print window"));
      // Chrome names the PDF after the page title, i.e. the story's name.
      const done = () => setTimeout(() => frame.remove(), 1000);
      win.addEventListener("afterprint", done, { once: true });
      setTimeout(done, 60_000);
      win.focus();
      win.print();
      resolve();
    };
    frame.srcdoc = docToHtml(doc);
    document.body.appendChild(frame);
  });
}

/* ---------- Word (.docx) ---------- */

// Text Word can't hold (control characters) would make the whole file unreadable.
const x = (s: string) => esc(s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, ""));
function runs(text: string, props = ""): string {
  const rPr = props ? `<w:rPr>${props}</w:rPr>` : "";
  return text
    .split("\n")
    .map((line, i) => `${i ? `<w:r>${rPr}<w:br/></w:r>` : ""}${line.split("\t").map((part, j) => `${j ? `<w:r>${rPr}<w:tab/></w:r>` : ""}<w:r>${rPr}<w:t xml:space="preserve">${x(part)}</w:t></w:r>`).join("")}`)
    .join("");
}
const para = (style: string, content: string, extra = "") => `<w:p><w:pPr><w:pStyle w:val="${style}"/>${extra}</w:pPr>${content}</w:p>`;

function docxBody(doc: StoryDoc): string {
  const out: string[] = [para("Title", runs(doc.title))];
  for (const b of doc.blocks) {
    switch (b.kind) {
      case "heading":
        out.push(para(`Heading${Math.min(6, b.level)}`, runs(b.text)));
        break;
      case "label":
        out.push(para("Label", runs(b.text)));
        break;
      case "para":
        out.push(b.label ? para("Normal", runs(b.label, "<w:b/>") + `<w:r><w:br/></w:r>` + runs(b.text)) : para("Normal", runs(b.text)));
        break;
      case "bullets":
        for (const i of b.items) {
          out.push(para("ListBullet", (i.label ? runs(`${i.label}: `, "<w:b/>") : "") + runs(i.text), `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>`));
        }
        break;
      case "table": {
        const cell = (text: string, head: boolean) =>
          `<w:tc><w:tcPr>${head ? `<w:shd w:val="clear" w:color="auto" w:fill="EFE9DE"/>` : ""}</w:tcPr>${para("TableText", runs(text, head ? "<w:b/>" : ""))}</w:tc>`;
        const row = (cells: string[], head: boolean) => `<w:tr>${head ? `<w:trPr><w:tblHeader/></w:trPr>` : ""}${cells.map((c) => cell(c, head)).join("")}</w:tr>`;
        const border = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="C9C1B3"/>`;
        out.push(
          `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(border).join("")}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${b.columns.map(() => "<w:gridCol/>").join("")}</w:tblGrid>${row(b.columns, true)}${b.rows.map((r) => row(b.columns.map((_, i) => r[i] ?? ""), false)).join("")}</w:tbl>`,
          para("Normal", ""),
        );
        break;
      }
      case "note":
        out.push(para("Note", runs(b.text)));
        break;
    }
  }
  return out.join("");
}

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const heading = (n: number, size: number) =>
  `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${n === 1 ? 360 : 240}" w:after="80"/><w:outlineLvl w:val="${n - 1}"/>${n === 1 ? `<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="2" w:color="D6CFC2"/></w:pBdr>` : ""}</w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${n === 6 ? `<w:color w:val="5C544A"/>` : ""}</w:rPr></w:style>`;
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:eastAsia="Georgia" w:cs="Georgia"/><w:sz w:val="23"/><w:szCs w:val="23"/><w:color w:val="1F1B16"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="360"/><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="1F1B16"/></w:pBdr></w:pPr><w:rPr><w:sz w:val="52"/><w:szCs w:val="52"/></w:rPr></w:style>
${heading(1, 36)}${heading(2, 29)}${heading(3, 25)}${heading(4, 23)}${heading(5, 23)}${heading(6, 22)}
<w:style w:type="paragraph" w:styleId="Label"><w:name w:val="Card group"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="60"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Note"><w:name w:val="Note"/><w:basedOn w:val="Normal"/><w:qFormat/><w:rPr><w:i/><w:color w:val="6F675C"/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/><w:ind w:left="720" w:hanging="360"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="40" w:after="40" w:line="260" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr></w:style>
</w:styles>`;
const NUMBERING = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

export async function docToDocx(doc: StoryDoc): Promise<Blob> {
  const mod = await import("jszip");
  const JSZip = mod.default ?? (mod as unknown as typeof mod.default); // bundlers give .default, plain Node doesn't
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
  );
  zip.file(
    "docProps/core.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(doc.title)}</dc:title><dc:creator>Bibliarch Notes</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().replace(/\.\d+Z$/, "Z")}</dcterms:created></cp:coreProperties>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>`,
  );
  zip.file("word/styles.xml", STYLES);
  zip.file("word/numbering.xml", NUMBERING);
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${docxBody(doc)}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1300" w:right="1200" w:bottom="1300" w:left="1200" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", compression: "DEFLATE" });
}

/* ---------- Saving ---------- */

export function downloadFile(filename: string, content: Blob | string, type = "text/plain;charset=utf-8") {
  const blob = typeof content === "string" ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Writes the story out and starts the download (or opens the print window for PDF). Returns what to tell the writer. */
export async function exportStory(doc: StoryDoc, format: ExportFormat, baseName: string): Promise<string> {
  const name = baseName || "Story";
  switch (format) {
    case "docx":
      downloadFile(`${name}.docx`, await docToDocx(doc));
      return `Saved “${name}.docx” to your downloads.`;
    case "md":
      downloadFile(`${name}.md`, docToMarkdown(doc), "text/markdown;charset=utf-8");
      return `Saved “${name}.md” to your downloads.`;
    case "txt":
      downloadFile(`${name}.txt`, docToText(doc));
      return `Saved “${name}.txt” to your downloads.`;
    case "pdf":
      await printAsPdf(doc);
      return "In the print window, choose “Save as PDF”.";
  }
}
