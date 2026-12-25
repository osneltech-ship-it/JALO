// JALO | TRADELE 23. Ejecutar sólo en el Chromebook. No escribir en el original
// durante la instalación. No publicar ni incluir credenciales en el repositorio.
import {readFile,realpath,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,relative,sep} from 'node:path';
import JSZip from 'jszip';
import {randomUUID,createHash} from 'node:crypto';
import {ORIGINAL} from '../server/tradele/excel-book.js';
import {drive,proof} from '../server/tradele/excel-drive.js';
import {SHEET_ID} from '../server/tradele/layout.js';
import {createInterface} from 'node:readline/promises';
import {xml} from '../server/tradele/excel-xml.js';
const stop=s=>{throw Object.assign(Error('DETENIDO'),{safe:s})};
const ask=async text=>{
 const line=createInterface({input:process.stdin,output:process.stdout});
 try{return (await line.question(text)).trim()}finally{line.close()}
};
const messages={permisos:'La cuenta de servicio no tiene acceso de edición al XLSX solicitado. Comprueba la cuenta y la API de Drive.',credenciales:'No se pudo usar la clave de la cuenta de servicio.',estructura:'No se reconoce la estructura del Excel. No se cambió la agenda.',revision:'El contenido o la revisión binaria no se pudo comprobar. No se habilitó la escritura.',respuesta:'Drive no confirmó la escritura.',identidad:'Verifica la liga y el nombre exacto del libro de prueba.',cuota:'Google limitó las consultas.',google:'No se pudo completar la solicitud a Drive.',incierta:'La escritura no pudo confirmarse. No se reenvió. No habilites la sincronización.',seguridad:'No se habilitó la escritura. Revisa la autorización local.'};
const sha=b=>createHash('sha256').update(b).digest('hex');
export async function testDummy(url){
 const id=url.match(/^https:\/\/(?:drive\.google\.com\/file|docs\.google\.com\/spreadsheets)\/d\/([a-zA-Z0-9_-]{20,120})(?:[/?#]|$)/)?.[1];
 if(!id||id===ORIGINAL||id===SHEET_ID)stop('Sólo se admite la liga del XLSX vacío de prueba. No uses la agenda ni su copia.');
 const d=drive(id),before=await d.read();
 if(before.bytes.length>120000)stop('El archivo de prueba es demasiado grande.');
 const zip=await JSZip.loadAsync(before.bytes,{checkCRC32:true});
 const expected=['xl/workbook.xml','xl/styles.xml','xl/theme/theme1.xml','xl/sharedStrings.xml','xl/worksheets/sheet1.xml','_rels/.rels','xl/_rels/workbook.xml.rels','[Content_Types].xml'];
 const files=Object.keys(zip.files).filter(n=>!zip.files[n].dir);
 if(files.length!==expected.length||!expected.every(n=>files.includes(n)))stop('Usa el XLSX de prueba vacío de TRADELE, no un libro con datos.');
 const mark=zip.comment||'';
 if(mark.startsWith('JALO VERSION-ANTIGUA '))stop('Drive ya aceptó una versión antigua en este archivo. No se autorizará la escritura.');
 if(!/^JALO PRUEBA [0-9a-f-]{36}$/.test(mark)&&sha(before.bytes)!=='796e5299a59c557b0a59443e3fb4d6549b2458a1aa58c98a1bcdaf249e424436')stop('No se reconoce el XLSX de prueba. Usa el archivo vacío del paquete.');
 const tags=(doc,t)=>doc.children.filter(n=>n.tag.split(':').at(-1)===t);
 const sheet=xml(await zip.file('xl/worksheets/sheet1.xml').async('text'));
 const wb=xml(await zip.file('xl/workbook.xml').async('text'));
 const sheets=tags(wb,'sheets')[0],rows=tags(sheet,'sheetData')[0];
 const strings=xml(await zip.file('xl/sharedStrings.xml').async('text'));
 if(!sheets||tags(sheets,'sheet').length!==1||!rows||rows.children.length||strings.children.length||
    tags(sheet,'hyperlinks').length||tags(sheet,'drawing').length)stop('El archivo no está vacío. Se canceló la prueba.');
 const make=tag=>zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',comment:'JALO '+tag+' '+randomUUID()});
 const fresh=await make('PRUEBA'),stale=await make('VERSION-ANTIGUA');
 console.log('Comprobando la protección en el XLSX vacío. No se escribe en la agenda.');
 if(!await d.write(before,fresh))stop('Drive rechazó la primera escritura, no la antigua. El conector no queda habilitado.');
 const saved=await d.read();
 if(!saved.bytes.equals(fresh)||saved.meta.headRevisionId===before.meta.headRevisionId)stop('No se pudo comprobar la nueva revisión del XLSX vacío.');
 let status;
 try{status=await d.testStale(before,stale)}catch{stop('No fue posible comprobar el rechazo del cambio antiguo. No actives la escritura.')}
 if(status!==412)stop('Drive NO rechazó la versión antigua. No actives la escritura en el original.');
 const last=await d.read();
 if(!last.bytes.equals(fresh)||last.meta.headRevisionId!==saved.meta.headRevisionId)stop('El archivo de prueba cambió tras el rechazo. No se activó la escritura.');
 console.log('OK · HTTP 412: Drive rechazó la versión antigua y se conservó la revisión nueva.');
}
import {report,calendarPlan} from './tradele-fechas.mjs';
import {openWorkbook} from '../server/tradele/excel-book.js';
import {prepareMonth} from '../server/tradele/excel-month.js';
import {daysOfMonth,calendar} from '../server/tradele/layout.js';
const now=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Hermosillo'}).format(new Date());
async function backup(bytes,label){
 const folder=resolve(process.env.HOME,'.tradele-respaldo');
 await mkdir(folder,{mode:0o700,recursive:true});
 const loc=await realpath(folder);
 if(loc!==folder||!relative(process.cwd(),loc).startsWith('..'+sep))stop('No se puede guardar un respaldo fuera del repositorio.');
 const file=resolve(folder,label+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8)+'.xlsx');
 await writeFile(file,bytes,{mode:0o600,flag:'wx'});
 if(!(await readFile(file)).equals(bytes))stop('Falló la comprobación de la copia de seguridad.');
 console.log('Respaldo privado verificado: '+file+' · No lo compartas.');
}
async function main(){
 const [key,mode,url]=process.argv.slice(2);
 if(!key||![undefined,'--probar','--preparar','--fechas','--corregir','--validar'].includes(mode))stop('Usa el instalador de TRADELE 23.');
 const base=await realpath(fileURLToPath(new URL('../',import.meta.url)));
 const path=await realpath(key).catch(()=>stop('No encuentro ~/clave-tradele.json.'));
 if(!relative(base,path).startsWith('..'+sep))stop('La clave debe permanecer fuera del proyecto.');
 process.env.TRADELE_GOOGLE_JSON=await readFile(path,'utf8');
 const original=drive(),snap=await original.read(),book=await openWorkbook(snap.bytes);
 console.log('TRADELE 23 · Original XLSX · '+ORIGINAL);
 const recognized=await report(book,now());
 if(!mode||mode==='--fechas')return;
 if(mode==='--validar'||mode==='--corregir'){
  const stage=resolve(process.env.HOME,'.tradele-respaldo','verificacion22.txt');
  if((await readFile(stage,'utf8').catch(()=>''))!==sha(Buffer.from(proof()+':'+ORIGINAL)))stop('Falta la comprobación previa o cambió la cuenta de servicio. No se publica.');
 }
 if(mode==='--validar'){
  if(!recognized||!book.months.includes('ENERO 2027'))stop('Falta ENERO 2027 o no hay jornadas disponibles.');
  const jan=await book.load('ENERO 2027');
  const a60=jan.cells.get('A60');
  if(a60?.val==='16/017/2027')console.log('A60 sigue con error. El 16 de enero seguirá bloqueado hasta corregirlo.');
  const testDate=['2027-02-01','2027-03-01','2027-04-01','2027-05-01','2027-06-01','2027-07-01','2027-08-01','2027-09-01','2027-10-01','2027-11-01','2027-12-01','2028-01-01'].find(d=>!book.months.includes(calendar(d).title));
  if(!testDate)stop('No se encontró un mes faltante para la prueba de plantilla.');
  const demo=await prepareMonth(book,daysOfMonth(testDate)[0]);
  if(demo.months.length!==book.months.length+1)stop('El mes de prueba no se pudo construir.');
  console.log('Plantilla de enero verificada: '+calendar(testDate).title+' se generó solo en memoria.');
  console.log('Original leído correctamente. No se modificó la agenda.');return;
 }
 if(mode==='--corregir'){
  process.env.TRADELE_XLSX_PROOF=proof();
  if(!process.stdin.isTTY)stop('La corrección exige confirmación en la terminal.');
  const plan=await calendarPlan(snap.bytes);
  console.log('Únicamente A60 de ENERO 2027. No se modifica ninguna otra celda.');
  for(const line of [...plan.changes,...plan.hold,...plan.skipped])console.log(line);
  if(plan.skipped.length)stop('Se detectaron datos o cabeceras distintos de la plantilla. No se escribió nada.');
  if(!plan.changes.length){ console.log('El 16 de enero ya está reconocido. No se modificó el original.');return; }
  console.log('Se mantienen las celdas de servicio, los colores y el orden de los profesionales. No se mueve ninguna cita.');
  console.log('Cierra el Excel en todos los dispositivos. Confirma con recepción que el día es sábado 16 de enero.');
  if(await ask('Para cambiar únicamente A60 escribe CORREGIR A60: ')!=='CORREGIR A60')stop('Cancelado. El original se mantiene intacto.');
  await backup(snap.bytes,'antes-fechas');
  if(!await original.write(snap,plan.out))stop('El libro cambió o Drive rechazó la actualización. No se sobrescribió el libro.');
  const live=await original.read();
  if(!live.bytes.equals(plan.out))stop('No coincide la lectura posterior. No reenvíes la actualización.');
  console.log('Fechas verificadas en el original.');await report(await openWorkbook(live.bytes),now());return;
 }
 if(!recognized)stop('No hay jornadas reconocidas en el libro. No se habilitaron las reservas.');
 const link=mode==='--probar'?url:await ask('Liga del JALO-PRUEBA-TRADELE.xlsx VACÍO (no la agenda): ');
 if(!link)stop('No se recibió la liga del libro de prueba.');
 await testDummy(link);
 if(!process.stdin.isTTY)stop('La autorización se genera sólo en la terminal interactiva del propietario.');
 await backup(snap.bytes,'antes-instalacion');
 const stage=resolve(process.env.HOME,'.tradele-respaldo','verificacion22.txt');
 if(!(await readFile(stage,'utf8').catch(()=>'')))await writeFile(stage,sha(Buffer.from(proof()+':'+ORIGINAL)),{mode:0o600,flag:'wx'});
 if((await readFile(stage,'utf8'))!==sha(Buffer.from(proof()+':'+ORIGINAL)))stop('La cuenta de servicio no coincide con la verificación previa.');
 console.log('Para Vercel → Proyecto JALO → Settings → Environment Variables → Production.');
 console.log('Nombre: TRADELE_XLSX_PROOF   ·   Copia en Value solamente la línea siguiente.');
 console.log(proof());
 console.log('No mandes capturas ni pegues este valor en Supabase, GitHub o el chat.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{
 console.error('DETENIDO · '+(e.safe||messages[e.code]||'No se pudo completar la verificación. No publiques.'));
 process.exitCode=1;
});
