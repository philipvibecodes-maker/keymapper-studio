// SPDX-License-Identifier: GPL-3.0-only
import makeEngine from "./keymapper.mjs";

const stringTypes = Array(7).fill("string");
const keyTypes = ["string", "number", "number", "number"];
let engine;
let origin;
let elapsed = 0;
let timer;

function check(message) {
  if (message) throw new Error(message);
}

function load(module, { config, layout, context }) {
  if (config.length > 65536 || config.includes("\0"))
    throw new Error("Use a configuration under 65,536 characters without null bytes.");
  const fields = [context.windowClass, context.title, context.path, context.device, context.deviceId];
  if (fields.some((field) => field.includes("\0") || field.length > 500))
    throw new Error("Keep each context field under 500 characters without null bytes.");
  check(module.ccall("load_config", "string", stringTypes, [config, layout, ...fields]));
}

function feed(module, { key, down, amount, time }) {
  check(module.ccall("feed_key", "string", keyTypes, [key, Number(down), amount, time]));
}

function fail(error) {
  clearTimeout(timer);
  self.postMessage({ error: error.message });
  self.close();
}

function liveTime() {
  return Math.round(performance.timeOrigin + performance.now() - origin);
}

function reportLive(module, time) {
  clearTimeout(timer);
  elapsed = Math.max(elapsed, time);
  const update = JSON.parse(module.ccall("read_live_trace", "string", ["number"], [elapsed]));
  check(update.error);
  self.postMessage(update);
  if (update.nextTimer !== undefined) {
    timer = setTimeout(() => {
      try {
        reportLive(module, Math.max(update.nextTimer, liveTime()));
      } catch (error) {
        fail(error);
      }
    }, Math.max(0, update.nextTimer - liveTime()));
  }
}

self.onmessage = async ({ data }) => {
  try {
    const module = await (engine ??= makeEngine());
    if (data.type === "live-start") {
      origin = data.origin;
      load(module, data);
      reportLive(module, 0);
    } else if (data.type === "live-key") {
      elapsed = Math.max(elapsed, data.event.time);
      feed(module, { ...data.event, time: elapsed });
      reportLive(module, elapsed);
    } else {
      load(module, data);
      if (data.events.length > 4000) throw new Error("Shorten the trial to 4,000 input events or fewer.");
      for (const event of data.events) feed(module, event);
      self.postMessage(JSON.parse(module.ccall("finish_trial", "string", [], [])));
    }
  } catch (error) {
    fail(error);
  }
};
