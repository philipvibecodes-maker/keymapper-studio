# Keymapper Studio

A browser-local GUI for generating [Keymapper 5.8.1](https://github.com/houmain/keymapper/blob/5.8.1/README.md) configurations. Build and record mappings, compose reusable macros, preview supported rules in the simulator, and download `keymapper.conf`. The command builder generates commands to run in a local terminal.

## Develop and test

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm run dev
pnpm run test:e2e
```

The site is served directly from `dist/`. Browser drafts are kept in local storage. The simulator uses complete key trials and covers visual rules and macros. Use Keymapper to verify advanced expressions, OS-specific keys, timing, and physical-device behavior.

## Live Linux verification

On a Linux desktop with Keymapper 5.8.1 installed, keep `keymapperd.service` idle and run `pnpm run test:live`. The test uses the NUC's desktop session and its passwordless sudo available via `systemd-run --user`. It downloads the generated config, checks it with the installed parser, loads it through `keymapperctl`, and compares the simulator trace with actual output from Keymapper’s Linux virtual keyboard. A temporary config wrapper excludes physical devices, and the observer captures only Keymapper’s synthetic output device. The test stops the client and daemon it starts.
