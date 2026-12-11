#!/usr/bin/env node
// Usage: node make-demo.mjs storyboard.json [outDir]
//
// Records the LIVE browser while a storyboard is performed like a person would:
// a visible cursor glides to each element, hovers it (real :hover styles), the element is
// highlighted, then the step really clicks / types / selects, and the result is shown.
// Narration (macOS `say`) is placed on the same timeline, so words and actions stay in sync.
//
// Output: <outDir>/demo.mp4, steps.md, index.html, step-XX.png (hover state),
//         step-XX-result.png (after the action, when there was one)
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
const framesDir = path.join(out, ".frames");
fs.rmSync(framesDir, { recursive: true, force: true });
fs.mkdirSync(framesDir, { recursive: true });
const W = sb.viewport?.width ?? 1280, H = sb.viewport?.height ?? 720, FPS = 30;
const hasSay = spawnSync("which", ["say"]).status === 0;
const voice = sb.voice || "Samantha";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ffmpeg = (args) => execFileSync(ffmpegPath, ["-y", "-loglevel", "error", ...args]);

// ---------- overlay injected into the page (cursor, ring, caption, details, slide) ----------
function installOverlay() {
  if (window.__demo) return;
  const mount = () => {
    const root = document.createElement("div");
    root.id = "__demo_root";
    root.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:-apple-system,Segoe UI,Roboto,sans-serif";
    const ring = document.createElement("div");
    ring.style.cssText = "position:fixed;opacity:0;border:3px solid #6d5efc;border-radius:10px;box-shadow:0 0 0 4px rgba(109,94,252,.25),0 0 18px rgba(109,94,252,.45);transition:opacity .25s;box-sizing:border-box";
    const cur = document.createElement("div");
    cur.style.cssText = "position:fixed;left:0;top:0;display:none;width:26px;height:26px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))";
    cur.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 2l7 19 3-8 8-3z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>';
    const cap = document.createElement("div");
    cap.style.cssText = "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:78%;background:rgba(17,17,24,.93);color:#fff;padding:14px 22px;border-radius:14px;font-size:22px;line-height:1.35;box-shadow:0 8px 30px rgba(0,0,0,.35);display:none";
    const det = document.createElement("div");
    det.style.cssText = "position:fixed;display:none;background:#fff;color:#111827;border:2px solid #6d5efc;border-radius:14px;padding:14px 18px;font-size:16px;line-height:1.4;box-shadow:0 10px 34px rgba(0,0,0,.28)";
    const slide = document.createElement("div");
    slide.style.cssText = "position:fixed;inset:0;display:none;flex-direction:column;justify-content:center;padding:0 90px;box-sizing:border-box;background:linear-gradient(135deg,#1e1b4b,#4338ca);color:#fff";
    root.append(ring, cap, det, slide, cur);
    document.documentElement.appendChild(root);
    const ripple = (x, y) => {
      const r = document.createElement("div");
      r.style.cssText = `position:fixed;left:${x - 18}px;top:${y - 18}px;width:36px;height:36px;border-radius:50%;border:3px solid #6d5efc;opacity:.9;transition:all .45s ease-out`;
      root.appendChild(r);
      requestAnimationFrame(() => { r.style.transform = "scale(2)"; r.style.opacity = "0"; });
      setTimeout(() => r.remove(), 600);
    };
    addEventListener("mousemove", (e) => { cur.style.display = "block"; cur.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`; }, true);
    addEventListener("mousedown", (e) => ripple(e.clientX, e.clientY), true);
    const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
    window.__demo = {
      ring(r) {
        if (!r) { ring.style.opacity = "0"; return; }
        Object.assign(ring.style, { left: r.x - 6 + "px", top: r.y - 6 + "px", width: r.w + 12 + "px", height: r.h + 12 + "px", opacity: "1" });
      },
      caption(text, n, total) {
        if (!text) { cap.style.display = "none"; return; }
        cap.innerHTML = `<span style="background:#6d5efc;border-radius:8px;padding:2px 10px;margin-right:12px;font-weight:700">${n}/${total}</span>${esc(text)}`;
        cap.style.display = "block";
      },
      details(title, list, pos) {
        if (!list || !list.length) { det.style.display = "none"; return; }
        det.style.cssText += pos === "bottom" ? ";left:50%;bottom:110px;right:auto;top:auto;transform:translateX(-50%);width:78%" : ";right:22px;top:88px;left:auto;bottom:auto;transform:none;width:360px";
        det.innerHTML = `<div style="font-weight:700;color:#6d5efc;margin-bottom:6px;font-size:15px;text-transform:uppercase;letter-spacing:.04em">${esc(title || "Details")}</div>` + list.map((t) => `<div style="padding:3px 0 3px 14px;position:relative"><span style="position:absolute;left:0;color:#6d5efc">&#9679;</span>${esc(t)}</div>`).join("");
        det.style.display = "block";
      },
      slide(s) {
        if (!s) { slide.style.display = "none"; cur.style.visibility = "visible"; return; }
        slide.innerHTML = `<div style="font-size:20px;letter-spacing:.12em;text-transform:uppercase;color:#a5b4fc;margin-bottom:14px">${esc(s.kicker)}</div><div style="font-size:52px;font-weight:800;line-height:1.1;margin-bottom:28px">${esc(s.title)}</div>` + (s.bullets || []).map((b) => `<div style="font-size:26px;line-height:1.35;margin:8px 0;padding-left:34px;position:relative"><span style="position:absolute;left:0;color:#a5b4fc">&#10003;</span>${esc(b)}</div>`).join("");
        slide.style.display = "flex"; cur.style.visibility = "hidden";
      },
    };
  };
  if (document.documentElement) mount(); else addEventListener("DOMContentLoaded", mount, { once: true });
}
const installSrc = `(${installOverlay.toString()})()`;

