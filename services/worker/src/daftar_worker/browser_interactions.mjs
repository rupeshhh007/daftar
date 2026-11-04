// Runs only inside the isolated verification sandbox. No generated JS is evaluated.
async function runInteractions(page, probes) {
  const results = [];
  const deadline = Date.now() + 120000;
  for (const probe of probes) {
    const result = { ...probe, status: "FAILED", detail: "Element, accessible name or keyboard traversal did not match",
      forward_tabs: 0, reverse_tabs: 0, focus_outline: "", focus_shadow: "" };
    if (Date.now() >= deadline) {
      result.detail = "Browser interaction budget exhausted";
      results.push(result);
      continue;
    }
    try {
      const width = { Mobile: 390, Tablet: 768, Desktop: 1440 }[probe.viewport];
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: probe.theme, reducedMotion: "reduce" });
      const response = await page.goto("http://127.0.0.1:3000" + probe.route,
        { waitUntil: "networkidle", timeout: Math.min(15000, deadline - Date.now()) });
      if (!response || response.status() < 200 || response.status() >= 400) throw new Error();
      // Prefix fixes the selector engine. Roles/names are matched by Playwright's
      // accessibility semantics rather than guessing a name from innerText.
      const element = page.locator("css=" + probe.selector);
      if (await element.count() !== 1 || !await element.isVisible()) throw new Error();
      const named = element.and(page.getByRole(probe.role, { name: probe.name, exact: true }));
      if (await named.count() !== 1) throw new Error();
      if (probe.kind === "keyboard") {
        for (let index = 1; index <= 100 && Date.now() < deadline; index++) {
          await page.keyboard.press("Tab");
          if (await element.evaluate(el => document.activeElement === el)) {
            result.forward_tabs = index;
            break;
          }
        }
        if (!result.forward_tabs) throw new Error();
        const styles = await element.evaluate(el => {
          const style = getComputedStyle(el);
          return { outline: style.outline, shadow: style.boxShadow };
        });
        result.focus_outline = styles.outline.slice(0, 200);
        result.focus_shadow = styles.shadow.slice(0, 300);
        // Leave the target then return with Shift+Tab; programmatic focus is never used.
        await page.keyboard.press("Tab");
        for (let index = 1; index <= 100 && Date.now() < deadline; index++) {
          await page.keyboard.press("Shift+Tab");
          if (await element.evaluate(el => document.activeElement === el)) {
            result.reverse_tabs = index;
            break;
          }
        }
        if (!result.reverse_tabs) throw new Error();
        result.detail = "Tab and Shift+Tab reached the named element";
      } else result.detail = "Visible element and accessible name matched";
      result.status = "PASSED";
    } catch {
      // Do not retain raw page-controlled exception messages or selector call logs.
    }
    results.push(result);
  }
  return results;
}
