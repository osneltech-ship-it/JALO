import { cp, mkdir, rm, readdir, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
for (const dir of ["public", "server", "api"])
  for (const file of await readdir(dir)) {
    if (!file.endsWith(".js") && !file.endsWith(".mjs")) continue;
    const result = spawnSync(process.execPath, ["--check", `${dir}/${file}`], {
      stdio: "inherit",
    });
    if (result.status) process.exit(result.status);
  }
JSON.parse(await readFile("public/manifest.webmanifest", "utf8"));
await rm("dist", { recursive: true, force: true });
await mkdir("dist");
await cp("public", "dist", { recursive: true });
console.log("JALO listo: dist/ + api/index.js");
