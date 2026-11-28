import { expect, test } from "@playwright/test";
import { addKey, editor, newMapping, saveMapping, section } from "./editor-helpers.js";

test("saves independently opened drafts from two tabs and preserves conflicting edits as a copy", async ({ context, page }) => {
  const second = await context.newPage();
  await Promise.all([page.goto("/"), second.goto("/")]);
  await newMapping(page, "First tab edit", "F13");
  await addKey(section(page, "Output"), "A");
  await newMapping(second, "Second tab edit", "F14");
  await addKey(section(second, "Output"), "B");
  await Promise.all([saveMapping(page), saveMapping(second)]);
  await expect(editor(page)).toBeHidden();
  await expect(editor(second)).toBeHidden();

  for (const tab of [page, second]) {
    await expect(tab.getByRole("button", { name: "First tab edit" })).toBeVisible();
    await expect(tab.getByRole("button", { name: "Second tab edit" })).toBeVisible();
    await tab.getByRole("button", { name: "First tab edit" }).click();
  }
  await editor(page).getByLabel("Mapping name").fill("Saved edit");
  await editor(second).getByLabel("Mapping name").fill("Conflicting edit");
  await saveMapping(page);
  await expect(editor(page)).toBeHidden();
  await saveMapping(second);
  await expect(editor(second).getByRole("status")).toContainText("changed in another tab");
  await expect(editor(second).getByLabel("Mapping name")).toHaveValue("Conflicting edit");
  await editor(second).getByRole("button", { name: "Save as copy" }).click();
  await expect(editor(second)).toBeHidden();
  await page.reload();
  await expect(page.getByRole("button", { name: "Saved edit" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Conflicting edit" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Second tab edit" })).toBeVisible();
});

test("keeps the full custom trial draft when switching, reloading, or pasting over the limit", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Simulator", exact: true }).click();
  await page.getByText("Simulation settings", { exact: true }).click();
  const toggle = page.getByLabel("Use custom config for this trial");
  const field = page.getByLabel("Trial configuration");
  await toggle.check();
  await field.fill("A >> Z");
  await toggle.uncheck();
  await toggle.check();
  await expect(field).toHaveValue("A >> Z");

  const large = "# " + "x".repeat(65533) + "\nA >> B\n";
  await field.fill("");
  await field.focus();
  await page.keyboard.insertText(large);
  await expect(field).toHaveValue(large);
  await expect(page.locator("#sim-config-limit")).toBeVisible();
  await page.getByLabel("Other key").fill("A");
  await page.getByRole("button", { name: "Queue key" }).click();
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.locator("#trace-content").getByRole("alert")).toContainText("65,536 characters");
  await page.reload();
  await page.getByRole("button", { name: "Simulator", exact: true }).click();
  await page.getByText("Simulation settings", { exact: true }).click();
  await expect(toggle).toBeChecked();
  await expect(field).toHaveValue(large);
});

test("migrates a saved draft while protecting new edits from a legacy tab", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const input = { mode: "visual", raw: "", steps: [{ type: "keys", keys: ["F15"] }] };
    localStorage.setItem("keymapper-studio-v1", JSON.stringify({
      version: 1, macros: [], mappings: [{ id: "legacy", name: "Legacy edit", input, output: { ...input, steps: [] } }],
    }));
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "Legacy edit" })).toBeVisible();
  await newMapping(page, "New edit", "F16");
  await saveMapping(page);
  await expect(editor(page)).toBeHidden();
  await page.evaluate(() => localStorage.setItem("keymapper-studio-v1", '{"version":1,"macros":[],"mappings":[]}'));
  await page.reload();
  await expect(page.getByRole("button", { name: "Legacy edit" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New edit" })).toBeVisible();
});