// ---------- browser ----------
const launchOpts = { headless: sb.headless ?? true };
let browser, context;
if (sb.cdpUrl) {
  browser = await chromium.connectOverCDP(sb.cdpUrl);
  context = browser.contexts()[0] || (await browser.newContext());
} else if (sb.userDataDir) {
  context = await chromium.launchPersistentContext(path.resolve(sb.userDataDir), { ...launchOpts, viewport: { width: W, height: H } });
} else {
  browser = await chromium.launch(launchOpts);
  context = await browser.newContext({ viewport: { width: W, height: H }, storageState: sb.storageState ? path.resolve(sb.storageState) : undefined });
}
await context.addInitScript(installSrc);
const page = sb.cdpUrl || sb.userDataDir ? await context.newPage() : context.pages()[0] || (await context.newPage());
await page.setViewportSize({ width: W, height: H });
const pos = { x: W * 0.6, y: H * 0.45 };
const ensure = async () => {
  await page.evaluate(installSrc).catch(() => {});
  if (sb.hide?.length) await page.addStyleTag({ content: sb.hide.map((x) => `${x}{display:none!important}`).join("") }).catch(() => {});
  await page.mouse.move(pos.x, pos.y);
};

// ---------- live recording (CDP screencast) ----------
const cdp = await context.newCDPSession(page);
const frames = []; // {ts, file}
let nFrame = 0;
cdp.on("Page.screencastFrame", (f) => {
  const file = path.join(framesDir, `f${String(nFrame++).padStart(6, "0")}.jpg`);
  fs.writeFileSync(file, Buffer.from(f.data, "base64"));
  frames.push({ ts: f.metadata.timestamp, file });
  cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
});
const first = sb.steps[0];
if (first?.goto) { await page.goto(first.goto, { waitUntil: "domcontentloaded" }); await sleep(first.settle ?? 1200); first._preloaded = true; }
else await page.goto("about:blank");
await page.mouse.move(pos.x, pos.y);
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 88, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
await ensure();
await sleep(500);
const nowS = () => Date.now() / 1000;

