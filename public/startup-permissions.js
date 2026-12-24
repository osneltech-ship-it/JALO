/* Ayudas de inicio no bloqueantes. Los permisos se verifican en el dispositivo. */
(() => {
 'use strict';
 let geo='checking',geoPermission=null,geoBusy=false,pushBusy=false,geoMessage='',pushMessage='',queued=false,geoChecked=false;
 const key=()=> 'jalo-permissions-later-v2:'+(data.me?.id||'guest');
 function skipped(){try{return sessionStorage.getItem(key())==='1';}catch{return false;}}
 function later(){try{sessionStorage.setItem(key(),'1');}catch{}document.getElementById('jalo-setup-card')?.remove();}
 function pushState(){return window.jaloStartupPushState?.()||'unavailable';}
 function schedule(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;paint();});}
 async function checkGeo(){
  if(geoBusy)return;
  if(!navigator.geolocation){geo='unsupported';schedule();return;}
  try{
   if(!navigator.permissions?.query){if(geo==='checking')geo='pending';schedule();return;}
   const p=await navigator.permissions.query({name:'geolocation'});
   if(geoBusy)return;
   if(geoPermission)geoPermission.onchange=null;
   geoPermission=p;
   const update=()=>{if(geoBusy)return;geo=p.state==='granted'?'active':p.state==='denied'?'blocked':'pending';geoMessage='';schedule();};
   p.onchange=update;update();
  }catch{if(geo==='checking')geo='pending';schedule();}
 }
 async function enableGeo(){
  if(geoBusy||!navigator.geolocation)return;
  geoBusy=true;geoMessage='Acepta el permiso de tu dispositivo.';schedule();
  try{
   await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:false,timeout:10000,maximumAge:60000}));
   geo='active';geoMessage='';
  }catch(error){
   geo=error.code===1?'blocked':'pending';
   geoMessage=error.code===1?'Activa la ubicación en los ajustes de tu navegador.':'No se pudo obtener la ubicación. Comprueba el GPS y reintenta.';
  }finally{geoBusy=false;schedule();}
 }
 async function enablePush(){
  if(pushBusy)return;
  if(pushState()==='guest'){cloudLogin();return;}
  pushBusy=true;pushMessage='';schedule();
  try{await window.jaloEnableStartupPush(message=>{pushMessage=message;schedule();});pushMessage='';}
  catch(error){pushMessage=error.message||'No se pudo conectar el dispositivo.';}
  finally{pushBusy=false;schedule();}
 }
 function item(kind,title,detail,state,busy,message,action){
  const active=state==='active',blocked=state==='blocked',unavailable=['unsupported','unavailable','checking'].includes(state);
  const label=active?'Activado':busy?'Activando…':blocked?'Bloqueado':state==='guest'?'Iniciar sesión':state==='checking'?'Verificando…':unavailable?'No disponible':'Activar';
  return '<div class="jsetup-row'+(active?' is-active':'')+'"><span class="jsetup-icon">'+icon(kind==='push'?'bell':'pin')+'</span><div class="jsetup-info"><strong>'+title+'</strong><small>'+detail+'</small>'+
   (message?'<small class="jsetup-message" role="status">'+esc(message)+'</small>':'')+'</div>'+
   (active?'<span class="jsetup-done">'+icon('check')+' '+label+'</span>':'<button type="button" data-setup-action="'+action+'" class="jsetup-button" '+(busy||blocked||unavailable?'disabled':'')+'>'+label+'</button>')+'</div>';
 }
 function paint(){
  const existing=document.getElementById('jalo-setup-card'),hash=location.hash.replace(/^#\/?/,'');
  const onHome=data.role==='cliente'&&!hash||data.role==='negocio'&&(!hash||/^negocio-panel(?:\/resumen)?$/.test(hash));
  if(!cloudReady||!onHome||window.JALO_DIRECT_VISIT||window.jaloScopedBusiness?.()||data.businessPending||data.me?.mustChangePassword||typeof jaloNeedsTerms==='function'&&jaloNeedsTerms()||skipped()){
   existing?.remove();return;
  }
  const host=document.querySelector('#app .content');if(!host)return;
  if(!geoChecked){geoChecked=true;checkGeo();}
  const push=pushState();
  if(push==='active'&&geo==='active'){existing?.remove();return;}
  const count=Number(push==='active')+Number(geo==='active');
  const pDetail=push==='guest'?'Vincula los avisos a tu cuenta.':push==='blocked'?'Habilítalas en los ajustes del navegador.':push==='unsupported'?'En iPhone, abre JALO desde la pantalla de inicio.':push==='unavailable'?'El servicio de avisos no está disponible.':'Recibe avisos de tus citas.';
  const gDetail=geo==='blocked'?'Habilítala en los ajustes del navegador.':geo==='unsupported'?'Este dispositivo no ofrece ubicación.':'Encuentra negocios cerca de ti.';
  let card=existing;
  if(!card){card=document.createElement('section');card.id='jalo-setup-card';card.className='jsetup-card';card.setAttribute('aria-label','Preferencias del dispositivo');host.prepend(card);}
  const html='<div class="jsetup-head"><div><h2>Configura tu dispositivo</h2><p>'+count+' de 2 activados</p></div><button type="button" class="jsetup-later">Ahora no</button></div><div class="jsetup-track" aria-hidden="true"><i class="'+(count>=1?'filled':'')+'"></i><i class="'+(count===2?'filled':'')+'"></i></div>'+
   item('push','Notificaciones',pDetail,push,pushBusy,pushMessage,'push')+
   item('geo','Ubicación',gDetail,geo,geoBusy,geoMessage,'geo');
  if(card.dataset.render===html)return;
  card.dataset.render=html;card.innerHTML=html;
  card.querySelector('.jsetup-later').onclick=later;
  const p=card.querySelector('[data-setup-action=push]'),g=card.querySelector('[data-setup-action=geo]');
  if(p)p.onclick=enablePush;if(g)g.onclick=enableGeo;
 }
 window.addEventListener('hashchange',schedule);
 window.addEventListener('focus',()=>{checkGeo();schedule();});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){checkGeo();schedule();}});
 document.addEventListener('jalo:permissions-changed',schedule);
 document.addEventListener('jalo:data-updated',schedule);
 new MutationObserver(schedule).observe(document.getElementById('app'),{childList:true,subtree:true});
 schedule();
})();
