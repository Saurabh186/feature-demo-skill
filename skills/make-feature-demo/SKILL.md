---
name: make-feature-demo
description: Make a narrated MP4 demo video plus written step-by-step guide of a product feature for the sales team. Use when someone says "make a demo/video of feature X", "record how feature X works", or gives a feature name and the page/URL where it lives.
---

# Make a feature demo (video + written steps)

Goal: the user only tells you **which feature** and **where it lives (URL / page)**. You do everything else and hand back a shareable demo.

## 1. Gather inputs (ask only what is missing)
- Feature name and what it does, in one sentence (the sales pitch).
- URL where to start, and whether login is needed.
- Audience (default: sales team, non-technical, benefit-first wording).

## 2. One-time setup (skip if `node_modules` exists)
```bash
cd "${CLAUDE_PLUGIN_ROOT:-$(git rev-parse --show-toplevel)}/skills/make-feature-demo/scripts"
npm install && npx playwright install chromium
```
Needs Node 18+. Voice-over uses macOS `say`; on other systems the video is silent and the written steps still work (tell the user).

## 3. Login (only if needed)
Never ask for or type passwords yourself. Many apps keep login only in session cookies, so the browser must stay open. Run:
```bash
node launch-browser.mjs "<start url>" ./demo-profile 9222
```
A visible Chromium opens. Ask the user to sign in there and **keep the window open**, then confirm. Put `"cdpUrl": "http://localhost:9222"` in the storyboard; `make-demo.mjs` attaches to that signed-in browser. Close it when done; do not commit `demo-profile`. (If the app uses persistent cookies, `"userDataDir"` also works.)

## 4. Explore, then write the storyboard
The video is a **live recording of the browser**, not a slideshow: a visible cursor glides to each element, hovers it (real hover styles), it is highlighted, then the step really clicks / types / selects and the result is shown. So design every step as *show the element, explain it, use it, explain the result*.

First open the page and work out the real click path with stable selectors (`text=...`, `[data-testid=...]`, roles). Then write `storyboard.json`:
```json
{
  "title": "Bulk SMS scheduling",
  "voice": "Samantha",
  "hide": ["#chat-widget"],
  "steps": [
    {"goto": "https://app.example.com/campaigns", "target": "text=Campaign name", "caption": "Name your campaign",
     "narration": "Start by naming the campaign. We type a name your team will recognise.",
     "type": {"text": "Diwali offer 2026", "enter": false},
     "resultNarration": "The name shows up here and in the campaign list."},
    {"target": "button:has-text('Schedule')", "click": true, "caption": "Schedule it",
     "narration": "Click Schedule to choose when it goes out.", "resultCaption": "Scheduled for 25 Dec, 10:00",
     "resultNarration": "The campaign now shows as Scheduled with the date we picked."}
  ]
}
```
Order of events in a step: the cursor glides to `target` and hovers, ring + caption + details card appear, `narration` is spoken while the cursor rests on it, then the real action runs (`click` / `type` / `select` / `press` / `scroll`), then `resultNarration` explains what changed.

