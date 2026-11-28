import {
  canonicalKey, commandText, configText, configWithRuleNames, ctlOptions, displayKey, earlierMatchingRule, eventKey, expression, expressionText,
  initialState, importConfig, isKey, isManualExpression, key, keyboard, keyboardLabels, keys, keysInStep, labels, maxImportBytes, mediaLabels, parseKeyInfo, stepsFromRecording, stepText, uid,
} from "./model.js";
import { applyTesterOutput, openKeymapperTester, runKeymapper } from "./simulator.js";

const workspace = document.querySelector("#workspace");
const dialog = document.querySelector("#editor");
const legacyStorageKey = "keymapper-studio-v1";
const storageKey = "keymapper-studio-v2";
const trialStorageKey = "keymapper-studio-trial";
const sections = {
  mappings: ["Mappings", "Assign new actions to keys, chords, and sequences."],
  macros: ["Macros", "Build reusable sequences you can run from any mapping."],
  simulator: ["Simulator", "Type with your mappings and see what Keymapper sends."],
  ctl: ["keymapperctl", "Build commands to run in a local terminal with Keymapper running."],
};
const ctl = { shell: "bash", operations: [{ flag: "--next-key-info", value: "" }], pasted: "" };
const sim = {
  trial: [], staged: [], group: "single", hold: 35, pause: 250, layout: "us", optionsOpen: false, showTriggers: true,
  context: { title: "", windowClass: "", path: "", device: "", deviceId: "" }, customConfig: null, useCustomConfig: false,
  output: null, ruleNames: {}, error: "", running: false, revision: 0,
};
const tester = {
  session: null, active: false, text: "", inputDown: new Set(), outputDown: new Set(),
  outputHistory: new Set(), last: [], events: [], ruleNames: {}, error: "",
};
const storageStatus = document.querySelector("#save-status");
function readDraft() {
  const stored = JSON.parse(localStorage.getItem(storageKey) ?? localStorage.getItem(legacyStorageKey));
  return stored?.version === 1 && Array.isArray(stored.mappings) && Array.isArray(stored.macros) ? stored : initialState();
}

let state;
try {
  state = readDraft();
} catch {
  state = initialState();
  storageStatus.textContent = "Browser storage unavailable";
}
try {
  const trial = JSON.parse(sessionStorage.getItem(trialStorageKey));
  sim.showTriggers = trial?.showTriggers !== false;
  if (typeof trial?.text === "string") {
    sim.customConfig = trial.text;
    sim.useCustomConfig = trial.enabled === true;
  }
} catch {
  // A trial can still be used in memory.
}
let view = "mappings";
let editor;
let recording;
const consumedRecordingKeys = new Set();
let toastTimer;

const html = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const option = (value, label, selected) => `<option value="${html(value)}" ${value === selected ? "selected" : ""}>${html(label)}</option>`;
const button = (action, label, attrs = "", variant = "") => `<button type="button" class="button ${variant}" data-action="${action}" ${attrs}>${label}</button>`;
const kbd = (name) => `<kbd title="${html(name)}">${html(labels[name] ?? name)}</kbd>`;
const info = (label, body) => `<details class="hint"><summary aria-label="${html(label)}" title="${html(label)}">?</summary><p>${html(body)}</p></details>`;
const heading = (title, subtitle, actions = "") => `<header class="page-head"><div><h1>${title}</h1><p>${subtitle}</p></div>${actions}</header>`;
const iconButton = (action, label, icon, attrs = "") => button(action, `<span aria-hidden="true">${icon}</span>`, `aria-label="${label}" title="${label}" ${attrs}`, "icon");
const titleRow = (title, subtitle, action = "") => `<header class="panel-header"><div><h2>${title}</h2>${subtitle ? `<p>${subtitle}</p>` : ""}</div>${action}</header>`;
const stepLabels = { keys: "Keys", wait: "Delay", hold: "Hold key", text: "Type text", break: "On release", macro: "Run macro" };
const keyOptions = (list) => `<datalist id="key-options">${list.map((name) => option(name, name)).join("")}</datalist>`;
const keyboardList = keyOptions(keys);
const simKeyboardList = keyOptions(keys.filter((name) => !name.startsWith("Virtual")));

function announce(message) {
  const notice = document.querySelector("#announcement");
  clearTimeout(toastTimer);
  notice.textContent = message;
  notice.hidden = false;
  toastTimer = setTimeout(() => { notice.hidden = true; }, 4200);
}

function validateDraftSave(previous, draft) {
  try {
    configText(draft);
  } catch (error) {
    if (!["Choose valid Keymapper keys.", "Choose a valid key to hold."].includes(error.message)) throw error;
    // A legacy scan code can be invalid without making other items impossible to edit.
    // Only skip scan validation for a byte-for-byte unchanged legacy item.
    const safeSteps = (steps) => steps.map((step) => {
      if (step.type === "keys") return { ...step, keys: step.keys.map((name) => isKey(name) ? name : "Escape"), sequence: step.sequence && safeSteps(step.sequence) };
      if (step.type === "hold" && !isKey(step.key)) return { ...step, key: "Escape" };
      return step;
    });
    const mapUnchanged = (collection, sanitize) => {
      const old = new Map(previous[collection].map((item) => [item.id, JSON.stringify(item)]));
      return draft[collection].map((item) => old.get(item.id) === JSON.stringify(item) ? sanitize(item) : item);
    };
    const safeExpression = (value) => isManualExpression(value) ? value : { ...value, steps: safeSteps(value.steps) };
    configText({
      ...draft,
      macros: mapUnchanged("macros", (item) => ({ ...item, steps: safeSteps(item.steps) })),
      mappings: mapUnchanged("mappings", (item) => ({ ...item, input: safeExpression(item.input), output: safeExpression(item.output) })),
    });
  }
}

async function updateDraft(edit) {
  if (!navigator.locks) throw new Error("This browser cannot safely save shared drafts.");
  await navigator.locks.request(storageKey, () => {
    const draft = readDraft();
    const previous = structuredClone(draft);
    const validationBase = edit(draft) ?? previous;
    validateDraftSave(validationBase, draft);
    localStorage.setItem(storageKey, JSON.stringify(draft));
    state = draft;
  });
  storageStatus.textContent = "Saved on this device";
  resetTester();
  invalidateTrial();
}

window.addEventListener("storage", ({ key }) => {
  if (key !== storageKey) return;
  try {
    state = readDraft();
    resetTester();
    invalidateTrial();
    if (view === "mappings" || view === "macros") render();
    else {
      preview();
      refreshTrace();
    }
  } catch {
    storageStatus.textContent = "Browser storage unavailable";
  }
});

function saveTrialSettings() {
  try {
    sessionStorage.setItem(trialStorageKey, JSON.stringify({ enabled: sim.useCustomConfig, text: sim.customConfig, showTriggers: sim.showTriggers }));
  } catch {
    announce("This trial configuration could not be saved for reload. Keep this tab open or copy the text.");
  }
}

function preview() {
  const pre = document.querySelector("#config-preview");
  const notice = document.querySelector("#config-error");
  let config;
  try {
    config = configText(state);
    pre.innerHTML = config.trimEnd().split("\n").map((line) => {
      if (line.startsWith("#")) return `<span class="comment">${html(line)}</span>`;
      const mapping = line.match(/^(.*?) (>>)(?: (.*))?$/);
      if (mapping) return `<span class="syntax-input">${html(mapping[1])}</span> <span class="syntax-arrow">&gt;&gt;</span> <span class="syntax-output">${html(mapping[3])}</span>`;
      return html(line);
    }).join("\n");
    notice.hidden = true;
  } catch (error) {
    pre.textContent = "";
    notice.textContent = error.message;
    notice.hidden = false;
  }
  document.querySelector("#download").disabled = !config;
  document.querySelector("#copy-config").disabled = !config;
}

