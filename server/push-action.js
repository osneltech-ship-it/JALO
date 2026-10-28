import * as db from './db.js';
const enc=v=>encodeURIComponent(String(v));
export function validatePush(s){
 let u;try{u=new URL(s?.endpoint);}catch{throw new Error('Suscripción inválida');}
 if(u.protocol!=='https:'||u.username||u.password||u.port||s.endpoint.length>4096||!(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(u.hostname)||u.hostname.endsWith('.notify.windows.com')))throw new Error('Proveedor de notificaciones no permitido');
 if(!/^[A-Za-z0-9_-]{86,90}={0,2}$/.test(s.keys?.p256dh||'')||!/^[A-Za-z0-9_-]{20,24}={0,2}$/.test(s.keys?.auth||''))throw new Error('Claves de suscripción inválidas');
 return {endpoint:u.href,expirationTime:s.expirationTime??null,keys:{p256dh:s.keys.p256dh,auth:s.keys.auth}};
}
export async function pushAction(action,body,a){
 if(!['subscribe','push-unsubscribe','push-test'].includes(action))return null;
 if(!a||a.disabled){const e=new Error('Inicia sesión para activar avisos');e.status=401;throw e;}
 if(action==='subscribe'){if(!process.env.VAPID_PUBLIC_KEY||!process.env.VAPID_PRIVATE_KEY||!process.env.VAPID_SUBJECT)throw new Error('Configura las tres variables VAPID en Vercel y vuelve a desplegar antes de activar este teléfono.');const s=validatePush(body.subscription);await db.rpc('jalo_bind_push',{p_actor:a.id,p_subscription:s});return {ok:true};}
 if(action==='push-unsubscribe'){if(typeof body.endpoint!=='string')throw new Error('Dispositivo inválido');await db.remove('push_subscriptions','customer_key=eq.'+enc(a.id)+'&subscription->>endpoint=eq.'+enc(body.endpoint));return {ok:true};}
 const endpoint=String(body.endpoint||'');
 const row=await db.one('push_subscriptions','customer_key=eq.'+enc(a.id)+'&subscription->>endpoint=eq.'+enc(endpoint));
 if(!row)throw new Error('Activa los avisos de este dispositivo antes de probar.');
 const subscription=validatePush(row.subscription);
 if(!process.env.VAPID_PUBLIC_KEY||!process.env.VAPID_PRIVATE_KEY||!process.env.VAPID_SUBJECT)throw new Error('Falta completar VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY o VAPID_SUBJECT en Vercel y volver a desplegar.');
 const key='push-test-'+a.id+'-'+Math.floor(Date.now()/60000);
 const created=await db.request('/rest/v1/jobs?on_conflict=dedupe_key,channel',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},body:{dedupe_key:key,channel:'push',target_key:a.id,status:'processing',attempts:1,lease_until:new Date(Date.now()+60000).toISOString(),due_at:new Date().toISOString(),payload:{kind:'test',text:'¡Funciona! Este es un aviso de prueba de JALO.'}}});
 if(!created?.length)throw new Error('Ya se solicitó una prueba este minuto. Espera al siguiente minuto para repetirla.');
 const job=created[0];
 try{
  await db.upsert('notifications',{job_id:job.id,target_key:a.id,title:'Prueba de notificaciones',device_silent:true,text:'Aviso de prueba solicitado desde tu cuenta.'},'job_id');
  const {default:webpush}=await import('web-push');
  webpush.setVapidDetails(process.env.VAPID_SUBJECT,process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);
  await webpush.sendNotification(subscription,JSON.stringify({title:'JALO · Prueba',body:'¡Funciona! Este es un aviso de prueba de JALO.',tag:'jalo-test-'+job.id,url:new URL('/#/notificaciones',process.env.APP_URL).href}),{TTL:60,timeout:7000});
  await db.patch('jobs','id=eq.'+enc(job.id),{status:'sent',last_error:null});
  return {ok:true,accepted:true};
 }catch(error){
  if([404,410].includes(error.statusCode))await db.remove('push_subscriptions','id=eq.'+enc(row.id));
  const message=[401,403].includes(error.statusCode)?'El proveedor rechazó las claves VAPID. Verifica que sean del mismo par y vuelve a activar este teléfono.':[404,410].includes(error.statusCode)?'La suscripción del dispositivo venció. Desactiva y activa los avisos para renovarla.':error.statusCode===429?'El proveedor limitó temporalmente los envíos. Inténtalo más tarde.':'No se pudo confirmar el envío de prueba. Revisa la configuración y los registros de Vercel.';
  await db.patch('jobs','id=eq.'+enc(job.id),{status:error.statusCode?'failed':'uncertain',last_error:String(error.message).slice(0,250)});
  throw new Error(message);
 }
}
