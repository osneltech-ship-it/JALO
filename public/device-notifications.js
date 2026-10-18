(() => {
'use strict';
let pending=false,opening=false;
const signed=()=>typeof cloudReady!=='undefined'&&cloudReady&&data.me&&!data.me.guest;
const supported=()=>isSecureContext&&'Notification'in window&&'serviceWorker'in navigator&&'PushManager'in window;
const registration=()=>Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error('No se activó el service worker. Cierra y abre JALO.')),10000))]);
const keyBytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
async function bind(ask){
 if(!signed())throw new Error('Inicia sesión primero');
 if(!supported())throw new Error('Este navegador no permite avisos. En iPhone añade JALO a la pantalla de inicio y ábrela desde su icono.');
 if(!cloudConfig.pushKey)throw new Error('Falta configurar VAPID en Vercel');
 // El permiso se pide antes de cualquier espera, desde el toque del usuario.
 let permission=Notification.permission;
 if(ask&&permission==='default')permission=await Notification.requestPermission();
 if(permission!=='granted')throw new Error(permission==='denied'?'Permiso bloqueado. Habilita las notificaciones de JALO en los ajustes del teléfono o navegador.':'No se concedió permiso para notificaciones.');
 const r=await registration();let sub=await r.pushManager.getSubscription();
 if(sub){const old=sub.options.applicationServerKey,desired=keyBytes(cloudConfig.pushKey);if(old&&String(new Uint8Array(old))!==String(desired)){await sub.unsubscribe();sub=null;}}
 sub||=await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(cloudConfig.pushKey)});
 await cloudAPI('subscribe',{subscription:sub.toJSON()});return sub;
}
window.jaloDetachPush=async function(){if(!supported())return;const r=await registration(),s=await r.pushManager.getSubscription();if(!s)return;
 let server=false;try{await cloudAPI('push-unsubscribe',{endpoint:s.endpoint});server=true;}catch{}
 const removed=await s.unsubscribe().catch(()=>false);if(!server&&!removed)throw new Error('No se pudo desvincular este teléfono. Revisa tu conexión antes de cerrar sesión.');
};
window.jaloDeviceSettings=function(){
 if(!signed())return needAccount();
 const status=supported()?({granted:'Permiso del teléfono concedido',denied:'Permiso bloqueado',default:'Pendiente de autorización'}[Notification.permission]):'Instala JALO o utiliza un navegador compatible';
 modal(`<section class="jpush-settings"><h2>Avisos en tu teléfono</h2><p>Recibe confirmaciones y recordatorios aunque no tengas JALO abierta.</p><div class="jpush-status" id="jpush-state">${esc(status)}</div><div class="jpush-actions"><button class="primary" id="jpush-enable">Activar avisos</button><button class="secondary" id="jpush-test">Enviar prueba</button></div><button class="secondary" id="jpush-location">Permitir ubicación</button><button class="text-link" id="jpush-disable">Desactivar en este dispositivo</button><small>Aceptar los términos no sustituye los permisos del teléfono. La ubicación se consulta cuando usas una función que la necesita. El sonido depende de los ajustes del dispositivo.</small></section>`);
 const run=fn=>async e=>{e.currentTarget.disabled=true;try{await fn();}catch(error){document.getElementById('jpush-state').textContent=error.message;}finally{if(e.currentTarget.isConnected)e.currentTarget.disabled=false;}};
 document.getElementById('jpush-enable').onclick=run(async()=>{await bind(true);document.getElementById('jpush-state').textContent='Avisos activados en este teléfono.';});
 document.getElementById('jpush-test').onclick=run(async()=>{await bind(true);await cloudAPI('push-test',{});document.getElementById('jpush-state').textContent='Prueba en cola. Llegará cuando se ejecute el procesador de envíos.';});
 document.getElementById('jpush-location').onclick=run(()=>new Promise((resolve,reject)=>{if(!navigator.geolocation)return reject(new Error('Ubicación no disponible'));navigator.geolocation.getCurrentPosition(()=>{document.getElementById('jpush-state').textContent='Ubicación autorizada. Puedes usar Cerca de mí.';resolve();},()=>reject(new Error('No se obtuvo ubicación. Revisa los permisos.')),{timeout:10000,maximumAge:60000});}));
 document.getElementById('jpush-disable').onclick=run(async()=>{await window.jaloDetachPush();document.getElementById('jpush-state').textContent='Avisos desactivados en este dispositivo.';});
};
// Mantiene compatibles los botones anteriores que llaman cloudPush().
cloudPush=async function(){try{await bind(true);toast('Notificaciones activadas');}catch(error){cloudError(error);}};
function enhance(){if(!signed())return;const host=document.querySelector('.ja-account-links')||document.querySelector('.sidebar-foot');if(host&&!host.querySelector('[data-jpush]')){const b=document.createElement('button');b.type='button';b.className='jpush-entry';b.dataset.jpush='true';b.textContent='Avisos y permisos del teléfono';b.onclick=window.jaloDeviceSettings;host.append(b);}}
const oldRoute=route;
route=function(...args){if(typeof cloudReady==='undefined'||!cloudReady)return oldRoute(...args);if(location.hash.split('?')[0]==='#/notificaciones'){
 try{sessionStorage.setItem('jalo-open-notifications','1');}catch{}
 if(!signed()){shell('<section class="box"><h1>Notificaciones</h1><p>Inicia sesión para consultar tus avisos.</p><button class="primary" onclick="needAccount()">Iniciar sesión</button></section>');return needAccount();}
 pending=true;shell('<section class="box"><h1>Notificaciones</h1><p>Tus avisos de JALO.</p><button class="primary" onclick="notifications()">Abrir notificaciones</button></section>');openPending();return;
 }return oldRoute(...args);};
async function openPending(){try{pending||=sessionStorage.getItem('jalo-open-notifications')==='1';}catch{}
 if(!pending||opening||!signed()||document.querySelector('dialog[open]')||typeof notifications!=='function')return;
 opening=true;try{await refreshCloud(false);await notifications();pending=false;try{sessionStorage.removeItem('jalo-open-notifications');}catch{}}catch(error){cloudError(error);}finally{opening=false;}
}
navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='JALO_OPEN_NOTIFICATIONS'){if(location.hash==='#/notificaciones')route();else location.hash='/notificaciones';}});
let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;enhance();openPending();});}).observe(document.body,{childList:true,subtree:true});
let lastUser='';async function restore(){if(!signed()){lastUser='';return;}if(lastUser===data.me.id)return;lastUser=data.me.id;if(supported()&&Notification.permission==='granted'){try{await bind(false);}catch{lastUser='';}}enhance();openPending();}
document.addEventListener('jalo:data-updated',restore);window.addEventListener('online',restore);setInterval(restore,15000);enhance();restore();if(location.hash.startsWith('#/notificaciones'))route();
})();
