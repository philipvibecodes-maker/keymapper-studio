import { expect, test } from "@playwright/test";
import { addKey, editor, newMapping, saveMapping, section } from "./editor-helpers.js";

test.beforeEach(async ({ page }) => page.goto("/"));

test("rejects invalid scan codes and highlights the physical key for a valid scan code", async ({ page }) => {
  await newMapping(page, "B by scan code");
  const input = section(page, "Input");
  for (const value of ["0x0", "0xF000", "65535", "08"]) {
    await input.getByLabel("Search keys").fill(value);
    await input.getByRole("button", { name: "Add key", exact: true }).click();
    await expect(editor(page).getByRole("status")).toContainText("Choose a known Keymapper key");
  }
  await addKey(input, "0x0030");
  await addKey(section(page, "Output"), "L");
  await saveMapping(page);
  await expect(page.locator("#config-preview")).toContainText("0x0030 >> L");
  await page.getByRole("button", { name: "Simulator", exact: true }).click();
  const physicalKey = page.getByRole("button", { name: "Add B to trial", exact: true });
  await expect(physicalKey).toHaveClass(/\bmapped\b/);
  await physicalKey.click();
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.locator("#trace-content")).toContainText("B by scan code");
});

test("does not report a shorter prefix as shadowing a sequence that can still fire", async ({ page }) => {
  await newMapping(page, "Single A", "A");
  await addKey(section(page, "Output"), "X");
  await saveMapping(page);
  await newMapping(page, "A then B", "A");
  await addKey(section(page, "Input"), "B");
  await addKey(section(page, "Output"), "Y");
  await saveMapping(page);
  const rule = page.getByRole("button", { name: "A then B", exact: true });
  await expect(rule).toBeVisible();
  await page.getByRole("button", { name: "Simulator", exact: true }).click();
  await page.getByRole("button", { name: "Record trial" }).click();
  await page.keyboard.down("KeyA");
  await page.keyboard.press("KeyB");
  await page.keyboard.up("KeyA");
  await page.getByRole("button", { name: "Use recording" }).click();
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.locator("#trace-content")).toContainText("A then B");
});

test("keeps the moved item focused during keyboard reordering", async ({ page }) => {
  const row = page.locator(".rule-row").filter({ hasText: "Insert sign-off" });
  const move = row.getByRole("button", { name: "Move mapping up" });
  await move.press("Enter");
  await expect(move).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(row.getByRole("button", { name: "Insert sign-off" })).toBeFocused();

  await page.getByRole("button", { name: "Macros", exact: true }).click();
  await page.getByRole("button", { name: "Edit macro" }).click();
  await editor(page).getByRole("button", { name: "Move step up" }).last().press("Enter");
  await expect(editor(page).locator(".step-row").first()).toBeFocused();
  await editor(page).getByRole("button", { name: "Cancel", exact: true }).click();

  await page.getByRole("button", { name: "keymapperctl", exact: true }).click();
  await page.getByRole("button", { name: "Add operation" }).click();
  await page.getByRole("button", { name: "Move operation up" }).last().press("Enter");
  await expect(page.getByLabel("Operation", { exact: true }).first()).toBeFocused();
});

test("keeps the custom-config help inside a narrow viewport", async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 850 });
    await page.getByRole("button", { name: "Simulator", exact: true }).click();
    const settings = page.getByText("Simulation settings", { exact: true });
    if (!(await page.locator("#sim-options").getAttribute("open") === "")) await settings.click();
    const help = page.getByLabel("About custom config");
    if (!(await help.locator("..").getAttribute("open") === "")) await help.press("Enter");
    const hint = page.getByText("Paste a full config", { exact: false });
    await expect(hint).toBeVisible();
    const { x, width: hintWidth } = await hint.boundingBox();
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + hintWidth).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test("allows older invalid scan-code mappings to be repaired individually", async ({ page }) => {
  await page.evaluate(() => {
    const expr = (name) => ({ mode: "visual", raw: "", steps: [{ type: "keys", keys: [name] }] });
    const mapping = (id, input) => ({ id, name: id, input: expr(input), output: expr("A") });
    localStorage.setItem("keymapper-studio-v2", JSON.stringify({ version: 1, macros: [], mappings: [
      mapping("Legacy first", "0x0"), mapping("Legacy second", "0xF000"),
    ] }));
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "Download config" })).toBeDisabled();
  for (const [label, replacement] of [["Legacy first", "F13"], ["Legacy second", "F14"]]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    const input = section(page, "Input");
    await input.getByRole("button", { name: "Remove step" }).click();
    await addKey(input, replacement);
    await saveMapping(page);
    await expect(editor(page)).toBeHidden();
  }
  await expect(page.locator("#config-preview")).toContainText("F14 >> A");
  await expect(page.getByRole("button", { name: "Download config" })).toBeEnabled();
});