// ---------- human-like movement ----------
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
async function glideTo(x, y, ms) {
  const x0 = pos.x, y0 = pos.y, dx = x - x0, dy = y - y0, dist = Math.hypot(dx, dy);
  if (dist < 2) return;
  const dur = ms ?? Math.min(1300, 450 + dist * 0.9);
  const bend = Math.min(60, dist * 0.08) * (dx >= 0 ? 1 : -1); // slight arc so it is not a straight robot line
  const steps = Math.max(8, Math.round(dur / 16));
  for (let i = 1; i <= steps; i++) {
    const t = ease(i / steps), arc = Math.sin(Math.PI * t) * bend;
    const nx = x0 + dx * t - (dy / dist) * arc, ny = y0 + dy * t + (dx / dist) * arc;
    await page.mouse.move(nx, ny);
    pos.x = nx; pos.y = ny;
    await sleep(14);
  }
  await page.mouse.move(x, y); pos.x = x; pos.y = y;
}
async function aim(loc, ms) {
  await loc.waitFor({ state: "visible", timeout: 15000 });
  await loc.scrollIntoViewIfNeeded();
  await sleep(250);
  const b = await loc.boundingBox();
  if (!b) throw new Error("element has no box");
  await glideTo(b.x + b.width / 2, b.y + b.height / 2, ms);
  return { x: b.x, y: b.y, w: b.width, h: b.height };
}

// ---------- narration ----------
const audio = []; // {file, at} (epoch seconds)
const marks = []; // step timing: {start,end,rect,zoom} (epoch seconds)
function speak(text, id) {
  const words = text.split(/\s+/).filter(Boolean).length;
  let dur = Math.max(1.2, words / 2.6);
  let file = null;
  if (hasSay && text) {
    file = path.join(framesDir, `say-${id}.aiff`);
    execFileSync("say", ["-v", voice, "-o", file, text]);
    const r = spawnSync(ffmpegPath, ["-i", file], { encoding: "utf8" });
    const m = /Duration: (\d+):(\d+):(\d+\.\d+)/.exec(r.stderr || "");
    if (m) dur = +m[1] * 3600 + +m[2] * 60 + +m[3];
  }
  return { file, dur };
}
const say = async (text, id) => {
  if (!text) return;
  const sp = speak(text, id);
  if (sp.file) audio.push({ file: sp.file, at: nowS() + 0.1 });
  await sleep(sp.dur * 1000 + 450);
};

