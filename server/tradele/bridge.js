import * as db from '../db.js';
import {calendar,fail,own,professional,sameSlot} from './layout.js';
import * as google from './google.js';
import {deliver} from './sync.js';

const enc=encodeURIComponent;
const isTradele=id=>!!id&&id===process.env.TRADELE_BUSINESS_ID;
const idOK=id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id||'');
const afterHour=t=>String(Number(t.slice(0,2))+1).padStart(2,'0')+':00';
function blocked() { throw Error('TRADELE: ese horario ya no está disponible. Elige otro.'); }
async function active(business) {
  if(!isTradele(business))return false;
  const config=await db.one('jalo_tradele_config','business_id=eq.'+enc(business));
  return config?.enabled===true;
}
async function reference(business,id) {
  if(!idOK(id))return null;
  const row=await db.one('jalo_tradele_queue','business_id=eq.'+enc(business)+'&appointment_id=eq.'+enc(id));
  return row?.applied||null;
}
export function availableWindows(windows,slots,ref=null) {
  return windows.map(({staff,windows:shifts})=>({
    staff, windows:slots.filter(s=>s.person===professional(staff)&&s.allowed&&
      (s.blank||own(s,ref))&&shifts.some(w=>s.time>=w.start&&afterHour(s.time)<=w.end))
      .map(s=>({start:s.time,end:afterHour(s.time)}))
  }));
}
export async function availability(business,date,windows,excludeId) {
  if(!await active(business))return {windows};
  const [slots,ref]=await Promise.all([google.slots(date),reference(business,excludeId)]);
  return {windows:availableWindows(windows,slots,ref),liveSheet:true};
}
export async function preflight(business,args,editingId=null) {
  const date=args.p_date, time=args.p_time, person=professional(args.p_staff);
  if(person<0||!/^(0[89]|1\d):00$/.test(time))throw Error('TRADELE: elige una hora en punto con Edga, Dulce o Manuel.');
  calendar(date);
  const start=Date.parse(date+'T'+time+':00-07:00');
  if(start<=Date.now()||start>Date.now()+366*86400000)blocked();
  const ref=await reference(business,editingId);
  const slots=await google.slots(date);
  const chosen=slots.find(x=>sameSlot(x,{date,time,person}));
  if(!chosen?.allowed||(!chosen.blank&&!own(chosen,ref)))blocked();
  // Una cita editada no debe dejar un nombre ajeno en el lugar anterior.
  if(ref) {
    const previous=date===ref.date?slots:await google.slots(ref.date);
    if(!previous.some(x=>own(x,ref)))blocked();
  }
}
async function bookedBefore(business,args) {
  if(!idOK(args.p_key)||!idOK(args.p_customer))return false;
  const row=await db.one('appointments','business_id=eq.'+enc(business)+'&customer_id=eq.'+enc(args.p_customer)+'&booking_request_key=eq.'+enc(args.p_key));
  return !!row;
}
export async function commit(op,args) {
  const call={book:'jalo_book_v18',business:'jalo_business_customer_book_named',edit:'jalo_edit_appointment'}[op];
  let business=args.p_business;
  if(op==='edit'&&process.env.TRADELE_BUSINESS_ID&&idOK(args.p_id)) {
    const r=await db.one('appointments','id=eq.'+enc(args.p_id));
    business=r?.business_id;
  }
  if(!await active(business))return db.rpc(call,args);
  if(op==='edit'||!await bookedBefore(business,args))await preflight(business,args,op==='edit'?args.p_id:null);
  const result=await db.rpc('jalo_tradele_commit',{p_business:business,p_op:op,p_args:args});
  const id=op==='edit'?args.p_id:result?.id||result?.appointment_id;
  if(idOK(id))await deliver(business,id);
  return result;
}
export async function afterAction(id) {
  if(!process.env.TRADELE_BUSINESS_ID||!idOK(id))return;
  try{
    const row=await db.one('jalo_tradele_queue','appointment_id=eq.'+enc(id)+'&business_id=eq.'+enc(process.env.TRADELE_BUSINESS_ID));
    if(row?.state==='pending')await deliver(row.business_id,id);
  }catch{console.warn('TRADELE: cambio pendiente');}
}
export async function check() {
  const business=process.env.TRADELE_BUSINESS_ID;
  if(!business)fail('identidad');
  const [enabled,template]=await Promise.all([active(business),google.slots('2027-05-03')]);
  if(template.length!==36||![0,1,2].every(p=>template.some(s=>s.person===p&&s.allowed)))fail('plantilla');
  return {connected:true,enabled,template:'MAYO 2027'};
}
