import { createServer as createHttpServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { classify as mockClassify } from "./mock-ai.mjs";
import { triage, MODEL_TIMEOUT_MS } from "./triage.mjs";

const html = await readFile(new URL("./index.html", import.meta.url));
const uiScript = await readFile(new URL("./ui.mjs", import.meta.url));

const MAX_BODY_BYTES = 64 * 1024;

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function createServer({ classify = mockClassify, timeoutMs = MODEL_TIMEOUT_MS } = {}) {
  return createHttpServer(async (request, response) => {
    if (request.method === "GET" && request.url === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(html);
      return;
    }
    if (request.method === "GET" && request.url === "/ui.mjs") {
      response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
      response.end(uiScript);
      return;
    }
    if (request.method !== "POST" || request.url !== "/api/triage") {
      return json(response, 404, { status: "not_found" });
    }
    try {
      const rawBody = await readBody(request);
      // Слишком большое тело считаем некорректным вводом.
      const { httpStatus, body } =
        rawBody === null
          ? { httpStatus: 400, body: { status: "invalid_input" } }
          : await triage(rawBody, { classify, timeoutMs });
      json(response, httpStatus, body);
    } catch {
      json(response, 500, { status: "server_error" });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, "127.0.0.1", () => {
    console.log(`Открыто: http://127.0.0.1:${port}`);
  });
}
