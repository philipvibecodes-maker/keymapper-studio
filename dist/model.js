export const uid = () => crypto.randomUUID();
export const key = (value) => ({ type: "keys", keys: [value] });

// Each layout cell is a key, a spacer in quarter-key units, or a key with
// its width in quarter-key units and optional height in rows.
export const keyboard = [
  {
    id: "main", label: "Main keyboard",
    rows: [
      ["Escape", 4, ..."F1 F2 F3 F4".split(" "), 2, ..."F5 F6 F7 F8".split(" "), 2, ..."F9 F10 F11 F12".split(" ")],
      [..."Backquote 1 2 3 4 5 6 7 8 9 0 Minus Equal".split(" "), ["Backspace", 8]],
      [["Tab", 6], ..."Q W E R T Y U I O P BracketLeft BracketRight".split(" "), ["Backslash", 6]],
      [["CapsLock", 7], ..."A S D F G H J K L Semicolon Quote".split(" "), ["Enter", 9]],
      [["ShiftLeft", 9], ..."Z X C V B N M Comma Period Slash".split(" "), ["ShiftRight", 11]],
      [["ControlLeft", 5], ["MetaLeft", 5], ["AltLeft", 5], ["Space", 25],
        ["AltRight", 5], ["MetaRight", 5], ["ContextMenu", 5], ["ControlRight", 5]],
    ],
  },
  {
    id: "navigation", label: "Navigation and arrows",
    rows: [
      ["PrintScreen", "ScrollLock", "Pause"],
      ["Insert", "Home", "PageUp"],
      ["Delete", "End", "PageDown"],
      [],
      [4, "ArrowUp"],
      ["ArrowLeft", "ArrowDown", "ArrowRight"],
    ],
  },
  {
    id: "numpad", label: "Numeric keypad",
    rows: [
      [],
      ["NumLock", "NumpadDivide", "NumpadMultiply", "NumpadSubtract"],
      ["Numpad7", "Numpad8", "Numpad9", ["NumpadAdd", 4, 2]],
      ["Numpad4", "Numpad5", "Numpad6"],
      ["Numpad1", "Numpad2", "Numpad3", ["NumpadEnter", 4, 2]],
      [["Numpad0", 8], "NumpadDecimal"],
    ],
  },
];

const layoutKeys = keyboard.flatMap(({ rows }) => rows.flatMap((row) =>
  row.filter((cell) => typeof cell !== "number").map((cell) => Array.isArray(cell) ? cell[0] : cell)));

export const mediaLabels = {
  AudioVolumeMute: "Mute", AudioVolumeDown: "Vol −", AudioVolumeUp: "Vol +",
  MediaTrackPrevious: "Previous", MediaPlayPause: "Play / pause", MediaTrackNext: "Next", MediaStop: "Stop",
};

