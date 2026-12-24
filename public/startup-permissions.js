/* Aviso temporal; los permisos se comprueban en el dispositivo, no se simulan. */
(() => {
 'use strict';
 const delay=7*86400000,displayTime=18000;
 const key=()=> 'jalo-permissions-next-v3:'+(data.me?.guest?'guest':data.me?.id||'guest');
 let geo='checking',geoPermission=null,geoBusy=false,pushBusy=false,geoMessage='',pushMessage='',queued=false,geoChecked=false;
 let timeout=null,lastKey='',hideUntil=0;
 const el=()=>document.getElementById('jalo-setup-card');
 const pushState=()=>window.jaloStartupPushState?.()||'unavailable';
 function schedule(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;paint();});}
 function hide(){clearTimeout(timeout);timeout=null;el()?.remove();}
 function later(){
  hideUntil=Date.now()+delay;
  try{localStorage.setItem(key(),String(hideUntil));}catch{}
  hide();
 }
 function dismissed(){
  try{return Math.max(hideUntil,Number(localStorage.getItem(key()))||0)>Date.now();}catch{return hideUntil>Date.now();}
 }
 function countdown(){
  clearTimeout(timeout);timeout=null;
  if(!geoBusy&&!pushBusy&&el()?.isConnected)timeout=setTimeout(later,displayTime);
 }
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
 window.jaloGeoState=()=>geo;
 window.jaloCheckGeo=checkGeo;
 window.jaloEnableGeo=async()=>{
  if(geoBusy)return;
  if(!navigator.geolocation)throw Error('Este dispositivo no ofrece ubicación.');
  geoBusy=true;geoMessage='Acepta el permiso de tu dispositivo.';countdown();schedule();
  try{
   await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:false,timeout:10000,maximumAge:60000}));
   geo='active';geoMessage='';
  }catch(error){
   geo=error.code===1?'blocked':'pending';
   geoMessage=error.code===1?'Permite la ubicación en los ajustes del navegador.':'Comprueba el GPS y vuelve a intentarlo.';
   throw new Error(geoMessage);
  }finally{geoBusy=false;schedule();countdown();}
 };
 async function enableGeo(){try{await window.jaloEnableGeo();}catch{}}
 async function enablePush(){
  if(pushBusy)return;
  if(pushState()==='guest'){later();cloudLogin();return;}
  pushBusy=true;pushMessage='';countdown();schedule();
  try{await window.jaloEnableStartupPush(message=>{pushMessage=message;schedule();});pushMessage='';}
  catch(error){pushMessage=error.message||'No se pudo conectar el dispositivo.';}
  finally{pushBusy=false;schedule();countdown();}
 }
 function item(kind,title,state,busy,message){
  const active=state==='active',blocked=state==='blocked',unavailable=['unsupported','unavailable','checking'].includes(state);
  const label=active?'Activado':busy?'Activando…':blocked?'Bloqueado':state==='guest'?'Iniciar sesión':state==='checking'?'Verificando…':unavailable?'No disponible':'Activar';
  const help=message|| (blocked?'Revisa los ajustes del navegador.':state==='unsupported'&&kind==='push'?'En iPhone, abre JALO desde la pantalla de inicio.':'');
  return '<div class="jsetup-row'+(active?' is-active':'')+'"><span class="jsetup-icon">'+icon(kind==='push'?'bell':'pin')+'</span><div class="jsetup-info"><strong>'+title+'</strong>'+
   (help?'<small class="jsetup-message" role="status">'+esc(help)+'</small>':'')+'</div>'+
   (active?'<span class="jsetup-done">'+icon('check')+' '+label+'</span>':'<button type="button" data-setup-action="'+kind+'" class="jsetup-button" '+(busy||blocked||unavailable?'disabled':'')+'>'+label+'</button>')+'</div>';
 }
 function paint(){
  const existing=el(),hash=location.hash.replace(/^#\/?/,'');
  const onHome=data.role==='cliente'&&!hash||data.role==='negocio'&&(!hash||/^negocio-panel(?:\/resumen)?$/.test(hash));
  if(lastKey!==key()){hideUntil=0;lastKey=key();pushMessage='';}
  if(!cloudReady||!onHome||window.JALO_DIRECT_VISIT||window.jaloScopedBusiness?.()||data.businessPending||data.me?.mustChangePassword||typeof jaloNeedsTerms==='function'&&jaloNeedsTerms()||dismissed()||document.hidden||document.querySelector('dialog[open]')){
   if(existing&&!dismissed())later();else hide();return;
  }
  if(!geoChecked){geoChecked=true;checkGeo();}
  const push=pushState();
  if(push==='disabled'||push==='active'&&geo==='active'){hide();return;}
  const count=Number(push==='active')+Number(geo==='active');
  let card=existing;
  if(!card){
   card=document.createElement('aside');card.id='jalo-setup-card';card.className='jsetup-card';card.setAttribute('aria-label','Preferencias del dispositivo');
   document.body.appendChild(card);countdown();
   card.addEventListener('pointerenter',()=>clearTimeout(timeout));
   card.addEventListener('pointerleave',countdown);
   card.addEventListener('focusin',()=>clearTimeout(timeout));
   card.addEventListener('focusout',countdown);
  }
  const html='<div class="jsetup-head"><h2>Configura tu dispositivo</h2><span class="jsetup-progress">'+count+' de 2 activados</span><button type="button" class="jsetup-later" aria-label="Cerrar aviso por siete días">'+icon('close')+'</button></div>'+
   item('push','Notificaciones',push,pushBusy,pushMessage)+item('geo','Ubicación',geo,geoBusy,geoMessage);
  if(card.dataset.render===html)return;
  card.dataset.render=html;card.innerHTML=html;
  card.querySelector('.jsetup-later').onclick=later;
  const p=card.querySelector('[data-setup-action=push]'),g=card.querySelector('[data-setup-action=geo]');
  if(p)p.onclick=enablePush;if(g)g.onclick=enableGeo;
 }
 window.addEventListener('hashchange',schedule);
 window.addEventListener('focus',()=>{checkGeo();schedule();});
 window.addEventListener('storage',ev=>{if(ev.key===key())schedule();});
 window.addEventListener('pagehide',()=>{if(el())later();});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkGeo();schedule();});
 document.addEventListener('jalo:permissions-changed',schedule);
 document.addEventListener('jalo:data-updated',schedule);
 new MutationObserver(schedule).observe(document.getElementById('app'),{childList:true,subtree:true});
 new MutationObserver(schedule).observe(document.getElementById('modal'),{attributes:true,attributeFilter:['open']});
 schedule();
})();
