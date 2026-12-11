import { createServer } from "node:http";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { applyMatterEvent, createMatter } from "./domain.mjs";
import { withPlatform } from "./platform.mjs";

const port = Number(process.env.PORT ?? 4173);
const dataDirectory = path.resolve(process.env.ECO_DATA_DIR ?? ".data");
const dataFile = path.join(dataDirectory, "legal-digital-twin.json");
const maxBodyBytes = 1024 * 1024;

export async function loadRecords() {
  await mkdir(dataDirectory, { recursive: true });
  try {
    return JSON.parse(await readFile(dataFile, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

export async function saveRecords(records) {
  await mkdir(dataDirectory, { recursive: true });
  const temporaryFile = `${dataFile}.tmp`;
  await writeFile(temporaryFile, JSON.stringify(records, null, 2), "utf8");
  await rename(temporaryFile, dataFile);
}

function send(response, status, body) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBodyBytes) throw new Error("request body is too large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("request body must be valid JSON");
  }
}

export function createApp({ store = { load: loadRecords, save: saveRecords }, clock = () => new Date().toISOString() } = {}) {
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://localhost");
      if (request.method === "GET" && url.pathname === "/health") {
        return send(response, 200, { status: "ok", service: "eco-legal-digital-twin" });
      }
      if (url.pathname === "/matters" && request.method === "GET") {
        return send(response, 200, { records: await store.load() });
      }
      if (url.pathname === "/matters" && request.method === "POST") {
        const matter = createMatter(await readBody(request), clock());
        const records = await store.load();
        if (records.some((item) => item.id === matter.id)) return send(response, 409, { error: "matter id already exists" });
        records.push(matter);
        await store.save(records);
        return send(response, 201, matter);
      }
      const match = url.pathname.match(/^\/matters\/([^/]+)(?:\/events)?$/);
      if (match) {
        const id = decodeURIComponent(match[1]);
        const records = await store.load();
        const index = records.findIndex((item) => item.id === id);
        if (index < 0) return send(response, 404, { error: "matter not found" });
        if (request.method === "GET" && !url.pathname.endsWith("/events")) return send(response, 200, records[index]);
        if (request.method === "POST" && url.pathname.endsWith("/events")) {
          const matter = applyMatterEvent(records[index], await readBody(request), clock());
          records[index] = matter;
          await store.save(records);
          return send(response, 200, matter);
        }
      }
      return send(response, 404, { error: "not found" });
    } catch (error) {
      return send(response, 400, { error: error instanceof Error ? error.message : "invalid request" });
    }
  });
  return withPlatform(server, "eco-legal-digital-twin");
}

if (process.argv[1] && import.meta.url === new URL(`file:${path.resolve(process.argv[1])}`).href) {
  createApp().listen(port, "127.0.0.1", () => console.log(`eco-legal-digital-twin listening on http://127.0.0.1:${port}`));
}