async function copy(value) {
  try {
    await navigator.clipboard.writeText(value);
    announce("Copied to clipboard");
  } catch {
    const field = document.createElement("textarea");
    field.value = value;
    field.setAttribute("aria-label", "Text to copy");
    Object.assign(field.style, { position: "fixed", opacity: "0" });
    document.body.append(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    announce(copied ? "Copied to clipboard" : "Clipboard unavailable. Select and copy the preview.");
  }
}

document.querySelector("#copy-config").onclick = () => copy(configText(state));
document.querySelector("#download").onclick = () => {
  const url = URL.createObjectURL(new Blob([configText(state)], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "keymapper.conf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const importDialog = document.querySelector("#config-import");
const importFile = importDialog.querySelector("#import-file");
const importText = importDialog.querySelector("#import-text");
const importSummary = importDialog.querySelector("#import-summary");
const importError = importDialog.querySelector("#import-error");
const importButton = importDialog.querySelector('[type="submit"]');
const restoreButton = importDialog.querySelector("#restore-draft");
const loadSourceButton = importDialog.querySelector("#load-import-source");
const importHelp = importSummary.textContent;
let importCandidate;
let importRevision = 0;
let savingImport = false;

function showImportError(message) {
  importError.textContent = message;
  importError.hidden = !message;
}

function reviewImport(text) {
  importCandidate = null;
  showImportError("");
  importSummary.textContent = importHelp;
  if (text.trim()) {
    try {
      importCandidate = importConfig(text);
      const count = importCandidate.mappings.length;
      importSummary.textContent = `${count} editable ${count === 1 ? "mapping" : "mappings"}. ${importHelp}`;
    } catch (error) {
      showImportError(error.message);
    }
  }
  importButton.disabled = !importCandidate;
}

function openImport() {
  importRevision++;
  importFile.value = "";
  importText.value = "";
  restoreButton.hidden = !state.backup;
  loadSourceButton.hidden = !state.source;
  reviewImport("");
  importDialog.showModal();
}

importText.addEventListener("input", () => {
  importRevision++;
  importFile.value = "";
  reviewImport(importText.value);
});

importFile.addEventListener("change", async () => {
  const file = importFile.files[0];
  if (!file) return;
  const revision = ++importRevision;
  importButton.disabled = true;
  importCandidate = null;
  try {
    if (file.size > maxImportBytes) throw new Error("Choose a config of 64 KiB or less.");
    let text;
    try {
      text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
    } catch {
      throw new Error("Choose a UTF-8 Keymapper configuration.");
    }
    if (revision !== importRevision) return;
    importText.value = text;
    reviewImport(text);
  } catch (error) {
    if (revision !== importRevision) return;
    reviewImport("");
    importText.value = "";
    showImportError(error.message);
  }
});

loadSourceButton.addEventListener("click", () => {
  importRevision++;
  importFile.value = "";
  const source = configText(state);
  importText.value = source;
  reviewImport(source);
  importText.focus();
});

function swapDraft(draft, next) {
  const { backup, ...current } = draft;
  Object.assign(draft, { ...next, backup: current });
  if (!next.source) delete draft.source;
}

async function finishImport(restore = false) {
  if (savingImport || !restore && !importCandidate) return;
  const next = importCandidate;
  const backup = state.backup;
  savingImport = true;
  importButton.disabled = true;
  restoreButton.disabled = true;
  try {
    await updateDraft((draft) => {
      if (!restore) return swapDraft(draft, next);
      if (!backup || JSON.stringify(draft.backup) !== JSON.stringify(backup))
        throw new Error("The saved backup changed in another tab. Reopen Import config to review it.");
      swapDraft(draft, backup);
      return backup;
    });
    importDialog.close();
    render();
    workspace.querySelector('[data-action="import-config"]')?.focus();
    announce(restore ? "Previous draft restored" : "Configuration imported");
  } catch (error) {
    showImportError(error.message);
  } finally {
    savingImport = false;
    restoreButton.disabled = false;
    importButton.disabled = !importCandidate;
  }
}

importDialog.addEventListener("submit", (event) => {
  event.preventDefault();
  finishImport();
});
importDialog.addEventListener("cancel", (event) => {
  if (savingImport) event.preventDefault();
});
importDialog.addEventListener("close", () => { importRevision++; });
restoreButton.onclick = () => finishImport(true);
for (const id of ["close-import", "cancel-import"]) {
  importDialog.querySelector(`#${id}`).onclick = () => {
    if (!savingImport) importDialog.close();
  };
}

function stepSummary(step) {
  if (step.type === "keys") {
    const held = step.shape === "held" && !step.sequence && step.keys.length > 1;
    const group = (held ? step.keys.slice(0, -1) : step.keys).map(kbd).join('<span class="plus">+</span>');
    const nested = held ? kbd(step.keys.at(-1)) : step.sequence?.map(stepSummary).join('<span class="sequence-gap">›</span>');
    return `<span class="key-step">${group}${nested ? `<span class="sequence-gap">held through</span>${nested}` : ""}</span>`;
  }
  if (step.type === "macro") return `<span class="chip macro-chip">${html(state.macros.find(({ id }) => id === step.id)?.name ?? "Choose macro")}</span>`;
  if (step.type === "text") return `<span class="chip">${html(JSON.stringify(step.value))}</span>`;
  if (step.type === "hold") return `${kbd(step.key)} <span class="chip">${html(step.ms)} ms</span>`;
  if (step.type === "wait") return `<span class="chip">${html(step.ms)} ms</span>`;
  return '<span class="chip">On release</span>';
}

function expressionSummary(expr) {
  return isManualExpression(expr)
    ? `<code class="raw-chip">${html(expr.raw || "Suppress")}</code>`
    : expr.steps.map(stepSummary).join('<span class="sequence-gap">›</span>') || '<span class="muted">Suppress</span>';
}

function sourceGroup(draft, mapping) {
  return mapping.sourceGroup ?? draft.source?.addGroup;
}

function addDraftMapping(draft, item) {
  const group = draft.source?.addGroup;
  const next = group === undefined ? -1 : draft.mappings.findIndex((rule) => sourceGroup(draft, rule) > group);
  draft.mappings.splice(next < 0 ? draft.mappings.length : next, 0, item);
}

function canMoveRule(draft, index, delta) {
  const neighbor = draft.mappings[index + delta];
  return neighbor && sourceGroup(draft, draft.mappings[index]) === sourceGroup(draft, neighbor);
}

function mappingWarnings(index) {
  const current = state.mappings[index].input;
  if (isManualExpression(current)) return "Advanced trigger";
  const earlier = state.mappings.slice(0, index).filter((rule) => sourceGroup(state, rule) === sourceGroup(state, state.mappings[index]));
  const first = earlierMatchingRule(earlier, current.steps);
  if (!first) return "";
  return "Earlier matching trigger";
}

function mappingsView() {
  const count = state.mappings.length;
  const row = (mapping, index) => {
    const ref = `data-id="${mapping.id}"`;
    const warning = mappingWarnings(index);
    return `<div class="rule-row">
      <button class="rule-name" data-action="edit-rule" ${ref}><span>${html(mapping.name)}</span>${mapping.sourceContext ? `<small class="rule-context">${html(mapping.sourceContext)}</small>` : ""}${warning ? `<small class="warning">${warning}</small>` : ""}</button>
      <div class="keys rule-input" aria-label="Input">${expressionSummary(mapping.input)}</div><span class="mapping-arrow" aria-hidden="true">→</span>
      <div class="keys rule-output" aria-label="Output">${expressionSummary(mapping.output)}</div>
      <div class="row-actions">
        ${iconButton("move-rule-up", "Move mapping up", "↑", `${ref} ${canMoveRule(state, index, -1) ? "" : "disabled"}`)}
        ${iconButton("move-rule-down", "Move mapping down", "↓", `${ref} ${canMoveRule(state, index, 1) ? "" : "disabled"}`)}
        ${iconButton("duplicate-rule", "Duplicate mapping", "⧉", ref)}
        ${iconButton("delete-rule", "Delete mapping", "×", ref)}
      </div>
    </div>`;
  };
  return heading(...sections.mappings, `<div class="actions mapping-actions">
    ${button("import-config", "Import config")}
    ${button("add-rule", "<span aria-hidden='true'>＋</span> Add mapping", "", "primary")}
  </div>`)
    + `<section class="panel">
      ${titleRow("Mapping rules", `${count} ${count === 1 ? "rule" : "rules"} · First matching rule wins`, info("About mapping order", "Place specific chords and sequences above simpler triggers that share their first key. An earlier rule can consume the key before a later rule matches."))}
      ${state.source?.preserved ? '<p class="import-notice muted">Advanced lines are kept in the config preview. Use Import config → Load current source to edit them.</p>' : ""}
      ${count ? `<div class="rules"><div class="rule-head" aria-hidden="true"><span>RULE</span><span>INPUT</span><span></span><span>OUTPUT</span><span></span></div>${state.mappings.map(row).join("")}</div>` : '<p class="empty">Add a mapping to connect a trigger to an output.</p>'}
    </section>`;
}

function macrosView() {
  const cards = state.macros.map((macro) => {
    const count = macro.steps.length;
    const uses = state.mappings.filter(({ output }) => !isManualExpression(output) && output.steps.some((step) => step.type === "macro" && step.id === macro.id)).length;
    return `<article class="panel macro-card">${titleRow(html(macro.name), `${count} ${count === 1 ? "step" : "steps"} · Used in ${uses} ${uses === 1 ? "mapping" : "mappings"}`, button("edit-macro", "Edit macro", `data-id="${macro.id}"`))}
      <div class="macro-chain keys">${macro.steps.map(stepSummary).join('<span class="sequence-gap">›</span>')}</div>
      <footer>${button("delete-macro", "Delete", `data-id="${macro.id}"`, "quiet")}</footer></article>`;
  });
  return heading(...sections.macros, button("add-macro", "<span aria-hidden='true'>＋</span> New macro", "", "primary"))
    + (cards.length ? `<div class="macro-grid">${cards.join("")}</div>` : '<p class="panel empty">Create a macro to reuse an output sequence across mappings.</p>');
}

function simBar() {
  const trial = sim.trial.map((step) => step.type === "recording"
    ? `<span class="chip">Recorded · ${step.events.length} events</span>`
    : stepSummary(step)).join('<span class="sequence-gap">›</span>');
  return `${trial || '<span class="muted">No keys queued</span>'}
    ${sim.staged.length ? `<span class="muted">Grouping</span> ${sim.staged.map(kbd).join("")}` : ""}`;
}

const highlightedKey = (names, name) => names.has(name) || names.has(name.replace(/Left$|Right$/, ""));

function previousOutputKeys() {
  if (tester.active) return tester.outputHistory;
  return new Set((sim.output ?? []).filter(({ type }) => type === "down" || type === "wheel").map(({ detail }) => displayKey(detail)));
}

function traceLabel({ type, detail, value }, ruleNames) {
  if (type === "match" || type === "suppress") {
    const name = ruleNames[value] ?? (value > 0 ? `Config line ${value}` : "Mapping");
    return type === "match" ? name : `${name} · Output suppressed`;
  }
  const labels = {
    forward: `Pass-through · ${detail}`, down: `↓ ${detail}`, up: `↑ ${detail}`,
    wheel: detail, wait: `Wait ${value} ms`, virtual: `${detail} ${value ? "on" : "off"}`,
    action: `Action (preview only) · ${detail}`, activation: `Keymapper ${value ? "active" : "inactive"}`,
  };
  return labels[type] ?? detail;
}

function traceContent() {
  const live = tester.active;
  const output = live ? tester.events : sim.output;
  const ruleNames = live ? tester.ruleNames : sim.ruleNames;
  const error = live ? tester.error : sim.error;
  if (!live && sim.running) return '<p class="empty" role="status">Running Keymapper…</p>';
  if (error) return `<p class="empty error" role="alert">${html(error)}</p>`;
  if (output === null || live && !output.length)
    return '<p class="empty">Type in the tester or run a queued trial to see matching rules and output.</p>';
  if (!output.length) return '<p class="empty">The engine produced no output events for this trial.</p>';
  return `<ol class="wasm-trace">${output.map((event) => `
    <li class="trace-${html(event.type)}"><time>${event.time} ms</time><span class="chip">${html(event.phase)}</span>
      <span>${html(traceLabel(event, ruleNames))}</span></li>`).join("")}</ol>`;
}

function simulatorOptions() {
  const fields = [
    ["title", "Window title"], ["windowClass", "Window class"], ["path", "Process path"],
    ["device", "Device name"], ["deviceId", "Device ID"],
  ];
  return `<details class="panel simulator-options" id="sim-options" ${sim.optionsOpen ? "open" : ""}>
    <summary>Simulation settings</summary>
    <div class="sim-settings">
      <label>Text layout<select id="sim-layout" aria-label="Text layout">${option("us", "US English", sim.layout)}${option("uk", "UK English", sim.layout)}${option("de", "German", sim.layout)}</select></label>
      <p class="muted">Linux key codes. The selected layout converts text to key events. Characters that need a dead-key or compose sequence raise a diagnostic.</p>
      <div class="context-fields">${fields.map(([id, label]) => `<label>${label}<input data-sim-context="${id}" maxlength="500" value="${html(sim.context[id])}"></label>`).join("")}</div>
      <div class="sim-config-select">
        <label><input type="checkbox" id="sim-custom" ${sim.useCustomConfig ? "checked" : ""}> Use custom config for this trial</label>
        ${info("About custom config", "Paste a full config to try contexts, stages, or other advanced features. The trial leaves your project and its download as they are. Local file includes are unavailable, and shell actions appear in the trace.")}
      </div>
      ${!sim.useCustomConfig ? "" : `<label>Trial configuration<textarea id="sim-config" rows="7" spellcheck="false" aria-describedby="sim-config-limit">
${html(sim.customConfig)}</textarea></label><p id="sim-config-limit" class="error" role="status" ${sim.customConfig.length > 65536 ? "" : "hidden"}>Shorten the trial configuration to 65,536 characters or fewer. Your full text is still here.</p>`}
    </div>
  </details>`;
}

function keyboardButton(name, label, placement = "") {
  return `<button type="button" class="keyboard-key" data-action="sim-key" data-key="${html(name)}" ${placement}
    aria-label="Add ${html(name)} to trial" title="${html(name)}">${html(label)}</button>`;
}

function keyboardView() {
  const media = `<div class="keyboard-media" role="group" aria-label="Media keys">
    ${Object.entries(mediaLabels).map(([name, label]) => keyboardButton(name, label)).join("")}
  </div>`;
  return media + keyboard.map(({ id, label, rows }) => `
    <div class="keyboard-block keyboard-${id}" role="group" aria-label="${label}">
      ${rows.map((row, index) => row.map((cell) => {
        if (typeof cell === "number") return `<span data-row="${index + 1}" data-units="${cell}" aria-hidden="true"></span>`;
        const [name, units = 4, height = 1] = Array.isArray(cell) ? cell : [cell];
        return keyboardButton(name, keyboardLabels[name] ?? name, `data-row="${index + 1}" data-units="${units}" data-rows="${height}"`);
      }).join("")).join("")}
    </div>`).join("");
}

function simulatorView() {
  return heading(...sections.simulator)
    + `<section class="panel keyboard-panel">
      ${titleRow("Typing tester", "", info("About simulation coverage", "Runs the Keymapper 5.8.1 engine for Linux in your browser. Choose a text layout and supply simulated window or device values under Simulation settings."))}
      <div class="tester-fields">
        <label>Test typing<textarea id="test-typing" rows="3" spellcheck="false" autocomplete="off" autocapitalize="off" aria-describedby="tester-help" placeholder="Type here to test your mappings">
${html(tester.text)}</textarea></label>
        <div class="tester-tools">
          <p id="tester-help" class="muted">Use a physical keyboard. Tab moves focus. Click the on-screen keys to queue a separate trial.</p>
          ${button("clear-tester", "Clear text", "", "quiet")}
        </div>
        <div id="tester-output" class="tester-output">${testerOutput()}</div>
      </div>
      <div class="keyboard-legend">
        <label class="trigger-toggle"><input type="checkbox" id="show-mapping-triggers" ${sim.showTriggers ? "checked" : ""}><i class="legend-input" aria-hidden="true"></i> Show mapping triggers</label>
        <span><i class="legend-output-held" aria-hidden="true"></i> Output held</span>
        <span><i class="legend-output-prior" aria-hidden="true"></i> Previously output</span>
      </div>
      <div class="keyboard-scroll" role="region" aria-label="Full-size keyboard" tabindex="0"><div class="keyboard">${keyboardView()}</div></div>
      <div class="queued-trial-heading"><h3>Queued trial</h3><p class="muted">Build or record a sequence to replay with precise timing.</p></div>
      <div class="trial-controls">
        <label>Keyboard entry<select id="sim-group">${option("single", "Individual keys", sim.group)}${option("chord", "Group as chord", sim.group)}${option("held", "Hold then press", sim.group)}</select></label>
        <label>Key hold (ms)<input id="sim-hold" type="number" required min="1" max="30000" value="${sim.hold}"></label>
        ${button("queue-group", "Queue group", sim.staged.length ? "" : "disabled")}
        ${button("record-trial", "Record trial", 'id="record-trial"')}
      </div>
      <div class="trial-tools">
        <form id="sim-key-picker" class="trial-controls">
          <label>Other key<input id="sim-other-key" list="key-options" autocomplete="off" placeholder="e.g. F13"></label>
          <button class="button" type="submit">Queue key</button>
          ${simKeyboardList}
        </form>
        <form id="sim-pause-picker" class="trial-controls">
          <label>Pause (ms)<input id="sim-pause" type="number" required min="1" max="30000" value="${sim.pause}"></label>
          <button class="button" type="submit">Queue pause</button>
        </form>
      </div>
      <div class="trial-readout"><div class="keys" id="trial-keys" aria-live="polite">${simBar()}</div><div class="actions">${button("clear-trial", "Clear", "", "quiet")}${button("run-trial", "Run simulation", sim.running ? "disabled" : "", "primary")}</div></div>
    </section>
    ${simulatorOptions()}
    <section class="panel trace">
      ${titleRow("Event trace", "Keymapper 5.8.1 · WebAssembly", '<a class="engine-source" href="./engine/source.tar.gz" download>Engine source (GPLv3)</a>')}
      <div id="trace-content">${traceContent()}</div>
    </section>`;
}

function refreshKeyboard() {
  const mapped = sim.showTriggers && !sim.useCustomConfig
    ? new Set(state.mappings.flatMap(({ input }) => isManualExpression(input) ? [] : input.steps.flatMap(keysInStep).map(displayKey)))
    : new Set();
  const held = tester.active ? tester.outputDown : new Set();
  const previous = previousOutputKeys();
  for (const node of workspace.querySelectorAll(".keyboard-key")) {
    const name = node.dataset.key;
    const trigger = highlightedKey(mapped, name);
    const pressed = highlightedKey(held, name);
    const released = !pressed && highlightedKey(previous, name);
    const staged = sim.staged.includes(name);
    node.classList.toggle("mapped", trigger);
    node.classList.toggle("output-held", pressed);
    node.classList.toggle("output-prior", released);
    node.classList.toggle("staged", staged);
    const status = [pressed && "Output held", released && "Previously output", trigger && "Mapping trigger", staged && "Queued"].filter(Boolean).join(", ");
    if (status) node.setAttribute("aria-description", status);
    else node.removeAttribute("aria-description");
  }
}

function refreshTrace() {
  if (view !== "simulator") return;
  document.querySelector("#trace-content").innerHTML = traceContent();
  document.querySelector('[data-action="run-trial"]').disabled = sim.running;
  refreshKeyboard();
}

function testerOutput() {
  return tester.last.length
    ? `<span class="muted">Last output</span> ${tester.last.map(kbd).join(" ")}`
    : "";
}

function resetTester(clearText = false) {
  tester.session?.close();
  tester.session = null;
  tester.active = false;
  tester.error = "";
  tester.events = [];
  tester.last = [];
  tester.inputDown.clear();
  tester.outputDown.clear();
  tester.outputHistory.clear();
  if (clearText) tester.text = "";
  const field = workspace.querySelector("#test-typing");
  if (!field) return;
  field.value = tester.text;
  workspace.querySelector("#tester-output").replaceChildren();
  refreshTrace();
}

function releaseTesterKeys() {
  for (const name of [...tester.inputDown].reverse()) tester.session?.key(name, false);
  tester.inputDown.clear();
}

function onTesterEvents(events) {
  const field = workspace.querySelector("#test-typing");
  if (!field || !events.length) return;
  const output = new Set();
  for (const event of events) {
    const name = displayKey(event.detail);
    if (event.type === "up") tester.outputDown.delete(name);
    if (event.type === "down" || event.type === "wheel") {
      output.add(name);
      tester.outputHistory.add(name);
    }
    if (event.type === "down") {
      tester.outputDown.add(name);
      applyTesterOutput(field, name, event.value, tester.outputDown);
    }
  }
  tester.text = field.value;
  if (output.size) {
    tester.last = [...output];
    workspace.querySelector("#tester-output").innerHTML = testerOutput();
  }
  tester.events = [...tester.events, ...events].slice(-80);
  refreshTrace();
}

function startTester() {
  tester.active = true;
  tester.error = "";
  const onError = (message) => {
    tester.session = null;
    tester.error = message;
    tester.inputDown.clear();
    tester.outputDown.clear();
    refreshTrace();
  };
  try {
    const { text, ruleNames } = trialConfig();
    tester.ruleNames = ruleNames;
    tester.session = openKeymapperTester(text, sim.layout, { ...sim.context }, onTesterEvents, onError);
    return true;
  } catch (error) {
    onError(error.message);
    return false;
  }
}

function trialConfig() {
  return sim.useCustomConfig ? { text: sim.customConfig, ruleNames: {} } : configWithRuleNames(state);
}

workspace.addEventListener("keydown", (event) => {
  if (event.target.id !== "test-typing" || event.key === "Tab" || recording || event.isComposing) return;
  const name = eventKey(event);
  if (!name) return;
  event.preventDefault();
  if (tester.inputDown.has(name) && !event.repeat) return;
  if (!tester.session && !startTester()) return;
  tester.inputDown.add(name);
  tester.session.key(name, true);
});
workspace.addEventListener("keyup", (event) => {
  if (event.target.id !== "test-typing") return;
  const name = eventKey(event);
  if (!tester.inputDown.delete(name)) return;
  event.preventDefault();
  tester.session?.key(name, false);
});
workspace.addEventListener("focusout", ({ target }) => {
  if (target.id === "test-typing") releaseTesterKeys();
});
workspace.addEventListener("beforeinput", (event) => {
  if (event.target.id === "test-typing") event.preventDefault();
});

function invalidateTrial() {
  sim.revision++;
  sim.output = null;
  sim.error = "";
}

function commandStatus() {
  const pre = document.querySelector("#command-preview");
  if (!pre) return;
  try {
    pre.textContent = commandText(ctl.operations, ctl.shell);
    document.querySelector('[data-action="copy-command"]').disabled = !ctl.operations.length;
    document.querySelector("#command-error").hidden = true;
  } catch (error) {
    pre.textContent = "";
    document.querySelector('[data-action="copy-command"]').disabled = true;
    const notice = document.querySelector("#command-error");
    notice.textContent = error.message;
    notice.hidden = false;
  }
}

function updateInfo() {
  const items = parseKeyInfo(ctl.pasted);
  document.querySelector("#key-info-result").innerHTML = items.map(({ name, code }) => `<div class="info-row">
    ${name ? kbd(name) : ""}${code ? `<code>${html(code)}</code>` : ""}
    ${name ? button("apply-info", "Use key name", `data-key="${html(name)}"`) : ""}
    ${code ? button("apply-info", "Use scan code", `data-key="${html(code)}"`) : ""}
  </div>`).join("") || (ctl.pasted.trim() ? '<p class="error">No key name or scan code found. Paste the output from Next Key Info.</p>' : "");
}

function ctlView() {
  const commands = Object.entries({
    "--next-key-info": "Next Key Info", "--set-config": "Load config", "--input": "Inject input",
    "--output": "Inject output", "--type": "Type text", "--press": "Press key", "--release": "Release key",
    "--wait": "Wait", "--toggle": "Toggle virtual key", "--timeout": "Set timeout", "--notify": "Notify",
  });
  return heading(...sections.ctl)
    + `<section class="panel command-panel">
      ${titleRow("Command builder", "Operations run in the order shown.", info("Command builder help", "Inject input sends keys through your mappings. Inject output goes straight to the focused app. Type text quotes the literal text as a Keymapper output expression. PowerShell commands target PowerShell 7.3 or newer with Standard native argument passing."))}
      <div class="ctl-content"><label>Shell<select id="shell">${option("bash", "Bash", ctl.shell)}${option("powershell", "PowerShell 7.3+", ctl.shell)}</select></label>
      <div class="ctl-operations">
      ${ctl.operations.map(({ flag, value }, index) => `<div class="ctl-row">
        <label>Operation<select aria-label="Operation" data-ctl-flag="${index}">${commands.map(([flagValue, label]) => option(flagValue, label, flag)).join("")}</select></label>
        ${flag === "--type" ? `<label>Text to type<textarea data-ctl-value="${index}" rows="2">
${html(value)}</textarea></label>`
          : ctlOptions[flag] ? `<label>${ctlOptions[flag]}<input data-ctl-value="${index}" value="${html(value)}"></label>` : '<span></span>'}
        <div class="row-actions">
          ${iconButton("ctl-up", "Move operation up", "↑", `data-index="${index}" ${index === 0 ? "disabled" : ""}`)}
          ${iconButton("ctl-down", "Move operation down", "↓", `data-index="${index}" ${index === ctl.operations.length - 1 ? "disabled" : ""}`)}
          ${iconButton("ctl-delete", "Remove operation", "×", `data-index="${index}"`)}
        </div>
      </div>`).join("")}</div>
      ${button("ctl-add", "＋ Add operation")}
      <p class="error" id="command-error" role="status" hidden></p><pre id="command-preview" tabindex="0"></pre>
      ${button("copy-command", "Copy command", "", "primary")}</div>
    </section>
    <section class="panel info-panel">
      ${titleRow("Next Key Info", "Run the command, press a key, then paste its output below.")}
      <div class="ctl-content"><label>Terminal output<textarea id="key-info" rows="4" placeholder="key_name = 'CapsLock'&#10;scan_code = 0x003A">${html(ctl.pasted)}</textarea></label><div id="key-info-result" aria-live="polite"></div></div>
    </section>`;
}

const viewRenderers = { mappings: mappingsView, macros: macrosView, simulator: simulatorView, ctl: ctlView };
function render() {
  releaseTesterKeys();
  workspace.innerHTML = viewRenderers[view]();
  document.body.dataset.view = view;
  if (view === "simulator") refreshKeyboard();
  document.querySelectorAll("#navigation button").forEach((entry) => {
    if (entry.dataset.view === view) entry.setAttribute("aria-current", "page");
    else entry.removeAttribute("aria-current");
  });
  if (view === "ctl") {
    commandStatus();
    updateInfo();
  }
  preview();
}

document.querySelector("#navigation").onclick = (event) => {
  const name = event.target.closest("[data-view]")?.dataset.view;
  if (!name) return;
  stopRecording(false);
  if (view !== name) resetTester();
  view = name;
  render();
};

const keyGroupChoices = {
  single: ["Sequence", "A B", "Press each key in order."],
  chord: ["Simultaneous", "(A B)", "Press both keys together in any order."],
  held: ["Hold first", "A{B}", "Hold the first key while pressing the second."],
};

function groupingChoices(name, legend, values, current, attributes = "") {
  return `<fieldset class="key-grouping"><legend>${legend}</legend><div class="key-group-options">
    ${values.map((value) => {
      const [label, example, tip] = keyGroupChoices[value];
      return `<label title="${tip}"><input type="radio" name="${name}" value="${value}" ${attributes} ${current === value ? "checked" : ""}>
        <span>${label} <code>${example}</code></span></label>`;
    }).join("")}
  </div></fieldset>`;
}

function keyPicker(scope) {
  return `<div class="key-picker">
    <label>Search keys<input data-key-picker="${scope}" list="key-options" autocomplete="off" placeholder="e.g. CapsLock"></label>
    ${button("add-key", "Add key", `data-scope="${scope}"`)}
    ${groupingChoices(`pick-shape-${scope}`, "Add as", ["single", "chord", "held"], editor.keyShapes[scope] ?? "single", `data-key-shape="${scope}"`)}
  </div>`;
}

function editablePair(step) {
  if (step.type !== "keys" || step.keys.length > 2) return null;
  if (!step.sequence) return step.keys.length === 2 ? step.keys : null;
  const child = step.sequence[0];
  if (step.keys.length === 1 && step.sequence.length === 1 && child.type === "keys" && !child.sequence && child.keys.length === 1)
    return [...step.keys, child.keys[0]];
  return null;
}

function stepEditor(step, index, scope, total) {
  const ref = `data-scope="${scope}" data-index="${index}"`;
  let field = stepSummary(step);
  const grouping = editablePair(step)
    ? groupingChoices(`pair-shape-${scope}-${index}`, "Key pair", ["chord", "held"], step.shape === "held" ? "held" : "chord",
      `data-pair-shape="${scope}" data-pair-index="${index}"`)
    : "";
  if (step.type === "wait" || step.type === "hold") {
    field = `${step.type === "hold" ? `<label>Hold key<input ${ref} data-field="key" list="key-options" value="${html(step.key)}"></label>` : ""}
      <label>Milliseconds<input ${ref} data-field="ms" type="number" min="1" max="65535" value="${html(step.ms)}"></label>`;
  }
  if (step.type === "text") field = `<label>Text<textarea ${ref} data-field="value" rows="2">${html(step.value)}</textarea></label>`;
  if (step.type === "macro") field = `<label>Macro<select aria-label="Macro" ${ref} data-field="id">${option("", "Choose a macro", step.id)}${state.macros.map(({ id, name }) => option(id, name, step.id)).join("")}</select></label>`;
  return `<li class="step-row" tabindex="-1"><span class="step-kind">${stepLabels[step.type]}</span><div class="step-fields">${field}</div><div class="row-actions">
    ${iconButton("step-up", "Move step up", "↑", `${ref} ${index === 0 ? "disabled" : ""}`)}
    ${iconButton("step-down", "Move step down", "↓", `${ref} ${index === total - 1 ? "disabled" : ""}`)}
    ${iconButton("step-delete", "Remove step", "×", ref)}
    </div>${grouping}</li>`;
}

function stepsEditor(steps, scope) {
  const add = (type) => button("add-step", stepLabels[type], `data-scope="${scope}" data-type="${type}"`);
  const timing = ["wait", "hold", "break"];
  return `<ol class="step-list">${steps.map((step, index) => stepEditor(step, index, scope, steps.length)).join("")}</ol>
    ${steps.length ? "" : `<p class="muted">${scope === "output" ? "Leave blank to block the input." : scope === "input" ? "Start by recording or choosing a key." : "No steps yet."}</p>`}
    <div class="record-row">${button("record", scope === "macro" ? "Record macro keys" : `Record ${scope}`, `data-scope="${scope}"`, "record-button")}</div>
    ${keyPicker(scope)}
    ${scope === "input" ? "" : `<div class="add-steps">
      ${add("text")}
      ${scope === "output" && state.macros.length ? add("macro") : ""}
      ${scope === "macro" ? timing.map(add).join("") : `<details class="output-timing" ${editor.timingOpen ? "open" : ""}>
        <summary>Timing and release</summary>
        <div class="add-steps">${timing.map(add).join("")}
          ${info("About output steps", "Delay waits before the next step. Hold key keeps a key down for a set time. On release runs the following steps when you release the input.")}
        </div>
      </details>`}
    </div>`}`;
}

function expressionEditor(expr, scope) {
  const title = scope === "input" ? "Input" : "Output";
  const instruction = scope === "input" ? "What you press" : "What Keymapper sends";
  const hint = scope === "input" ? "A sequence matches successive taps. A chord matches keys pressed together. Use the picker for Tab or keys your browser reserves." : "Use the visual editor to send keys or text. Switch to Keymapper expression to enter configuration syntax directly.";
  return `<section class="edit-section">
    <header><div class="edit-title"><h3>${title}</h3><p class="muted">${instruction}</p></div>${info(`About ${scope}`, hint)}<label class="mode-label">Entry mode<select aria-label="${title} entry mode" data-mode="${scope}">${option("visual", "Visual editor", expr.mode)}${option("raw", "Keymapper expression", expr.mode)}</select></label></header>
    ${expr.mode === "visual" ? stepsEditor(expr.steps, scope) : `<label>${title} expression<input data-raw="${scope}" value="${html(expr.raw)}" spellcheck="false" placeholder="${scope === "input" ? "Control{K}" : "Escape"}"></label>`}
  </section>`;
}

function renderEditor() {
  const macro = editor.kind === "macro";
  const item = editor.value;
  dialog.classList.toggle("mapping-editor", !macro);
  dialog.innerHTML = `<form id="editor-form">
    <header class="dialog-heading"><h2 id="dialog-title">${editor.exists ? "Edit" : "New"} ${macro ? "macro" : "mapping"}</h2>
      ${iconButton("close-editor", "Close editor", "×")}
    </header>
    <div class="dialog-body">
      <label>${macro ? "Macro name" : "Mapping name"}<input id="editor-name" value="${html(item.name)}" placeholder="${macro ? "mySequence" : "Use default name"}" autocomplete="off"></label>
      ${macro ? `<section class="edit-section"><header><h3>Macro steps</h3>${info("About macro names", "Use a lowercase first letter, then letters, numbers, or underscores. Refer to the macro by name in your config.")}</header>${stepsEditor(item.steps, "macro")}</section>`
        : `<div class="mapping-editor-columns">${expressionEditor(item.input, "input")}${expressionEditor(item.output, "output")}</div>`}
      <p id="editor-error" class="error" role="status" hidden></p>
      ${keyboardList}
    </div>
    <footer class="dialog-footer">${button("close-editor", "Cancel")}<button type="submit" class="button primary">Save ${macro ? "macro" : "mapping"}</button></footer>
  </form>`;
  dialog.setAttribute("aria-labelledby", "dialog-title");
}

function defaultMappingName(mappings) {
  const names = new Set(mappings.map(({ name }) => name));
  let number = 1;
  while (names.has(`Mapping ${number}`)) number++;
  return `Mapping ${number}`;
}

function openEditor(kind, item, start = "input") {
  const existing = Boolean(item);
  const defaults = kind === "macro" ? { id: uid(), name: "", steps: [] } : { id: uid(), name: defaultMappingName(state.mappings), input: expression([]), output: expression([]) };
  editor = {
    kind, exists: existing, original: item ? JSON.stringify(item) : null, value: item ? structuredClone(item) : defaults,
    useDefaultName: kind === "rule" && !existing, timingOpen: false, keyShapes: {},
  };
  if (start !== "input") editor.value.input.steps.push(key(start));
  renderEditor();
  dialog.showModal();
  dialog.querySelector("#editor-name").select();
  dialog.querySelector("#editor-name").focus();
}

function editorError(message) {
  const error = dialog.querySelector("#editor-error");
  error.textContent = message;
  error.hidden = false;
}

function scopedSteps(scope) {
  return scope === "macro" ? editor.value.steps : editor.value[scope].steps;
}

function move(items, index, delta) {
  const target = index + delta;
  if (target >= 0 && target < items.length) [items[index], items[target]] = [items[target], items[index]];
}

function addPicked(scope) {
  const field = dialog.querySelector(`[data-key-picker="${scope}"]`);
  const shape = editor.keyShapes[scope] ?? "single";
  const name = canonicalKey(field.value.trim());
  if (!isKey(name)) {
    editorError("Choose a known Keymapper key or enter a scan code.");
    field.focus();
    return;
  }
  const steps = scopedSteps(scope);
  const last = steps.at(-1);
  if (shape !== "single" && last?.type === "keys") {
    if (last.sequence) {
      editorError("Add a separate key before creating a new chord or held group.");
      return;
    }
    if (last.keys.includes(name)) {
      editorError("A chord or held group needs distinct keys.");
      return;
    }
    last.keys.push(name);
    last.shape = shape;
    editor.keyShapes[scope] = "single";
  } else steps.push(key(name));
  renderEditor();
  dialog.querySelector(`[data-key-picker="${scope}"]`).focus();
}

function captureTime(capture) {
  const now = performance.now();
  capture.origin ??= now;
  return Math.round(now - capture.origin);
}

function recordPress(capture, name) {
  if (capture.down.has(name)) return;
  capture.down.add(name);
  const press = { key: name, down: true, time: captureTime(capture) };
  capture.events.push(press);
  return press;
}

function recordRelease(capture, name) {
  if (!capture.down.delete(name)) return;
  capture.events.push({ key: name, down: false, time: captureTime(capture) });
}

function completedEvents(capture) {
  const time = capture.events.at(-1)?.time ?? 0;
  return [...capture.events, ...[...capture.down].reverse().map((key) => ({ key, down: false, time }))];
}

function updateRecording() {
  const capture = recording;
  if (!capture) return;
  const output = capture.bar.querySelector("output");
  if (!capture.events.length) {
    output.textContent = "Listening for keys…";
    return;
  }
  if (capture.scope === "sim") {
    const last = capture.events.at(-1);
    output.textContent = `${capture.events.length} events · ${last.down ? "↓" : "↑"} ${last.key}`;
    return;
  }
  try {
    output.textContent = stepsFromRecording(completedEvents(capture)).map((step) => stepText(step)).join(" ");
  } catch (error) {
    output.textContent = error.message;
  }
}

const recordingHoldMs = 750;
const recordingHoldActions = { Escape: "cancel", Enter: "save", NumpadEnter: "save" };

function startRecordingHold(capture, name, press, activate) {
  const action = recordingHoldActions[name];
  const progress = capture.bar.querySelector(`[data-hold-progress="${action}"]`);
  progress.hidden = false;
  const animation = matchMedia("(prefers-reduced-motion: reduce)").matches ? null
    : progress.firstElementChild.animate(
      [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
      { duration: recordingHoldMs, fill: "forwards" },
    );
  const timer = setTimeout(() => {
    if (recording !== capture) return;
    stopRecordingHold(capture, name);
    consumedRecordingKeys.add(name);
    if (action === "cancel") {
      stopRecording(false);
      announce("Recording canceled");
      return;
    }
    // The held Enter is a recorder command. A tap remains an input event.
    if (press) {
      capture.down.delete(name);
      capture.events.splice(capture.events.indexOf(press), 1);
    }
    if (!capture.events.length) {
      capture.origin = undefined;
      capture.bar.querySelector("output").textContent = "Record at least one key before saving.";
      return;
    }
    if (stopRecording(true)) announce("Recording saved");
  }, recordingHoldMs);
  capture.holds.set(name, { timer, animation, progress, activate });
}

function stopRecordingHold(capture, name) {
  const hold = capture.holds.get(name);
  if (!hold) return;
  capture.holds.delete(name);
  clearTimeout(hold.timer);
  hold.animation?.cancel();
  hold.progress.hidden = ![...capture.holds.values()].some((other) => other.progress === hold.progress);
  return hold.activate;
}

const mouseKeys = ["ButtonLeft", "ButtonMiddle", "ButtonRight", "ButtonBack", "ButtonForward"];

function startRecording(scope, trigger) {
  stopRecording(false);
  const bar = document.createElement("div");
  bar.className = "recording";
  bar.tabIndex = -1;
  bar.setAttribute("aria-label", "Key recorder");
  bar.innerHTML = `<span class="record-dot" aria-hidden="true"></span><output aria-live="polite"></output>
    <div class="actions">${button("finish-recording", "Use recording")}${button("cancel-recording", "Cancel recording")}</div>
    <div class="recording-shortcuts">
      <div class="recording-shortcut"><span>Hold <kbd>Enter</kbd> to save</span>
        <span class="hold-progress enter-progress" data-hold-progress="save" aria-hidden="true" hidden><span></span></span>
      </div>
      <div class="recording-shortcut"><span>Hold <kbd>Esc</kbd> to cancel</span>
        <span class="hold-progress escape-progress" data-hold-progress="cancel" aria-hidden="true" hidden><span></span></span>
      </div>
    </div>
    <div class="pointer-capture" aria-label="Mouse recording area">Click or scroll here to record mouse input</div>`;
  const pointer = bar.querySelector(".pointer-capture");
  // Mouse events fire for every button, even when another button is held.
  // Suppress synthesized mouse events from touch and pen input.
  pointer.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse") event.preventDefault();
  });
  pointer.addEventListener("mousedown", (event) => {
    const name = mouseKeys[event.button];
    if (!name || !recording) return;
    event.preventDefault();
    recordPress(recording, name);
    updateRecording();
  });
  pointer.addEventListener("contextmenu", (event) => event.preventDefault());
  pointer.addEventListener("wheel", (event) => {
    if (!recording || !event.deltaX && !event.deltaY) return;
    event.preventDefault();
    const name = Math.abs(event.deltaX) > Math.abs(event.deltaY)
      ? (event.deltaX > 0 ? "WheelRight" : "WheelLeft")
      : (event.deltaY > 0 ? "WheelDown" : "WheelUp");
    recordPress(recording, name);
    recordRelease(recording, name);
    updateRecording();
  }, { passive: false });
  trigger.parentElement.insertAdjacentElement("afterend", bar);
  recording = { scope, trigger, bar, down: new Set(), events: [], holds: new Map() };
  updateRecording();
  bar.focus();
}

function stopRecording(apply) {
  const capture = recording;
  if (!capture) return;
  const use = apply && capture.events.length;
  let steps;
  if (use && capture.scope !== "sim") {
    try {
      steps = stepsFromRecording(completedEvents(capture));
    } catch (error) {
      capture.bar.querySelector("output").textContent = error.message;
      return;
    }
  }

  for (const name of capture.holds.keys()) {
    consumedRecordingKeys.add(name);
    stopRecordingHold(capture, name);
  }
  recording = null;
  capture.bar.remove();
  if (!use) {
    capture.trigger.focus();
    if (apply) announce("Record at least one key.");
    return;
  }

  if (capture.scope === "sim") {
    queueStaged();
    for (const name of [...capture.down].reverse()) recordRelease(capture, name);
    sim.trial.push({ type: "recording", events: capture.events });
    invalidateTrial();
    render();
    document.querySelector("#record-trial")?.focus();
  } else {
    scopedSteps(capture.scope).push(...steps);
    renderEditor();
    dialog.querySelector(`[data-action="record"][data-scope="${capture.scope}"]`)?.focus();
  }
  return true;
}

window.addEventListener("mouseup", (event) => {
  const name = mouseKeys[event.button];
  if (!recording?.down.has(name)) return;
  recordRelease(recording, name);
  updateRecording();
}, true);

window.addEventListener("keydown", (event) => {
  if (!recording && !consumedRecordingKeys.size) return;
  const name = eventKey(event);
  if (consumedRecordingKeys.has(name)) {
    if (event.repeat) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    consumedRecordingKeys.delete(name);
  }
  if (!recording || event.key === "Tab") return;
  const targetButton = event.target.closest?.("button");
  if (targetButton && event.key === " ") return;
  event.preventDefault();
  event.stopPropagation();
  if (name && !event.repeat && !recording.down.has(name)) {
    const action = recordingHoldActions[name];
    const activate = action === "save" ? targetButton : null;
    const press = activate ? null : recordPress(recording, name);
    if (action) startRecordingHold(recording, name, press, activate);
  }
  updateRecording();
}, true);
window.addEventListener("keyup", (event) => {
  if (!recording && !consumedRecordingKeys.size) return;
  const name = eventKey(event);
  if (consumedRecordingKeys.delete(name)) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (!recording) return;
  const activate = stopRecordingHold(recording, name);
  recordRelease(recording, name);
  updateRecording();
  if (activate && activate === document.activeElement) activate.click();
}, true);
window.addEventListener("blur", () => {
  releaseTesterKeys();
  if (!recording) return;
  stopRecording(false);
  announce("Recording canceled when the window lost focus.");
});

dialog.addEventListener("cancel", (event) => {
  if (editor?.saving || recording || consumedRecordingKeys.has("Escape")) event.preventDefault();
});
dialog.addEventListener("close", () => { if (!dialog.open) editor = null; });
dialog.addEventListener("input", (event) => {
  const field = event.target;
  if (field.id === "editor-name") {
    editor.value.name = field.value;
    editor.useDefaultName = !field.value.trim();
  }
  if (field.dataset.raw) editor.value[field.dataset.raw].raw = field.value;
  if (field.dataset.field) scopedSteps(field.dataset.scope)[Number(field.dataset.index)][field.dataset.field] = field.value;
});
dialog.addEventListener("change", ({ target }) => {
  if (target.dataset.keyShape) {
    editor.keyShapes[target.dataset.keyShape] = target.value;
    return;
  }
  if (target.dataset.pairShape) {
    const scope = target.dataset.pairShape;
    const index = Number(target.dataset.pairIndex);
    const steps = scopedSteps(scope);
    const keys = editablePair(steps[index]);
    if (!keys) return;
    stopRecording(false);
    steps[index] = { type: "keys", keys, shape: target.value };
    renderEditor();
    dialog.querySelector(`[data-pair-shape="${scope}"][data-pair-index="${index}"]:checked`).focus();
    return;
  }
  const scope = target.dataset.mode;
  if (!scope) return;
  stopRecording(false);
  const expr = editor.value[scope];
  if (target.value === "raw" && !expr.raw) {
    try { expr.raw = expressionText(expr, state.macros); } catch { expr.raw = ""; }
  }
  expr.mode = target.value;
  renderEditor();
  dialog.querySelector(`[data-mode="${scope}"]`).focus();
});
dialog.addEventListener("keydown", (event) => {
  const picker = event.target.dataset.keyPicker;
  if (picker && event.key === "Enter") {
    event.preventDefault();
    addPicked(picker);
  }
});
class DraftConflict extends Error {}

dialog.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (recording || editor.saving) return;
  const form = editor;
  const item = structuredClone(form.value);
  const isMacro = form.kind === "macro";
  const collection = isMacro ? "macros" : "mappings";
  const asCopy = event.submitter?.value === "copy";
  item.name = item.name.trim();
  if (isMacro && !item.name) {
    editorError("Enter a name.");
    dialog.querySelector("#editor-name").focus();
    return;
  }
  form.saving = true;
  try {
    await updateDraft((draft) => {
      const values = draft[collection];
      if (!isMacro && form.useDefaultName) item.name = defaultMappingName(values);
      const index = values.findIndex(({ id }) => id === item.id);
      if (asCopy) {
        item.id = uid();
        delete item.sourceGroup;
        delete item.sourceContext;
        delete item.importedLine;
        if (isMacro) {
          const base = item.name;
          let number = 1;
          do item.name = `${base}_copy${number++}`; while (values.some(({ name }) => name === item.name));
        }
        if (isMacro) values.push(item);
        else addDraftMapping(draft, item);
      } else if (form.exists) {
        if (index < 0 || JSON.stringify(values[index]) !== form.original)
          throw new DraftConflict("This item changed in another tab. Save your edits as a copy to keep both versions.");
        const previous = values[index];
        if (isMacro && previous.name !== item.name && manualReference(draft, previous.name))
          throw new Error("Update manual expressions that reference the old name before renaming this macro.");
        values[index] = item;
      } else if (isMacro) values.push(item);
      else addDraftMapping(draft, item);
    });
    dialog.close();
    render();
    workspace.querySelector(`[data-action="edit-${isMacro ? "macro" : "rule"}"][data-id="${item.id}"]`)?.focus();
    announce(isMacro ? "Macro saved" : "Mapping saved");
  } catch (error) {
    editorError(error.message);
    if (error instanceof DraftConflict && !dialog.querySelector('[value="copy"]')) {
      const copy = document.createElement("button");
      copy.className = "button";
      copy.type = "submit";
      copy.value = "copy";
      copy.textContent = "Save as copy";
      dialog.querySelector('button[type="submit"]').before(copy);
      copy.focus();
    }
  } finally {
    form.saving = false;
  }
});

function handleEditorAction(action, node) {
  if (editor.saving) return;
  const { scope, type, index } = node.dataset;
  if (action === "finish-recording" || action === "cancel-recording") {
    stopRecording(action === "finish-recording");
    return;
  }
  if (action === "close-editor") {
    stopRecording(false);
    dialog.close();
    return;
  }
  if (recording) stopRecording(false);
  if (action === "record") startRecording(scope, node);
  if (action === "add-key") addPicked(scope);
  if (action === "add-step") {
    if (scope === "output" && node.closest(".output-timing")) editor.timingOpen = true;
    const defaults = { text: { value: "" }, wait: { ms: 150 }, hold: { key: "", ms: 250 }, break: {}, macro: { id: "" } };
    scopedSteps(scope).push({ type, ...defaults[type] });
    renderEditor();
    dialog.querySelector(`[data-scope="${scope}"][data-index="${scopedSteps(scope).length - 1}"][data-field]`)?.focus();
  }
  if (action.startsWith("step-")) {
    const steps = scopedSteps(scope);
    const position = Number(index);
    if (action === "step-delete") steps.splice(position, 1);
    else move(steps, position, action === "step-up" ? -1 : 1);
    renderEditor();
    if (action === "step-delete") {
      dialog.querySelector(`[data-key-picker="${scope}"]`)?.focus();
    } else {
      const target = position + (action === "step-up" ? -1 : 1);
      const control = dialog.querySelector(`[data-action="${action}"][data-scope="${scope}"][data-index="${target}"]`);
      (control?.disabled ? control.closest(".step-row") : control)?.focus();
    }
  }
}
dialog.addEventListener("toggle", ({ target }) => {
  if (target.matches(".output-timing") && target.isConnected && editor) editor.timingOpen = target.open;
}, true);
dialog.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action]");
  if (target) handleEditorAction(target.dataset.action, target);
});

