import { expect, test } from "@playwright/test";
import { editor, newMapping, saveMapping } from "./editor-helpers.js";

test("records separate taps under a held modifier in both mapping directions", async ({ page }) => {
  await page.goto("/");
  await newMapping(page, "Recorded modifier sequence");
  const modal = editor(page);
  for (const [scope, first, second] of [["input", "K", "S"], ["output", "J", "P"]]) {
    await modal.getByRole("button", { name: `Record ${scope}` }).click();
    await page.keyboard.down("ControlLeft");
    await page.keyboard.press(`Key${first}`);
    await page.keyboard.press(`Key${second}`);
    await page.keyboard.up("ControlLeft");
    await expect(modal.locator("output")).toHaveText(`ControlLeft{${first} ${second}}`);
    await modal.getByRole("button", { name: "Use recording" }).click();
  }
  await saveMapping(page);
  await expect(page.locator("#config-preview")).toContainText("ControlLeft{K S} >> ControlLeft{J P}");
  await page.reload();
  await expect(page.locator("#config-preview")).toContainText("ControlLeft{K S} >> ControlLeft{J P}");
});

test("records overlapping mouse buttons and releases outside the capture area", async ({ page }) => {
  await page.goto("/");
  await newMapping(page, "Mouse chord", "F18");
  const modal = editor(page);
  await modal.getByRole("button", { name: "Record output" }).click();
  await modal.getByLabel("Mouse recording area").hover();
  await page.mouse.down({ button: "left" });
  await page.mouse.down({ button: "right" });
  const bounds = await modal.getByLabel("Mouse recording area").boundingBox();
  await page.mouse.move(bounds.x + 4, bounds.y - 4);
  await page.mouse.up({ button: "right" });
  await page.mouse.up({ button: "left" });
  await page.keyboard.press("KeyJ");
  await expect(modal.locator("output")).toHaveText("(ButtonLeft ButtonRight) J");
  await modal.getByRole("button", { name: "Use recording" }).click();
  await saveMapping(page);
  await expect(page.locator("#config-preview")).toContainText("F18 >> (ButtonLeft ButtonRight) J");
});

test("reports overlapping presses that the visual recorder cannot represent", async ({ page }) => {
  await page.goto("/");
  await newMapping(page, "Rolling keys", "F18");
  const modal = editor(page);
  await modal.getByRole("button", { name: "Record output" }).click();
  await page.keyboard.down("KeyA");
  await page.keyboard.down("KeyB");
  await page.keyboard.up("KeyA");
  await page.keyboard.press("KeyC");
  await page.keyboard.up("KeyB");
  await modal.getByRole("button", { name: "Use recording" }).click();
  await expect(modal.locator("output")).toContainText("overlap in a way the visual recorder cannot save");
  await modal.getByRole("button", { name: "Cancel recording" }).click();
  await expect(modal.locator("output")).toHaveCount(0);
});

test("replays a recorded mouse chord through the Wasm simulator", async ({ page }) => {
  await page.goto("/");
  await newMapping(page, "Simulated mouse chord");
  const modal = editor(page);
  await modal.getByRole("button", { name: "Record input" }).click();
  await modal.getByLabel("Mouse recording area").hover();
  await page.mouse.down({ button: "left" });
  await page.mouse.down({ button: "right" });
  await page.mouse.up({ button: "right" });
  await page.mouse.up({ button: "left" });
  await modal.getByRole("button", { name: "Use recording" }).click();
  await saveMapping(page);

  await page.getByRole("button", { name: "Simulator", exact: true }).click();
  await page.getByRole("button", { name: "Record trial" }).click();
  await page.getByLabel("Mouse recording area").hover();
  await page.mouse.down({ button: "left" });
  await page.mouse.down({ button: "right" });
  await page.mouse.up({ button: "right" });
  await page.mouse.up({ button: "left" });
  await expect(page.locator(".recording output")).toHaveText("4 events · ↑ ButtonLeft");
  await page.getByRole("button", { name: "Use recording" }).click();
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.locator(".trace")).toContainText("Simulated mouse chord · Output suppressed");
});
