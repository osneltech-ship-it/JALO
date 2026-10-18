// Ejecutar desde la raíz del proyecto: node scripts/apply-push.mjs
import fs from 'node:fs';
import path from 'node:path';
const changes=[];
function edit(file,fn){const original=fs.readFileSync(file,'utf8'),next=fn(original);if(next!==original)changes.push({file,original,next});}
function replaceOnce(s,needle,replacement,file){if(!s.includes(needle))throw new Error('No se encontró el bloque esperado en '+file+'. No se modificó ningún archivo.');if(s.indexOf(needle)!==s.lastIndexOf(needle))throw new Error('Bloque ambiguo en '+file);return s.replace(needle,replacement);}
edit('api/index.js',s=>{
 if(s.includes('await pushAction(action, body, a)'))return s;
 const anchor='const adminResult = await adminAction(action, body, a);';
 s=replaceOnce(s,anchor,`const pushResult = await pushAction(action, body, a);
if (pushResult !== null) return json(res, 200, pushResult);

${anchor}`,'api/index.js');
 return `import { pushAction } from "../server/push-action.js";\n`+s;
});
edit('server/jobs.js',s=>{
 if(s.includes('tag: "jalo-job-" + job.id'))return s;
 const start=s.indexOf('JSON.stringify({',s.indexOf('await webpush.sendNotification('));
 const end=s.indexOf('\n              }),',start);
 if(start<0||end<0)throw new Error('El procesador jobs.js difiere del esperado. No se modificó ningún archivo.');
 return s.slice(0,start)+`JSON.stringify({
                title: "JALO",
                body: job.payload.text || "Tienes una novedad en JALO",
                tag: "jalo-job-" + job.id,
                url: new URL("/#/notificaciones", process.env.APP_URL).href,`+s.slice(end);
});
edit('public/sw.js',s=>{
 if(s.includes('importScripts("./push-worker.js")'))return s;
 // En las versiones entregadas push y notificationclick son los dos últimos bloques.
 const marker='self.addEventListener("push", (event) => {';
 const i=s.indexOf(marker);
 if(i<0||!s.slice(i).includes('self.addEventListener("notificationclick"'))throw new Error('sw.js difiere del esperado. No se modificó ningún archivo.');
 const tail=s.slice(i);if((tail.match(/self\.addEventListener\(/g)||[]).length!==2)throw new Error('Hay otros eventos tras push en sw.js; requiere revisión manual.');
 return s.slice(0,i)+'importScripts("./push-worker.js");\n';
});
edit('public/cloud.js',s=>{
 if(s.includes('await window.jaloDetachPush?.();'))return s;
 return replaceOnce(s,'async function logoutCloud() {','async function logoutCloud() {\n  await window.jaloDetachPush?.();','public/cloud.js');
});
edit('public/index.html',s=>{
 if(!s.includes('./device-notifications.css'))s=replaceOnce(s,'</head>','  <link rel="stylesheet" href="./device-notifications.css" />\n  </head>','index.html');
 if(!s.includes('./device-notifications.js'))s=replaceOnce(s,'</body>','  <script src="./device-notifications.js"></script>\n  </body>','index.html');
 return s;
});
// Validación de todas las versiones antes de escribir; respaldo fuera de public.
const backup=path.join('backups','push-'+Date.now());
for(const c of changes){const target=path.join(backup,c.file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,c.original);}
for(const c of changes)fs.writeFileSync(c.file,c.next);
console.log(changes.length?'Aplicados '+changes.length+' cambios. Respaldo: '+backup:'Ya estaba aplicada esta actualización.');