function queueStaged() {
  if (sim.staged.length) {
    sim.trial.push({ type: "keys", keys: sim.staged, shape: sim.group, ms: sim.hold });
    sim.staged = [];
  }
}

function queueKey(name) {
  if (!document.querySelector("#sim-hold").reportValidity()) return false;
  if (sim.group === "single") sim.trial.push({ ...key(name), ms: sim.hold });
  else if (sim.staged.includes(name)) sim.staged = sim.staged.filter((entry) => entry !== name);
  else sim.staged.push(name);
  invalidateTrial();
  return true;
}

workspace.addEventListener("submit", (event) => {
  if (event.target.id === "sim-pause-picker") {
    event.preventDefault();
    queueStaged();
    sim.trial.push({ type: "wait", ms: sim.pause });
    invalidateTrial();
    render();
    document.querySelector("#sim-pause")?.focus();
  }
  if (event.target.id !== "sim-key-picker") return;
  event.preventDefault();
  const name = canonicalKey(document.querySelector("#sim-other-key").value.trim());
  if (!isKey(name) || /^Virtual/.test(name)) {
    announce("Choose a physical key name or enter a scan code.");
    return;
  }
  if (!queueKey(name)) return;
  resetTester();
  render();
  document.querySelector("#sim-other-key")?.focus();
});