// ---------- run storyboard ----------
const total = sb.steps.length;
const md = [`# ${sb.title || "Feature demo"}\n`];
for (let i = 0; i < total; i++) {
  const s = sb.steps[i], n = i + 1, id = String(n).padStart(2, "0");
  const mark = { start: nowS(), rect: null, zoom: Math.min(s.zoom ?? 1, 1.2), details: !!s.details?.length && s.detailsPos !== "bottom" };
  const hasLiveAction = !!(s.click || s.type || s.select || s.press || s.scroll);

  if (s.slide) {
    await page.evaluate((x) => window.__demo.slide(x), s.slide);
    await sleep(300);
    await page.screenshot({ path: path.join(out, `step-${id}.png`) });
    await say(s.narration || s.caption, id);
    await page.evaluate(() => window.__demo.slide(null));
    mark.end = nowS(); mark.zoom = 1; marks.push(mark);
    md.push(`## Step ${n}${s.slide.title ? `: ${s.slide.title}` : ""}\n\n![step ${n}](step-${id}.png)\n\n${s.narration ? `_${s.narration}_\n` : ""}`);
    continue;
  }

  await page.evaluate(() => { window.__demo.caption(null); window.__demo.details(null); window.__demo.ring(null); });
  if (s.goto && !s._preloaded) { await page.goto(s.goto, { waitUntil: "domcontentloaded" }); await sleep(s.settle ?? 1200); await ensure(); }
  if (s.navClick) { await aim(page.locator(s.navClick).first()); await page.mouse.click(pos.x, pos.y); await sleep(s.settle ?? 2500); await ensure(); }
  for (const sel of s.blur || []) await page.locator(sel).evaluateAll((els) => els.forEach((e) => (e.style.filter = "blur(7px)"))).catch(() => {});

  // 1. cursor glides to the element and hovers it; it is highlighted
  let loc = null, rect = null;
  if (s.target) {
    loc = page.locator(s.target).first();
    rect = await aim(loc);
    mark.rect = rect;
  }
  const show = (caption, withDetails) =>
    page.evaluate(([r, cap, nn, tt, d, dt, dp]) => { window.__demo.ring(r); window.__demo.caption(cap, nn, tt); if (d !== undefined) window.__demo.details(dt, d, dp); },
      [s.highlight === false ? null : rect, caption, n, total, withDetails ? s.details || [] : undefined, s.detailsTitle, s.detailsPos]);
  await show(s.caption, true);
  await sleep(450);
  await page.screenshot({ path: path.join(out, `step-${id}.png`) });

  // clickFirst (old storyboards): navigate first, then explain the page you land on
  if (s.clickFirst && loc) {
    await page.mouse.click(pos.x, pos.y); await sleep(s.settle ?? 2500); await ensure();
    await show(s.caption, true);
  }
  // 2. explain while the cursor rests on the element
  await say(s.narration || s.caption, id);

  // 3. do the real interaction
  if (!s.clickFirst && hasLiveAction) {
    if (s.type) {
      const tl = s.type.selector ? page.locator(s.type.selector).first() : loc;
      if (s.type.selector) { rect = await aim(tl); await show(s.caption, false); }
      await page.mouse.click(pos.x, pos.y);
      if (s.type.clear) await tl.fill("");
      await tl.pressSequentially(s.type.text, { delay: s.type.delay ?? 85 });
      if (s.type.enter) { await sleep(300); await page.keyboard.press("Enter"); }
    } else if (s.select) {
      await loc.selectOption(s.select);
    } else if (s.click) {
      await page.mouse.click(pos.x, pos.y);
    }
    if (s.press) await page.keyboard.press(s.press);
    if (s.scroll) { const parts = 14; for (let k = 0; k < parts; k++) { await page.mouse.wheel(0, s.scroll / parts); await sleep(40); } }
    await sleep(s.settle ?? 1200);
    await ensure();
    await page.evaluate(() => window.__demo.ring(null));
    if (s.resultCaption) await page.evaluate(([c, nn, tt]) => window.__demo.caption(c, nn, tt), [s.resultCaption, n, total]);
    await page.screenshot({ path: path.join(out, `step-${id}-result.png`) });
    // 4. explain the result
    await say(s.resultNarration, id + "r");
  }
  if (s.wait) await sleep(s.wait);
  mark.end = nowS(); marks.push(mark);
  md.push(`## Step ${n}${s.caption ? `: ${s.caption}` : ""}\n\n![step ${n}](step-${id}.png)\n\n${s.narration ? `_${s.narration}_\n` : ""}${hasLiveAction ? `\nResult after the action:\n\n![result ${n}](step-${id}-result.png)\n\n${s.resultNarration ? `_${s.resultNarration}_\n` : ""}` : ""}`);
}
await sleep(400);
await cdp.send("Page.stopScreencast").catch(() => {});
await sleep(200);
const endTs = nowS();
if (sb.cdpUrl) await page.close(); else { await context.close(); if (browser) await browser.close(); }

// ---------- assemble: frames -> video (constant 30fps) ----------
if (!frames.length) throw new Error("no frames were captured");
const t0 = frames[0].ts;
const list = path.join(framesDir, "frames.txt");
const lines = [];
frames.forEach((f, k) => {
  const next = k + 1 < frames.length ? frames[k + 1].ts : Math.max(endTs, f.ts + 0.1);
  lines.push(`file '${f.file}'`, `duration ${Math.max(0.001, next - f.ts).toFixed(4)}`);
});
lines.push(`file '${frames[frames.length - 1].file}'`);
fs.writeFileSync(list, lines.join("\n"));
const raw = path.join(framesDir, "raw.mp4");
ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-vf", `fps=${FPS},scale=${W}:${H},format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", raw]);

