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

// Linux scan codes for the keys displayed on the keyboard, in row order.
const displayScanCodes = [
  0x01, 0x3b, 0x3c, 0x3d, 0x3e, 0x3f, 0x40, 0x41, 0x42, 0x43, 0x44, 0x57, 0x58, 0x6f,
  0x29, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e,
  0x0f, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x1b, 0x2b,
  0x3a, 0x1e, 0x1f, 0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x1c,
  0x2a, 0x2c, 0x2d, 0x2e, 0x2f, 0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x67,
  0x1d, 0x7d, 0x38, 0x39, 0x64, 0x7e, 0x61, 0x69, 0x6c, 0x6a,
];
const visibleKeys = keyboard.flat();
const scanNames = new Map(displayScanCodes.map((code, index) => [code, visibleKeys[index]]));

function scanCode(name) {
  if (!/^(?:0x[0-9a-f]{1,4}|[0-9]{2,5})$/i.test(name)) return null;
  // The native parser detects the base, including octal after a leading zero.
  if (/^0[0-9]/.test(name) && /[89]/.test(name)) return null;
  const code = /^0[0-9]/.test(name) ? Number.parseInt(name, 8) : Number(name);
  return code > 0 && code < 0xf000 ? code : null;
}

export const isKey = (name) => keySet.has(canonicalKey(name)) || scanCode(name) !== null;

export function displayKey(name) {
  const code = scanCode(name);
  return scanNames.get(code) ?? (code === null ? canonicalKey(name) : `0x${code.toString(16)}`);
}
export const eventKey = (event) => {
  const code = event.code || event.key;
  const name = canonicalKey(code);
  return isKey(name) ? name : null;
};

export const expression = (steps) => ({ mode: "visual", steps, raw: "" });
export function initialState() {
  const macro = { id: "preset-signoff", name: "signoff", steps: [key("Enter"), { type: "text", value: "Thanks!" }] };
  return {
    version: 1,
    macros: [macro],
    mappings: [
      { id: "preset-caps-escape", name: "Escape on Caps Lock", input: expression([key("CapsLock")]), output: expression([key("Escape")]) },
      { id: "preset-quick-save", name: "Quick save", input: expression([{ type: "keys", keys: ["Control", "K"], shape: "held" }]), output: expression([{ type: "keys", keys: ["Control", "S"], shape: "held" }]) },
      { id: "preset-insert-signoff", name: "Insert sign-off", input: expression([key("F8")]), output: expression([{ type: "macro", id: macro.id }]) },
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

// A recording is made of separate presses, chords, and held groups. A flat
// set of overlapping keys loses releases that happen while another key is down.
export function stepsFromRecording(events) {
  const steps = [];
  const down = new Set();
  let start = 0;
  for (const [index, event] of events.entries()) {
    if (event.down) down.add(event.key);
    else down.delete(event.key);
    if (!down.size) {
      steps.push(recordedGroup(events.slice(start, index + 1)));
      start = index + 1;
    }
  }
  return steps;
}

function recordedGroup(events) {
  const firstRelease = events.findIndex(({ down }) => !down);
  const presses = events.filter(({ down }) => down);
  if (firstRelease === presses.length) {
    return { type: "keys", keys: presses.map(({ key }) => key) };
  }

  const lastPress = events.findLastIndex(({ down }) => down);
  const tail = new Set(events.slice(lastPress + 1).map(({ key }) => key));
  const seen = new Set();
  const repeated = new Set();
  for (const { key } of presses) {
    if (seen.has(key)) repeated.add(key);
    seen.add(key);
  }

  const held = new Set();
  for (const { key } of events.slice(0, firstRelease)) {
    if (!tail.has(key) || repeated.has(key)) break;
    held.add(key);
  }
  const firstHeldRelease = events.findIndex(({ key, down }) => !down && held.has(key));
  if (!held.size || events.slice(firstHeldRelease).some(({ key }) => !held.has(key))) {
    throw new Error("These presses overlap in a way the visual recorder cannot save. Record them again with separate taps or a held key around the whole sequence.");
  }
  return {
    type: "keys",
    shape: "held",
    keys: [...held],
    sequence: stepsFromRecording(events.filter(({ key }) => !held.has(key))),
  };
}

export const keysInStep = (step) => [...step.keys, ...(step.sequence ?? []).flatMap(keysInStep)];

export function stepText(step, macros = []) {
  const validKeys = (list) => list.length && list.every(isKey);
  if (step.type === "keys") {
    if (!validKeys(step.keys)) throw new Error("Choose valid Keymapper keys.");
    const names = step.keys.map(canonicalKey);
    if (step.sequence?.length) {
      const held = names.length === 1 ? names[0] : `(${names.join(" ")})`;
      return `${held}{${step.sequence.map((child) => stepText(child, macros)).join(" ")}}`;
    }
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

export const isManualExpression = (expr) => expr.mode === "raw";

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

export function configWithRuleNames(state) {
  const names = new Set();
  const lines = ["# Generated by Keymapper Studio"];
  const ruleNames = {};
  for (const macro of state.macros) {
    if (!validMacroName(macro.name) || names.has(macro.name)) throw new Error("Use unique macro names beginning with a lowercase letter.");
    names.add(macro.name);
    if (!macro.steps.length) throw new Error(`Add steps to ${macro.name}.`);
    lines.push(`${macro.name} = ${expressionText(expression(macro.steps), state.macros)}`);
  }
  if (state.macros.length) lines.push("");
  for (const rule of state.mappings) {
    const lhs = expressionText(rule.input, state.macros, true);
    const rhs = expressionText(rule.output, state.macros);
    ruleNames[lines.length + 1] = rule.name;
    lines.push(rhs ? `${lhs} >> ${rhs}` : `${lhs} >>`);
  }
  return { text: lines.join("\n") + "\n", ruleNames };
}

export const configText = (state) => configWithRuleNames(state).text;

function triggerSignature(steps) {
  return JSON.stringify(steps.map(({ keys, shape, sequence }) => {
    const names = keys.map(displayKey);
    if (sequence?.length) return ["held", names.sort(), triggerSignature(sequence)];
    if (names.length === 1) return ["key", names[0]];
    if (shape === "held") return ["held", names.slice(0, -1).sort(), triggerSignature([key(names.at(-1))])];
    return ["chord", names.sort()];
  }));
}

export function earlierMatchingRule(mappings, steps) {
  // A shorter prefix can still take part in a later match while held.
  const signature = triggerSignature(steps);
  return mappings.find(({ input }) => !isManualExpression(input) && triggerSignature(input.steps) === signature);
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
    // --type wraps the text in double quotes internally and expands commands on Windows.
    // Send the same quoted literals used by the macro editor through the output parser.
    if (flag === "--type") return ["--output", quote(value ? textExpression(value, new Set()) : '""')];
    if (flag === "--notify" && value.startsWith("$(") && value.endsWith(")"))
      throw new Error("Keymapper interprets this notification as a Windows command. Enter literal notification text.");
    if (!value.trim()) throw new Error(`Enter ${label.toLowerCase()}.`);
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