async function runTrial() {
  if (sim.running) return;
  queueStaged();
  if (!sim.trial.some((step) => step.type !== "wait")) {
    announce("Queue or record keys for a trial.");
    return;
  }
  invalidateTrial();
  const revision = sim.revision;
  sim.running = true;
  try {
    const { text, ruleNames } = trialConfig();
    const output = await runKeymapper(text, sim.layout, { ...sim.context }, sim.trial);
    if (revision === sim.revision) {
      sim.ruleNames = ruleNames;
      sim.output = output;
    }
  } catch (error) {
    if (revision === sim.revision) sim.error = error.message;
  } finally {
    sim.running = false;
    refreshTrace();
  }
}

async function mutateRules(action, id) {
  const rule = state.mappings.find((item) => item.id === id);
  if (!rule) return;
  if (action === "edit-rule") {
    openEditor("rule", rule);
    return;
  }
  const original = JSON.stringify(rule);
  if (action === "delete-rule" && !window.confirm(`Delete “${rule.name}”?`)) return;
  try {
    await updateDraft((draft) => {
      const { mappings } = draft;
      const index = mappings.findIndex((item) => item.id === id);
      if (index < 0) throw new DraftConflict("This mapping was removed in another tab.");
      if (action === "delete-rule") {
        if (original !== JSON.stringify(mappings[index])) throw new DraftConflict("This mapping changed in another tab. Review it before deleting.");
        mappings.splice(index, 1);
      } else if (action === "duplicate-rule") {
        const duplicate = structuredClone(mappings[index]);
        mappings.splice(index + 1, 0, { ...duplicate, id: uid(), name: `${duplicate.name} (copy)` });
      } else {
        const delta = action === "move-rule-up" ? -1 : 1;
        if (canMoveRule(draft, index, delta)) move(mappings, index, delta);
      }
    });
    render();
    if (action === "move-rule-up" || action === "move-rule-down") {
      const row = workspace.querySelector(`.rule-name[data-id="${CSS.escape(id)}"]`);
      const control = row?.closest(".rule-row")?.querySelector(`[data-action="${action}"]:not(:disabled)`);
      (control ?? row)?.focus();
    }
  } catch (error) {
    announce(error.message);
  }
}

