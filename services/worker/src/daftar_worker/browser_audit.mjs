import { chromium as playwright } from "playwright-core";
import chromium, { inflate, setupLambdaEnvironment } from "@sparticuz/chromium";
import { spawn } from "node:child_process";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { openSync } from "node:fs";

const command = __START_COMMAND__;
const probes = __BROWSER_CHECKS__;
__INTERACTION_RUNNER__
const root = "/tmp/daftar-browser";
await mkdir(root + "/screens", { recursive: true });
const fd = openSync(root + "/server.log", "w");
const server = spawn(command[0], command.slice(1), {
  cwd: "/vercel", detached: true, stdio: ["ignore", fd, fd],
  env: { ...process.env, PORT: "3000", HOSTNAME: "127.0.0.1" },
});
let browser;
let viewportLabel = "Browser startup";
const report = [];
try {
  let ready = false;
  for (let index = 0; index < 40; index++) {
    try {
      const response = await fetch("http://127.0.0.1:3000/", { signal: AbortSignal.timeout(1000) });
      if (response.status < 500) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error("The preview server did not become ready");
  // The managed Node image lacks NSS/NSPR; use the pinned package’s bundled libraries.
  await inflate(root + "/node_modules/@sparticuz/chromium/bin/al2023.tar.br");
  setupLambdaEnvironment("/tmp/al2023/lib");
  browser = await playwright.launch({ args: chromium.args, executablePath: await chromium.executablePath() });
  // Keep one context alive: serverless Chromium uses a single renderer process.
  const context = await browser.newContext({ reducedMotion: "reduce" });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.protocol === "http:" && url.hostname === "127.0.0.1" && url.port === "3000"
      ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(String(error.message).slice(0, 500)));
  for (const [label, width, height] of [["Mobile", 390, 844], ["Tablet", 768, 1024], ["Desktop", 1440, 1000]]) {
    viewportLabel = label;
    errors.length = 0;
    await page.setViewportSize({ width, height });
    const response = await page.goto("http://127.0.0.1:3000/", { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(750);
    const metrics = await page.evaluate(() => ({
      viewport: innerWidth, document: document.documentElement.scrollWidth,
      height: Math.max(document.documentElement.scrollHeight, innerHeight),
    }));
    if (metrics.height > 20000) throw new Error("Page exceeds the screenshot height limit");
    await page.screenshot({ path: `${root}/screens/${label}.jpg`, type: "jpeg", quality: 80,
      fullPage: true, animations: "disabled", caret: "hide", timeout: 45000 });
    report.push({ label, width, height: metrics.height, status: response?.status() ?? 0,
      overflow: metrics.document > metrics.viewport + 1, errors: [...errors] });
  }
  await writeFile(root + "/report.json", JSON.stringify(report));
  const interactions = await runInteractions(page, probes);
  await writeFile(root + "/interactions.json", JSON.stringify(interactions));
  console.log(JSON.stringify({ route: "/", network: "External services blocked", viewports: report }));
  console.log(JSON.stringify({ interactions }));
  if (report.some(row => row.status < 200 || row.status >= 400 || row.overflow || row.errors.length)) process.exitCode = 1;
  if (interactions.some(row => row.status !== "PASSED")) process.exitCode = 1;
} catch (error) {
  console.error(`${viewportLabel}: ${String(error.message).slice(-6000)}`);
  try { console.error((await readFile(root + "/server.log", "utf8")).slice(-2000)); } catch {}
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  try { process.kill(-server.pid, "SIGTERM"); } catch {}
}
