import { expect, test } from "@playwright/test";
import { addKey, editor, saveMapping, section } from "./editor-helpers.js";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("types Keymapper output and highlights the remapped key as it is held", async ({ page }) => {
  await page.getByRole("button", { name: "Add mapping" }).click();
  await addKey(section(page, "Input"), "A");
  await addKey(section(page, "Output"), "B");
  await saveMapping(page);

  await page.getByRole("button", { name: "Simulator" }).click();
  const field = page.getByLabel("Test typing");
  await field.focus();
  await page.keyboard.down("KeyA");
  const output = page.getByRole("button", { name: "Add B to trial", exact: true });
  await expect(output).toHaveClass(/output-held/);
  await expect(page.getByRole("button", { name: "Add A to trial", exact: true })).not.toHaveClass(/output-held/);
  await expect(field).toHaveValue("b");
  await page.keyboard.up("KeyA");
  await expect(output).toHaveClass(/output-prior/);
  await expect(output).not.toHaveClass(/output-held/);
  await expect(output).toHaveAccessibleDescription("Previously output");

  await page.keyboard.press("Shift+KeyA");
  await page.keyboard.press("KeyC");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Enter");
  await page.keyboard.press("KeyD");
  await expect(field).toHaveValue("bB\nd");
  await expect(output).toHaveClass(/output-prior/);
  await expect(field).toBeFocused();
  await expect(page.locator(".trace")).toContainText("Mapping 1");

  await page.getByRole("button", { name: "Clear text" }).click();
  await expect(field).toHaveValue("");
  await expect(output).not.toHaveClass(/output-prior/);
  await expect(field).toBeFocused();
  await page.keyboard.press("KeyA");
  await expect(field).toHaveValue("b");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Clear text" })).toBeFocused();
});

test("runs delayed output and uses the selected layout in the typing field", async ({ page }) => {
  await page.getByRole("button", { name: "Simulator" }).click();
  await page.getByText("Simulation settings", { exact: true }).click();
  await page.getByLabel("Text layout").selectOption("de");
  await page.getByLabel("Use custom config for this trial").check();
  await page.getByLabel("Trial configuration").fill('F10 >> 500ms "Grüße"');
  const field = page.getByLabel("Test typing");
  await field.focus();
  await page.keyboard.press("KeyY");
  await expect(field).toHaveValue("z");
  await page.keyboard.press("F10");
  await expect(page.locator(".trace")).toContainText("Wait 500 ms");
  await expect(field).toHaveValue("zGrüße");
  await expect(page.locator("#tester-output")).toContainText("Last output");
});

test("keeps live sequence state between taps and honors suppressed output", async ({ page }) => {
  await page.getByRole("button", { name: "Simulator" }).click();
  await page.getByText("Simulation settings", { exact: true }).click();
  await page.getByLabel("Use custom config for this trial").check();
  await page.getByLabel("Trial configuration").fill("ControlLeft{J P} >> X\nQ >>");
  const field = page.getByLabel("Test typing");
  await field.focus();
  await page.keyboard.down("ControlLeft");
  await page.keyboard.press("KeyJ");
  await page.keyboard.press("KeyP");
  await page.keyboard.up("ControlLeft");
  await page.keyboard.press("KeyQ");
  await expect(field).toHaveValue("x");
  await expect(page.locator(".trace")).toContainText("Output suppressed");
});

test("prefills unique editable mapping names and groups timing controls", async ({ page }) => {
  const modal = editor(page);
  const name = modal.getByLabel("Mapping name");
  await page.getByRole("button", { name: "Add mapping" }).click();
  await expect(name).toHaveValue("Mapping 1");
  await expect(section(page, "Input")).toContainText("What you press");
  await expect(section(page, "Output")).toContainText("What Keymapper sends");
  await addKey(section(page, "Input"), "F13");
  const output = section(page, "Output");
  await expect(output.getByRole("button", { name: "Hold key" })).toBeHidden();
  await output.getByText("Timing and release", { exact: true }).click();
  await output.getByRole("button", { name: "Hold key" }).click();
  await output.getByLabel("Hold key").fill("B");
  await saveMapping(page);
  await expect(page.getByRole("button", { name: "Mapping 1", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Add mapping" }).click();
  await expect(name).toHaveValue("Mapping 2");
  await name.fill("Custom name");
  await addKey(section(page, "Input"), "F14");
  await saveMapping(page);
  await expect(page.getByRole("button", { name: "Custom name", exact: true })).toBeVisible();
});