function manualReference(draft, name) {
  const reference = new RegExp(`\\b${name}\\b`);
  return draft.source?.parts.some((part) => typeof part === "string" && reference.test(part))
    || draft.mappings.some(({ input, output }) => [input, output].some((expr) => isManualExpression(expr) && reference.test(expr.raw)));
}

function macroReferenced(draft, macro) {
  return draft.mappings.some(({ output }) => !isManualExpression(output) && output.steps.some((step) => step.type === "macro" && step.id === macro.id))
    || manualReference(draft, macro.name);
}

async function deleteMacro(id) {
  const macro = state.macros.find((item) => item.id === id);
  if (!macro) return;
  const warning = "This macro is referenced by a mapping. Replace or remove that reference first.";
  if (macroReferenced(state, macro)) { announce(warning); return; }
  const original = JSON.stringify(macro);
  if (!window.confirm(`Delete “${macro.name}”?`)) return;
  try {
    await updateDraft((draft) => {
      const latest = draft.macros.find((item) => item.id === id);
      if (JSON.stringify(latest) !== original) throw new DraftConflict("This macro changed in another tab. Review it before deleting.");
      if (macroReferenced(draft, latest)) throw new DraftConflict(warning);
      draft.macros = draft.macros.filter((item) => item.id !== id);
    });
    render();
  } catch (error) {
    announce(error.message);
  }
}

