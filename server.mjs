import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const files = new Map([
  ["/", ["index.html", "text/html"]],
  ["/styles.css", ["styles.css", "text/css"]],
  ["/model.js", ["model.js", "text/javascript"]],
  ["/app.js", ["app.js", "text/javascript"]],
  ["/simulator.js", ["simulator.js", "text/javascript"]],
  ["/engine/worker.js", ["engine/worker.js", "text/javascript"]],
  ["/engine/keymapper.mjs", ["engine/keymapper.mjs", "text/javascript"]],
  ["/engine/keymapper.wasm", ["engine/keymapper.wasm", "application/wasm"]],
  ["/engine/LICENSE.txt", ["engine/LICENSE.txt", "text/plain"]],
  ["/engine/source.tar.gz", ["engine/source.tar.gz", "application/gzip"]],
]);
createServer(async (request, response) => {
  const file = files.get(new URL(request.url, "http://localhost").pathname);
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(new URL(`./dist/${file[0]}`, import.meta.url));
    const headers = {
      "Content-Type": file[1],
      "Content-Security-Policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self'",
    };
    response.writeHead(200, headers).end(body);
  } catch {
    response.writeHead(500).end();
  }
}).listen(Number(process.env.PORT ?? 4173), "127.0.0.1", function () {
  process.stdout.write(`Keymapper Studio at http://127.0.0.1:${this.address().port}\n`);
});
