import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { addKey, editor, getConfig, newMapping, saveMapping, section } from "./editor-helpers.js";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("records distinct chords and sequences on both sides and downloads the restored draft", async ({ page }, testInfo) => {
  await newMapping(page, "Recorded test");
  await editor(page).getByRole("button", { name: "Record input" }).click();
  await page.keyboard.down("Control");
  await page.keyboard.press("KeyJ");
  await page.keyboard.up("Control");
  await page.keyboard.press("KeyM");
  await editor(page).getByRole("button", { name: "Use recording" }).click();

  await editor(page).getByRole("button", { name: "Record output" }).click();
  await page.keyboard.down("Shift");
  await page.keyboard.press("F2");
  await page.keyboard.up("Shift");
  await page.keyboard.press("Enter");
  await editor(page).getByRole("button", { name: "Use recording" }).click();
  await saveMapping(page);
  await expect(editor(page)).toBeHidden();

  await page.reload();
  await expect(page.getByRole("button", { name: "Recorded test" })).toBeVisible();
  const path = testInfo.outputPath("keymapper.conf");
  const download = await getConfig(page, path);
  expect(download.suggestedFilename()).toBe("keymapper.conf");
  expect(await readFile(path, "utf8")).toContain("(ControlLeft J) M >> (ShiftLeft F2) Enter\n");
});

test("supports picker and manual entry on both sides and discards canceled recordings", async ({ page }) => {
  await newMapping(page, "Picker mapping", "F13");
  await addKey(section(page, "Input"), "A", "held");
  await addKey(section(page, "Output"), "F14");
  await editor(page).getByRole("button", { name: "Record output" }).click();
  await page.keyboard.press("KeyX");
  await editor(page).getByRole("button", { name: "Cancel recording" }).click();
  await saveMapping(page);
  await expect(page.locator("#config-preview")).toContainText("F13{A} >> F14");

  await newMapping(page, "Manual mapping");
  await editor(page).getByLabel("Input entry mode").selectOption("raw");
  await editor(page).getByLabel("Input expression").fill("F15{!200ms}");
  await editor(page).getByLabel("Output entry mode").selectOption("raw");
  await editor(page).getByLabel("Output expression").fill("^Escape");
  await saveMapping(page);
  await expect(page.locator("#config-preview")).toContainText("F15{!200ms} >> ^Escape");
  await page.getByRole("button", { name: "Simulator" }).click();
  await page.getByLabel("Other key").fill("F15");
  await page.getByRole("button", { name: "Queue key" }).click();
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.locator(".trace")).toContainText("Manual mapping");
  await expect(page.locator(".trace")).toContainText("↓ Escape");
});

test("creates and reorders macro steps, then propagates a rename to a mapping", async ({ page }) => {
  await page.getByRole("button", { name: "Macros", exact: true }).click();
  await page.getByRole("button", { name: "New macro" }).click();
  const modal = editor(page);
  await modal.getByLabel("Macro name", { exact: true }).fill("greeting");
  await modal.getByRole("button", { name: "Type text" }).click();
  await modal.getByLabel("Text", { exact: true }).fill("Hello");
  await modal.getByRole("button", { name: "Delay" }).click();
  await modal.getByLabel("Milliseconds").fill("90");
  await modal.getByRole("button", { name: "Move step up" }).last().click();
  await modal.getByRole("button", { name: "Save macro" }).click();
  await expect(page.locator("#config-preview")).toContainText('greeting = 90ms "Hello"');

  await page.getByRole("button", { name: "Mappings", exact: true }).click();
  await newMapping(page, "Send greeting", "F15");
  await section(page, "Output").getByRole("button", { name: "Run macro" }).click();
  await section(page, "Output").getByLabel("Macro", { exact: true }).selectOption({ label: "greeting" });
  await saveMapping(page);
  await page.getByRole("button", { name: "Macros", exact: true }).click();
  const card = page.locator(".macro-card").filter({ hasText: "greeting" });
  await card.getByRole("button", { name: "Edit macro" }).click();
  await modal.getByLabel("Macro name", { exact: true }).fill("welcome");
  await modal.getByRole("button", { name: "Save macro" }).click();
  await expect(page.locator("#config-preview")).toContainText('welcome = 90ms "Hello"');
  await expect(page.locator("#config-preview")).toContainText("F15 >> welcome");
  await page.locator(".macro-card").filter({ hasText: "welcome" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("status").filter({ hasText: "This macro is referenced" })).toBeVisible();
});

test("simulates first-match precedence, release phases, chords, and pass-through", async ({ page }) => {
  await newMapping(page, "Release example", "CapsLock");
  await section(page, "Output").getByText("Timing and release", { exact: true }).click();
  await section(page, "Output").getByRole("button", { name: "On release" }).click();
  await addKey(section(page, "Output"), "B");
  await saveMapping(page);
  await expect(page.getByText("Earlier matching trigger")).toBeVisible();
  await page.getByRole("button", { name: "Move mapping up" }).last().click();
  await page.getByRole("button", { name: "Move mapping up" }).nth(2).click();
  await page.getByRole("button", { name: "Move mapping up" }).nth(1).click();
  await page.getByRole("button", { name: "Simulator" }).click();
  await expect(page.getByRole("button", { name: "Add CapsLock to trial" })).toHaveClass(/mapped/);
  await page.getByRole("button", { name: "Add CapsLock to trial" }).click();
  await page.getByRole("button", { name: "Add P to trial" }).click();
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.locator(".trace")).toContainText("Release example");
  await expect(page.locator(".trace")).toContainText("Release");
  await expect(page.locator(".trace")).toContainText("↓ B");
  await expect(page.locator(".trace")).toContainText("Pass-through");
  await expect(page.getByRole("button", { name: "Add B to trial" })).toHaveClass(/output-prior/);

  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await page.getByLabel("Keyboard entry").selectOption("held");
  await page.getByRole("button", { name: "Add ControlLeft to trial" }).click();
  await page.getByRole("button", { name: "Add K to trial" }).click();
  await page.getByRole("button", { name: "Queue group" }).click();
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.locator(".trace")).toContainText("Quick save");
});

