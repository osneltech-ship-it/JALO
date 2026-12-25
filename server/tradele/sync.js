import * as db from '../db.js';
import * as google from './google.js';
import {TRADELE} from './excel-book.js';
import {mirrorExcel} from './excel-sync.js';
import {ready} from './excel-drive.js';
import {own,sameSlot,range,put,fail} from './layout.js';

const errors=new Set(['credenciales','google','cuota','permisos','plantilla','estructura','fecha','origen','destino','sin_fecha','identidad','respuesta','invalida','revision','seguridad','incierta']);
const conflict=code=>{const err=new Error('Revisar la agenda');err.code=code;err.conflict=true;throw err;};
const ref=(s,name)=>({date:s.date,time:s.time,person:s.person,sheetId:s.sheetId,row:s.row,col:s.col,name});
const bySlot=(slots,key)=>slots.find(s=>sameSlot(key,s));
export function plan(job,source,target) {
  const {applied,desired}=job;
  if(!applied&&!desired)return {changes:[],applied:null};
  if(applied) {
    if(!source||source.sheetId!==applied.sheetId||source.row!==applied.row||source.col!==applied.col)conflict('origen');
    if(!source.blank&&!own(source,applied))conflict('origen');
    if(source.blank&&desired)conflict('origen'); // un borrado manual no se deshace
  }
  if(desired) {
    if(!desired.name||desired.name.length>80||![0,1,2].includes(desired.person))conflict('invalida');
    if(!target||!target.allowed||target.preview)conflict('sin_fecha');
    if(!target.blank&&!own(target,applied))conflict('destino');
    if(own(target,applied)&&desired.name===applied.name)return {changes:[],applied};
  }
  const changes=[];
  if(desired&&sameSlot(applied,desired)) {
    changes.push({findReplace:{range:range(source.sheetId,source.row,source.col),find:applied.name,
      replacement:desired.name,matchEntireCell:true,matchCase:true,searchByRegex:false,includeFormulas:false}});
  } else if(desired)changes.push(put(target.sheetId,target.row,target.col,desired.name));
  if(applied&&!source.blank&&!sameSlot(applied,desired)) {
    // Comparación exacta también al borrar. No tocar notas, fórmulas o formatos.
    changes.push({findReplace:{range:range(source.sheetId,source.row,source.col),find:applied.name,
      replacement:'',matchEntireCell:true,matchCase:true,searchByRegex:false,includeFormulas:false}});
  }
  return {changes,applied:desired?ref(target,desired.name):null};
}
export async function mirror(job,sheets=google) {
  const {applied,desired}=job;
  const load=async (key,create=false)=>key?await sheets.slots(key.date,create):[];
  const source=await load(applied);
  const target=desired?.date===applied?.date?source:await load(desired,true);
  const op=plan(job,bySlot(source,applied),bySlot(target,desired));
  if(!op.changes.length)return op.applied;
  const result=await sheets.batch(op.changes);
  if(op.changes.at(-1).findReplace&&result.replies?.at(-1)?.findReplace?.occurrencesChanged!==1)conflict('origen');
  const after=await load(desired||applied);
  if(desired&&!own(bySlot(after,desired)||{},op.applied))conflict('respuesta');
  if(applied&&!sameSlot(desired,applied)) {
    const before=applied.date===desired?.date?after:await load(applied);
    if(!bySlot(before,applied)?.blank)conflict('origen');
  }
  return op.applied;
}
export async function flush(business,id=null,storage=db,sheets=google) {
  if(business===TRADELE&&!ready())return null;
  const job=await storage.rpc('jalo_tradele_claim',{p_business:business,p_id:id});
  if(!job)return null;
  const finish={p_id:job.appointment_id,p_lease:job.lease,p_revision:job.revision,p_applied:null,p_outcome:'ok',p_error:null};
  try{
    if(job.business_id!==business)fail('identidad');
    finish.p_applied=business===TRADELE?await mirrorExcel(job):await mirror(job,sheets);
  }catch(e){
    finish.p_outcome=e.conflict?'conflict':'pending';
    finish.p_error=errors.has(e.code)?e.code:'google';
  }
  if(!await storage.rpc('jalo_tradele_finish',finish))return 'pending';
  return finish.p_outcome;
}
export async function deliver(business,id) {
  if(!business||business!==process.env.TRADELE_BUSINESS_ID||!id)return;
  // La cita ya fue guardada. Un fallo de Google nunca convierte el éxito en un
  // error de reserva que invite al cliente a volver a reservar.
  try{
    const state=await flush(business,id);
    if(state!==null||business!==TRADELE)return state;
    const row=await db.one('jalo_tradele_queue','business_id=eq.'+encodeURIComponent(business)+'&appointment_id=eq.'+encodeURIComponent(id));
    return row?.state;
  }catch{console.warn('TRADELE: sincronización diferida');return 'pending';}
}
export async function processTradele() {
  const business=process.env.TRADELE_BUSINESS_ID;
  if(!business)return {enabled:false};
  const started=Date.now(),counts={ok:0,conflict:0,pending:0};
  for(let i=0;i<5&&Date.now()-started<18000;i++){
    const state=await flush(business);
    if(!state)break;
    counts[state]++;
  }
  return counts;
}
