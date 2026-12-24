(() => {
'use strict';
let pending=false,opening=false,activeAction=false,boundUser='';
const disabledKey=()=> 'jalo-push-paused:'+(data.me?.id||'');
const disabledUsers=new Set();
const paused=()=>{try{return disabledUsers.has(disabledKey())||localStorage.getItem(disabledKey())==='1';}catch{return disabledUsers.has(disabledKey());}};
const pause=value=>{if(value)disabledUsers.add(disabledKey());else disabledUsers.delete(disabledKey());try{if(value)localStorage.setItem(disabledKey(),'1');else localStorage.removeItem(disabledKey());}catch{}};
const changed=()=>document.dispatchEvent(new CustomEvent('jalo:permissions-changed'));
const signed=()=>typeof cloudReady!=='undefined'&&cloudReady&&data.me&&!data.me.guest;
const supported=()=>isSecureContext&&'Notification'in window&&'serviceWorker'in navigator&&'PushManager'in window;
function deadline(promise,ms,message){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),ms);})]).finally(()=>clearTimeout(timer));}
const registration=async()=>{await deadline(navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}),8000,'No se pudo registrar el servicio del teléfono. Revisa HTTPS y la conexión.');return deadline(navigator.serviceWorker.ready,8000,'El servicio de notificaciones no está listo. Cierra y abre JALO.');};
const keyBytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
function friendly(error){const text=String(error.message||error);if(/session.*(JWT|does not exist)|session_not_found|refresh.token|sesión expir/i.test(text))return 'Tu sesión ya no es válida. Inicia sesión nuevamente. No necesitas cambiar las claves VAPID.';if(error.name==='AbortError')return 'La conexión tardó demasiado. No se confirmó el resultado; revisa la conexión antes de reintentar.';return text;}
async function api(action,body){
 const token=await deadline(accessToken(),8000,'No se pudo renovar tu sesión. Revisa tu conexión.');if(!token)throw new Error('Inicia sesión nuevamente');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{const response=await fetch('/api/index?'+new URLSearchParams({action}),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),signal:controller.signal});
 const result=await response.json().catch(()=>null);if(!response.ok)throw new Error(result?.error||'El servidor no pudo completar la solicitud ('+response.status+').');if(!result)throw new Error('El servidor devolvió una respuesta inválida.');return result;
 }finally{clearTimeout(timer);}
}
async function bind(ask,report=()=>{}){
 if(!signed())throw new Error('Inicia sesión primero');
 if(!supported())throw new Error('Este navegador no permite avisos. En iPhone añade JALO a la pantalla de inicio y ábrela desde su icono.');
 if(!cloudConfig.pushKey)throw new Error('Falta configurar VAPID en Vercel y volver a desplegar.');
 let permission=Notification.permission;
 if(ask&&permission==='default'){report('Acepta el permiso en el cuadro del teléfono.');permission=await deadline(Notification.requestPermission(),60000,'No se recibió tu elección de permiso. Cierra el diálogo del teléfono y vuelve a intentarlo.');}
 if(permission!=='granted')throw new Error(permission==='denied'?'Permiso bloqueado: actívalo desde los ajustes de JALO en el teléfono o navegador.':'No se concedió permiso para avisos.');
 report('Permiso concedido. Conectando el teléfono…');
 const r=await registration();let sub=await deadline(r.pushManager.getSubscription(),6000,'No se pudo consultar la suscripción del teléfono.');
 if(sub){const old=sub.options.applicationServerKey,desired=keyBytes(cloudConfig.pushKey);if(old&&String(new Uint8Array(old))!==String(desired)){await deadline(sub.unsubscribe(),6000,'No se pudo renovar la suscripción anterior.');sub=null;}}
 if(!sub)sub=await deadline(r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(cloudConfig.pushKey)}),12000,'El proveedor del teléfono no respondió. Comprueba internet, permisos y que las claves VAPID sean del mismo par.');
 report('Guardando este dispositivo en JALO…');const user=data.me.id;await api('subscribe',{subscription:sub.toJSON()});if(data.me?.id===user){boundUser=user;lastUser=user;pause(false);changed();}return sub;
}
window.jaloDetachPush=async function(){if(!supported())return;const r=await registration(),s=await deadline(r.pushManager.getSubscription(),6000,'No se pudo consultar el dispositivo.');if(!s){boundUser='';changed();return;}
 let server=false;try{await api('push-unsubscribe',{endpoint:s.endpoint});server=true;}catch{}
 const removed=await deadline(s.unsubscribe(),6000,'El teléfono no respondió al desactivar avisos.').catch(()=>false);if(!server&&!removed)throw new Error('No se pudo desvincular este teléfono. Revisa tu conexión antes de cerrar sesión.');boundUser='';changed();
};
window.jaloDeviceSettings=function(){
 if(!signed())return needAccount();
 const push=window.jaloStartupPushState();
 const status=({active:'Activadas',blocked:'Bloqueadas en el navegador',disabled:'Desactivadas en este dispositivo',pending:'Pendientes',unavailable:'Servicio no disponible',unsupported:'Navegador no compatible'})[push]||'Pendientes';
 modal(`<section class="jpush-settings"><h2>Notificaciones y ubicación</h2><div class="jpush-option"><strong>Notificaciones</strong><span id="jpush-current">${esc(status)}</span></div><div class="jpush-actions"><button class="primary" id="jpush-enable">Activar avisos</button><button class="secondary" id="jpush-test">Probar avisos</button></div><button class="text-link" id="jpush-disable">Desactivar en este dispositivo</button><div class="jpush-option"><strong>Ubicación</strong><span id="jpush-geo-state">Verificando…</span></div><button class="secondary" id="jpush-location">Permitir ubicación</button><small>Para retirar el permiso de ubicación, abre los ajustes del sitio en tu navegador. En iPhone, abre JALO desde la pantalla de inicio para recibir avisos.</small><div class="jpush-status" id="jpush-state" role="status" aria-live="polite" hidden></div></section>`);
 const panel=document.querySelector('.jpush-settings'),state=panel.querySelector('#jpush-state');
 const report=text=>{if(state.isConnected){state.hidden=false;state.textContent=text;}};
 const locationState=()=>{if(!panel.isConnected)return;const geo=window.jaloGeoState?.()||'pending';panel.querySelector('#jpush-geo-state').textContent=({active:'Activada',blocked:'Bloqueada',pending:'Pendiente',checking:'Verificando…',unsupported:'No disponible'})[geo];panel.querySelector('#jpush-location').textContent=geo==='active'?'Comprobar ubicación':'Permitir ubicación';};
 locationState();window.jaloCheckGeo?.().then(locationState);
 const run=(label,fn)=>async event=>{
  const button=event.currentTarget;if(activeAction||restoring){report('Espera a que termine la operación actual.');return;}activeAction=true;
  const buttons=[...panel.querySelectorAll('button')],original=button.textContent;buttons.forEach(b=>b.disabled=true);button.textContent=label;panel.setAttribute('aria-busy','true');
  try{await fn(report);}catch(error){report(friendly(error));}finally{activeAction=false;panel.removeAttribute('aria-busy');buttons.forEach(b=>{if(b.isConnected)b.disabled=false;});if(button.isConnected){button.textContent=original;locationState();const current=window.jaloStartupPushState();panel.querySelector('#jpush-current').textContent=current==='active'?'Activadas':current==='disabled'?'Desactivadas en este dispositivo':current==='blocked'?'Bloqueadas en el navegador':status;}}
 };
 panel.querySelector('#jpush-enable').onclick=run('Conectando…',async report=>{const sub=await bind(true,report);report('Dispositivo guardado. Enviando tu primer aviso…');const result=await api('push-test',{endpoint:sub.endpoint});report(result.accepted?'Avisos activados. El proveedor aceptó la notificación de bienvenida; comprueba la bandeja del teléfono.':'Dispositivo guardado, pero no se confirmó el primer aviso.');});
 panel.querySelector('#jpush-test').onclick=run('Probando…',async report=>{const sub=await bind(true,report);report('Enviando el aviso de prueba a este teléfono…');const result=await api('push-test',{endpoint:sub.endpoint});report(result.accepted?'El proveedor aceptó el aviso. Busca una notificación de JALO en el teléfono. Esto aún no confirma que el dispositivo la haya mostrado.':'No se confirmó el envío.');});
 panel.querySelector('#jpush-location').onclick=run('Consultando…',async report=>{await window.jaloEnableGeo();report('Ubicación autorizada en este dispositivo.');});
 panel.querySelector('#jpush-disable').onclick=run('Desactivando…',async report=>{report('Desvinculando este dispositivo…');await window.jaloDetachPush();pause(true);lastUser='';changed();report('Avisos desactivados en este dispositivo.');});
};
cloudPush=async function(){try{const sub=await bind(true);try{await api('push-test',{endpoint:sub.endpoint});toast('Avisos activados. Revisa la notificación de bienvenida en el teléfono.');}catch(error){toast('Dispositivo registrado. Prueba pendiente: '+friendly(error));}}catch(error){toast(friendly(error));}};
window.jaloStartupPushState=()=>{
 if(!supported())return 'unsupported';
 if(!signed())return 'guest';
 if(paused())return 'disabled';
 if(Notification.permission==='denied')return 'blocked';
 if(!cloudConfig?.pushKey)return 'unavailable';
 if(Notification.permission==='granted'&&boundUser===data.me.id)return 'active';
 return 'pending';
};
window.jaloEnableStartupPush=async(report=()=>{})=>{
 if(activeAction||restoring)throw new Error('Estamos verificando los avisos. Inténtalo en unos segundos.');
 activeAction=true;
 try{await bind(true,report);lastUser=data.me.id;return true;}catch(error){throw new Error(friendly(error));}
 finally{activeAction=false;changed();}
};
function enhance(){if(!signed())return;const host=document.querySelector('.ja-account-links')||document.querySelector('.sidebar-foot');if(host&&!host.querySelector('[data-jpush]')){const b=document.createElement('button');b.type='button';b.className='jpush-entry';b.dataset.jpush='true';b.innerHTML=icon('bell')+'<span>Notificaciones y ubicación</span><b aria-hidden="true">›</b>';b.onclick=window.jaloDeviceSettings;host.append(b);}}
const oldRoute=route;
route=function(...args){if(typeof cloudReady==='undefined'||!cloudReady)return oldRoute(...args);if(location.hash.split('?')[0]==='#/notificaciones'){
 try{sessionStorage.setItem('jalo-open-notifications','1');}catch{}
 if(!signed()){shell('<section class="box"><h1>Notificaciones</h1><p>Inicia sesión para consultar tus avisos.</p><button class="primary" onclick="needAccount()">Iniciar sesión</button></section>');return needAccount();}
 pending=true;shell('<section class="box"><h1>Notificaciones</h1><p>Tus avisos de JALO.</p><button class="primary" onclick="notifications()">Abrir notificaciones</button></section>');openPending();return;
 }return oldRoute(...args);};
