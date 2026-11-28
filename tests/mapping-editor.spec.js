import { expect, test } from "@playwright/test";
import { editor, section } from "./editor-helpers.js";

test("opens the editor from mapping cells and row padding without intercepting row actions", async ({ page }) => {
  await page.goto("/");
  const row = page.locator(".rule-row").filter({ has: page.getByRole("button", { name: "Escape on Caps Lock", exact: true }) });
  const modal = editor(page);
  for (const cell of [".rule-input kbd", ".mapping-arrow", ".rule-output kbd"]) {
    await row.locator(cell).click();
    await expect(modal.getByLabel("Mapping name")).toHaveValue("Escape on Caps Lock");
    await page.keyboard.press("Escape");
    await expect(modal).toBeHidden();
    await expect(row.getByRole("button", { name: "Escape on Caps Lock", exact: true })).toBeFocused();
  }
  await row.click({ position: { x: 4, y: 4 } });
  await expect(modal).toBeVisible();
  await modal.getByRole("button", { name: "Cancel", exact: true }).click();

  await row.getByRole("button", { name: "Duplicate mapping" }).click();
  await expect(page.getByRole("button", { name: "Escape on Caps Lock (copy)", exact: false })).toBeVisible();
  await expect(modal).toBeHidden();

  await row.getByRole("button", { name: "Escape on Caps Lock", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(modal.getByLabel("Mapping name")).toHaveValue("Escape on Caps Lock");
});

for (const width of [390, 768, 1440]) {
  test(`keeps the input and output editor accessible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: "Add mapping" }).click();
    const input = section(page, "Input");
    const output = section(page, "Output");
    const [left, right] = await Promise.all([input.boundingBox(), output.boundingBox()]);
    if (width === 390) {
      expect(left.x).toBeCloseTo(right.x);
      expect(left.y + left.height).toBeLessThan(right.y);
    } else {
      expect(left.y).toBeCloseTo(right.y);
      expect(left.x + left.width).toBeLessThan(right.x);
    }
    await output.getByLabel("About output", { exact: true }).click();
    const hint = await output.locator("header .hint p").boundingBox();
    expect(hint.x).toBeGreaterThan(right.x);
    expect(hint.x + hint.width).toBeLessThan(right.x + right.width);
    const content = editor(page).locator(".dialog-body");
    expect(await content.evaluate((node) => node.scrollWidth)).toBe(await content.evaluate((node) => node.clientWidth));
  });
}
