export const uid = () => crypto.randomUUID();
export const key = (value) => ({ type: "keys", keys: [value] });

export const keyboard = [
  "Escape F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 Delete",
  "Backquote 1 2 3 4 5 6 7 8 9 0 Minus Equal Backspace",
  "Tab Q W E R T Y U I O P BracketLeft BracketRight Backslash",
  "CapsLock A S D F G H J K L Semicolon Quote Enter",
  "ShiftLeft Z X C V B N M Comma Period Slash ShiftRight ArrowUp",
  "ControlLeft MetaLeft AltLeft Space AltRight MetaRight ControlRight ArrowLeft ArrowDown ArrowRight",
].map((row) => row.split(" "));

const extras = "Insert Home End PageUp PageDown PrintScreen ScrollLock Pause ContextMenu NumLock Numpad0 Numpad1 Numpad2 Numpad3 Numpad4 Numpad5 Numpad6 Numpad7 Numpad8 Numpad9 NumpadAdd NumpadSubtract NumpadMultiply NumpadDivide NumpadDecimal NumpadEnter AudioVolumeMute AudioVolumeUp AudioVolumeDown MediaPlayPause MediaStop MediaTrackNext MediaTrackPrevious ButtonLeft ButtonRight ButtonMiddle ButtonBack ButtonForward WheelUp WheelDown WheelLeft WheelRight IntlBackslash IntlRo IntlYen Convert NonConvert KanaMode";
const modifiers = ["Shift", "Control", "Alt", "Meta"];
export const keys = [...new Set([
  ...keyboard.flat(), ...extras.split(" "), ...modifiers,
  ...Array.from({ length: 12 }, (_, i) => `F${i + 13}`),
  ...Array.from({ length: 256 }, (_, i) => `Virtual${i}`),
])];
export const labels = {
  Escape: "Esc", Backquote: "`", Backspace: "Backspace", Minus: "−", Equal: "=",
  CapsLock: "Caps Lock", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";",
  Quote: "'", Comma: ",", Period: ".", Slash: "/", ControlLeft: "Ctrl", ControlRight: "Ctrl",
  Control: "Ctrl", MetaLeft: "Meta", MetaRight: "Meta", AltLeft: "Alt", AltRight: "Alt",
  ShiftLeft: "Shift", ShiftRight: "Shift", ArrowUp: "↑", ArrowLeft: "←", ArrowDown: "↓", ArrowRight: "→",
};
export const canonicalKey = (name) => /^(Key[A-Z]|Digit[0-9])$/.test(name) ? name.at(-1) : name;
const keySet = new Set(keys);
export const isKey = (name) => keySet.has(canonicalKey(name)) || /^(0x[0-9a-fA-F]{1,4}|[0-9]{1,5})$/.test(name) && Number(name) <= 65535;
export const eventKey = (event) => {
  const code = event.code || event.key;
  const name = canonicalKey(code);
  return isKey(name) ? name : null;
};

export const expression = (steps) => ({ mode: "visual", steps, raw: "" });
export function initialState() {
  const macro = { id: uid(), name: "signoff", steps: [key("Enter"), { type: "text", value: "Thanks!" }] };
  return {
    version: 1,
    macros: [macro],
    mappings: [
      { id: uid(), name: "Escape on Caps Lock", input: expression([key("CapsLock")]), output: expression([key("Escape")]) },
      { id: uid(), name: "Quick save", input: expression([{ type: "keys", keys: ["Control", "K"], shape: "held" }]), output: expression([{ type: "keys", keys: ["Control", "S"], shape: "held" }]) },
      { id: uid(), name: "Insert sign-off", input: expression([key("F8")]), output: expression([{ type: "macro", id: macro.id }]) },
    ],
  };
}

const builtins = new Set("repeat length default apply add sub mul div mod min max getenv".split(" "));
export const validMacroName = (name) => /^[a-z][a-zA-Z0-9_]*$/.test(name) && !builtins.has(name);

function textExpression(text, macroNames) {
  if (!text || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text)) {
    throw new Error("Enter text without unsupported control characters.");
  }
  const literals = [];
  let chunk = "";
  const emit = () => {
    if (!chunk) return;
    const quote = chunk.includes('"') ? "'" : '"';
    literals.push(quote + chunk.replaceAll("\r\n", "\n").replaceAll("\r", "\\r").replaceAll("\n", "\\n").replaceAll("\t", "\\t") + quote);
    chunk = "";
  };
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"' && chunk.includes("'") || char === "'" && chunk.includes('"')) emit();
    chunk += char;
    const reference = char === "$" && text.slice(index + 1).match(/^(?:\{([\w]+)\}|([\w]+))/);
    if (char === "\\" && /[nrt]/.test(text[index + 1] ?? "") || reference && macroNames.has(reference[1] ?? reference[2])) emit();
  }
  emit();
  return literals.join(" ");
}

