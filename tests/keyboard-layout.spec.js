import { expect, test } from "@playwright/test";

const key = (page, name) => page.getByRole("button", { name: `Add ${name} to trial`, exact: true });

test("lays out the ANSI 104-key keyboard with separate arrows and number pad", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.goto("/");
  await page.getByRole("button", { name: "Simulator", exact: true }).click();
  const keyboard = page.getByRole("region", { name: "Full-size keyboard" });
  await expect(keyboard.locator(".keyboard-block").getByRole("button")).toHaveCount(104);
  const arrows = page.getByRole("group", { name: "Navigation and arrows" });
  const numpad = page.getByRole("group", { name: "Numeric keypad" });
  const [up, left, down, right, shift, pad7, padEnter, padPlus, pageDown] = await Promise.all([
    key(arrows, "ArrowUp").boundingBox(), key(arrows, "ArrowLeft").boundingBox(),
    key(arrows, "ArrowDown").boundingBox(), key(arrows, "ArrowRight").boundingBox(),
    key(page, "ShiftRight").boundingBox(), key(numpad, "Numpad7").boundingBox(),
    key(numpad, "NumpadEnter").boundingBox(), key(numpad, "NumpadAdd").boundingBox(),
    key(arrows, "PageDown").boundingBox(),
  ]);
  expect(up.x).toBeCloseTo(down.x);
  expect(up.y).toBeCloseTo(shift.y);
  expect(up.x).toBeGreaterThan(shift.x + shift.width);
  expect(up.y).toBeLessThan(down.y);
  expect(left.x).toBeLessThan(down.x);
  expect(right.x).toBeGreaterThan(down.x);
  expect(left.y).toBeCloseTo(down.y);
  expect(right.y).toBeCloseTo(down.y);
  expect(padEnter.height).toBeGreaterThan(pad7.height * 2);
  expect(padEnter.x).toBeCloseTo(padPlus.x);
  expect(pad7.x).toBeGreaterThan(pageDown.x + pageDown.width);
});

test("hides trigger markers independently from output and remembers the choice", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Simulator", exact: true }).click();
  const showTriggers = page.getByRole("checkbox", { name: "Show mapping triggers" });
  const capsLock = key(page, "CapsLock");
  const escape = key(page, "Escape");
  await expect(showTriggers).toBeChecked();
  await expect(capsLock).toHaveClass(/mapped/);
  await page.getByLabel("Test typing").focus();
  await page.keyboard.press("CapsLock");
  await expect(escape).toHaveClass(/output-prior/);
  await showTriggers.uncheck();
  await expect(capsLock).not.toHaveClass(/mapped/);
  await expect(escape).toHaveClass(/output-prior/);
  await page.reload();
  await page.getByRole("button", { name: "Simulator", exact: true }).click();
  await expect(showTriggers).not.toBeChecked();
  await expect(capsLock).not.toHaveClass(/mapped/);
  await showTriggers.check();
  await expect(capsLock).toHaveClass(/mapped/);
});

test("keeps the number pad usable on narrow screens and highlights its queued output", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Simulator", exact: true }).click();
  const keyboard = page.getByRole("region", { name: "Full-size keyboard" });
  expect(await keyboard.evaluate((node) => node.scrollWidth)).toBeGreaterThan(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await key(page, "Numpad7").click();
  await expect(page.locator("#trial-keys")).toContainText("Numpad7");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(key(page, "Numpad7")).toHaveClass(/output-prior/);
  await expect(key(page, "Numpad7")).not.toHaveClass(/output-held/);
});

test("queues media controls and highlights the Keymapper output", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Simulator", exact: true }).click();
  await page.getByText("Simulation settings", { exact: true }).click();
  await page.getByLabel("Use custom config for this trial").check();
  await page.getByLabel("Trial configuration").fill("MediaTrackNext >> 0x73");
  const media = page.getByRole("group", { name: "Media keys" });
  await expect(media.getByRole("button")).toHaveCount(7);
  const next = key(media, "MediaTrackNext");
  const volumeUp = key(media, "AudioVolumeUp");

  await next.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#trial-keys")).toContainText("MediaTrackNext");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.locator(".trace")).toContainText("↓ AudioVolumeUp");
  await expect(volumeUp).toHaveClass(/output-prior/);
  await expect(next).not.toHaveClass(/output-prior/);
});
