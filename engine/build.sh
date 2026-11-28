#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
set -euo pipefail
cd "$(dirname "$0")/.."

keymapper_commit=3c30c151cb7648a0e196b6c06ef1725cb8b0b2e0
stage=$(mktemp -d)
trap 'python3 -c "import shutil,sys; shutil.rmtree(sys.argv[1])" "$stage"' EXIT
repo=${KEYMAPPER_SOURCE:-"$stage/keymapper"}
if [[ -z ${KEYMAPPER_SOURCE:-} ]]; then
  git clone --quiet --depth 1 --branch 5.8.1 https://github.com/houmain/keymapper.git "$repo"
fi
git -C "$repo" cat-file -e "$keymapper_commit^{commit}"
mkdir "$stage/upstream"
git -C "$repo" archive "$keymapper_commit" | tar -x -C "$stage/upstream"
patch -s -d "$stage/upstream" -p1 -i "$PWD/engine/keymapper.patch"
src="$stage/upstream/src"

mkdir -p dist/engine
em++ -std=c++17 -O2 -fexceptions -I"$src" engine/{browser,layout}.cpp \
  "$src"/runtime/{Stage,MatchKeySequence,MultiStage}.cpp \
  "$src"/config/{ParseConfig,ParseKeySequence,get_key_name}.cpp \
  "$src"/server/ServerState.cpp "$src"/common/output.cpp \
  "$src"/client/unix/StringTyperImpl.cpp \
  -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=worker -sDYNAMIC_EXECUTION=0 \
  -sEXPORTED_RUNTIME_METHODS=ccall -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=67108864 \
  -sSTACK_SIZE=524288 -o dist/engine/keymapper.mjs

chmod 644 dist/engine/keymapper.wasm
cp "$stage/upstream/LICENSE" dist/engine/LICENSE.txt
# The download contains the patched engine and the Studio source needed to rebuild.
mkdir -p "$stage/studio/engine" "$stage/studio/dist/engine"
cp engine/* "$stage/studio/engine/"
cp dist/{app.js,model.js,simulator.js,index.html,styles.css} "$stage/studio/dist/"
cp dist/engine/worker.js "$stage/studio/dist/engine/"
cp {package.json,pnpm-lock.yaml,server.mjs,README.md,LICENSE,playwright.config.js,playwright.live.config.js} "$stage/studio/"
cp -r tests "$stage/studio/"
tar -C "$stage" --sort=name --mtime='@0' --owner=0 --group=0 --numeric-owner -cf - upstream studio | gzip -n > dist/engine/source.tar.gz
