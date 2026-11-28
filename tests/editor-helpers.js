export const editor = (page) => page.getByRole("dialog");
export const section = (page, title) => editor(page).locator(".edit-section").filter({ has: page.getByRole("heading", { name: title, exact: true }) });

export async function addKey(area, name, shape = "single") {
  await area.getByLabel("Search keys").fill(name);
  const modes = { single: "Sequence A B", chord: "Simultaneous (A B)", held: "Hold first A{B}" };
  await area.getByRole("group", { name: "Add as" }).getByRole("radio", { name: modes[shape], exact: true }).check();
  await area.getByRole("button", { name: "Add key", exact: true }).click();
}

export async function newMapping(page, name, input) {
  await page.getByRole("button", { name: "Add mapping" }).click();
  await editor(page).getByLabel("Mapping name").fill(name);
  if (input) await addKey(section(page, "Input"), input);
}

export async function saveMapping(page) {
  await editor(page).getByRole("button", { name: "Save mapping" }).click();
}

export async function getConfig(page, path) {
  const pendingDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download config" }).click();
  const download = await pendingDownload;
  if (path) await download.saveAs(path);
  return download;
}
