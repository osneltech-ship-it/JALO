// Verificación de solo lectura. --aplicar solo modifica el ID local y nunca se despliega solo.
import {readFile,writeFile,rename,unlink,stat} from 'node:fs/promises';
import {createSign,randomUUID} from 'node:crypto';
import {resolve,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {grid,daysOfMonth,calendar,makeMonth} from '../server/tradele/layout.js';
const TEST='1aQMKVOIrgvJdOY9rSGgWAIUBi7n6J63puL2ys9RsYHk';
const ORIGINAL='1Gmb9J3ikEVa4sIGVB_wgvPTmpVGs9Hru';
const root=fileURLToPath(new URL('../',import.meta.url));
const layout=resolve(root,'server/tradele/layout.js');
const stop=msg=>{throw Object.assign(new Error('Revisión detenida'),{safe:msg})};
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
async function token(path){
  const file=resolve(path);
  const rel=relative(root,file);
  if(!rel.startsWith('..'+sep)&&!isAbsolute(rel))
    stop('Guarda la clave JSON fuera de la carpeta de JALO.');
  const key=await readFile(file,'utf8').then(JSON.parse).catch(()=>stop('No se pudo leer el JSON. Revisa la ruta de la clave fuera del proyecto.'));
  if(key.type!=='service_account'||!key.client_email?.endsWith('.gserviceaccount.com')||!key.private_key)
    stop('No es el JSON de la cuenta de servicio de Google.');
  const aud='https://oauth2.googleapis.com/token',iat=Math.floor(Date.now()/1000);
  const unsigned=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iss:key.client_email,aud,iat,exp:iat+3600,scope:'https://www.googleapis.com/auth/spreadsheets.readonly'});
  const assertion=unsigned+'.'+createSign('RSA-SHA256').update(unsigned).sign(key.private_key,'base64url');
  const r=await fetch(aud,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),signal:AbortSignal.timeout(12000),redirect:'error'});
  const value=(await r.json().catch(()=>null))?.access_token;
  if(!r.ok||!value)stop('No se pudo autenticar la cuenta de servicio. Revisa el JSON y el reloj del equipo.');
  return value;
}
async function check(id,key){
  const bearer=await token(key);
  const base='https://sheets.googleapis.com/v4/spreadsheets/'+id;
  async function get(query){
    const r=await fetch(base+'?'+query,{headers:{Authorization:'Bearer '+bearer},signal:AbortSignal.timeout(20000),redirect:'error'});
    const body=await r.json().catch(()=>null);
    if(!r.ok){
      const msg=String(body?.error?.message||'');
      if(/not supported for this document|not a spreadsheet/i.test(msg))stop('Google Sheets no admite el archivo. Revisa si es XLSX. No cambies el ID.');
      if([403,404].includes(r.status))stop('HTTP '+r.status+': revisa el enlace, el formato y el permiso de la cuenta de servicio en este archivo.');
      stop('Sheets respondió HTTP '+r.status+'. No se cambió el destino.');
    }
    if(body?.spreadsheetId!==id||!Array.isArray(body.sheets))stop('El ID devuelto no coincide con el destino solicitado.');
    return body.sheets;
  }
  const tabs=await get(new URLSearchParams({fields:'spreadsheetId,sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))'}));
  const dates=Array.from({length:5},(_,i)=>'2027-0'+(i+1)+'-01');
  const titles=dates.map(d=>calendar(d).title);
  for(const title of titles) if(!tabs.some(s=>s.properties.title===title))stop('Falta la pestaña '+title+' o tiene otro nombre.');
  const fields='spreadsheetId,sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),merges,data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue,formattedValue,hyperlink,note,effectiveFormat(backgroundColor,backgroundColorStyle)))))';
  let count=0,occupied=0;
  for(const date of dates){
    const title=calendar(date).title;
    const qs=new URLSearchParams({fields,ranges:"'"+title+"'!A1:M113"});
    const [tab]=await get(qs);
    if(tab?.properties?.title!==title||tab.properties.gridProperties?.columnCount<13)stop('Estructura no reconocida en '+title+'.');
    for(const day of daysOfMonth(date)){
      const slots=grid(tab,day);
      if(slots.length!==36||slots.some(s=>!s.allowed))stop('Revisa los días, colores, celdas combinadas o encabezados de '+day+'. No se modificó la agenda.');
      count+=slots.length;
      occupied+=slots.filter(s=>!s.blank).length;
    }
    if(date==='2027-05-01')makeMonth(tab,'2027-06-01',123456789); // Solo construye el plan, no se envía.
  }
  console.log('LECTURA OK · '+id+' · ENERO a MAYO 2027 · '+count+' espacios válidos; '+occupied+' con contenido.');
  console.log('La prueba no escribe en Google. No comprueba permisos de edición.');
}
async function main(){
  const args=process.argv.slice(2),apply=args.includes('--aplicar');
  const [key,id=ORIGINAL,...extra]=args.filter(x=>x!=='--aplicar');
  if(!key||extra.length||args.filter(x=>x==='--aplicar').length>1||!/^[a-zA-Z0-9_-]{20,120}$/.test(id)||id===TEST)
    stop('Uso: node scripts/tradele-destino.mjs RUTA_JSON [ID_DE_GOOGLE_SHEETS] [--aplicar]. No uses el ID de prueba.');
  const old=await readFile(layout,'utf8');
  const pattern=/^export const SHEET_ID = '([a-zA-Z0-9_-]+)';$/gm;
  const found=[...old.matchAll(pattern)];
  if(found.length!==1||![TEST,id].includes(found[0][1]))stop('El archivo layout.js no coincide con la versión 20C o ya apunta a otra agenda. No modifiques nada.');
  await check(id,key);
  if(!apply){console.log('Sin cambios locales. Antes de aplicar, confirma permiso de Editor y el resultado SQL true,0,0,0.');return;}
  if(found[0][1]===id){console.log('El ID local ya coincide. No se modificó ningún archivo.');return;}
  const target=old.replace(pattern,"export const SHEET_ID = '"+id+"';");
  const tmp=layout+'.'+randomUUID()+'.tmp';
  const mode=(await stat(layout)).mode&0o777;
  try{
    await writeFile(tmp,target,{flag:'wx',mode});
    if((await readFile(layout,'utf8'))!==old)stop('El archivo local cambió durante la prueba. Se detuvo el cambio.');
    await rename(tmp,layout);
  }finally{await unlink(tmp).catch(()=>{});}
  console.log('CAMBIO LOCAL OK · solo server/tradele/layout.js. Revisa git diff antes de publicar.');
}
main().catch(e=>{console.error('DETENIDO · '+(e.safe||'No se completó la verificación. Revisa conexión, ruta del JSON y plantilla.'));process.exitCode=1;});
