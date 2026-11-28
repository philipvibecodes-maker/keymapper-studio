// SPDX-License-Identifier: GPL-3.0-only
import makeEngine from "./keymapper.mjs";

const stringTypes = Array(7).fill("string");
let engine;

function check(message) {
  if (message) throw new Error(message);
}

self.onmessage = async ({ data }) => {
  try {
    const { config, layout, context, events } = data;
    if (config.length > 65536 || config.includes("\0"))
      throw new Error("Use a configuration under 65,536 characters without null bytes.");
    if (events.length > 4000) throw new Error("Shorten the trial to 4,000 input events or fewer.");
    const fields = [context.windowClass, context.title, context.path, context.device, context.deviceId];
    if (fields.some((field) => field.includes("\0") || field.length > 500))
      throw new Error("Keep each context field under 500 characters without null bytes.");

    const module = await (engine ??= makeEngine());
    check(module.ccall("load_config", "string", stringTypes, [config, layout, ...fields]));
    for (const { key, down, amount, time } of events) {
      check(module.ccall("feed_key", "string", ["string", "number", "number", "number"], [key, Number(down), amount, time]));
    }
    self.postMessage(JSON.parse(module.ccall("finish_trial", "string", [], [])));
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
