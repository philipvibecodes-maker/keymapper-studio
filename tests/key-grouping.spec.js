import { expect, test } from "@playwright/test";
import { addKey, editor, newMapping, saveMapping, section } from "./editor-helpers.js";

test("places the config preview below the mapping workspace on wide screens", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const workspace = await page.locator("#workspace").boundingBox();
  const preview = await page.getByRole("region", { name: "keymapper.conf" }).boundingBox();
  expect(preview.y).toBeGreaterThan(workspace.y + workspace.height);
  expect(preview.x).toBeCloseTo(workspace.x);
  expect(preview.width).toBeCloseTo(workspace.width);
});

test("adds simultaneous or held keys and can toggle an existing pair", async ({ page }) => {
  await page.goto("/");
  await newMapping(page, "Key pair choices", "A");
  const input = section(page, "Input");
  const output = section(page, "Output");
  await addKey(input, "B", "chord");
  await addKey(output, "C");
  await addKey(output, "D", "held");
  await saveMapping(page);
  await expect(page.locator("#config-preview")).toContainText("(A B) >> C{D}");

  await page.getByRole("button", { name: "Key pair choices", exact: true }).click();
  await input.getByRole("group", { name: "Key pair" }).getByRole("radio", { name: "Hold first A{B}" }).check();
  await output.getByRole("group", { name: "Key pair" }).getByRole("radio", { name: "Simultaneous (A B)" }).check();
  await saveMapping(page);
  await expect(page.locator("#config-preview")).toContainText("A{B} >> (C D)");
});

test("holds Escape to animate and cancel recording while a tap still records Escape", async ({ page }) => {
  await page.goto("/");
  await newMapping(page, "Escape gestures", "F13");
  const modal = editor(page);
  const record = modal.getByRole("button", { name: "Record output" });
  await record.click();
  await page.keyboard.press("Escape");
  await expect(modal.locator("output")).toHaveText("Escape");
  await expect(modal.locator(".escape-progress")).toBeHidden();
  await modal.getByRole("button", { name: "Use recording" }).click();

  await record.click();
  await page.keyboard.press("KeyA");
  await page.keyboard.down("Escape");
  const progress = modal.locator(".escape-progress");
  await expect(progress).toBeVisible();
  expect(await progress.locator("span").evaluate((node) => node.getAnimations().length)).toBe(1);
  await expect(modal.getByRole("button", { name: "Cancel recording" })).toBeHidden();
  await page.keyboard.down("Escape");
  await expect(modal).toBeVisible();
  await page.keyboard.up("Escape");
  await expect(record).toBeFocused();
  await saveMapping(page);
  await expect(page.locator("#config-preview")).toContainText("F13 >> Escape");
});

test("cancels a simulator recording with Escape and reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Simulator" }).click();
  const record = page.getByRole("button", { name: "Record trial" });
  await record.click();
  await page.keyboard.press("KeyA");
  await page.keyboard.down("Escape");
  const progress = page.locator(".escape-progress");
  await expect(progress).toBeVisible();
  expect(await progress.locator("span").evaluate((node) => node.getAnimations().length)).toBe(0);
  await expect(page.getByRole("button", { name: "Use recording" })).toBeHidden();
  await page.keyboard.up("Escape");
  await expect(record).toBeFocused();
  await expect(page.locator("#trial-keys")).toHaveText("No keys queued");
});