async function openPending(){try{pending||=sessionStorage.getItem('jalo-open-notifications')==='1';}catch{}
 if(!pending||opening||!signed()||document.querySelector('dialog[open]')||typeof notifications!=='function')return;
 opening=true;try{await deadline(refreshCloud(false),12000,'No se pudieron cargar los avisos. Revisa tu conexión.');await notifications();pending=false;try{sessionStorage.removeItem('jalo-open-notifications');}catch{}}catch(error){cloudError(error);}finally{opening=false;}
}
navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='JALO_PUSH_SHOWN'){const target=document.getElementById('jpush-state');if(target)target.textContent='El navegador confirmó que mostró una notificación de JALO. Revisa la bandeja del teléfono.';}if(event.data?.type==='JALO_OPEN_NOTIFICATIONS'){const hash=/^#\/negocio-panel\/agenda\?cita=[0-9a-f-]{36}$/i.test(event.data.hash||'')?event.data.hash:'#/notificaciones';if(location.hash===hash)route();else location.hash=hash;}});
let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;enhance();openPending();restore();});}).observe(document.body,{childList:true,subtree:true});
let lastUser='',restoring=false,lastAttempt=0;async function restore(){if(activeAction||restoring)return;if(!signed()){lastUser='';boundUser='';return;}if(paused()||lastUser===data.me.id)return;if(Date.now()-lastAttempt<60000)return;lastAttempt=Date.now();restoring=true;try{if(supported()&&Notification.permission==='granted'){await bind(false);lastUser=data.me.id;}}catch{/* Reintento espaciado tras fallos transitorios. */}finally{restoring=false;}enhance();openPending();}
document.addEventListener('jalo:data-updated',restore);window.addEventListener('online',()=>{lastUser='';lastAttempt=0;restore();});setInterval(restore,15000);enhance();restore();if(cloudReady&&location.hash.startsWith('#/notificaciones'))route();
})();
