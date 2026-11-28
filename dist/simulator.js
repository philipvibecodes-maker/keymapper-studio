const logicalModifiers = { Control: "ControlLeft", Alt: "AltLeft", Shift: "ShiftLeft", Meta: "MetaLeft" };
export const MAX_TRIAL_TIME = 300000;

export function trialEvents(steps) {
  const events = [];
  let time = 0;
  function record(key, down, at) {
    const wheel = key.startsWith("Wheel");
    if (wheel && down) return;
    events.push({ key: logicalModifiers[key] ?? key, down, time: at, amount: wheel ? 120 : 0 });
  }
  for (const step of steps) {
    if (step.type === "wait") {
      time += step.ms;
      continue;
    }
    if (step.type === "recording") {
      for (const event of step.events) record(event.key, event.down, time + event.time);
      time += (step.events.at(-1)?.time ?? 0) + 20;
      continue;
    }
    const held = step.shape === "held" && step.keys.length > 1;
    for (const [index, name] of step.keys.entries()) record(name, true, time + index);
    time += step.keys.length - 1 + (step.ms ?? 35);
    for (const name of [...step.keys].reverse()) {
      record(name, false, time);
      if (held) time++;
    }
    time += 20;
  }
  if (time > MAX_TRIAL_TIME) throw new Error("Keep the trial under five minutes.");
  return events;
}

export function runKeymapper(config, layout, context, steps) {
  const events = trialEvents(steps);
  if (!events.length) return Promise.reject(new Error("Queue or record at least one key."));
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./engine/worker.js", import.meta.url), { type: "module" });
    const timeout = setTimeout(() => finish(new Error("Keymapper took too long. Try a shorter configuration or trial.")), 8000);
    function finish(error, events) {
      clearTimeout(timeout);
      worker.terminate();
      if (error) reject(error);
      else resolve(events);
    }
    worker.onmessage = ({ data }) => finish(data.error ? new Error(data.error) : null, data.events);
    worker.onerror = () => finish(new Error("The Keymapper engine could not load. Reload the site and try again."));
    worker.postMessage({ config, layout, context, events });
  });
}

export function openKeymapperTester(config, layout, context, onEvents, onError) {
  const worker = new Worker(new URL("./engine/worker.js", import.meta.url), { type: "module" });
  const start = performance.now();
  const timeout = setTimeout(() => fail("Keymapper took too long to start."), 8000);
  function close() {
    clearTimeout(timeout);
    worker.terminate();
  }
  function fail(message) {
    close();
    onError(message);
  }
  worker.onmessage = ({ data }) => {
    clearTimeout(timeout);
    if (data.error) fail(data.error);
    else onEvents(data.events);
  };
  worker.onerror = () => fail("The Keymapper engine could not load. Reload the site and try again.");
  worker.postMessage({ type: "live-start", origin: performance.timeOrigin + start, config, layout, context });
  return {
    key(name, down) {
      worker.postMessage({
        type: "live-key",
        event: { key: name, down, amount: 0, time: Math.round(performance.now() - start) },
      });
    },
    close,
  };
}

export function applyTesterOutput(field, name, point, held) {
  const control = held.has("ControlLeft") || held.has("ControlRight");
  if (control && name === "A") {
    field.setSelectionRange(0, field.value.length);
    return;
  }
  if (control || ["AltLeft", "MetaLeft", "MetaRight"].some((key) => held.has(key))) return;

  const { value, selectionStart: start, selectionEnd: end } = field;
  if (point) {
    field.setRangeText(String.fromCodePoint(point), start, end, "end");
  } else if (name === "Backspace" || name === "Delete") {
    if (start !== end) field.setRangeText("", start, end, "end");
    else if (name === "Backspace" && start > 0) {
      const previous = Array.from(value.slice(Math.max(0, start - 2), start)).at(-1);
      field.setRangeText("", start - previous.length, start, "end");
    } else if (name === "Delete" && end < value.length) {
      field.setRangeText("", start, end + String.fromCodePoint(value.codePointAt(end)).length, "end");
    }
  } else if (name === "ArrowLeft" || name === "ArrowRight") {
    const left = name === "ArrowLeft";
    const offset = left ? start : end;
    const position = start !== end ? offset : Math.min(value.length, Math.max(0, offset + (left ? -1 : 1)));
    field.setSelectionRange(position, position);
  } else if (name === "Home" || name === "End") {
    const newline = name === "Home" ? value.lastIndexOf("\n", start - 1) : value.indexOf("\n", end);
    const position = name === "Home" ? (start === 0 ? 0 : newline + 1) : (newline < 0 ? value.length : newline);
    field.setSelectionRange(position, position);
  }
}
