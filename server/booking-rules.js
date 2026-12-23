import {phone,text} from './core.js';
export function bookingMode(value){if(value==null||value===''||value==='local')return 'local';if(value==='domicilio')return value;throw Error('Modalidad inválida');}
export function bookingAddress(mode,value){if(mode==='local')return '';const address=text(value,400);if(address.length<8)throw Error('Escribe la dirección completa para el servicio a domicilio');return address;}
export function requestKey(value){if(value==null)return globalThis.crypto.randomUUID();if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))throw Error('Solicitud inválida');return value;}
export function bookingArgs(body,a,services,visitor=null,terms=null){
 const mode=bookingMode(body.mode);
 return {p_business:text(body.business,140),p_services:services,p_staff:text(body.staff,80),p_date:body.date,p_time:body.time,p_name:text(body.name||a.name,80),p_phone:phone(body.phone||a.phone),p_notes:text(body.notes,500),p_customer:a.id,p_visitor:visitor,p_consent:body.whatsappConsent===true,p_mode:mode,p_address:bookingAddress(mode,body.address),p_key:requestKey(body.requestKey),p_terms:terms};
}
export function catalogueVisible(b,now=new Date()){
 if(b.commission_enabled!==false)return true;
 const date=b.trial_started_at?new Intl.DateTimeFormat('en-CA',{timeZone:'America/Hermosillo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(b.trial_started_at)):b.opened;
 if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
 const [y,m,d]=date.split('-').map(Number),end=new Date(Date.UTC(y,m-1+3,1));
 end.setUTCDate(Math.min(d,new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate()));
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Hermosillo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 return today<end.toISOString().slice(0,10);
}
