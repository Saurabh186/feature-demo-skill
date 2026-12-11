#!/usr/bin/env node
// Usage: node make-doc.mjs feature-doc.md [out.docx]
// Converts the feature guide (Markdown subset) into a Word (.docx) file with embedded screenshots.
// Supports: # ## ### headings, > quote, - bullets, 1. numbered lists, **bold**, *italic*, `code`, ![alt](img.png).
import fs from "node:fs";
import path from "node:path";
import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, ImageRun, AlignmentType, LevelFormat, BorderStyle,
} from "docx";

const [mdPath, outArg] = process.argv.slice(2);
if (!mdPath) { console.error("usage: make-doc.mjs feature-doc.md [out.docx]"); process.exit(1); }
const mdFile = path.resolve(mdPath);
const dir = path.dirname(mdFile);
const out = path.resolve(outArg || mdFile.replace(/\.md$/i, ".docx"));
const lines = fs.readFileSync(mdFile, "utf8").split(/\r?\n/);
const FONT = "Arial", MAXW = 600; // px, ~6.25in; page content width is 6.27in on A4 with 1in margins

const pngSize = (f) => { const b = fs.readFileSync(f); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };

function runs(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), font: FONT, ...base }));
    const t = m[0];
    if (t.startsWith("**")) out.push(new TextRun({ text: t.slice(2, -2), bold: true, font: FONT, ...base }));
    else if (t.startsWith("`")) out.push(new TextRun({ text: t.slice(1, -1), font: "Courier New", ...base }));
    else out.push(new TextRun({ text: t.slice(1, -1), italics: true, font: FONT, ...base }));
    last = m.index + t.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), font: FONT, ...base }));
  return out;
}

const children = [];
let numInstance = 0, inNum = false;
const numberingConfigs = [];
const imgRe = /!\[([^\]]*)\]\(([^)]+)\)/g;

for (const raw of lines) {
  const line = raw.trimEnd();
  if (!line.trim()) { inNum = false; continue; }
  let m;
  if ((m = /^(#{1,3})\s+(.*)$/.exec(line))) {
    inNum = false;
    const lvl = m[1].length;
    children.push(new Paragraph({ heading: [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3][lvl - 1], children: [new TextRun({ text: m[2], font: FONT })] }));
  } else if ((m = /^>\s?(.*)$/.exec(line))) {
    children.push(new Paragraph({ spacing: { after: 160 }, indent: { left: 360 }, border: { left: { style: BorderStyle.SINGLE, size: 18, color: "6D5EFC", space: 8 } }, children: runs(m[1], { italics: true, color: "444444" }) }));
  } else if ((m = /^\s*[-*]\s+(.*)$/.exec(line))) {
    inNum = false;
    children.push(new Paragraph({ numbering: { reference: "bullets", level: 0 }, spacing: { after: 60 }, children: runs(m[1]) }));
  } else if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) {
    if (!inNum) { numInstance++; inNum = true; }
    children.push(new Paragraph({ numbering: { reference: "numbers", level: 0, instance: numInstance }, spacing: { after: 60 }, children: runs(m[1]) }));
  } else if (imgRe.test(line)) {
    inNum = false;
    imgRe.lastIndex = 0;
    const imgs = [...line.matchAll(imgRe)];
    const per = Math.min(imgs.length, 2); // up to 2 per row looks fine; more would be tiny
    const w = Math.floor(MAXW / Math.max(1, per)) - 6;
    const kids = [];
    for (const im of imgs) {
      const f = path.resolve(dir, im[2]);
      if (!fs.existsSync(f)) { kids.push(new TextRun({ text: `[missing image ${im[2]}]`, font: FONT })); continue; }
      const { w: iw, h: ih } = pngSize(f);
      const tw = imgs.length === 1 ? MAXW : w;
      kids.push(new ImageRun({ type: "png", data: fs.readFileSync(f), transformation: { width: tw, height: Math.round((tw * ih) / iw) }, altText: { title: im[1] || "screenshot", description: im[1] || "screenshot", name: path.basename(f) } }));
      kids.push(new TextRun({ text: " " }));
    }
    children.push(new Paragraph({ spacing: { before: 80, after: 160 }, children: kids }));
  } else {
    inNum = false;
    children.push(new Paragraph({ spacing: { after: 120 }, children: runs(line) }));
  }
}

const doc = new Document({
  styles: {
    default: { document: { run: { font: FONT, size: 22 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 36, bold: true, color: "1E1B4B" }, paragraph: { spacing: { before: 360, after: 160 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 28, bold: true, color: "4338CA" }, paragraph: { spacing: { before: 300, after: 120 }, keepNext: true, outlineLevel: 1 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 24, bold: true, color: "111827" }, paragraph: { spacing: { before: 240, after: 100 }, keepNext: true, outlineLevel: 2 } },
    ],
  },
  numbering: {
    config: [
      { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] },
      { reference: "numbers", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 360 } } } }] },
    ],
  },
  sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } }, children }],
});
fs.writeFileSync(out, await Packer.toBuffer(doc));
console.log("Done: " + out);
