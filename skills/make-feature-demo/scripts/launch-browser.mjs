#!/usr/bin/env node
// Usage: node launch-browser.mjs <startUrl> [profileDir] [port]
// Opens a visible Chromium that STAYS OPEN so the user can sign in once (even to
// sites that only use session cookies). Then run make-demo.mjs with "cdpUrl".
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import path from "node:path";
const [url = "about:blank", profile = "./demo-profile", port = "9222"] = process.argv.slice(2);
const child = spawn(chromium.executablePath(), [
  `--remote-debugging-port=${port}`, `--user-data-dir=${path.resolve(profile)}`,
  "--no-first-run", "--no-default-browser-check", "--window-size=1320,860", url,
], { detached: true, stdio: "ignore" });
child.unref();
console.log(`Browser started (pid ${child.pid}). Sign in there, keep it open. cdpUrl: http://localhost:${port}`);
