#!/usr/bin/env node
// Usage: node make-demo.mjs storyboard.json [outDir]
// Runs a storyboard in a real browser, adds cursor + highlight + caption overlays,
// zooms into the target of each step, adds voice-over (macOS `say`), and writes
//   <outDir>/demo.mp4, steps.md, index.html, step-XX.png
import { chromium } from "playwright";
import ffmpegPath from "ffmpeg-static";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [sbPath, outArg] = process.argv.slice(2);
if (!sbPath) { console.error("usage: make-demo.mjs storyboard.json [outDir]"); process.exit(1); }
const sb = JSON.parse(fs.readFileSync(sbPath, "utf8"));
const out = path.resolve(outArg || "demo-output");
fs.mkdirSync(out, { recursive: true });
const W = sb.viewport?.width ?? 1280, H = sb.viewport?.height ?? 720, FPS = 30;
const hasSay = spawnSync("which", ["say"]).status === 0;
const voice = sb.voice || "Samantha";

const overlayJS = ({ caption, rect, n, total, details, detailsTitle, detailsPos }) => {
  document.getElementById("__demo")?.remove();
  const root = document.createElement("div");
  root.id = "__demo";
  root.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:-apple-system,Segoe UI,Roboto,sans-serif";
  if (rect) {
    const r = document.createElement("div");
    r.style.cssText = `position:fixed;left:${rect.x - 6}px;top:${rect.y - 6}px;width:${rect.w + 12}px;height:${rect.h + 12}px;border:3px solid #6d5efc;border-radius:10px;box-shadow:0 0 0 4px rgba(109,94,252,.25)`;
    root.appendChild(r);
    const c = document.createElement("div");
    c.style.cssText = `position:fixed;left:${rect.x + rect.w / 2}px;top:${rect.y + rect.h / 2}px;width:22px;height:22px;transform:translate(-3px,-2px)`;
    c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 2l7 19 3-8 8-3z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>';
    root.appendChild(c);
  }
  if (details && details.length) {
    const d = document.createElement("div");
    const pos = detailsPos === "bottom" ? "left:50%;bottom:110px;transform:translateX(-50%);width:78%" : "right:22px;top:88px;width:360px";
    d.style.cssText = `position:fixed;${pos};background:#fff;color:#111827;border:2px solid #6d5efc;border-radius:14px;padding:14px 18px;font-size:16px;line-height:1.4;box-shadow:0 10px 34px rgba(0,0,0,.28)`;
    const h = document.createElement("div");
    h.style.cssText = "font-weight:700;color:#6d5efc;margin-bottom:6px;font-size:15px;text-transform:uppercase;letter-spacing:.04em";
    h.textContent = detailsTitle || "Details";
    d.appendChild(h);
    for (const t of details) { const li = document.createElement("div"); li.style.cssText = "padding:3px 0 3px 14px;position:relative"; li.innerHTML = '<span style="position:absolute;left:0;color:#6d5efc">&#9679;</span>'; li.appendChild(document.createTextNode(t)); d.appendChild(li); }
    root.appendChild(d);
  }
  if (caption) {
    const b = document.createElement("div");
    b.style.cssText = "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:78%;background:rgba(17,17,24,.92);color:#fff;padding:14px 22px;border-radius:14px;font-size:22px;line-height:1.35;box-shadow:0 8px 30px rgba(0,0,0,.35)";
    b.innerHTML = `<span style="background:#6d5efc;border-radius:8px;padding:2px 10px;margin-right:12px;font-weight:700">${n}/${total}</span>`;
    b.appendChild(document.createTextNode(caption));
    root.appendChild(b);
  }
  document.documentElement.appendChild(root);
};

const ffmpeg = (args) => execFileSync(ffmpegPath, ["-y", "-loglevel", "error", ...args]);
const audioDuration = (f) => {
  const r = spawnSync(ffmpegPath, ["-i", f], { encoding: "utf8" });
  const m = /Duration: (\d+):(\d+):(\d+\.\d+)/.exec(r.stderr || "");
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0;
};

