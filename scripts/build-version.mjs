import {readdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const root=process.cwd(),hash=createHash('sha256');
async function visit(dir){let entries;try{entries=await readdir(path.join(root,dir),{withFileTypes:true});}catch(e){if(e.code==='ENOENT')return;throw e;}for(const e of entries.sort((a,b)=>a.name.localeCompare(b.name))){const name=path.posix.join(dir,e.name);if(e.isDirectory())await visit(name);else if(!['version.json','build-version.js'].includes(e.name)){hash.update(name);const bytes=await readFile(path.join(root,name));hash.update(e.name==='sw.js'?bytes.toString().replace(/^\/\/ JALO build .*\n/m,''):bytes);}}}
for(const dir of ['public','server','api'])await visit(dir);
const build=hash.digest('hex').slice(0,20);
await writeFile(path.join(root,'public/version.json'),JSON.stringify({build}));
await writeFile(path.join(root,'public/build-version.js'),'window.JALO_BUILD_VERSION='+JSON.stringify(build)+';\n');
const swPath=path.join(root,'public/sw.js');let sw=await readFile(swPath,'utf8');sw=sw.replace(/^\/\/ JALO build .*\n/m,'');await writeFile(swPath,'// JALO build '+build+'\n'+sw);
console.log('JALO versión generada: '+build);
