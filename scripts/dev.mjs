import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import handler from "../api/index.js";
import * as webhook from "../api/webhook.js";
const root = path.resolve("public");
const port = Number(process.env.PORT || 5173);
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".webmanifest": "application/manifest+json",
};
http
  .createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/api/webhook") {
        let bytes = "";
        for await (const chunk of req) bytes += chunk;
        const request = new Request(`http://localhost:${port}` + req.url, {
          method: req.method,
          headers: req.headers,
          ...(req.method === "POST" ? { body: bytes } : {}),
        });
        const result = await webhook[req.method](request);
        res.writeHead(result.status, Object.fromEntries(result.headers));
        return res.end(await result.text());
      }
      if (url.pathname.startsWith("/api/")) return await handler(req, res);
      let file = path.resolve(root, "." + decodeURIComponent(url.pathname));
      if (file !== root && !file.startsWith(root + path.sep)) {
        res.writeHead(403);
        return res.end();
      }
      if (/^\/[a-zA-Z0-9][a-zA-Z0-9-]{1,28}[a-zA-Z0-9]\/?$/.test(url.pathname)) {
        try { await stat(file); } catch { file = path.join(root, "index.html"); }
      }
      if ((await stat(file)).isDirectory())
        file = path.join(file, "index.html");
      res.writeHead(200, {
        "Content-Type": types[path.extname(file)] || "application/octet-stream",
      });
      res.end(await readFile(file));
    } catch (e) {
      res.writeHead(404);
      res.end("Archivo no encontrado");
    }
  })
  .listen(port, "127.0.0.1", () => console.log(`JALO: http://localhost:${port}`));
