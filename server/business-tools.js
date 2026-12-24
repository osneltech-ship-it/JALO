import {commit} from './tradele/bridge.js';
import * as db from './db.js';
const enc=x=>encodeURIComponent(String(x));
export async function businessTools(action,body,a){
 if(!['biz-customer-find','biz-customer-book'].includes(action))return null;
 if(!a||a.disabled)throw new Error('Inicia sesión');
 const b=await db.one('businesses','id=eq.'+enc(body.business));
 if(!b || !(a.role==='creador'||(a.role==='negocio'&&b.owner_id===a.id))){const e=new Error('Negocio no autorizado');e.status=403;throw e;}
 if(action==='biz-customer-find'){
  const digits=String(body.phone || '').replace(/\D/g,'').replace(/^52(?=\d{10}$)/,'');if(!/^\d{10}$/.test(digits))throw new Error('Escribe los 10 dígitos del teléfono');
  const rows=await db.rpc('jalo_customer_phone_match',{p_actor:a.id,p_business:b.id,p_phone:digits});
  return {items:rows.map(p=>({id:p.id,name:p.name,phone:p.phone}))};
 }
 if(!/^[0-9a-f-]{36}$/i.test(body.customer||'')||!/^[0-9a-f-]{36}$/i.test(body.requestKey||''))throw new Error('Cliente o solicitud inválidos');
 const services=body.services;if(!Array.isArray(services)||services.length<1||services.length>10||services.some(s=>!Number.isInteger(s)||s<0))throw new Error('Selecciona servicios válidos');
 if(services.some(i=>!b.body.services?.[i]||b.body.services[i].modality==='domicilio'))throw Error('Los servicios exclusivos a domicilio se solicitan desde el perfil público del negocio');
 const name=String(body.customerName||'').trim();if(!name||name.length>80)throw new Error('Escribe el nombre del cliente (máximo 80 caracteres)');
 return await commit('business',{p_actor:a.id,p_business:b.id,p_customer:body.customer,p_name:name,p_services:services,p_staff:String(body.staff||'').slice(0,80),p_date:body.date,p_time:body.time,p_notes:String(body.notes||'').slice(0,500),p_consent:body.whatsappConsent===true,p_key:body.requestKey});
}