// per-step gentle zoom toward the explained element (applied on the real recording)
const segs = [];
marks.forEach((m, k) => {
  const a = Math.max(0, m.start - t0), b = Math.max(a + 0.1, m.end - t0), T = b - a;
  const seg = path.join(framesDir, `seg-${k}.mp4`);
  let vf = `scale=${W}:${H}`;
  if (m.rect && m.zoom > 1.001) {
    const z = m.zoom;
    // keep the caption bar (bottom) and the details card (right) inside the zoomed window
    const cx = Math.max(m.rect.x + m.rect.w / 2, m.details ? W - 40 - W / (2 * z) : 0);
    const cy = Math.max(m.rect.y + m.rect.h / 2, H - 20 - H / (2 * z));
    const zt = `(1+(${z}-1)*max(0,min(1,min(t/1.1,(${T.toFixed(2)}-t)/0.7))))`;
    vf = `scale=w='trunc(${W}*${zt}/2)*2':h='trunc(${H}*${zt}/2)*2':eval=frame,crop=${W}:${H}:x='max(0,min(in_w-${W},${cx.toFixed(1)}*in_w/${W}-${W / 2}))':y='max(0,min(in_h-${H},${cy.toFixed(1)}*in_h/${H}-${H / 2}))'`;
  }
  ffmpeg(["-ss", a.toFixed(3), "-t", T.toFixed(3), "-i", raw, "-vf", `${vf},format=yuv420p`, "-r", String(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-an", seg]);
  segs.push(seg);
});
const segList = path.join(framesDir, "segs.txt");
fs.writeFileSync(segList, segs.map((x) => `file '${x}'`).join("\n"));
const silent = path.join(framesDir, "silent.mp4");
ffmpeg(["-f", "concat", "-safe", "0", "-i", segList, "-c", "copy", silent]);
// steps are cut back-to-back, so the final video starts at the first step's start (audio offsets are relative to it)
const base = marks[0].start;
const final = path.join(out, "demo.mp4");
if (audio.length) {
  const inputs = ["-i", silent], parts = [];
  audio.forEach((a, k) => {
    inputs.push("-i", a.file);
    const ms = Math.max(0, Math.round((a.at - base) * 1000));
    parts.push(`[${k + 1}:a]aresample=44100,adelay=${ms}|${ms}[a${k}]`);
  });
  const mix = `${parts.join(";")};${audio.map((_, k) => `[a${k}]`).join("")}amix=inputs=${audio.length}:duration=longest:dropout_transition=0,volume=${audio.length}[aout]`;
  ffmpeg([...inputs, "-filter_complex", mix, "-map", "0:v", "-map", "[aout]", "-c:v", "copy", "-c:a", "aac", "-ar", "44100", "-shortest", final]);
} else {
  ffmpeg(["-i", silent, "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-c:v", "copy", "-c:a", "aac", "-shortest", final]);
}
fs.rmSync(framesDir, { recursive: true, force: true });
fs.writeFileSync(path.join(out, "steps.md"), md.join("\n"));
const esc = (t = "") => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
fs.writeFileSync(path.join(out, "index.html"), `<!doctype html><meta charset=utf-8><title>${esc(sb.title)}</title><style>body{font-family:system-ui;max-width:900px;margin:32px auto;padding:0 16px}video,img{width:100%;border-radius:10px}h2{margin-top:32px}</style><h1>${esc(sb.title)}</h1><video src="demo.mp4" controls></video>${sb.steps.map((s, i) => `<h2>Step ${i + 1}: ${esc(s.caption || s.slide?.title)}</h2><img src="step-${String(i + 1).padStart(2, "0")}.png"><p>${esc(s.narration)}</p>`).join("")}`);
console.log(`Done: ${final}${hasSay ? "" : " (no voice-over: macOS 'say' not found)"}`);
process.exit(0); // a CDP connection would otherwise keep Node alive