workspace.addEventListener("click", (event) => {
  const node = event.target.closest("[data-action]") ?? event.target.closest(".rule-row")?.querySelector(".rule-name");
  if (!node || node.disabled) return;
  const { action, id, index, key: name } = node.dataset;
  if (action === "finish-recording" || action === "cancel-recording") {
    stopRecording(action === "finish-recording");
    return;
  }
  if (recording) stopRecording(false);
  if (action === "import-config") openImport();
  if (action === "add-rule") openEditor("rule");
  if (action === "edit-rule") node.focus();
  if (["edit-rule", "delete-rule", "duplicate-rule", "move-rule-up", "move-rule-down"].includes(action)) mutateRules(action, id);
  if (action === "add-macro") openEditor("macro");
  if (action === "edit-macro") openEditor("macro", state.macros.find((macro) => macro.id === id));
  if (action === "delete-macro") deleteMacro(id);
  if (action === "clear-tester") {
    resetTester(true);
    workspace.querySelector("#test-typing").focus();
  }
  if (action === "record-trial") {
    resetTester();
    startRecording("sim", node);
  }
  if (["sim-key", "queue-group", "clear-trial", "run-trial"].includes(action)) {
    resetTester();
    if (action === "sim-key" && !queueKey(name)) return;
    if (action === "queue-group") {
      if (!document.querySelector("#sim-hold").reportValidity()) return;
      queueStaged();
      invalidateTrial();
    }
    if (action === "clear-trial") {
      sim.trial = [];
      sim.staged = [];
      invalidateTrial();
    }
    if (action === "run-trial") runTrial();
    render();
    workspace.querySelector(name ? `[data-key="${CSS.escape(name)}"]` : `[data-action="${action}"]`)?.focus();
  }
  if (action === "copy-command") copy(commandText(ctl.operations, ctl.shell));
  if (["ctl-add", "ctl-delete", "ctl-up", "ctl-down"].includes(action)) {
    if (action === "ctl-add") ctl.operations.push({ flag: "--input", value: "" });
    else if (action === "ctl-delete") ctl.operations.splice(Number(index), 1);
    else move(ctl.operations, Number(index), action === "ctl-up" ? -1 : 1);
    render();
    if (action === "ctl-add") workspace.querySelector(`[data-ctl-flag="${ctl.operations.length - 1}"]`)?.focus();
    if (action === "ctl-up" || action === "ctl-down") {
      const position = Number(index) + (action === "ctl-up" ? -1 : 1);
      const control = workspace.querySelector(`[data-action="${action}"][data-index="${position}"]:not(:disabled)`);
      (control ?? workspace.querySelector(`[data-ctl-flag="${position}"]`))?.focus();
    }
  }
  if (action === "apply-info") openEditor("rule", null, name);
});

