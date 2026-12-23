import {alertPhone} from "./whatsapp-contacts.js";
import * as db from './db.js';
import {text,phone} from './core.js';
import {randomUUID} from 'node:crypto';
const eq=encodeURIComponent;
export async function depositAction(action,body,a){
 if(!action.startsWith('deposit-')&&action!=='reservation-result')return null;
 if(!a||a.disabled)throw Error('Inicia sesión');
 if(action==='reservation-result'){
 if(!/^[0-9a-f-]{36}$/i.test(body.requestKey||''))throw Error('Solicitud inválida');
 const row=await db.one('appointments','customer_id=eq.'+eq(a.id)+'&booking_request_key=eq.'+eq(body.requestKey));
 if(!row)return {found:false};
 return {found:true,id:row.id,status:row.status,business:row.business_id};
 }
 const owner=async id=>{const b=await db.one('businesses','id=eq.'+eq(id));if(!b||(a.role!=='creador'&&b.owner_id!==a.id))throw Error('No autorizado');return b;};
 if(action==='deposit-settings'||action==='deposit-save'){
 const b=await owner(body.business);
 if(action==='deposit-settings')return await db.one('deposit_settings','business_id=eq.'+eq(b.id))||{enabled:false,percentage:30,bank:'',holder:'',account:''};
 const enabled=body.enabled===true,percentage=Number(body.percentage),bank=text(body.bank,80),holder=text(body.holder,120),account=text(body.account,30).replace(/\s/g,'');
 if(!Number.isInteger(percentage)||percentage<1||percentage>100||enabled&&(!bank||!holder||!/^\d{10,18}$/.test(account)))throw Error('Revisa los datos bancarios y porcentaje');
 if(enabled)phone(alertPhone(b.body));
 await db.upsert('deposit_settings',{business_id:b.id,enabled,percentage,bank,holder,account},'business_id');return {ok:true};
 }
 const row=await db.one('appointments','id=eq.'+eq(body.id));if(!row)throw Error('Cita no encontrada');
 const d=await db.one('appointment_deposits','appointment_id=eq.'+eq(row.id));if(!d)throw Error('Sin anticipo');
 if(action==='deposit-submit'){
 if(row.customer_id!==a.id)throw Error('Reserva no autorizada');
 if(d.receipt_path&&['revision','confirmada','completada'].includes(row.status))return {ok:true};
 if(row.status!=='anticipo'||Date.parse(d.expires_at)<=Date.now())throw Error('Reserva vencida');
 const file=Buffer.from(body.base64||'','base64');if(file.length<12||file.length>1048576)throw Error('Imagen de máximo 1 MB');
 const png=file.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),jpg=file[0]===255&&file[1]===216;if(!png&&!jpg)throw Error('Usa JPG o PNG');
 const mime=png?'image/png':'image/jpeg',path=row.id+'/'+randomUUID()+(png?'.png':'.jpg');
 const url=process.env.SUPABASE_URL+'/storage/v1/object/jalo-deposits/'+path;
 const r=await fetch(url,{method:'POST',headers:{...db.serviceHeaders(),'Content-Type':mime},body:file,signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('No se guardó el comprobante');
 try{await db.rpc('jalo_deposit_submit',{p_id:row.id,p_actor:a.id,p_path:path,p_mime:mime});}catch(e){const current=await db.one('appointment_deposits','appointment_id=eq.'+eq(row.id));if(current?.receipt_path===path)return {ok:true};if(current&&current.receipt_path!==path){try{await db.request('/storage/v1/object/jalo-deposits',{method:'DELETE',body:{prefixes:[path]}});}catch{}}if(current?.receipt_path&&current.review_state==='submitted')return {ok:true};throw e;}return {ok:true};
 }
 if(action==='deposit-resume'){if(row.customer_id!==a.id)throw Error('Reserva no autorizada');if(row.status!=='anticipo')return {id:row.id,business:row.business_id,status:row.status};if(Date.parse(d.expires_at)<=Date.now())throw Error('Reserva vencida');return {id:row.id,business:row.business_id,status:row.status,depositCents:d.amount_cents,bank:d.bank,holder:d.holder,account:d.account,total:row.price_cents/100,expiresAt:d.expires_at};}
 await owner(row.business_id);
 if(action==='deposit-review'){if(d.review_state!=='submitted'||!d.receipt_path)throw Error('Primero adjunta el comprobante');await db.rpc('jalo_deposit_review',{p_id:row.id,p_actor:a.id,p_approve:body.approve===true});return {ok:true};}
 if(action==='deposit-receipt'){
 if(!d.receipt_path)throw Error('Sin comprobante');const r=await db.request('/storage/v1/object/sign/jalo-deposits/'+d.receipt_path,{method:'POST',body:{expiresIn:120}});return {url:process.env.SUPABASE_URL+'/storage/v1'+r.signedURL,amount:d.amount_cents/100};}
 throw Error('Acción inválida');
}