export function stepText(step, macros = []) {
  const validKeys = (list) => list.length && list.every(isKey);
  if (step.type === "keys") {
    if (!validKeys(step.keys)) throw new Error("Choose valid Keymapper keys.");
    const names = step.keys.map(canonicalKey);
    if (step.shape === "held" && names.length > 1) {
      const held = names.slice(0, -1);
      return `${held.length === 1 ? held[0] : `(${held.join(" ")})`}{${names.at(-1)}}`;
    }
    return names.length === 1 ? names[0] : `(${names.join(" ")})`;
  }
  if (["wait", "hold"].includes(step.type)) {
    const time = Number(step.ms);
    if (!Number.isInteger(time) || time < 1 || time > 65535) throw new Error("Enter a duration from 1 to 65535 milliseconds.");
    if (step.type === "wait") return `${time}ms`;
    if (!isKey(step.key)) throw new Error("Choose a valid key to hold.");
    return `${canonicalKey(step.key)}{${time}ms}`;
  }
  if (step.type === "break") return "^";
  if (step.type === "text") return textExpression(step.value, new Set(macros.map(({ name }) => name)));
  if (step.type === "macro") {
    const macro = macros.find(({ id }) => id === step.id);
    if (!macro) throw new Error("Choose an existing macro.");
    return macro.name;
  }
  throw new Error("Choose a supported step.");
}

export const approximate = (expr) => expr.mode === "raw";

export function expressionText(expr, macros, input = false) {
  if (expr.mode === "visual") {
    if (input && !expr.steps.length) throw new Error("Add at least one trigger key.");
    if (input && expr.steps.some(({ type }) => type !== "keys")) throw new Error("Trigger steps must contain keys.");
    const expanded = expr.steps.flatMap((step) => step.type === "macro" ? macros.find(({ id }) => id === step.id)?.steps ?? [step] : [step]);
    if (expanded.filter(({ type }) => type === "break").length > 1) throw new Error("Use one release marker per output.");
    return expr.steps.map((step) => stepText(step, macros)).join(" ");
  }
  const text = expr.raw.trim();
  if (input && !text) throw new Error("Enter a trigger expression.");
  if (/[\r\n\u0000]/.test(expr.raw)) throw new Error("Enter a single-line expression.");
  if (text.endsWith("\\")) throw new Error("Remove the trailing line continuation.");
  return text;
}

export function configText(state) {
  const names = new Set();
  const macros = state.macros.map((macro) => {
    if (!validMacroName(macro.name) || names.has(macro.name)) throw new Error("Use unique macro names beginning with a lowercase letter.");
    names.add(macro.name);
    if (!macro.steps.length) throw new Error(`Add steps to ${macro.name}.`);
    return `${macro.name} = ${expressionText(expression(macro.steps), state.macros)}`;
  });
  const mappings = state.mappings.map((rule) => {
    const lhs = expressionText(rule.input, state.macros, true);
    const rhs = expressionText(rule.output, state.macros);
    return rhs ? `${lhs} >> ${rhs}` : `${lhs} >>`;
  });
  return ["# Generated by Keymapper Studio", ...macros, ...(macros.length ? [""] : []), ...mappings].join("\n") + "\n";
}

function matchesKey(expected, actual) {
  return expected === actual || modifiers.includes(expected) && [`${expected}Left`, `${expected}Right`].includes(actual);
}

function matchesStep(expected, actual) {
  if (expected.keys.length !== actual.keys.length) return false;
  const remaining = [...actual.keys];
  let lastMatches = true;
  if (expected.shape === "held" && expected.keys.length > 1) {
    lastMatches = matchesKey(expected.keys.at(-1), remaining.pop());
  }
  return lastMatches && expected.keys.slice(0, remaining.length).every((name) => {
    const index = remaining.findIndex((actualName) => matchesKey(name, actualName));
    if (index < 0) return false;
    remaining.splice(index, 1);
    return true;
  });
}

