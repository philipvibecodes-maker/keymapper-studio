import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { addKey, editor, getConfig, saveMapping, section } from "./editor-helpers.js";

async function openImport(page) {
  await page.getByRole("button", { name: "Import config", exact: true }).click();
  return page.getByRole("dialog", { name: "Import config" });
}

test("imports a file byte for byte and edits a mapping in its original context", async ({ page }, testInfo) => {
  await page.goto("/");
  const source = [
    "# My config", 'message = "Hello # world"', "F13>>F14   # global",
    'F15 >> "Quoted #; text"', 'F16 >> F17; F18 >> F19', '[title="Terminal"]', "F20 >> F21",
  ].join("\r\n");
  const importer = await openImport(page);
  await importer.getByLabel("Configuration file").setInputFiles({
    name: "keymapper.conf", mimeType: "text/plain", buffer: Buffer.from(source),
  });
  await expect(importer.getByRole("status")).toContainText("3 editable mappings");
  await importer.getByRole("button", { name: "Import config", exact: true }).click();
  await expect(importer).toBeHidden();
  const path = testInfo.outputPath("roundtrip.conf");
  await getConfig(page, path);
  expect(await readFile(path, "utf8")).toBe(source);

  await page.getByRole("button", { name: "Mapping 3", exact: false }).click();
  const output = section(page, "Output");
  await output.getByRole("button", { name: "Remove step" }).click();
  await addKey(output, "F22");
  await saveMapping(page);
  await page.reload();

  await page.getByRole("button", { name: "Add mapping" }).click();
  await addKey(section(page, "Input"), "F23");
  await addKey(section(page, "Output"), "F24");
  await saveMapping(page);
  await getConfig(page, path);
  const updated = await readFile(path, "utf8");
  expect(updated).toContain('F16 >> F17; F18 >> F19\r\nF23 >> F24\r\n[title="Terminal"]\r\nF20 >> F22\r\n');
  expect(updated).toContain("F13>>F14   # global\r\n");
  expect(updated).toContain('F15 >> "Quoted #; text"\r\n');

  await page.getByRole("button", { name: "Simulator", exact: true }).click();
  await page.getByText("Simulation settings", { exact: true }).click();
  await page.getByLabel("Window title").fill("Terminal");
  await page.getByLabel("Other key").fill("F20");
  await page.getByRole("button", { name: "Queue key" }).click();
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.locator(".trace")).toContainText("Mapping 3");
  await expect(page.locator(".trace")).toContainText("↓ F22");
});

test("imports pasted config, preserves includes and restores the previous draft", async ({ page }, testInfo) => {
  await page.goto("/");
  const original = testInfo.outputPath("original.conf");
  await getConfig(page, original);
  const importer = await openImport(page);
  const source = '# Import sample\n@include "other.conf"\n[default]\nA >> B\n';
  await importer.getByLabel("Configuration text").fill(source);
  await expect(importer.getByRole("status")).toContainText("1 editable mapping");
  await importer.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(importer).toBeHidden();
  await expect(page.getByRole("button", { name: "Escape on Caps Lock", exact: true })).toBeVisible();

  await openImport(page);
  await importer.getByLabel("Configuration text").fill(source);
  await importer.getByRole("button", { name: "Import config", exact: true }).click();
  await expect(importer).toBeHidden();
  const path = testInfo.outputPath("include.conf");
  await getConfig(page, path);
  expect(await readFile(path, "utf8")).toBe(source);

  await page.reload();
  await openImport(page);
  await importer.getByRole("button", { name: "Load current source" }).click();
  await expect(importer.getByLabel("Configuration text")).toHaveValue(source);
  await importer.getByRole("button", { name: "Restore previous draft" }).click();
  await expect(importer).toBeHidden();
  await getConfig(page, path);
  expect(await readFile(path, "utf8")).toBe(await readFile(original, "utf8"));
});

test("rejects an unreadable file without changing the current draft", async ({ page }) => {
  await page.goto("/");
  const importer = await openImport(page);
  await importer.getByLabel("Configuration file").setInputFiles({
    name: "keymapper.conf", mimeType: "application/octet-stream", buffer: Buffer.from([0xA0, 0x00]),
  });
  await expect(importer.getByRole("alert")).toContainText("UTF-8");
  await expect(importer.getByRole("button", { name: "Import config", exact: true })).toBeDisabled();
  await importer.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("button", { name: "Escape on Caps Lock", exact: true })).toBeVisible();
});