test("builds shell-specific commands and imports key names and scan codes", async ({ page }) => {
  await page.getByRole("button", { name: "keymapperctl" }).click();
  await page.getByLabel("Operation", { exact: true }).selectOption("--set-config");
  const value = "/tmp/A’s 'draft' & $(config).conf";
  await page.getByLabel("Config file path").fill(value);
  await expect(page.locator("#command-preview")).toHaveText(`keymapperctl --set-config '/tmp/A’s '"'"'draft'"'"' & $(config).conf'`);
  await page.getByLabel("Shell").selectOption("powershell");
  await expect(page.locator("#command-preview")).toHaveText("keymapperctl --set-config '/tmp/A’’s ''draft'' & $(config).conf'");
  await page.getByRole("button", { name: "Add operation" }).click();
  await page.getByLabel("Operation", { exact: true }).last().selectOption("--wait");
  await page.getByLabel("Milliseconds").fill("200");
  await expect(page.locator("#command-preview")).toContainText("--wait 200");

  await page.getByLabel("Terminal output").fill("key_name = 'KeyJ'\nscan_code = 0x0024\nsystem = 'Linux'\nscan_code = 0x0199");
  await page.getByRole("button", { name: "Use key name" }).click();
  await expect(section(page, "Input").locator("kbd")).toHaveText("J");
  await editor(page).getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Use scan code" }).last().click();
  await expect(section(page, "Input").locator("kbd")).toHaveText("0x0199");
});

for (const width of [390, 1366]) {
  test(`keeps workspace and hint controls keyboard accessible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    const help = page.getByLabel("About mapping order");
    await help.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Place specific chords", { exact: false })).toBeVisible();
    const add = page.getByRole("button", { name: "Add mapping" });
    await add.focus();
    await page.keyboard.press("Enter");
    await expect(editor(page).getByLabel("Mapping name")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(add).toBeFocused();
    await page.getByRole("button", { name: "Simulator" }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const keyboardKey = page.getByRole("button", { name: "Add Escape to trial" });
    await keyboardKey.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#trial-keys")).toContainText("Esc");
  });
}

test("records a mouse button and a wheel gesture without capturing recorder controls", async ({ page }) => {
  await newMapping(page, "Pointer test");
  const modal = editor(page);
  await modal.getByRole("button", { name: "Record input" }).click();
  await modal.getByLabel("Mouse recording area").click({ button: "right" });
  await modal.getByRole("button", { name: "Use recording" }).click();
  await modal.getByRole("button", { name: "Record output" }).click();
  const pointer = modal.getByLabel("Mouse recording area");
  await pointer.hover();
  await page.mouse.wheel(0, 60);
  await expect(modal.locator("output")).toHaveText("WheelDown");
  await modal.getByRole("button", { name: "Use recording" }).click();
  await saveMapping(page);
  await expect(page.locator("#config-preview")).toContainText("ButtonRight >> WheelDown");
});
