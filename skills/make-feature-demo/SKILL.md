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
Open the page (browser tools or Playwright) and work out the real click path with stable selectors (`text=...`, `[data-testid=...]`, roles). Keep it to 4-10 steps, one idea per step. Write a `storyboard.json`:
```json
{
  "title": "Bulk SMS scheduling",
  "voice": "Samantha",
  "steps": [
    {"goto": "https://app.example.com/campaigns", "caption": "Open Campaigns", "narration": "Start from the Campaigns page."},
    {"target": "text=Schedule", "click": true, "caption": "Click Schedule", "narration": "Click Schedule to pick when the message goes out.", "zoom": 1.4},
    {"target": "input[name=date]", "type": {"text": "2026-12-25"}, "caption": "Pick a date", "narration": "Choose any date and time."}
  ]
}
```
Step fields: `goto`, `target` (element to highlight and zoom into), `click` (true = click target), `clickFirst` (click before the screenshot, so the shot shows the page you land on; use for navigation), `type` ({selector?, text}), `press`, `scroll`, `wait`, `settle`, `zoom`, `caption` (on-screen, short), `narration` (spoken, one friendly sentence). The action runs after the step's screenshot, so each step shows the state before it.

More step fields: `navClick` (click a nav link first, then `target` is the content element to zoom into; best for sidebar apps), `details` + `detailsTitle` (+ `detailsPos`: "right" default or "bottom": a white card with bullet points shown next to the zoomed area, use for every important screen), `blur` (selectors to blur in the screenshot, e.g. other people's emails/names), `highlight: false` (skip the ring when the clicked element disappears), `slide` ({kicker,title,bullets}: full-screen title / use-case / recap slide). Top-level `hide`: selectors to remove from every page (chat widgets, cookie banners).

Structure for a full feature video: title slide, then one step per screen (caption + 3-5 `details` bullets + narration that explains each field), then a "Use cases" slide and a recap slide. Only state facts you read on screen; mark use cases as examples.

Writing rules: lead with what the customer gains, not UI trivia; captions under ~8 words; narration conversational; no internal jargon.

## 5. Depth rules (important: be detailed, explain everything)
The audience has never seen the feature. For **every** screen, tab, dialog and setting you visit:
- Add a `details` card with 3-5 bullets naming the real controls/fields and their **exact defaults and limits** read from the screen (numbers, ranges, option names).
- Write a `narration` of 2-4 sentences that says what it is, what each important control does, and why it helps the customer. Do not just say "click X".
- Zoom (`target`) on the element you are explaining, and cover the whole feature: overview, setup/onboarding, each main area, settings/limits/safety, integrations (API, webhooks...), usage/billing, then wrap-up.
- Visit read-only. Open dialogs/wizards to show them, but never submit, create, delete or change data unless the user explicitly asked.
- Blur private data (other people's names/emails, keys, balances) with `blur`; skip pages that are mostly private (e.g. audit logs with names).
- Never guess. If you did not see it on screen, do not claim it. Use cases are examples, say so.

## 6. Build
```bash
node make-demo.mjs storyboard.json ./demo-output
```
Outputs `demo.mp4` (cursor, highlight, zoom, caption, details cards, voice-over), `steps.md`, `index.html`, `step-XX.png`. A full feature video is typically 15-25 steps and 3-6 minutes. Run it in the background if it may take over 2 minutes.

## 7. Check before handing over
Look at a contact sheet or several `step-XX.png`: right element highlighted, details card readable and not covering the key area, nothing private visible, chat widgets hidden. Fix the storyboard and rebuild if not. Never hand over an unchecked video.

## 8. Write the feature document (always, as a Word file)
The written guide must be delivered as **Word (.docx)**, not just Markdown.
1. Fill `templates/feature-doc-template.md` and save it as `demo-output/feature-doc.md` (reference the screenshots as `![name](step-XX.png)`). It must contain: what it is, benefits, a walkthrough of every section in video order with exact defaults/limits, getting-started steps, **use cases** (who, situation, how the feature is used, result), limits/costs, a short sales FAQ and where to find it. Base every fact on what you saw; mark unknowns "to confirm".
2. Convert it to Word with the bundled script:
```bash
node make-doc.mjs demo-output/feature-doc.md "demo-output/<Feature>-feature-guide.docx"
```
It embeds the screenshots and keeps headings, bullets, numbered lists and bold/italic. Check the result (page count, images present; open or render it if LibreOffice is available). Do not hand over only the `.md`.

## 9. Deliver
Tell the user where `demo-output/` is: `demo.mp4` to share, the **Word guide `<Feature>-feature-guide.docx`** (with use cases; `feature-doc.md` is its source), `index.html` as a one-page view. Give a 5-line summary of the feature and list anything you blurred, skipped or are unsure about.