export function matchTrial(mappings, steps) {
  let index = 0;
  const result = [];
  while (index < steps.length) {
    const match = mappings.find((rule) => !approximate(rule.input) && rule.input.steps.length
      && rule.input.steps.length <= steps.length - index
      && rule.input.steps.every((step, offset) => matchesStep(step, steps[index + offset])));
    result.push(match ? { rule: match } : { step: steps[index] });
    index += match?.input.steps.length ?? 1;
  }
  return result;
}

export function traceOutput(output, macros, virtual) {
  if (approximate(output)) return [{ phase: "Output", message: "Advanced expression · verify in Keymapper" }];
  const expanded = output.steps.flatMap((step) => step.type === "macro" ? macros.find(({ id }) => id === step.id)?.steps ?? [] : [step]);
  const trace = [];
  let phase = "Press";
  let elapsed = 0;
  const push = (message, highlights = []) => trace.push({ phase, elapsed, message, highlights });
  if (!expanded.length) push("Output suppressed");
  for (const step of expanded) {
    if (step.type === "break") phase = "Release";
    if (step.type === "text") push(`Type ${JSON.stringify(step.value)}`);
    if (step.type === "wait") {
      push(`Wait ${step.ms} ms`);
      elapsed += Number(step.ms);
    }
    if (step.type === "hold") {
      push(`↓ ${step.key} · hold ${step.ms} ms`, [step.key]);
      elapsed += Number(step.ms);
      push(`↑ ${step.key}`, [step.key]);
    }
    if (step.type === "keys") {
      for (const name of step.keys) {
        if (/^Virtual\d+$/.test(name)) {
          if (virtual.has(name)) virtual.delete(name);
          else virtual.add(name);
          push(`${name} ${virtual.has(name) ? "on" : "off"}`);
        } else push(`↓ ${name}`, [name]);
      }
      for (const name of [...step.keys].reverse()) {
        if (!/^Virtual\d+$/.test(name)) push(`↑ ${name}`, [name]);
      }
    }
  }
  if (!trace.length) push("Output suppressed");
  return trace;
}

export const ctlOptions = {
  "--next-key-info": null, "--set-config": "Config file path", "--input": "Input expression",
  "--output": "Output expression", "--type": "Text to type", "--press": "Key", "--release": "Key",
  "--wait": "Milliseconds", "--toggle": "Virtual key", "--timeout": "Milliseconds", "--notify": "Notification",
};
const quoteBash = (value) => "'" + value.replaceAll("'", "'\"'\"'") + "'";
function quotePowerShell(value) {
  // PowerShell 7.3+ Standard mode preserves embedded quotes and argument boundaries.
  return "'" + value.replace(/['\u2018\u2019\u201A\u201B]/gu, (char) => char + char) + "'";
}
export function commandText(operations, shell) {
  const quote = shell === "powershell" ? quotePowerShell : quoteBash;
  return ["keymapperctl", ...operations.flatMap(({ flag, value }) => {
    const label = ctlOptions[flag];
    if (!label) return [flag];
    if (flag !== "--type" && !value.trim()) throw new Error(`Enter ${label.toLowerCase()}.`);
    if (value.startsWith("--")) throw new Error("Arguments must not begin with two hyphens.");
    if (flag === "--wait" || flag === "--timeout") {
      if (!/^\d+$/.test(value) || Number(value) > 2147483647) throw new Error("Enter a nonnegative millisecond value up to 2147483647.");
      return [flag, value];
    }
    if ((flag === "--press" || flag === "--release") && !isKey(value)) throw new Error("Enter a valid Keymapper key.");
    if (flag === "--toggle" && (!/^Virtual\d+$/.test(value) || !isKey(value))) throw new Error("Enter a virtual key from Virtual0 to Virtual255.");
    return [flag, quote(value)];
  })].join(" ");
}

export function parseKeyInfo(text) {
  const result = [];
  let pending = null;
  for (const line of text.split(/\r?\n/)) {
    const named = line.match(/^\s*key_name\s*=\s*'([^']+)'\s*$/)?.[1];
    const code = line.match(/^\s*scan_code\s*=\s*(0x[\da-fA-F]{1,4}|\d{1,5})\s*$/)?.[1];
    if (named) {
      if (pending) result.push(pending);
      pending = { name: isKey(named) ? canonicalKey(named) : "", code: "" };
    }
    if (code && isKey(code)) {
      result.push({ name: pending?.name ?? "", code });
      pending = null;
    }
  }
  if (pending?.name) result.push(pending);
  return result;
}
