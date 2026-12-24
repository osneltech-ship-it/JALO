import { cp, mkdir, rm, readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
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
// Nombres con huella de contenido: evitan revalidar los mismos JS/CSS en
// cada visita sin mezclar versiones. Conservamos las rutas originales para dev.
let html=await readFile("dist/index.html","utf8");
const assets=[...html.matchAll(/(?:src|href)="((?:\.\/|\/)?[a-zA-Z0-9_-]+\.(?:js|css))"/g)].map(m=>m[1]);
for(const url of new Set(assets)){
  const file=url.replace(/^\.?\//,"");
  const content=await readFile("dist/"+file);
  const digest=createHash("sha256").update(content).digest("hex").slice(0,12);
  const versioned=file.replace(/\.(js|css)$/,"-"+digest+".$1");
  await writeFile("dist/"+versioned,content);
  html=html.replaceAll('"'+url+'"','"/'+versioned+'"');
}
await writeFile("dist/index.html",html);
console.log("JALO listo: dist/ + api/index.js");
