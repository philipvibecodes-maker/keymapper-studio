import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "keymapperctl", exact: true }).click();
});

test("builds output expressions for literal text in both shells", async ({ page }) => {
  await page.getByLabel("Operation", { exact: true }).selectOption("--type");
  const field = page.getByLabel("Text to type");
  const preview = page.locator("#command-preview");

  await field.fill("--example");
  await expect(preview).toHaveText(`keymapperctl --output '"--example"'`);
  await field.fill(String.raw`a\nb`);
  await expect(preview).toHaveText(String.raw`keymapperctl --output '"a\" "nb"'`);
  await field.fill('a"b');
  await expect(preview).toHaveText(`keymapperctl --output ''"'"'a"b'"'"''`);

  await page.getByLabel("Shell").selectOption("powershell");
  await expect(preview).toHaveText(`keymapperctl --output '''a"b'''`);
  await field.fill("\nA\nB");
  await page.getByRole("button", { name: "Add operation" }).click();
  await expect(field).toHaveValue("\nA\nB");
  await page.getByLabel("Operation", { exact: true }).last().selectOption("--wait");
  await page.getByLabel("Milliseconds").fill("0");
  await expect(preview).toHaveText(String.raw`keymapperctl --output '"\nA\nB"' --wait 0`);
});

test("uses literal output for substitution-shaped text and blocks unsafe notifications", async ({ page }) => {
  const operation = page.getByLabel("Operation", { exact: true });
  await operation.selectOption("--type");
  await page.getByLabel("Text to type").fill("$(placeholder)");
  await expect(page.locator("#command-preview")).toHaveText(`keymapperctl --output '"$(placeholder)"'`);

  await operation.selectOption("--notify");
  await page.getByLabel("Notification").fill("$(placeholder)");
  await expect(page.locator("#command-error")).toContainText("interprets this notification as a Windows command");
  await expect(page.getByRole("button", { name: "Copy command", exact: true })).toBeDisabled();
  await page.getByLabel("Notification").fill("Build is ready");
  await expect(page.locator("#command-preview")).toHaveText("keymapperctl --notify 'Build is ready'");
  await expect(page.getByRole("button", { name: "Copy command", exact: true })).toBeEnabled();
});
