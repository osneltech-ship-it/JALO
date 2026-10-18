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
 if(action==='subscribe'){const s=validatePush(body.subscription);await db.rpc('jalo_bind_push',{p_actor:a.id,p_subscription:s});return {ok:true};}
 if(action==='push-unsubscribe'){if(typeof body.endpoint!=='string')throw new Error('Dispositivo inválido');await db.remove('push_subscriptions','customer_key=eq.'+enc(a.id)+'&subscription->>endpoint=eq.'+enc(body.endpoint));return {ok:true};}
 const bucket=Math.floor(Date.now()/60000);
 const key='push-test-'+a.id+'-'+bucket;
 await db.rpc('jalo_queue',{p_key:key,p_target:a.id,p_business:null,p_phone:'',p_payload:{kind:'test',name:a.name||'Cliente',text:'¡Todo listo! Este teléfono ya puede recibir avisos de JALO.'},p_due:new Date().toISOString(),p_whatsapp:false,p_appointment:null});
 return {ok:true,queued:true};
}
