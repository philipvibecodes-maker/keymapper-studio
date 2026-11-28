import { execFile, spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import { addKey, editor, getConfig, newMapping, saveMapping, section } from "./editor-helpers.js";

const exec = promisify(execFile);
const run = (program, args) => exec(program, args, { timeout: 5000, maxBuffer: 16384 });
async function runCtl(program, args) {
  try {
    await run(program, args);
  } catch (error) {
    // 5.8.1 reports successful generic requests as KeyState::Up (exit 1).
    // Check what the daemon actually sends instead of relying on this status.
    if (error.code !== 1) throw new Error(`keymapperctl returned status ${error.code}`, { cause: error });
  }
}

const admin = (...args) => run("systemd-run", ["--user", "--wait", "--pipe", "--collect", "--quiet", "/usr/bin/sudo", "-n", ...args]);

async function command(page, flag, argument) {
  await page.getByLabel("Operation", { exact: true }).selectOption(flag);
  const labels = { "--input": "Input expression", "--type": "Text to type", "--set-config": "Config file path" };
  await page.getByLabel(labels[flag]).fill(argument);
  return page.locator("#command-preview").textContent();
}

async function macroFixture(page) {
  await page.getByRole("button", { name: "Macros", exact: true }).click();
  await page.getByRole("button", { name: "New macro" }).click();
  const area = editor(page);
  await area.getByLabel("Macro name", { exact: true }).fill("nativeDelay");
  await addKey(area, "C");
  await area.getByRole("button", { name: "Delay" }).click();
  await area.getByLabel("Milliseconds").fill("160");
  await addKey(area, "D");
  await area.getByRole("button", { name: "Save macro" }).click();
  await page.getByRole("button", { name: "Mappings", exact: true }).click();
}

test("Keymapper 5.8.1 loads the downloaded config and sends real Linux keyboard events", async ({ page }) => {
  const initial = await run("systemctl", ["show", "keymapperd.service", "-p", "ActiveState", "--value"]);
  expect(initial.stdout.trim(), "Use an idle Keymapper daemon for the isolated test").toBe("inactive");

  await page.goto("/");
  await macroFixture(page);
  await newMapping(page, "Native remap", "F13");
  await addKey(section(page, "Output"), "A");
  await saveMapping(page);
  await newMapping(page, "Native chord", "ControlLeft");
  await addKey(section(page, "Input"), "F14", "held");
  await addKey(section(page, "Output"), "B");
  await saveMapping(page);
  await newMapping(page, "Native macro", "F15");
  await section(page, "Output").getByRole("button", { name: "Run macro" }).click();
  await section(page, "Output").getByLabel("Macro", { exact: true }).selectOption({ label: "nativeDelay" });
  await saveMapping(page);
  await newMapping(page, "Native release", "F16");
  await addKey(section(page, "Output"), "F6");
  await section(page, "Output").getByText("Timing and release", { exact: true }).click();
  await section(page, "Output").getByRole("button", { name: "On release" }).click();
  await addKey(section(page, "Output"), "E");
  await saveMapping(page);
  await newMapping(page, "Native suppression", "F17");
  await saveMapping(page);
  await newMapping(page, "Native recorded sequence", "F18");
  const modal = editor(page);
  await modal.getByRole("button", { name: "Record output" }).click();
  await page.keyboard.down("ControlLeft");
  await page.keyboard.press("KeyK");
  await page.keyboard.press("KeyS");
  await page.keyboard.up("ControlLeft");
  await modal.getByRole("button", { name: "Use recording" }).click();
  await saveMapping(page);
  await newMapping(page, "Native recorded mouse chord");
  await modal.getByRole("button", { name: "Record input" }).click();
  await modal.getByLabel("Mouse recording area").hover();
  await page.mouse.down({ button: "left" });
  await page.mouse.down({ button: "right" });
  await page.mouse.up({ button: "right" });
  await page.mouse.up({ button: "left" });
  await modal.getByRole("button", { name: "Use recording" }).click();
  await addKey(section(page, "Output"), "J");
  await saveMapping(page);
  await newMapping(page, "Native media controls", "MediaTrackNext");
  await addKey(section(page, "Output"), "AudioVolumeUp");
  await saveMapping(page);
  await newMapping(page, "Native any-order chord", "F19");
  await addKey(section(page, "Input"), "F20", "chord");
  await addKey(section(page, "Output"), "D");
  await saveMapping(page);
  await expect(editor(page)).toBeHidden();

  const directory = await mkdtemp(join(tmpdir(), "keymapper-studio-"));
  let client;
  let clientExit;
  let monitor;
  let monitorExit;
  let daemonStarted = false;
  let log = "";
  try {
    const exportPath = join(directory, "keymapper.conf");
    const wrapperPath = join(directory, "isolated.conf");
    const bootstrapPath = join(directory, "safe-start.conf");
    await getConfig(page, exportPath);
    await writeFile(wrapperPath, `@skip-device /.*/\n@include "${exportPath}"\n`);
    // Keep mouse handling enabled across the config switch so the daemon
    // does not reconnect and replace the virtual keyboard under the observer.
    await writeFile(bootstrapPath, "@skip-device /.*/\nButtonLeft >> F24\n");
    await run("keymapper", ["--no-tray", "--no-notify", "--check", "-c", wrapperPath]);

    const cases = [
      ["F13", [30], "Native remap", ["↓ A"]],
      ["ControlLeft{F14}", [48], "Native chord", ["↓ B"]],
      ["F15", [46, 32], "Native macro", ["↓ C", "Wait 160 ms", "↓ D"]],
      ["F16", [64, 18], "Native release", ["↓ F6", "↓ E"]],
      ["F17", [], "Native suppression", ["Output suppressed"]],
      ["F18", [29, 37, 31], "Native recorded sequence", ["↓ ControlLeft", "↓ K", "↑ K", "↓ S"]],
      ["(ButtonLeft ButtonRight)", [36], "Native recorded mouse chord", ["↓ J"]],
      ["MediaTrackNext", [115], "Native media controls", ["↓ AudioVolumeUp"]],
      ["(F19 F20)", [32], "Native any-order chord", ["↓ D"]],
      ["(F20 F19)", [32], "Native any-order chord", ["↓ D"]],
    ];
    await page.getByRole("button", { name: "Simulator" }).click();
    for (const [trigger, , name, expectedTrace] of cases) {
      await page.getByRole("button", { name: "Clear", exact: true }).click();
      const entryMode = trigger.includes("{") ? "held" : trigger.startsWith("(") ? "chord" : "single";
      await page.getByLabel("Keyboard entry").selectOption(entryMode);
      for (const part of trigger.split(/[{}()\s]+/).filter(Boolean)) {
        await page.getByLabel("Other key").fill(part);
        await page.getByRole("button", { name: "Queue key" }).click();
      }
      await page.getByRole("button", { name: "Run simulation" }).click();
      const trace = page.locator(".trace");
      await expect(trace).toContainText(name);
      for (const line of expectedTrace) await expect(trace).toContainText(line);
      if (trigger === "F16") await expect(trace.getByText("Release", { exact: true })).toHaveCount(2);
    }
    await page.getByRole("button", { name: "keymapperctl" }).click();
    const loadCommand = await command(page, "--set-config", wrapperPath);
    for (const entry of cases) entry.push(await command(page, "--input", entry[0]));
    const literalCases = [];
    for (const value of ['a"b', "a'b", String.raw`a\nb`, "--ab", "a\nb"]) {
      literalCases.push([value, await command(page, "--type", value)]);
    }

    const originalConfig = await readFile(exportPath);
    await page.getByRole("button", { name: "Mappings", exact: true }).click();
    await page.getByRole("button", { name: "Import config", exact: true }).click();
    const importer = page.getByRole("dialog", { name: "Import config" });
    await importer.getByLabel("Configuration file").setInputFiles(exportPath);
    await importer.getByRole("button", { name: "Import config", exact: true }).click();
    await expect(importer).toBeHidden();
    await getConfig(page, exportPath);
    expect(await readFile(exportPath)).toEqual(originalConfig);
    await run("keymapper", ["--no-tray", "--no-notify", "--check", "-c", wrapperPath]);

    await admin("/usr/bin/systemctl", "start", "keymapperd.service");
    daemonStarted = true;
    client = spawn("keymapper", ["--no-tray", "--no-notify", "-v", "-c", bootstrapPath], { stdio: ["ignore", "pipe", "pipe"] });
    client.stdout.on("data", (chunk) => { log += chunk; });
    client.stderr.on("data", (chunk) => { log += chunk; });
    clientExit = new Promise((resolve, reject) => {
      client.once("exit", resolve);
      client.once("error", reject);
    });
    try {
      await expect.poll(async () => {
        try { await runCtl("bash", ["-c", loadCommand]); return true; }
        catch { return false; }
      }, { message: "The command builder loads the exported config through the running client" }).toBe(true);
    } catch (error) {
      throw new Error(`Keymapper client could not load the export.\n${log}`, { cause: error });
    }

    const script = fileURLToPath(new URL("./observe-keymapper.py", import.meta.url));
    monitor = spawn("systemd-run", ["--user", "--wait", "--pipe", "--collect", "--quiet", "/usr/bin/sudo", "-n", "/usr/bin/python3", "-I", script], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    monitorExit = new Promise((resolve) => monitor.once("close", resolve));
    const events = [];
    let ready = false;
    let monitorLog = "";
    monitor.stderr.on("data", (chunk) => { monitorLog += chunk; });
    createInterface({ input: monitor.stdout }).on("line", (line) => {
      const event = JSON.parse(line);
      if (event.ready) ready = true;
      else events.push(event);
    });
    try {
      await expect.poll(() => ready, { timeout: 7000 }).toBe(true);
    } catch (error) {
      throw new Error(`Could not observe Keymapper's virtual keyboard.\n${monitorLog}\n${log}`, { cause: error });
    }

    // Keep one control connection open. The Z release marks each batch,
    // with time for the delayed macro to finish before its marker.
    const operations = [...cases.map((entry) => entry[4]), ...literalCases.map((entry) => entry[1])];
    const requests = operations.map((operation) => operation.slice("keymapperctl ".length));
    try {
      await runCtl("bash", ["-c", `keymapperctl --timeout 1200 ${requests.join(" --wait 250 --output Z ")} --wait 250 --output Z`]);
    } catch (error) {
      throw new Error(`Native control failed.\n${log}`, { cause: error });
    }
    await expect.poll(() => events.filter(({ code, value }) => code === 44 && value === 0).length).toBe(operations.length);
    const batches = [];
    let start = 0;
    for (const [index, { code, value }] of events.entries()) {
      if (code === 44 && value === 0) {
        batches.push(events.slice(start, index + 1));
        start = index + 1;
      }
    }

    for (const [index, [trigger, output]] of cases.entries()) {
      const batch = batches[index];
      const downs = batch.filter(({ value }) => value === 1);
      expect(downs.map(({ code }) => code), trigger).toEqual([...output, 44]);
      if (trigger === "F15") expect(downs[1].ms - downs[0].ms).toBeGreaterThanOrEqual(120);
      if (trigger === "F16") {
        expect(batch.map(({ code, value }) => [code, value])).toEqual([[64, 1], [64, 0], [18, 1], [18, 0], [44, 1], [44, 0]]);
      }
      if (trigger === "F18") {
        const keyOrder = batch.filter(({ code }) => code !== 44).map(({ code, value }) => [code, value]);
        expect(keyOrder.slice(0, 4)).toEqual([[29, 1], [37, 1], [37, 0], [31, 1]]);
        expect(keyOrder.slice(4)).toContainEqual([29, 0]);
      }
      process.stdout.write(`${trigger} → ${output.length ? output.join(", ") : "suppressed"} (Linux key codes)\n`);
    }

    // The NUC test session uses a US layout. Decode the emitted physical keys,
    // including Shift, to distinguish a double quote from an apostrophe.
    const us = { 30: "aA", 48: "bB", 40: "'\"", 43: "\\|", 49: "nN", 12: "-_", 28: "\n\n" };
    for (const [index, [value]] of literalCases.entries()) {
      let shift = false;
      let typed = "";
      for (const event of batches[cases.length + index]) {
        if (event.code === 44) break;
        if (event.code === 42 || event.code === 54) shift = event.value !== 0;
        else if (event.value === 1) typed += us[event.code]?.[Number(shift)] ?? "?";
      }
      expect(typed).toBe(value);
      process.stdout.write(`Typed literally: ${JSON.stringify(value)}\n`);
    }
  } finally {
    if (client) {
      client.kill("SIGTERM");
      await clientExit;
    }
    if (daemonStarted) await admin("/usr/bin/systemctl", "stop", "keymapperd.service");
    if (monitor) {
      monitor.kill("SIGTERM");
      await monitorExit;
    }
    await rm(directory, { recursive: true });
  }
});
