import { expect, test } from "@playwright/test";

async function openSimulator(page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Simulator", exact: true }).click();
}

async function customConfig(page, config) {
  await page.getByText("Simulation settings", { exact: true }).click();
  await page.getByLabel("Use custom config for this trial").check();
  await page.getByLabel("Trial configuration").fill(config);
}

const run = (page) => page.getByRole("button", { name: "Run simulation" }).click();

async function queue(page, ...keys) {
  for (const key of keys) {
    await page.getByLabel("Other key").fill(key);
    await page.getByRole("button", { name: "Queue key" }).click();
  }
}

test("executes advanced context, device, stage, and virtual-key rules with the real engine", async ({ page }) => {
  await openSimulator(page);
  await customConfig(page, `F12 >> Virtual1
[title = "Editor", device = "Desk keys", modifier = Virtual1]
A >> B
[stage]
B >> C`);
  await page.getByLabel("Window title").fill("My Editor");
  await page.getByLabel("Device name").fill("Desk keys");
  await queue(page, "F12", "A");
  await run(page);
  const trace = page.locator("#trace-content");
  await expect(trace).toContainText("Virtual1 on");
  await expect(trace).toContainText("Config line 5");
  await expect(trace).toContainText("↓ C");
  await expect(page.getByRole("button", { name: "Add C to trial" })).toHaveClass(/output-prior/);

  await page.getByLabel("Device name").fill("Another keyboard");
  await run(page);
  await expect(trace).toContainText("↓ A");
  await expect(trace).not.toContainText("↓ C");
  await expect(page.locator("#config-preview")).toContainText("CapsLock >> Escape");
});

test("emits layout-specific text keys and explains unmappable characters", async ({ page }) => {
  await openSimulator(page);
  await customConfig(page, 'A >> "y!ä€"');
  await queue(page, "A");
  await page.getByLabel("Text layout").selectOption("de");
  await run(page);
  const trace = page.locator("#trace-content");
  await expect(trace).toContainText("↓ Z");
  await expect(trace).toContainText("↓ 1");
  await expect(trace).toContainText("↓ Quote");
  await expect(trace).toContainText("↓ AltRight");
  await expect(trace).toContainText("↓ E");

  await page.getByLabel("Text layout").selectOption("us");
  await run(page);
  await expect(trace.getByRole("alert")).toContainText("The selected layout cannot type Unicode code point 228");

  await page.getByLabel("Trial configuration").fill('A >> "@"');
  await page.getByLabel("Text layout").selectOption("uk");
  await run(page);
  await expect(trace).toContainText("↓ Quote");
  await page.getByLabel("Text layout").selectOption("us");
  await run(page);
  await expect(trace).toContainText("↓ 2");
});

test("uses recorded timestamps and a deterministic clock for holds and delayed output", async ({ page }) => {
  await openSimulator(page);
  await customConfig(page, "J{120ms} >> E 90ms R");
  await page.getByRole("button", { name: "Record trial" }).click();
  await page.keyboard.press("KeyJ", { delay: 185 });
  await page.getByRole("button", { name: "Use recording" }).click();
  await run(page);
  const trace = page.locator("#trace-content");
  await expect(trace.locator(".trace-down").filter({ hasText: "↓ E" })).toContainText("120 ms");
  await expect(trace.locator(".trace-down").filter({ hasText: "↓ R" })).toContainText("210 ms");
  const first = await trace.innerText();
  await run(page);
  await expect(trace).toHaveText(first, { useInnerText: true });

  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await page.getByLabel("Key hold (ms)").fill("30");
  await queue(page, "J");
  await run(page);
  await expect(trace).not.toContainText("↓ E");
  await expect(trace).toContainText("↓ J");
});

test("shows parser diagnostics and traces terminal actions without running them", async ({ page }) => {
  await openSimulator(page);
  await customConfig(page, "A >> $(echo preview)");
  await queue(page, "A");
  await run(page);
  const trace = page.locator("#trace-content");
  await expect(trace).toContainText("Action (preview only) · echo preview");
  await page.getByLabel("Trial configuration").fill("A >> InvalidWasmKey");
  await run(page);
  await expect(trace.getByRole("alert")).toContainText("InvalidWasmKey");
  await page.getByLabel("Trial configuration").fill('@include "local.conf"');
  await run(page);
  await expect(trace.getByRole("alert")).toContainText("Filesystem paths are unavailable");
  await page.getByLabel("Use custom config for this trial").uncheck();
  await run(page);
  await expect(trace).toContainText("Pass-through · A");
});

test("applies active toggling, device exclusion, and tray icon directives to custom trials", async ({ page }) => {
  await openSimulator(page);
  await customConfig(page, '@icon "desktop.svg" "disabled.svg"\n@toggle-active F12\nA >> B');
  await queue(page, "A", "F12", "A", "F12", "A");
  await run(page);
  const trace = page.locator("#trace-content");
  await expect(trace.locator(".trace-down > span:last-child")).toHaveText(["↓ B", "↓ A", "↓ B"]);
  await expect(trace).toContainText("Keymapper inactive");
  await expect(trace).toContainText("Keymapper active");

  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await page.getByLabel("Trial configuration").fill('@skip-device /.*/\n@grab-device-id "primary"\nA >> B');
  await page.getByLabel("Device ID").fill("secondary");
  await queue(page, "A");
  await run(page);
  await expect(trace).toContainText("Pass-through · A");
  await expect(trace).not.toContainText("↓ B");
  await page.getByLabel("Device ID").fill("primary");
  await run(page);
  await expect(trace).toContainText("↓ B");
});

test("delivers delayed output after the five-minute input boundary", async ({ page }) => {
  await openSimulator(page);
  await customConfig(page, "F13 >> A 1000ms B");
  await page.getByLabel("Pause (ms)").fill("30000");
  for (let count = 0; count < 9; count++) await page.getByRole("button", { name: "Queue pause" }).click();
  await page.getByLabel("Pause (ms)").fill("29800");
  await page.getByRole("button", { name: "Queue pause" }).click();
  await queue(page, "F13");
  await run(page);
  const trace = page.locator("#trace-content");
  await expect(trace.locator(".trace-down").filter({ hasText: "↓ B" })).toContainText("300800 ms");
});
