import {calendar,own,sameSlot,fail,professional} from './layout.js';
import {ORIGINAL,TRADELE,openWorkbook} from './excel-book.js';
import {drive,ready,displayBook,readOriginal} from './excel-drive.js';
import * as db from '../db.js';
import {prepareMonth,firstDay} from './excel-month.js';

const conflict=code=>{throw Object.assign(new Error('Revisar agenda de TRADELE'),{code,conflict:true});};
const check=condition=>{if(!condition)conflict('respuesta');};
const lookup=async (book,key)=>key&&(await book.slots(key.date)).find(s=>sameSlot(s,key));
export async function readSlots(date,preview=true,fresh=false){
 if(date<firstDay||calendar(date).weekday==='DOMINGO')return [];
 const book=fresh?(await readOriginal()).book:await displayBook();
 if(preview&&!book.months.includes(calendar(date).title)){
  let previewBook;
  try{previewBook=await prepareMonth(book,date);}catch(e){if(e.code==='plantilla')return [];throw e;}
  return (await previewBook.slots(date)).map(s=>({...s,preview:true}));
 }
 return book.slots(date);
}
export function mapped(ref){return ref?.fileId===ORIGINAL?ref:null;}
export async function mirrorExcel(job,io=drive()){
 if(job.business_id!==TRADELE)conflict('identidad');
 const {applied,desired}=job;
 if(job.last_error==='incierta')conflict('incierta');
 if([applied,desired].some(k=>k&&k.date<firstDay))conflict('sin_fecha');
 if(applied&&!mapped(applied))conflict('origen');
 if(!applied&&!desired)return null;
 if(desired&&(![0,1,2].includes(desired.person)||typeof desired.name!=='string'||!desired.name.trim()||desired.name.length>80))conflict('invalida');
 for(let i=0;i<2;i++){
  const snapshot=await io.read();
  let book=await openWorkbook(snapshot.bytes);
  const source=await lookup(book,applied);
  if(applied&&(!source?.allowed||!own(source,applied))) {
   if(!desired&&source?.allowed&&source.blank)return null;
   conflict('origen');
  }
  if(desired&&!book.months.includes(calendar(desired.date).title)){
   try{book=await prepareMonth(book,desired.date);}catch(e){if(e.code==='plantilla')conflict('sin_fecha');throw e;}
  }
  const target=await lookup(book,desired);
  if(desired&&!target?.allowed)conflict('sin_fecha');
  if(target&&!target.blank&&!own(target,applied))conflict('destino');
  if(target&&own(target,applied)&&target.styled&&desired.name===applied.name)return applied;
  if(source&&!sameSlot(applied,desired))await book.edit(source,null);
  if(target)await book.edit(target,desired.name);
  const bytes=await book.serialize();
  const verify=await openWorkbook(bytes);
  const saved=await lookup(verify,desired);
  if(desired)check(saved?.plain&&saved.allowed&&saved.styled&&saved.value===desired.name&&saved.sheetId===target.sheetId&&saved.cell===target.cell);
  if(source&&!sameSlot(applied,desired))check((await lookup(verify,applied))?.blank);
  if(!await io.write(snapshot,bytes))continue;
  return desired?{...desired,fileId:ORIGINAL,sheetId:saved.sheetId,row:saved.row,col:saved.col}:null;
 }
 fail('revision');
}
// Proyección privada. Jamás se consume desde bootstrap, clientes, cobros o mensajería.
export function projectDay(slots,rows,staff,date){
 const items=[],warnings=[];
 for(const q of rows)if(mapped(q.applied)&&q.applied.date===date&&!slots.some(s=>own(s,q.applied)))warnings.push(q.applied.time+' · '+staff[q.applied.person]);
 for(const s of slots){
  const linked=rows.filter(q=>mapped(q.applied)&&sameSlot(s,q.applied));
  const pending=rows.filter(q=>q.state!=='ok'&&sameSlot(s,q.desired));
  const owned=linked.some(q=>own(s,q.applied));
  if(linked.length&&(!owned||!s.allowed||!s.styled)||pending.some(q=>q.state==='conflict'))warnings.push(s.time+' · '+staff[s.person]);
  if(!s.manual||owned)continue;
  items.push({id:'excel-'+date+'-'+s.cell,date,time:s.time,name:s.value.trim(),staff:staff[s.person],duration:60,
   status:'confirmada',fromExcel:true,review:!!(linked.length||pending.length)});
 }
 for(const q of rows)if(q.state!=='ok'&&q.desired?.date===date)warnings.push(q.desired.time+' · '+staff[q.desired.person]);
 return {items,review:[...new Set(warnings)]};
}
export async function dayAgenda(b,date){
 const {title,weekday}=calendar(date);
 if(b.id!==TRADELE||b.id!==process.env.TRADELE_BUSINESS_ID||b.deleted_at)fail('identidad');
 if(date<firstDay)return {items:[],review:[],notice:'La agenda enlazada comienza en enero de 2027.'};
 const conf=await db.one('jalo_tradele_config','business_id=eq.'+encodeURIComponent(b.id));
 if(!conf?.enabled)fail('identidad');
 if(weekday==='DOMINGO')return {items:[],review:[],notice:'Domingo sin jornada en Excel.'};
 const staff=[];
 for(const name of b.body?.staff||[])staff[professional(name)]=name;
 if(![0,1,2].every(i=>staff[i]))fail('identidad');
 const filter='business_id=eq.'+encodeURIComponent(b.id)+'&or=(applied->>date.eq.'+date+',desired->>date.eq.'+date+')';
 const [book,rows]=await Promise.all([displayBook(),db.list('jalo_tradele_queue',filter)]);
 const slots=await book.slots(date);
 const {items,review}=projectDay(slots,rows,staff,date);
 const notice=!book.months.includes(title)?'Se creará esta pestaña al guardar la primera cita desde JALO.':!slots.length?'Revisar la fecha en Excel: no se ofrece esta jornada.':
 !ready()?'Lectura de Excel activa. Reservas pausadas hasta verificar la escritura.':'';
 return {items,review,notice};
}