workspace.addEventListener("change", ({ target }) => {
  if (target.id === "show-mapping-triggers") {
    sim.showTriggers = target.checked;
    saveTrialSettings();
    refreshKeyboard();
  }
  if (target.id === "sim-group") {
    stopRecording(false);
    queueStaged();
    sim.group = target.value;
    render();
    document.querySelector("#sim-group").focus();
  }
  if (target.id === "sim-layout") {
    sim.layout = target.value;
    resetTester();
    invalidateTrial();
    refreshTrace();
  }
  if (target.id === "sim-custom") {
    sim.useCustomConfig = target.checked;
    if (target.checked && sim.customConfig === null) sim.customConfig = configText(state);
    saveTrialSettings();
    resetTester();
    invalidateTrial();
    render();
    document.querySelector("#sim-custom")?.focus();
  }
  if (target.id === "shell") {
    ctl.shell = target.value;
    commandStatus();
  }
  if (target.hasAttribute("data-ctl-flag")) {
    const index = Number(target.dataset.ctlFlag);
    ctl.operations[index] = { flag: target.value, value: "" };
    render();
    workspace.querySelector(`[data-ctl-flag="${index}"]`).focus();
  }
});

workspace.addEventListener("toggle", ({ target }) => {
  if (target.id === "sim-options" && target.isConnected) sim.optionsOpen = target.open;
}, true);

workspace.addEventListener("input", ({ target }) => {
  if (target.id === "test-typing") target.value = tester.text;
  if (target.id === "sim-hold" && target.validity.valid && target.value) sim.hold = Number(target.value);
  if (target.id === "sim-pause" && target.validity.valid && target.value) sim.pause = Number(target.value);
  if (target.id === "sim-config") {
    sim.customConfig = target.value;
    document.querySelector("#sim-config-limit").hidden = target.value.length <= 65536;
    saveTrialSettings();
    resetTester();
    invalidateTrial();
    refreshTrace();
  }
  if (target.dataset.simContext) {
    sim.context[target.dataset.simContext] = target.value;
    resetTester();
    invalidateTrial();
    refreshTrace();
  }
  if (target.id === "key-info") {
    ctl.pasted = target.value;
    updateInfo();
  }
  if (target.hasAttribute("data-ctl-value")) {
    ctl.operations[Number(target.dataset.ctlValue)].value = target.value;
    commandStatus();
  }
});

render();
