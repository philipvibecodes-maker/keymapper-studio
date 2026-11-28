# Keymapper Studio

A browser-local GUI for generating [Keymapper 5.8.1](https://github.com/houmain/keymapper/blob/5.8.1/README.md) configurations. Build and record mappings, compose reusable macros, simulate key events, and download `keymapper.conf`. Run commands from the command builder in a local terminal. Type text uses quoted output expressions to preserve quotation marks and backslashes.

Use **Import config** under Mappings to upload a UTF-8 configuration or paste its contents. Standalone mappings that Studio recognizes are editable in place. Comments, definitions, include directives, and other syntax remain in the exported source. **Restore previous draft** swaps the active draft with the backup saved on import.

## Simulator

The Studio runs Keymapper’s parser, matching engine, and event scheduler in a WebAssembly worker. In the typing tester, press physical keys in the text field to see the text and keys Keymapper sends as you type. The selected layout determines the text. Tab moves focus. Queued trials use a fresh configuration and a simulated clock so you can replay exact timings. Use the generated config or paste one into the simulator's temporary config editor. Set simulated window and device attributes under **Simulation settings**.

The simulator converts text using direct key combinations from the US English, UK English, or German layouts. Characters that require dead keys, compose sequences, or a different layout produce a diagnostic. It previews terminal actions and does not access local configuration includes.

## Develop and test

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm run dev
pnpm run test:e2e
```

The site serves the assets in `dist/`. Browser drafts are stored locally. The browser tests cover the editor and the WebAssembly simulator.

## Build the browser engine

Activate Emscripten SDK 4.0.20 in the shell and run `pnpm run build:engine`. The build uses the pinned Keymapper 5.8.1 commit and applies the browser port in `engine/keymapper.patch`. Set `KEYMAPPER_SOURCE` to an existing Git checkout with that commit to build offline. The checked-in layout tables came from xkeyboard-config 2.46. `python3 engine/generate-layouts.py` regenerates them on Linux with libxkbcommon and the layout data installed.

The site’s engine source download contains the patched upstream sources, the browser integration, and the build scripts. This distribution uses GNU GPL v3. Layout-data attribution is included in `engine/XKB-COPYRIGHT`.

## Live Linux verification

On a Linux desktop with Keymapper 5.8.1 installed, keep `keymapperd.service` idle and run `pnpm run test:live`. The test uses the NUC's desktop session and its passwordless sudo available via `systemd-run --user`. It downloads the generated config, checks it with the installed parser, loads it through `keymapperctl`, and compares the simulator trace with actual output from Keymapper’s Linux virtual keyboard. A temporary config wrapper excludes physical devices, and the observer captures only Keymapper’s synthetic output device. The test stops the client and daemon it starts.
