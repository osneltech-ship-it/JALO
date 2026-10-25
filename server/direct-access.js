import * as db from './db.js';
import {TERMS_VERSION} from './experience.js';
import {publicBusiness,billingState} from './core.js';
const enc=x=>encodeURIComponent(String(x));
export async function directAccess(action,body,a){
 if(!['biz-public-detail','biz-quick-book'].includes(action))return null;
 const b=await db.one('businesses','id=eq.'+enc(body.business));
 if(!b?.approved||b.manual_blocked)throw new Error('Negocio no disponible');
 const invoices=await db.list('invoices','business_id=eq.'+enc(b.id)+'&status=neq.pagado');if(invoices.some(i=>billingState(i)==='suspendido'))throw new Error('Negocio no disponible');
 if(action==='biz-public-detail')return {business:publicBusiness(b)};
 if(!a||a.disabled||a.role!=='cliente'){const error=new Error('No se pudo preparar tu acceso. Intenta nuevamente');error.status=401;throw error;}
 if(body.accept!==true)throw new Error('Acepta los términos para reservar');
 if(!/^[0-9a-f-]{36}$/i.test(body.requestKey || ''))throw new Error('Solicitud inválida');
 if(!Array.isArray(body.services)||!body.services.length||body.services.length>10||new Set(body.services).size!==body.services.length||body.services.some(i=>!Number.isInteger(i)||i<0))throw new Error('Selecciona servicios válidos');
 const digits=String(body.phone || a.phone || '').replace(/\D/g,'').replace(/^52(?=\d{10}$)/,'');if(!String(body.name || a.name || '').trim()||!/^\d{10}$/.test(digits))throw new Error('Completa nombre y teléfono');
 return await db.rpc('jalo_direct_checkout',{p_actor:a.id,p_business:b.id,p_services:body.services,p_staff:String(body.staff || '').slice(0,80),p_date:body.date,p_time:body.time,p_notes:String(body.notes || '').slice(0,500),p_consent:body.whatsappConsent===true,p_key:body.requestKey,p_name:String(body.name || a.name || '').trim().slice(0,80),p_phone:digits,p_terms:TERMS_VERSION});
}