Step fields:
- Navigation: `goto` (URL), `navClick` (click a nav link first, then `target` is the content element to explain), `clickFirst` (click `target` first, then explain the page you land on).
- Element: `target` (selector to point at, hover and highlight), `highlight: false` (no ring; use when the element disappears after the click).
- Actions: `click: true`, `type: {text, selector?, enter?, delay?}` (typed visibly, character by character; `selector` types into another field), `select: "option"`, `press: "Enter"`, `scroll: 500`, `settle` (ms to wait after), `wait`.
- Words: `caption` (short, on screen), `narration` (spoken before the action), `resultCaption` + `resultNarration` (shown/spoken after the action), `details` + `detailsTitle` (+ `detailsPos`: "right" default or "bottom": white card with bullets), `slide` ({kicker,title,bullets}: full-screen title / use-case / recap slide).
- Other: `blur` (selectors to blur, e.g. other people's emails), `zoom` (optional, max 1.2, gentle zoom toward the target), top-level `hide` (selectors removed from every page, e.g. chat widgets).

## 5. Depth and realism rules (important)
The audience has never seen the feature. Every explanation needs a matching visual action: the viewer must never have to guess which element is being discussed.
- **Point first, then explain.** Always set `target` for the thing you are talking about, so the cursor moves there and hovers before the words.
- **Use real data, not empty screens.** Show the data that exists, enter realistic sample data (names, amounts, dates that make sense for the product) with `type`/`select`, click the real button, and show the result with `resultNarration`. Demonstrate the full workflow start to finish, not only the menus.
- **Safe data rules.** Prefer read-only exploration. Only create, submit or delete real records when the user asked for it or the environment is clearly a test one; use obviously-sample values (e.g. "Demo Support Assistant") and tell the user what was created so they can remove it. Never type passwords, keys or real customer data. If unsure, ask first.
- For every screen add a `details` card with 3-5 bullets naming the real controls and their **exact defaults and limits** read from the screen, and a narration of 2-4 sentences: what it is, what each important control does, why it helps. Never just say "click X".
- Cover the whole feature: overview, setup/onboarding, each main area, settings/limits/safety, integrations (API, webhooks...), usage/billing, then wrap-up and use cases.
- Natural pace: do not add extra `wait`; narration length sets the timing. Keep each narration under ~25 seconds.
- Blur private data (other people's names/emails, keys, balances); skip pages that are mostly private.
- Never guess. If you did not see it on screen, do not claim it. Mark use cases as examples.

### Lessons from real runs (follow these)
- **Explore carefully: some wizards create a record on the very first step** (e.g. typing a name and clicking Continue already saves it). Walk a creating flow **once**, note exactly what got created, and reuse that record in the video (open it and continue from the next step). In the video, stop before the step that would create *another* record, and say so in the narration. Never run the same creating flow twice.
- **Keep a log of everything created** (name, address, where) and list it for the user at delivery so they can remove it. Never delete anything yourself.
- **Check labels like "coming soon", "beta", "preview", placeholder URLs.** Do not present such things as available features in the narration, details cards or the doc; mention them as "coming soon" or leave them out, and flag them to the user.
- **The sign-in browser must stay open.** Session-cookie logins vanish when the browser closes, so keep the `launch-browser.mjs` window open until the video is built. If `curl http://localhost:9222/json/version` fails, relaunch it and ask the user to sign in again.
- A full run takes several minutes (about 1 minute of build per minute of video). Run it in the background and wait for the completion notice; on macOS there is no `timeout` command. Use `sed` only with `-i ''` on macOS, or edit files with Python.
- Aim for a tour of 4-8 minutes. If the feature is large, make two videos: (1) a live workflow with sample data, (2) a feature tour. Do not film Developers/API-reference style sections unless asked, and skip any section the user excludes.
- Sample data should be realistic but clearly fake (names like "Sales Follow-up Assistant", addresses like `sales-demo@...`, example.com URLs). Do not submit forms that would send mail, spend money or notify real people unless the user explicitly asked.

## 6. Build
```bash
node make-demo.mjs storyboard.json ./demo-output
```
Outputs `demo.mp4` (live recording: moving cursor, hover, highlight, real actions, captions, details cards, voice-over), `steps.md`, `index.html`, `step-XX.png` (hover state) and `step-XX-result.png` (after the action). A full feature video is typically 15-25 steps and 3-6 minutes. Run it in the background if it may take over 2 minutes.

## 7. Check before handing over
Check the motion, not just stills: make a contact sheet of the video (`ffmpeg -i demo.mp4 -vf "fps=1/2,scale=426:-1,tile=4x4" -frames:v 1 sheet.png`, using the ffmpeg in `node_modules/ffmpeg-static`) and confirm the cursor travels to each element, the ring is on the element being explained, typed text appears and results change. Also check details cards are readable, nothing private is visible and chat widgets are hidden. Fix the storyboard and rebuild if not. Never hand over an unchecked video.

## 8. Write the feature document (always, as a Word file)
The written guide must be delivered as **Word (.docx)**, not just Markdown.
1. Fill `templates/feature-doc-template.md` and save it as `demo-output/feature-doc.md` (use `step-XX.png` for the element and `step-XX-result.png` for the result after an action). It must contain: what it is, benefits, a walkthrough of every section in video order with exact defaults/limits, getting-started steps, **use cases** (who, situation, how the feature is used, result), limits/costs, a short sales FAQ and where to find it. Base every fact on what you saw; mark unknowns "to confirm".
2. Convert it to Word with the bundled script:
```bash
node make-doc.mjs demo-output/feature-doc.md "demo-output/<Feature>-feature-guide.docx"
```
It embeds the screenshots and keeps headings, bullets, numbered lists and bold/italic. Check the result (page count, images present; open or render it if LibreOffice is available). Do not hand over only the `.md`.

## 9. Deliver
Tell the user where `demo-output/` is: `demo.mp4` to share, the **Word guide `<Feature>-feature-guide.docx`** (with use cases; `feature-doc.md` is its source), `index.html` as a one-page view. Give a 5-line summary of the feature and list anything you blurred, skipped, are unsure about (e.g. \"coming soon\" items), and **every test record you created** (so the user can remove it).