const extras = "ButtonLeft ButtonRight ButtonMiddle ButtonBack ButtonForward WheelUp WheelDown WheelLeft WheelRight IntlBackslash IntlRo IntlYen Convert NonConvert KanaMode";
const modifiers = ["Shift", "Control", "Alt", "Meta"];
export const keys = [...new Set([
  ...layoutKeys, ...Object.keys(mediaLabels), ...extras.split(" "), ...modifiers,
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
export const keyboardLabels = { ...labels,
  PrintScreen: "PrtSc", ScrollLock: "Scroll", Insert: "Ins", Delete: "Del", PageUp: "PgUp", PageDown: "PgDn",
  ContextMenu: "Menu", NumLock: "Num", NumpadDivide: "/", NumpadMultiply: "×", NumpadSubtract: "−",
  NumpadAdd: "+", NumpadEnter: "Enter", NumpadDecimal: ".",
  Numpad0: "0", Numpad1: "1", Numpad2: "2", Numpad3: "3", Numpad4: "4",
  Numpad5: "5", Numpad6: "6", Numpad7: "7", Numpad8: "8", Numpad9: "9",
};
export const canonicalKey = (name) => /^(Key[A-Z]|Digit[0-9])$/.test(name) ? name.at(-1) : name;
const keySet = new Set(keys);

// Linux scan codes normalized to the physical keys shown on the keyboard.
const scanNames = new Map([
  [0x01, "Escape"], [0x3b, "F1"], [0x3c, "F2"], [0x3d, "F3"],
  [0x3e, "F4"], [0x3f, "F5"], [0x40, "F6"], [0x41, "F7"],
  [0x42, "F8"], [0x43, "F9"], [0x44, "F10"], [0x57, "F11"],
  [0x58, "F12"], [0x6f, "Delete"], [0x29, "Backquote"], [0x02, "1"],
  [0x03, "2"], [0x04, "3"], [0x05, "4"], [0x06, "5"],
  [0x07, "6"], [0x08, "7"], [0x09, "8"], [0x0a, "9"],
  [0x0b, "0"], [0x0c, "Minus"], [0x0d, "Equal"], [0x0e, "Backspace"],
  [0x0f, "Tab"], [0x10, "Q"], [0x11, "W"], [0x12, "E"],
  [0x13, "R"], [0x14, "T"], [0x15, "Y"], [0x16, "U"],
  [0x17, "I"], [0x18, "O"], [0x19, "P"], [0x1a, "BracketLeft"],
  [0x1b, "BracketRight"], [0x2b, "Backslash"], [0x3a, "CapsLock"], [0x1e, "A"],
  [0x1f, "S"], [0x20, "D"], [0x21, "F"], [0x22, "G"],
  [0x23, "H"], [0x24, "J"], [0x25, "K"], [0x26, "L"],
  [0x27, "Semicolon"], [0x28, "Quote"], [0x1c, "Enter"], [0x2a, "ShiftLeft"],
  [0x2c, "Z"], [0x2d, "X"], [0x2e, "C"], [0x2f, "V"],
  [0x30, "B"], [0x31, "N"], [0x32, "M"], [0x33, "Comma"],
  [0x34, "Period"], [0x35, "Slash"], [0x36, "ShiftRight"], [0x67, "ArrowUp"],
  [0x1d, "ControlLeft"], [0x7d, "MetaLeft"], [0x38, "AltLeft"], [0x39, "Space"],
  [0x64, "AltRight"], [0x7e, "MetaRight"], [0x61, "ControlRight"], [0x69, "ArrowLeft"],
  [0x6c, "ArrowDown"], [0x6a, "ArrowRight"], [0x63, "PrintScreen"], [0x46, "ScrollLock"],
  [0x77, "Pause"], [0x6e, "Insert"], [0x66, "Home"], [0x68, "PageUp"],
  [0x6b, "End"], [0x6d, "PageDown"], [0x7f, "ContextMenu"], [0x45, "NumLock"],
  [0x62, "NumpadDivide"], [0x37, "NumpadMultiply"], [0x4a, "NumpadSubtract"], [0x4e, "NumpadAdd"],
  [0x60, "NumpadEnter"], [0x53, "NumpadDecimal"], [0x52, "Numpad0"], [0x4f, "Numpad1"],
  [0x50, "Numpad2"], [0x51, "Numpad3"], [0x4b, "Numpad4"], [0x4c, "Numpad5"],
  [0x4d, "Numpad6"], [0x47, "Numpad7"], [0x48, "Numpad8"], [0x49, "Numpad9"],
  [0x71, "AudioVolumeMute"], [0x72, "AudioVolumeDown"], [0x73, "AudioVolumeUp"],
  [0xa3, "MediaTrackNext"], [0xa4, "MediaPlayPause"], [0xa5, "MediaTrackPrevious"], [0xa6, "MediaStop"],
]);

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

export const maxImportBytes = 65536;

export function checkConfigImport(text) {
  if (new TextEncoder().encode(text).length > maxImportBytes) throw new Error("Choose a config of 64 KiB or less.");
  if (text.includes("\0")) throw new Error("Choose a UTF-8 Keymapper configuration.");
  if (!text.trim()) throw new Error("Choose a configuration file or paste its contents.");
}

function importedKeys(source) {
  const tokens = source.match(/[\w]+|[(){}]|[^\s]/g) ?? [];
  let position = 0;
  function readGroup(depth) {
    if (depth > 20) return null;
    const result = [];
    while (position < tokens.length && tokens[position] !== "}") {
      const names = [];
      if (tokens[position] === "(") {
        position++;
        while (isKey(tokens[position])) names.push(tokens[position++]);
        if (tokens[position++] !== ")") return null;
      } else if (isKey(tokens[position])) names.push(tokens[position++]);
      if (!names.length) return null;
      const step = { type: "keys", keys: names };
      if (tokens[position] === "{") {
        position++;
        const sequence = readGroup(depth + 1);
        if (!sequence?.length || tokens[position++] !== "}") return null;
        Object.assign(step, { shape: "held", sequence });
      }
      result.push(step);
    }
    return result;
  }
  const result = readGroup(0);
  return position === tokens.length ? result : null;
}

function importedOutput(source) {
  let quote = "";
  if (source.includes("$(")) return null;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === ";") return null;
    else if (char === "#") {
      const before = source.slice(0, index);
      const comment = source.slice(before.trimEnd().length);
      return { raw: before.trim(), comment: comment.startsWith("#") ? " " + comment : comment };
    }
  }
  return quote ? null : { raw: source.trim(), comment: "" };
}

export function importConfig(text) {
  checkConfigImport(text);
  const parts = [];
  const mappings = [];
  const lines = text.match(/[^\n]*\n|[^\n]+$/g);
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const definitions = new Set();
  let continued = false;
  let addGroup;
  let context = "";
  let preserved = 0;
  const group = () => {
    if (typeof parts.at(-1) !== "number") parts.push(parts.length);
    return parts.at(-1);
  };
  for (const original of lines) {
    const line = original.replace(/\r?\n$/, "");
    const content = line.trim();
    const match = !continued && line.match(/^([ \t]*)([^>]+?)>>(.*)$/);
    const input = match && importedKeys(match[2]);
    const safeDefinition = !continued && content.match(/^([\w]+)\s*=/);
    const continuation = content.endsWith("\\");
    if (safeDefinition) definitions.add(safeDefinition[1]);
    const include = /^@\s*include(?:-optional)?\b/.test(content);
    if (!continued && content.startsWith("[")) context = content;
    if (!continued && include) context = "After include";
    if (addGroup === undefined && !continued &&
        (continuation || content.startsWith("[") || include ||
         content && !input?.length && !safeDefinition && !/^[#@]/.test(content))) {
      addGroup = group();
    }
    const output = input?.length && !continuation && importedOutput(match[3]);
    if (output) {
      const outputSteps = importedKeys(output.raw);
      const rule = {
        id: uid(), name: `Mapping ${mappings.length + 1}`, sourceGroup: group(), sourceContext: context,
        input: expression(input),
        output: outputSteps ? expression(outputSteps) : { mode: "raw", steps: [], raw: output.raw },
      };
      rule.importedLine = {
        text: original, input: expressionText(rule.input, []), output: expressionText(rule.output, []),
        indent: match[1], comment: output.comment,
      };
      mappings.push(rule);
    } else {
      if (content && !content.startsWith("#")) preserved++;
      if (typeof parts.at(-1) === "string") parts[parts.length - 1] += original;
      else parts.push(original);
    }
    continued = continuation;
  }
  if (addGroup === undefined) addGroup = group();
  return { mappings, macros: [], source: { parts, addGroup, newline, definitions: [...definitions], preserved } };
}

export function configWithRuleNames(state) {
  const source = state.source;
  const names = new Set(source?.definitions);
  const expressions = [];
  for (const macro of state.macros) {
    if (!validMacroName(macro.name) || names.has(macro.name)) throw new Error("Use unique macro names beginning with a lowercase letter.");
    names.add(macro.name);
    if (!macro.steps.length) throw new Error(`Add steps to ${macro.name}.`);
    expressions.push(`${macro.name} = ${expressionText(expression(macro.steps), state.macros)}`);
  }
  const newline = source?.newline ?? "\n";
  let text = source ? "" : "# Generated by Keymapper Studio\n";
  let lineNumber = source ? 1 : 2;
  const ruleNames = {};
  function append(chunk, name) {
    if (!chunk) return;
    if (text && !text.endsWith("\n")) {
      text += newline;
      lineNumber++;
    }
    if (name) ruleNames[lineNumber] = name;
    text += chunk;
    lineNumber += chunk.match(/\n/g)?.length ?? 0;
  }
  if (expressions.length) append(expressions.join(newline) + newline + newline);

  function writeRule(rule) {
    const lhs = expressionText(rule.input, state.macros, true);
    const rhs = expressionText(rule.output, state.macros);
    const original = rule.importedLine;
    const line = original && lhs === original.input && rhs === original.output
      ? original.text
      : `${original?.indent ?? ""}${lhs} >>${rhs ? ` ${rhs}` : ""}${original?.comment ?? ""}${newline}`;
    append(line, rule.name);
  }
  if (source) {
    const groups = new Map();
    for (const rule of state.mappings) {
      const id = rule.sourceGroup ?? source.addGroup;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(rule);
    }
    for (const part of source.parts) {
      if (typeof part === "string") append(part);
      else for (const rule of groups.get(part) ?? []) writeRule(rule);
    }
  } else for (const rule of state.mappings) writeRule(rule);
  return { text, ruleNames };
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