const launchOpts = { headless: sb.headless ?? true };
let browser, context;
if (sb.cdpUrl) {
  // Attach to an already-running, already-signed-in Chromium (see launch-browser.mjs).
  browser = await chromium.connectOverCDP(sb.cdpUrl);
  context = browser.contexts()[0] || (await browser.newContext());
} else if (sb.userDataDir) {
  context = await chromium.launchPersistentContext(path.resolve(sb.userDataDir), { ...launchOpts, viewport: { width: W, height: H } });
} else {
  browser = await chromium.launch(launchOpts);
  context = await browser.newContext({ viewport: { width: W, height: H }, storageState: sb.storageState ? path.resolve(sb.storageState) : undefined });
}
const page = sb.cdpUrl ? await context.newPage() : context.pages()[0] || (await context.newPage());
if (sb.cdpUrl) await page.setViewportSize({ width: W, height: H });

const clips = [];
const md = [`# ${sb.title || "Feature demo"}\n`];
const total = sb.steps.length;
for (let i = 0; i < total; i++) {
  const s = sb.steps[i], n = i + 1, id = String(n).padStart(2, "0");
  const png = path.join(out, `step-${id}.png`);
  let rect = null, loc = null;
  if (s.slide) {
    const sp = await context.newPage();
    await sp.setViewportSize({ width: W, height: H });
    const esc2 = (t = "") => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    await sp.setContent(`<body style="margin:0;width:${W}px;height:${H}px;display:flex;flex-direction:column;justify-content:center;padding:0 90px;box-sizing:border-box;background:linear-gradient(135deg,#1e1b4b,#4338ca);color:#fff;font-family:-apple-system,Segoe UI,Roboto,sans-serif"><div style="font-size:20px;letter-spacing:.12em;text-transform:uppercase;color:#a5b4fc;margin-bottom:14px">${esc2(s.slide.kicker || "")}</div><div style="font-size:52px;font-weight:800;line-height:1.1;margin-bottom:28px">${esc2(s.slide.title)}</div>${(s.slide.bullets || []).map((b) => `<div style="font-size:26px;line-height:1.35;margin:8px 0;padding-left:34px;position:relative"><span style="position:absolute;left:0;color:#a5b4fc">&#10003;</span>${esc2(b)}</div>`).join("")}</body>`);
    await sp.screenshot({ path: png });
    await sp.close();
  } else {
    if (s.goto) { await page.goto(s.goto, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(s.settle ?? 1200); }
      if (s.navClick) { await page.locator(s.navClick).first().click(); await page.waitForTimeout(s.settle ?? 2500); }
    if (s.target) {
      loc = page.locator(s.target).first();
      await loc.waitFor({ state: "visible", timeout: 15000 });
      await loc.scrollIntoViewIfNeeded();
      const b = await loc.boundingBox();
      if (b) { rect = { x: b.x, y: b.y, w: b.width, h: b.height }; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 }); }
    }
    if (s.clickFirst && loc) { await loc.click(); await page.waitForTimeout(s.settle ?? 2500); }
    if (s.scroll) { await page.mouse.wheel(0, s.scroll); await page.waitForTimeout(600); }
    if (sb.hide?.length) await page.addStyleTag({ content: sb.hide.map((x) => `${x}{display:none!important}`).join("") }).catch(() => {});
    if (s.highlight === false) rect = null;
    for (const sel of s.blur || []) await page.locator(sel).evaluateAll((els) => els.forEach((e) => (e.style.filter = "blur(7px)"))).catch(() => {});
    await page.evaluate(overlayJS, { caption: s.caption, rect, n, total, details: s.details, detailsTitle: s.detailsTitle, detailsPos: s.detailsPos });
    await page.screenshot({ path: png });
    await page.evaluate(() => document.getElementById("__demo")?.remove());

  }

  // narration
  const text = s.narration || s.caption || "";
  let dur = Math.max(2.5, text.split(/\s+/).length / 2.6);
  let aud = null;
  if (hasSay && text) {
    const aiff = path.join(out, `step-${id}.aiff`);
    execFileSync("say", ["-v", voice, "-o", aiff, text]);
    dur = Math.max(2.5, audioDuration(aiff) + 0.6);
    aud = aiff;
  }

  // clip: slow zoom toward the target
  const frames = Math.round(dur * FPS);
  let tcx = rect ? rect.x + rect.w / 2 : W / 2, tcy = rect ? rect.y + rect.h / 2 : H / 2;
  if (s.details?.length) { // keep the details card inside the zoomed view
    if (s.detailsPos === "bottom") tcy = (tcy + (H - 150)) / 2; else { tcx = (tcx + (W - 190)) / 2; tcy = (tcy + 260) / 2; }
  }
  const cx = Math.round(tcx * 2), cy = Math.round(tcy * 2);
  const zmax = rect ? (s.zoom ?? 1.2) : 1.0;
  const zp = `zoompan=z='min(1+(${zmax}-1)*on/${frames},${zmax})':x='max(0,min(iw-iw/zoom,${cx}-iw/zoom/2))':y='max(0,min(ih-ih/zoom,${cy}-ih/zoom/2))':d=${frames}:s=${W}x${H}:fps=${FPS}`;
  const clip = path.join(out, `clip-${id}.mp4`);
  const args = ["-loop", "1", "-t", String(dur), "-i", png];
  if (aud) args.push("-i", aud); else args.push("-f", "lavfi", "-t", String(dur), "-i", "anullsrc=r=44100:cl=mono");
  args.push("-vf", `scale=${W * 2}:${H * 2},${zp},format=yuv420p`, "-c:v", "libx264", "-r", String(FPS), "-c:a", "aac", "-ar", "44100", "-ac", "1", "-shortest", clip);
  ffmpeg(args);
  clips.push(clip);
  md.push(`## Step ${n}${s.caption ? `: ${s.caption}` : ""}\n\n![step ${n}](step-${id}.png)\n\n${s.narration ? `_${s.narration}_\n` : ""}`);

  // perform the action AFTER the screenshot so the clip shows "before"
  if (s.click && !s.clickFirst) { await page.locator(s.click === true ? s.target : s.click).first().click(); await page.waitForTimeout(s.settle ?? 1200); }
  if (s.type) { await page.locator(s.type.selector || s.target).first().fill(s.type.text); await page.waitForTimeout(500); }
  if (s.press) { await page.keyboard.press(s.press); await page.waitForTimeout(s.settle ?? 800); }
  if (s.wait) await page.waitForTimeout(s.wait);
}
if (sb.cdpUrl) await page.close(); else { await context.close(); if (browser) await browser.close(); }

