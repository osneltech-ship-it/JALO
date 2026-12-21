import * as db from './db.js';
import {validatePush} from './push-action.js';
const enc=v=>encodeURIComponent(String(v));
export async function processDeviceOutbox({deadline=Date.now()+25000,transport=null}={}){
 const configured=process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY&&process.env.VAPID_SUBJECT;
 if(!configured)return {configured:false,processed:0};
 const webpush=transport||(await import('web-push')).default;webpush.setVapidDetails(process.env.VAPID_SUBJECT,process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);
 const jobs=await db.rpc('jalo_device_claim',{p_limit:10});const results=[];
 for(const job of jobs){
  if(Date.now()>deadline-5000){await db.patch('device_outbox','id=eq.'+job.id,{status:'pending',due_at:new Date(Date.now()+60000).toISOString(),lease_until:null});continue;}
  try{
   const profile=await db.one('profiles','id=eq.'+enc(job.target_key));
   if(!profile||profile.disabled||profile.deleted_at){await finish(job,'skipped','Cuenta no disponible');continue;}
   const [subscriptions,previous]=await Promise.all([db.list('push_subscriptions','customer_key=eq.'+enc(job.target_key)),db.list('device_deliveries','outbox_id=eq.'+job.id)]);
   if(!subscriptions.length){await finish(job,'skipped','Sin dispositivo suscrito');continue;}
   const ledger=new Map(previous.map(d=>[d.subscription_id,d]));let deferred=false,uncertain=false,rejected=false,accepted=previous.filter(d=>d.status==='accepted').length;
   for(const s of subscriptions){
    if(['accepted','expired','failed'].includes(ledger.get(s.id)?.status))continue;
    if(['sending','uncertain'].includes(ledger.get(s.id)?.status)){uncertain=true;continue;}
    if(Date.now()>deadline-5000){deferred=true;break;}
    // Persist before sending: if the process disappears the result is uncertain, never blindly duplicated.
    await db.upsert('device_deliveries',{outbox_id:job.id,subscription_id:s.id,status:'sending',updated_at:new Date().toISOString()},'outbox_id,subscription_id');
    try{
     const current=await db.one('push_subscriptions','id=eq.'+s.id);if(!current||current.customer_key!==job.target_key){await delivery(job,s,'expired');continue;}
     const subscription=validatePush(current.subscription);
     await webpush.sendNotification(subscription,JSON.stringify({title:String(job.title||'JALO').slice(0,80),body:String(job.body||'Tienes una novedad en JALO').slice(0,400),tag:'jalo-notice-'+job.notification_id,url:/^[0-9a-f-]{36}$/i.test(job.appointment_id||'')?'/#/negocio-panel/agenda?cita='+job.appointment_id:'/#/notificaciones'}),{TTL:3600,timeout:4000,urgency:'high'});
     await delivery(job,s,'accepted');accepted++;
    }catch(e){
     if([404,410].includes(e.statusCode)){await db.remove('push_subscriptions','id=eq.'+s.id);await delivery(job,s,'expired');}
     else if(e.statusCode===429&&job.attempts<4){deferred=true;await delivery(job,s,'retry');}
     else if(e.statusCode||/no permitido|inválid/.test(e.message)){rejected=true;await delivery(job,s,'failed');}
     else{uncertain=true;await delivery(job,s,'uncertain');}
    }
   }
   await db.patch('device_outbox','id=eq.'+job.id,{status:deferred?'pending':uncertain?'uncertain':rejected?'failed':accepted?'sent':'skipped',due_at:new Date(Date.now()+120000).toISOString(),lease_until:null,last_error:uncertain?'El proveedor no confirmó todos los envíos; no se reintentan los inciertos':rejected?'Uno o más dispositivos rechazaron el envío':null});
   results.push({id:job.id,processed:true});
  }catch(e){await finish(job,'uncertain',String(e.message).slice(0,250));results.push({id:job.id,error:true});}
 }
 return {configured:true,processed:results.length};
}
const finish=(job,status,error)=>db.patch('device_outbox','id=eq.'+job.id,{status,last_error:error,lease_until:null});
const delivery=(job,s,status)=>db.upsert('device_deliveries',{outbox_id:job.id,subscription_id:s.id,status,updated_at:new Date().toISOString()},'outbox_id,subscription_id');
