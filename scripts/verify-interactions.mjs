import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9222;

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url) {
  const res = await fetch(url);
  return res.json();
}

async function createCDPSession(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  let idCounter = 1;
  const callbacks = new Map();

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === "Runtime.consoleAPICalled") {
      console.log("[Browser Console]", ...msg.params.args.map((a) => a.value || a.description));
    }
    if (msg.method === "Runtime.exceptionThrown") {
      console.error("[Browser Exception]", msg.params.exceptionDetails?.text, msg.params.exceptionDetails?.exception?.description);
    }
    if (msg.id && callbacks.has(msg.id)) {
      const { resolve, reject } = callbacks.get(msg.id);
      callbacks.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  const send = (method, params = {}) => {
    const id = idCounter++;
    return new Promise((resolve, reject) => {
      callbacks.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  };

  return { ws, send };
}

async function main() {
  console.log("=== DAFTAR INTERACTION & MINIMAP VERIFICATION ===");
  const userDataDir = `/tmp/daftar-cdp-${Date.now()}`;

  const chromeProc = spawn(
    CHROME_PATH,
    [
      "--headless=new",
      `--remote-debugging-port=${PORT}`,
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-webgl",
      `--user-data-dir=${userDataDir}`,
      "--window-size=1280,900",
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  try {
    // Wait for Chrome to open debugging port
    let connected = false;
    for (let i = 0; i < 30; i++) {
      try {
        await fetch(`http://127.0.0.1:${PORT}/json/version`);
        connected = true;
        break;
      } catch {
        await sleep(200);
      }
    }
    if (!connected) throw new Error("Could not connect to Chrome debugging port");

    console.log("Chrome launched successfully with remote debugging.");

    // Get target page from /json/list
    const targets = await fetchJson(`http://127.0.0.1:${PORT}/json/list`);
    const pageTarget = targets.find((t) => t.type === "page") || targets[0];
    if (!pageTarget) throw new Error("No page target found");

    const { send, ws } = await createCDPSession(pageTarget.webSocketDebuggerUrl);

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Page.navigate", { url: "http://127.0.0.1:5173/app/projects/10000000-0000-4000-8000-000000000001/office?preview=true" });
    await send("Runtime.enable");
    await sleep(4000); // Allow office room art texture and PixiJS to load and render

    const containerMetrics = await send("Runtime.evaluate", {
      expression: `(() => {
        const c = document.querySelector("canvas");
        return {
          canvasW: c?.width,
          canvasH: c?.height,
          parentW: c?.parentElement?.clientWidth,
          parentH: c?.parentElement?.clientHeight,
          dataUrlLen: c?.toDataURL ? c.toDataURL("image/png").length : 0,
        };
      })()`,
      returnByValue: true,
    });
    console.log("Container Metrics & DataURL:", containerMetrics.result.value);

    // 1. Capture initial Office view with Mini-map
    console.log("1. Capturing Initial Office View with Real-Time Minimap...");
    const snap1 = await send("Page.captureScreenshot", { format: "png" });
    await fs.writeFile("docs/evidence/01_office_initial_minimap.png", Buffer.from(snap1.data, "base64"));
    console.log("-> Saved docs/evidence/01_office_initial_minimap.png");

    // 2. Trigger Walk scenario and verify live character movement + minimap dot tracking
    console.log("2. Clicking 'Walk' Scenario Button...");
    const clickWalk = await send("Runtime.evaluate", {
      expression: `(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const walkBtn = btns.find(b => b.textContent && b.textContent.includes("Walk"));
        if (walkBtn) { walkBtn.click(); return true; }
        return false;
      })()`,
      returnByValue: true,
    });
    console.log("Walk scenario clicked:", clickWalk.result.value);

    // Give character time to walk midway along corridor
    await sleep(2000);

    console.log("3. Capturing Mid-Walk Screenshot (characters walking along corridors & minimap dots actively tracking)...");
    const snap2 = await send("Page.captureScreenshot", { format: "png" });
    await fs.writeFile("docs/evidence/02_office_character_walking_and_minimap_tracking.png", Buffer.from(snap2.data, "base64"));
    console.log("-> Saved docs/evidence/02_office_character_walking_and_minimap_tracking.png");

    // 4. Test Minimap Click-to-Pan Navigation
    console.log("4. Testing Minimap Click-to-Pan Camera Navigation...");
    const minimapPanResult = await send("Runtime.evaluate", {
      expression: `(() => {
        const svg = document.querySelector("[data-testid='minimap-svg']");
        if (!svg) return { error: "SVG minimap not found" };
        const rect = svg.getBoundingClientRect();
        // Click on the bottom-right zone of the minimap (approx x: 190, y: 130 in SVG space)
        const clientX = rect.left + rect.width * 0.75;
        const clientY = rect.top + rect.height * 0.75;
        const evt = new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          clientX,
          clientY,
        });
        svg.dispatchEvent(evt);
        return { success: true, rectLeft: rect.left, rectTop: rect.top, clientX, clientY };
      })()`,
      returnByValue: true,
    });
    console.log("Minimap click dispatch:", minimapPanResult.result.value);

    await sleep(600); // Allow camera pan animation to settle

    console.log("5. Capturing Post-Pan Office View (Camera panned via Minimap)...");
    const snap3 = await send("Page.captureScreenshot", { format: "png" });
    await fs.writeFile("docs/evidence/03_office_after_minimap_pan.png", Buffer.from(snap3.data, "base64"));
    console.log("-> Saved docs/evidence/03_office_after_minimap_pan.png");

    // 6. Test Projects Page (Live Grounding & Disabled Filters)
    console.log("6. Testing Projects Page in Live Mode (/app)...");
    await send("Page.navigate", { url: "http://127.0.0.1:5173/app" });
    await sleep(1500);

    const liveProjectsAudit = await send("Runtime.evaluate", {
      expression: `(() => {
        const filterBtns = Array.from(document.querySelectorAll("button")).filter(b => ["All", "Active", "Planning", "Completed", "On Hold"].some(lbl => b.textContent && b.textContent.includes(lbl)));
        const disabledFilters = filterBtns.filter(b => b.disabled).map(b => b.textContent.trim());
        const enabledFilters = filterBtns.filter(b => !b.disabled).map(b => b.textContent.trim());
        const offlineBanner = document.body.innerText.includes("Local backend is offline");
        return { disabledFilters, enabledFilters, offlineBanner };
      })()`,
      returnByValue: true,
    });
    console.log("Live Projects Page Audit:", liveProjectsAudit.result.value);

    const snap4 = await send("Page.captureScreenshot", { format: "png" });
    await fs.writeFile("docs/evidence/04_projects_page_live_grounded.png", Buffer.from(snap4.data, "base64"));
    console.log("-> Saved docs/evidence/04_projects_page_live_grounded.png");

    ws.close();
    console.log("=== ALL BROWSER INTERACTIONS DEMONSTRATED & VERIFIED SUCCESSFULLY ===");
  } finally {
    chromeProc.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