const list = path.join(out, "clips.txt");
fs.writeFileSync(list, clips.map((c) => `file '${c}'`).join("\n"));
ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", path.join(out, "demo.mp4")]);
for (const c of clips) fs.unlinkSync(c);
fs.unlinkSync(list);
for (const f of fs.readdirSync(out)) if (f.endsWith(".aiff")) fs.unlinkSync(path.join(out, f));
fs.writeFileSync(path.join(out, "steps.md"), md.join("\n"));
const esc = (t = "") => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
fs.writeFileSync(path.join(out, "index.html"), `<!doctype html><meta charset=utf-8><title>${esc(sb.title)}</title><style>body{font-family:system-ui;max-width:900px;margin:32px auto;padding:0 16px}video,img{width:100%;border-radius:10px}h2{margin-top:32px}</style><h1>${esc(sb.title)}</h1><video src="demo.mp4" controls></video>${sb.steps.map((s, i) => `<h2>Step ${i + 1}: ${esc(s.caption)}</h2><img src="step-${String(i + 1).padStart(2, "0")}.png"><p>${esc(s.narration)}</p>`).join("")}`);
process.on("exit", () => {});
console.log(`Done: ${path.join(out, "demo.mp4")}${hasSay ? "" : " (no voice-over: macOS 'say' not found)"}`);
process.exit(0); // CDP connection would otherwise keep Node alive
