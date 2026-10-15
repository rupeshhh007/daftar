import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import assert from "node:assert";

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
  console.log("=== DAFTAR INTERACTION & HARDENED BROWSER VERIFICATION ===");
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
    assert(connected, "Could not connect to Chrome debugging port");
    console.log("✓ Chrome launched with remote debugging port active.");

    // Get target page from /json/list
    const targets = await fetchJson(`http://127.0.0.1:${PORT}/json/list`);
    const pageTarget = targets.find((t) => t.type === "page") || targets[0];
    assert(pageTarget, "No browser page target found");

    const { send, ws } = await createCDPSession(pageTarget.webSocketDebuggerUrl);

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Page.navigate", {
      url: "http://127.0.0.1:5173/app/projects/10000000-0000-4000-8000-000000000001/office?preview=true",
    });

    // Poll until canvas mounts and room textures initialize
    console.log("Waiting for office room canvas to mount...");
    let canvasReady = false;
    for (let i = 0; i < 40; i++) {
      const check = await send("Runtime.evaluate", {
        expression: "!!document.querySelector('canvas')",
        returnByValue: true,
      });
      if (check.result?.value === true) {
        canvasReady = true;
        break;
      }
      await sleep(250);
    }
    assert(canvasReady, "Canvas element must mount within 10 seconds");
    await sleep(2000); // Allow room art and Pixi scene to finish rendering frame 1

    // 1. ASSERT WEBGL IS ACTIVE AND RENDERING
    console.log("\n[Assertion 1] Verifying WebGL Renderer Context...");
    const webglAudit = await send("Runtime.evaluate", {
      expression: `(() => {
        const canvas = document.querySelector("canvas");
        if (!canvas) return { ok: false, error: "Canvas element not found in DOM" };
        const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
        if (!gl) return { ok: false, error: "WebGL context is null; canvas may have fallen back to 2D or failed" };
        const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
        const renderer = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : "WebGL Active";
        const vendor = debugInfo ? gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) : "Unknown Vendor";
        const dataUrl = canvas.toDataURL ? canvas.toDataURL("image/png") : "";
        return {
          ok: true,
          width: canvas.width,
          height: canvas.height,
          renderer,
          vendor,
          hasContent: dataUrl.length > 1000,
        };
      })()`,
      returnByValue: true,
    });
    assert.strictEqual(webglAudit.result.value?.ok, true, `WebGL must be active: ${webglAudit.result.value?.error}`);
    assert.strictEqual(webglAudit.result.value?.hasContent, true, "Canvas must have non-empty rendered pixels");
    assert(webglAudit.result.value.width > 0 && webglAudit.result.value.height > 0, "Canvas dimensions must be non-zero");
    console.log(`✓ WebGL active: ${webglAudit.result.value.renderer} (${webglAudit.result.value.width}x${webglAudit.result.value.height})`);

    // 2. CAPTURE INITIAL VIEW & RECORD INITIAL COORDINATES
    console.log("\n[Assertion 2] Recording Initial Agent & Camera Coordinates...");
    const startState = await send("Runtime.evaluate", {
      expression: `(() => {
        const dots = Array.from(document.querySelectorAll("[data-testid='minimap-svg'] circle[data-role]"));
        const engDot = document.querySelector("[data-testid='minimap-svg'] circle[data-role='ENGINEER']");
        const camBox = document.querySelector("[data-testid='minimap-camera-viewport']");
        return {
          dotCount: dots.length,
          engDotCx: engDot ? parseFloat(engDot.getAttribute("cx")) : null,
          engDotCy: engDot ? parseFloat(engDot.getAttribute("cy")) : null,
          camX: camBox ? parseFloat(camBox.getAttribute("x")) : null,
          camY: camBox ? parseFloat(camBox.getAttribute("y")) : null,
        };
      })()`,
      returnByValue: true,
    });
    assert(startState.result.value.dotCount >= 4, "Minimap must display at least 4 agent dots");
    assert(startState.result.value.engDotCx !== null && startState.result.value.engDotCy !== null, "Engineer dot coordinates must be numeric");
    console.log("✓ Initial state recorded:", startState.result.value);

    const snap1 = await send("Page.captureScreenshot", { format: "png" });
    await fs.writeFile("docs/evidence/01_office_initial_minimap.png", Buffer.from(snap1.data, "base64"));
    console.log("-> Saved docs/evidence/01_office_initial_minimap.png");

    // 3. TRIGGER WALK SCENARIO AND ASSERT MOVEMENT
    console.log("\n[Assertion 3] Triggering Walk Scenario and Verifying Live Motion...");
    const clickWalk = await send("Runtime.evaluate", {
      expression: `(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const walkBtn = btns.find(b => b.textContent && b.textContent.includes("Walk"));
        if (walkBtn) {
          walkBtn.click();
          return true;
        }
        return false;
      })()`,
      returnByValue: true,
    });
    assert.strictEqual(clickWalk.result.value, true, "Walk: Bench ↔ Table scenario button must exist and be clicked");

    // Wait 1200ms for character to walk mid-corridor
    await sleep(1200);

    const midState = await send("Runtime.evaluate", {
      expression: `(() => {
        const engDot = document.querySelector("[data-testid='minimap-svg'] circle[data-role='ENGINEER']");
        return {
          engDotCx: engDot ? parseFloat(engDot.getAttribute("cx")) : null,
          engDotCy: engDot ? parseFloat(engDot.getAttribute("cy")) : null,
        };
      })()`,
      returnByValue: true,
    });

    const deltaX = Math.abs(midState.result.value.engDotCx - startState.result.value.engDotCx);
    const deltaY = Math.abs(midState.result.value.engDotCy - startState.result.value.engDotCy);
    console.log(`Mid-walk minimap dot: cx=${midState.result.value.engDotCx}, cy=${midState.result.value.engDotCy} (Δx=${deltaX.toFixed(2)}, Δy=${deltaY.toFixed(2)})`);
    assert(deltaX > 0.4 || deltaY > 0.4, `Minimap agent dot must measurably move during walking animation. Measured Δx=${deltaX}, Δy=${deltaY}`);
    console.log("✓ Live character movement and minimap dot tracking confirmed with measurable delta.");

    const snap2 = await send("Page.captureScreenshot", { format: "png" });
    await fs.writeFile("docs/evidence/02_office_character_walking_and_minimap_tracking.png", Buffer.from(snap2.data, "base64"));
    console.log("-> Saved docs/evidence/02_office_character_walking_and_minimap_tracking.png");

    // Wait for walk completion
    await sleep(2000);

    // 4. TEST MINIMAP CLICK-TO-PAN CAMERA NAVIGATION
    console.log("\n[Assertion 4] Testing Minimap Click-to-Pan Navigation...");
    const prePanCamera = await send("Runtime.evaluate", {
      expression: `(() => {
        const camBox = document.querySelector("[data-testid='minimap-camera-viewport']");
        return {
          camX: camBox ? parseFloat(camBox.getAttribute("x")) : null,
          camY: camBox ? parseFloat(camBox.getAttribute("y")) : null,
        };
      })()`,
      returnByValue: true,
    });

    const clickMinimap = await send("Runtime.evaluate", {
      expression: `(() => {
        const svg = document.querySelector("[data-testid='minimap-svg']");
        if (!svg) return { ok: false, error: "Minimap SVG not found" };
        const rect = svg.getBoundingClientRect();
        // Click on southeastern zone of the minimap
        const clientX = rect.left + rect.width * 0.8;
        const clientY = rect.top + rect.height * 0.8;
        const evt = new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          clientX,
          clientY,
        });
        svg.dispatchEvent(evt);
        return { ok: true, clientX, clientY };
      })()`,
      returnByValue: true,
    });
    assert.strictEqual(clickMinimap.result.value?.ok, true, "Minimap click must be successfully dispatched");

    // Allow camera pan animation to settle
    await sleep(800);

    const postPanCamera = await send("Runtime.evaluate", {
      expression: `(() => {
        const camBox = document.querySelector("[data-testid='minimap-camera-viewport']");
        return {
          camX: camBox ? parseFloat(camBox.getAttribute("x")) : null,
          camY: camBox ? parseFloat(camBox.getAttribute("y")) : null,
        };
      })()`,
      returnByValue: true,
    });

    const camDeltaX = Math.abs(postPanCamera.result.value.camX - prePanCamera.result.value.camX);
    const camDeltaY = Math.abs(postPanCamera.result.value.camY - prePanCamera.result.value.camY);
    console.log(`Pre-pan camera: (${prePanCamera.result.value.camX}, ${prePanCamera.result.value.camY}), Post-pan camera: (${postPanCamera.result.value.camX}, ${postPanCamera.result.value.camY})`);
    assert(camDeltaX > 0.5 || camDeltaY > 0.5, `Camera viewport rectangle on minimap must measurably pan after click. Measured Δx=${camDeltaX}, Δy=${camDeltaY}`);
    console.log(`✓ Minimap click-to-pan camera navigation confirmed: ΔcamX=${camDeltaX.toFixed(2)}, ΔcamY=${camDeltaY.toFixed(2)}`);

    const snap3 = await send("Page.captureScreenshot", { format: "png" });
    await fs.writeFile("docs/evidence/03_office_after_minimap_pan.png", Buffer.from(snap3.data, "base64"));
    console.log("-> Saved docs/evidence/03_office_after_minimap_pan.png");

    // 5. TEST PREVIEW EXIT ON OFFICE ROUTE (NO RE-ENTRY)
    console.log("\n[Assertion 5] Testing Office Preview Exit and Routing State Synchronization...");
    const exitPreview = await send("Runtime.evaluate", {
      expression: `(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const returnBtn = btns.find(b => b.textContent && b.textContent.includes("Return to Authoritative Live Backend"));
        if (returnBtn) {
          returnBtn.click();
          return true;
        }
        return false;
      })()`,
      returnByValue: true,
    });
    assert.strictEqual(exitPreview.result.value, true, "Return to Authoritative Live Backend button must exist and be clicked");

    await sleep(600);

    const postExitAudit = await send("Runtime.evaluate", {
      expression: `(() => {
        const banner = Array.from(document.querySelectorAll("div")).find(d => d.textContent && d.textContent.includes("SAMPLE PREVIEW MODE"));
        const urlSearch = window.location.search;
        const headerText = document.querySelector("header")?.textContent || "";
        const rightBadge = document.querySelector("aside")?.querySelector("span")?.textContent || "";
        return {
          hasBanner: !!banner,
          urlSearch,
          headerText,
          rightBadge,
        };
      })()`,
      returnByValue: true,
    });
    console.log("Post-exit office audit:", postExitAudit.result.value);
    assert.strictEqual(postExitAudit.result.value.hasBanner, false, "Preview mode banner must disappear after exit");
    assert(!postExitAudit.result.value.urlSearch.includes("preview=true"), `URL search must not contain preview=true. Current: ${postExitAudit.result.value.urlSearch}`);
    assert(!postExitAudit.result.value.headerText.includes("Sample Preview"), "Header must not display Sample Preview after exit");
    console.log("✓ Office preview mode exit verified cleanly without fixture re-entry.");

    // 6. TEST PROJECTS PAGE LIVE GROUNDING & NEUTRAL STATUS
    console.log("\n[Assertion 6] Testing Live Projects Page Grounding & Disabled Filters (/app)...");
    await send("Page.navigate", { url: "http://127.0.0.1:5173/app" });
    await sleep(2000);

    const liveProjectsAudit = await send("Runtime.evaluate", {
      expression: `(() => {
        const filterBtns = Array.from(document.querySelectorAll("button")).filter(b => ["All", "Active", "Planning", "Completed", "On Hold"].some(lbl => b.textContent && b.textContent.includes(lbl)));
        const disabledFilters = filterBtns.filter(b => b.disabled).map(b => b.textContent.trim());
        const enabledFilters = filterBtns.filter(b => !b.disabled).map(b => b.textContent.trim());
        const offlineText = document.body.innerText.includes("offline") || document.body.innerText.includes("Offline");
        return { disabledFilters, enabledFilters, offlineText };
      })()`,
      returnByValue: true,
    });
    console.log("Live Projects Page Audit:", liveProjectsAudit.result.value);
    assert(liveProjectsAudit.result.value.disabledFilters.some(f => f.includes("Active")), "Active filter must be disabled in live mode");
    assert(liveProjectsAudit.result.value.disabledFilters.some(f => f.includes("Planning")), "Planning filter must be disabled in live mode");
    assert(liveProjectsAudit.result.value.disabledFilters.some(f => f.includes("Completed")), "Completed filter must be disabled in live mode");
    assert(liveProjectsAudit.result.value.disabledFilters.some(f => f.includes("On Hold")), "On Hold filter must be disabled in live mode");
    assert(liveProjectsAudit.result.value.enabledFilters.some(f => f.includes("All")), "All filter must remain enabled in live mode");
    console.log("✓ Live projects filters verified: ungrounded lifecycle filters disabled, All enabled.");

    const snap4 = await send("Page.captureScreenshot", { format: "png" });
    await fs.writeFile("docs/evidence/04_projects_page_live_grounded.png", Buffer.from(snap4.data, "base64"));
    console.log("-> Saved docs/evidence/04_projects_page_live_grounded.png");

    // 7. TEST BIDIRECTIONAL PREVIEW SYNC FROM /app IN-APP BUTTON & NAVIGATION
    console.log("\n[Assertion 7] Testing Preview In-App Activation & Bi-directional Navigation Sync...");
    const clickExplore = await send("Runtime.evaluate", {
      expression: `(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const btn = btns.find(b => b.textContent && b.textContent.includes("Explore with Sample Projects"));
        if (btn) {
          btn.click();
          return true;
        }
        return false;
      })()`,
      returnByValue: true,
    });
    assert.strictEqual(clickExplore.result.value, true, "Explore with Sample Projects button must exist and be clicked");

    await sleep(600);

    const postExploreAudit = await send("Runtime.evaluate", {
      expression: `(() => {
        const urlSearch = window.location.search;
        const projectCards = Array.from(document.querySelectorAll("span")).filter(s => ["Habit Tracker", "JanSetu 2.0", "CrisisOS"].some(name => s.textContent === name));
        const openLinks = Array.from(document.querySelectorAll("a")).filter(a => a.textContent && a.textContent.includes("Open")).map(a => a.getAttribute("href"));
        return {
          urlSearch,
          cardCount: projectCards.length,
          firstOpenHref: openLinks[0] || null,
        };
      })()`,
      returnByValue: true,
    });
    console.log("Post-explore preview audit:", postExploreAudit.result.value);
    assert(postExploreAudit.result.value.urlSearch.includes("preview=true"), `URL search params must include preview=true after clicking Explore. Current: ${postExploreAudit.result.value.urlSearch}`);
    assert(postExploreAudit.result.value.cardCount >= 3, `Sample project cards must be visible in preview mode. Found: ${postExploreAudit.result.value.cardCount}`);
    assert(postExploreAudit.result.value.firstOpenHref && postExploreAudit.result.value.firstOpenHref.includes("preview=true"), `Open project card links must preserve ?preview=true. Link: ${postExploreAudit.result.value.firstOpenHref}`);
    console.log("✓ In-app preview entry from /app successfully updated URL and rendered sample projects.");

    // Navigate to project dashboard using Open link
    const clickOpen = await send("Runtime.evaluate", {
      expression: `(() => {
        const openLink = Array.from(document.querySelectorAll("a")).find(a => a.textContent && a.textContent.includes("Open"));
        if (openLink) {
          openLink.click();
          return true;
        }
        return false;
      })()`,
      returnByValue: true,
    });
    assert.strictEqual(clickOpen.result.value, true, "Open link on project card must exist and be clicked");

    await sleep(800);

    const postNavAudit = await send("Runtime.evaluate", {
      expression: `(() => {
        const urlSearch = window.location.search;
        const pathname = window.location.pathname;
        const hasBanner = document.body.innerText.includes("Fixture Showcase Preview") || document.body.innerText.includes("Contract Fixture Preview");
        return { urlSearch, pathname, hasBanner };
      })()`,
      returnByValue: true,
    });
    console.log("Post-navigation dashboard audit:", postNavAudit.result.value);
    assert(postNavAudit.result.value.urlSearch.includes("preview=true"), `URL must preserve ?preview=true after navigating to project dashboard. Current: ${postNavAudit.result.value.urlSearch}`);
    assert.strictEqual(postNavAudit.result.value.hasBanner, true, "Fixture Showcase Preview banner must be present on dashboard");
    console.log("✓ Navigation from /app to project dashboard preserved preview=true and active fixtures.");

    const snap5 = await send("Page.captureScreenshot", { format: "png" });
    await fs.writeFile("docs/evidence/05_preview_sync_navigation.png", Buffer.from(snap5.data, "base64"));
    console.log("-> Saved docs/evidence/05_preview_sync_navigation.png");

    ws.close();
    console.log("\n=== ALL ASSERTIONS & BROWSER INTERACTIONS DEMONSTRATED AND PASSED ===");
  } finally {
    chromeProc.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error("Verification failed with assertion error:", err);
  process.exit(1);
});
