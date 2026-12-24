import {commit} from './tradele/bridge.js';
import {bookingArgs} from "./booking-rules.js";
import * as db from './db.js';
import {TERMS_VERSION} from './experience.js';
import {publicBusiness,billingState} from './core.js';
const enc=x=>encodeURIComponent(String(x));
export async function directAccess(action,body,a){
 if(!['biz-public-detail','biz-quick-book'].includes(action))return null;
 const b=await db.one('businesses','id=eq.'+enc(body.business));
 if(!b?.approved||b.manual_blocked||b.deleted_at)throw new Error('Negocio no disponible');
 const [invoices,lifecycle]=await Promise.all([db.list('invoices','business_id=eq.'+enc(b.id)+'&status=neq.pagado'),db.one('business_contract_lifecycle','business_id=eq.'+enc(b.id))]);if(lifecycle&&lifecycle.state!=='active')throw new Error('Negocio no disponible');if(invoices.some(i=>billingState(i)==='suspendido'))throw new Error('Negocio no disponible');
 if(action==='biz-public-detail')return {business:publicBusiness(b)};
 if(!a||a.disabled||a.role!=='cliente'){const error=new Error('No se pudo preparar tu acceso. Intenta nuevamente');error.status=401;throw error;}
 if(body.accept!==true)throw new Error('Acepta los términos para reservar');
 if(!/^[0-9a-f-]{36}$/i.test(body.requestKey || ''))throw new Error('Solicitud inválida');
 if(!Array.isArray(body.services)||!body.services.length||body.services.length>10||new Set(body.services).size!==body.services.length||body.services.some(i=>!Number.isInteger(i)||i<0))throw new Error('Selecciona servicios válidos');
 const digits=String(body.phone || a.phone || '').replace(/\D/g,'').replace(/^52(?=\d{10}$)/,'');if(!String(body.name || a.name || '').trim()||!/^\d{10}$/.test(digits))throw new Error('Completa nombre y teléfono');
 return await commit('book',bookingArgs({...body,phone:digits},a,body.services,null,TERMS_VERSION));
}
