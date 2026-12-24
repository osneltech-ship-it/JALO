/* Reserva única, privada y recuperable. Los precios, horarios y permisos se validan en Supabase. */
(() => {
'use strict';
const prefix='jalo-reserve-v18:',ttl=24*3600000;
const owner=()=>data.me?.id||'';
const path=()=>location.pathname+location.hash;
const key=b=>prefix+owner()+':'+b;
// La entrada del historial identifica un formulario que sigue abierto. Una
// recarga conserva esa entrada; salir voluntariamente invalida el borrador.
const marker='jaloBookingDraft';
let activeForm=null;
function markForm(b,requestKey){
 const current=history.state?.[marker];
 if(current?.owner===owner()&&current.business===b&&current.requestKey===requestKey)return;
 try{history.replaceState({...history.state,[marker]:{owner:owner(),business:b,requestKey}},'',location.href);}catch{}
}
function forgetMarker(b,requestKey){
 const state=history.state,m=state?.[marker];
 if(!m||m.business!==b||(requestKey&&m.requestKey!==requestKey))return;
 try{const next={...state};delete next[marker];history.replaceState(next,'',location.href);}catch{}
}
function isCurrentDraft(d){
 const m=history.state?.[marker];
 return d?.stage==='form'&&d.route===path()&&m?.owner===owner()&&m.business===d.business&&m.requestKey===d.requestKey;
}
function read(b){try{const d=JSON.parse(localStorage.getItem(key(b)));if(d&&d.updated>Date.now()-ttl)return d;localStorage.removeItem(key(b));}catch{}return null;}
function save(b,d){try{localStorage.setItem(key(b),JSON.stringify({...d,business:b,route:path(),updated:Date.now()}));if(d.stage==='deposit')forgetMarker(b);return true;}catch{return false;}}
function clear(b){try{localStorage.removeItem(key(b));}catch{}forgetMarker(b);}
function abandonForm(){
 const active=activeForm;if(!active)return;
 activeForm=null;
 // No eliminar una reserva de anticipo creada en el servidor.
 try{const saved=JSON.parse(localStorage.getItem(active.storageKey));if(saved?.stage==='form'&&saved.requestKey===active.requestKey)localStorage.removeItem(active.storageKey);}catch{}
 forgetMarker(active.business,active.requestKey);
}
function formIsOpen(form){return activeForm?.form===form&&form.isConnected&&!!form.closest('dialog[open]');}
const previousCloseModal=closeModal;
closeModal=function(...args){if(activeForm&&formIsOpen(activeForm.form))abandonForm();return previousCloseModal(...args);};
const dialog=document.getElementById('modal');
dialog.addEventListener('cancel',abandonForm);
dialog.addEventListener('close',()=>{if(activeForm&&!formIsOpen(activeForm.form))abandonForm();});
window.addEventListener('popstate',()=>{if(activeForm&&formIsOpen(activeForm.form))closeModal();});
window.addEventListener('pageshow',event=>{if(event.persisted&&activeForm&&formIsOpen(activeForm.form))closeModal();});
// Si el navegador reconstruye una entrada anterior (sin BFCache), no debe
// tratarla como una recarga voluntaria del formulario.
if(window.performance?.getEntriesByType('navigation')[0]?.type==='back_forward'){
 const m=history.state?.[marker];if(m)forgetMarker(m.business,m.requestKey);
}
function signature(b,indices){return JSON.stringify(indices.map(i=>b.services[i]||null));}
function availableModes(items){return ['local','domicilio'].filter(m=>items.every(s=>(s.modality||'local')===m||s.modality==='ambos'));}
let restoring=false,submitting=false;
window.jaloScopedBusiness=()=>window.JALO_ENTRY_BUSINESS?.id||window.JALO_DIRECT_BUSINESS_ID||null;
window.jaloClearBookingDraft=clear;
window.jaloSaveDepositDraft=(business,id)=>save(business,{stage:'deposit',id});
window.jaloReserveV18=async function(b,indices,restored=null){
 if(!b||!indices.length||indices.some(i=>!b.services[i]))return toast('Selecciona servicios válidos');
 const items=indices.map(i=>b.services[i]),modes=availableModes(items);if(!modes.length)return toast('Selecciona servicios compatibles: todos en local o todos a domicilio.');
 const guest=isGuest(),duration=items.reduce((n,s)=>n+Number(s.duration),0),price=items.reduce((n,s)=>n+Number(s.price),0);
 const existing=restored||read(b.id),draft=isCurrentDraft(existing)&&existing.signature===signature(b,indices)?existing:null;
 let requestKey=draft?.requestKey||crypto.randomUUID(),desiredTime=draft?.fields?.time||'';
 modal(`<form id="jalo-book-v18" class="jd-book"><h2>Tu reservación</h2><p>${esc(b.name)}</p><div class="jd-book-items">${items.map(s=>`<div><span>${esc(s.name)}</span><strong>${money(Number(s.price))}</strong></div>`).join('')}</div><div class="jd-book-total"><strong>Importe provisional: ${money(price)}</strong><span>${duration} min</span></div><p class="jd-hint">El importe puede variar después de la valoración, previa información al cliente.</p><label>¿Dónde será el servicio?<select name="mode">${modes.map(m=>`<option value="${m}">${m==='local'?'En el negocio':'A domicilio'}</option>`).join('')}</select></label><div id="jalo-home-fields" hidden><label>Dirección completa (calle, número, colonia, ciudad y referencias)<textarea name="address" maxlength="400" rows="3"></textarea></label><p class="notice">El negocio debe aceptar tu solicitud antes de confirmar que acudirá a tu domicilio.</p></div><label>Profesional<select name="staff" required>${b.staff.map(s=>`<option>${esc(s)}</option>`).join('')}</select></label><label>Fecha<input name="date" type="date" min="${today()}" value="${today()}" required></label><label>Horario<select name="time" required><option value="">Consultando…</option></select></label><label>Nombre de la persona que recibirá el servicio<input name="name" required maxlength="80" autocomplete="name" value="${esc(data.profile?.name||'')}"></label><label>Teléfono de contacto<input name="phone" required maxlength="30" autocomplete="tel" type="tel" value="${esc(data.profile?.phone||'')}"></label><label>Indicaciones (opcional)<textarea name="notes" maxlength="500" rows="2"></textarea></label>${guest?`<label class="ja5-check"><input name="accept" type="checkbox" required>Acepto los <button type="button" id="jalo-book-terms">términos y privacidad</button>.</label>`:''}<p class="jd-hint">Recibirás avisos de esta cita por WhatsApp; confirma que tienes permiso del titular del número. Tu dirección solo será visible para las cuentas autorizadas.</p><p id="jalo-book-status" role="status" class="jd-hint"></p><button type="submit" class="primary full">Continuar con la reserva</button><button type="button" class="text-link" id="jalo-discard-draft">Descartar borrador</button></form>`);
 const form=document.querySelector('#jalo-book-v18'),fields=form.elements,status=form.querySelector('#jalo-book-status');let seq=0;
 activeForm={form,business:b.id,storageKey:key(b.id),requestKey};markForm(b.id,requestKey);
 if(draft?.fields){for(const [k,v] of Object.entries(draft.fields)){const input=fields[k];if(input&&k!=='time'){if(input.type==='checkbox')input.checked=v===true||v==='on';else input.value=v;}}if(fields.date.value<today())fields.date.value=today();}
 function persist(){if(!formIsOpen(form))return;activeForm.storageKey=key(b.id);markForm(b.id,requestKey);const values=Object.fromEntries(new FormData(form));if(!values.time&&desiredTime)values.time=desiredTime;if(!save(b.id,{stage:'form',indices,signature:signature(b,indices),requestKey,fields:values}))status.textContent='Este dispositivo no permite guardar el borrador. No cierres la pantalla hasta reservar.';}
 function home(){const enabled=fields.mode.value==='domicilio';form.querySelector('#jalo-home-fields').hidden=!enabled;fields.address.required=enabled;fields.address.disabled=!enabled;}
 home();fields.mode.onchange=()=>{home();persist();};
 form.addEventListener('input',persist);form.addEventListener('change',persist);
 form.querySelector('#jalo-discard-draft').onclick=event=>{const btn=event.currentTarget;if(btn.dataset.confirmed==='yes'){clear(b.id);closeModal();}else{btn.dataset.confirmed='yes';btn.textContent='Sí, descartar los datos de esta reserva';}};
 form.querySelector('#jalo-book-terms')?.addEventListener('click',()=>{if(!form.querySelector('.ja5-terms-preview'))form.querySelector('#jalo-book-terms').closest('label').insertAdjacentHTML('afterend','<details class="ja5-terms-preview" open><summary>Términos y privacidad</summary>'+ (typeof jaloTermsHTML==='function'?jaloTermsHTML():'Consulta los términos de JALO.')+'</details>');});
 async function slots(restore=false){const n=++seq,date=fields.date.value,staff=fields.staff.value,wanted=restore?desiredTime:fields.time.value;desiredTime=wanted;fields.time.innerHTML='<option value="">Consultando…</option>';try{const r=await cloudAPI('availability',null,{business:b.id,date});if(n!==seq||!formIsOpen(form))return;const hours=window.jaloHoursFor(b.hours,new Date(date+'T12:00:00Z').getUTCDay()),times=[];if(!hours.closed)for(let m=minutes(hours.open);m+duration<=minutes(hours.close);m+=15){const t=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');if(window.jaloFitsHours(hours,m,duration)&&Date.parse(date+'T'+t+':00-07:00')>Date.now()&&!(r.busy||[]).some(a=>a.staff===staff&&m<minutes(a.time)+Number(a.duration)&&m+duration>minutes(a.time)))times.push(t);}fields.time.innerHTML='<option value="">'+(times.length?'Selecciona un horario':'Sin horarios disponibles')+'</option>'+times.map(t=>`<option>${t}</option>`).join('');if(times.includes(wanted))fields.time.value=wanted;else if(wanted)status.textContent='El horario anterior ya no está disponible. Selecciona otro.';desiredTime=fields.time.value;persist();}catch(e){if(n===seq&&formIsOpen(form)){fields.time.innerHTML='<option value="">No se pudieron consultar horarios</option>';status.textContent=e.message;}}}
 fields.staff.onchange=fields.date.onchange=()=>{desiredTime='';slots();};fields.time.onchange=()=>{desiredTime=fields.time.value;persist();};persist();slots(true);
 form.onsubmit=async event=>{event.preventDefault();if(submitting)return;submitting=true;const btn=event.submitter;btn.disabled=true;try{
  const values=Object.fromEntries(new FormData(form));persist();
  const oldOwner=owner();
  if(guest&&!cloudSession?.access_token){const session=await authRequest('signup',{data:{name:values.name,first_name:values.name,phone:values.phone,terms_accepted:true,terms_version:'2026-10-09.1'}});if(!session.access_token||!session.refresh_token)throw Error('No se pudo crear el acceso de reserva');setCloudSession(session);try{localStorage.setItem('jalo-quick-user',session.user.id);}catch{}await refreshCloud(false);if(oldOwner!==owner()){try{localStorage.removeItem(prefix+oldOwner+':'+b.id);}catch{}persist();}}
  const result=guest?await wf('quick-book',{...values,business:b.id,services:indices,requestKey,accept:values.accept==='on',whatsappConsent:true}):await cloudAPI('book',{...values,business:b.id,serviceIndices:indices,requestKey,whatsappConsent:true});
  if(result.status==='anticipo'){save(b.id,{stage:'deposit',id:result.id});activeForm=null;jaloDepositPayment({...result,business:b.id});return;}
  clear(b.id);activeForm=null;await refreshCloud(false);closeModal();location.hash=result.status==='confirmada'?'#/confirmacion/'+result.id:'#/citas';route();if(result.status==='revision')toast('Solicitud recibida. Espera la confirmación del negocio.');else if(result.status==='cancelada')toast('Esta solicitud venció. Selecciona un nuevo horario.');
 }catch(e){status.textContent=e.message;cloudError(e);}finally{submitting=false;if(btn.isConnected)btn.disabled=false;}};
};
// Recupera el paso exacto después de recargar. La cuenta y el negocio deben coincidir.
async function recover(){
 if(restoring||!cloudReady||data.role!=='cliente'||document.querySelector('#modal[open]'))return;
 let d=null;try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!k?.startsWith(prefix+owner()+':'))continue;const item=JSON.parse(localStorage.getItem(k));if(item.updated<Date.now()-ttl){localStorage.removeItem(k);i--;continue;}if(item.route===path()&&(item.stage==='deposit'||isCurrentDraft(item))&&(!d||item.updated>d.updated))d=item;}}catch{}
 if(!d)return;restoring=true;try{
  if(d.stage==='deposit'){const result=await cloudAPI('deposit-resume',{id:d.id});if(result.status==='anticipo')jaloDepositPayment({...result,business:d.business});else{clear(d.business);location.hash='#/citas';route();toast(result.status==='cancelada'?'Reserva vencida. Si ya pagaste, contacta al negocio.':'Tu comprobante ya fue recibido.');}}
  else if(d.stage==='form'){if(!isGuest()){const result=await cloudAPI('reservation-result',{requestKey:d.requestKey});if(!isCurrentDraft(d)||document.querySelector('#modal[open]'))return;if(result.found){if(result.status==='anticipo'){save(d.business,{stage:'deposit',id:result.id});jaloDepositPayment({...await cloudAPI('deposit-resume',{id:result.id}),business:d.business});}else{clear(d.business);location.hash='#/citas';route();}return;}}let b=find(d.business);if(!b?.services?.length)b=(await wf('public-detail',{business:d.business})).business;if(!isCurrentDraft(d)||document.querySelector('#modal[open]'))return;if(signature(b,d.indices)!==d.signature){clear(d.business);return toast('El catálogo cambió. Selecciona los servicios nuevamente.');}await window.jaloReserveV18(b,d.indices,d);}
 }catch(e){toast(e.message+' · Consulta tus citas o contacta al negocio antes de pagar nuevamente.');}finally{restoring=false;}
}
window.jaloRecoverBooking=recover;
const oldLogout=logoutCloud;logoutCloud=async function(...args){abandonForm();await window.jaloClearProofs?.(owner());try{for(const k of Object.keys(localStorage))if(k.startsWith(prefix+owner()+':'))localStorage.removeItem(k);}catch{}return oldLogout(...args);};
window.jaloHomeReview=(id,approve)=>{const a=data.bookings.find(x=>x.id===id);if(!a)return toast('Cita no disponible');modal(`<h2>${approve?'Confirmar servicio a domicilio':'Rechazar solicitud a domicilio'}</h2><p>${esc(a.name)} · ${esc(a.date)} · ${esc(a.time)}</p><p>${esc(a.homeAddress||'')}</p><p>${approve?'Confirma únicamente si podrás atender el domicilio en el horario solicitado.':'Se liberará el horario y el cliente recibirá un aviso.'}</p><button type="button" class="primary full" id="jalo-home-confirm">${approve?'Confirmar cita':'Rechazar solicitud'}</button><button type="button" class="secondary full" onclick="closeModal()">Volver</button>`);document.querySelector('#jalo-home-confirm').onclick=async e=>{const button=e.currentTarget;button.disabled=true;try{await cloudAPI('appointment-action',{id,action:approve?'confirmar-domicilio':'rechazar-domicilio'});await refreshCloud(false);closeModal();await window.jaloRefreshBusinessVisible?.();toast(approve?'Cita confirmada':'Solicitud rechazada');}catch(e){cloudError(e);button.disabled=false;}};};
})();

/* Contactos separados y perfil directo sin navegación al catálogo. */
(() => {
'use strict';
const editor=cloudBusinessEditor,api=cloudAPI;
cloudBusinessEditor=function(id,...args){
 const result=editor(id,...args),form=document.querySelector('#cloudbusiness'),b=find(id);
 if(form&&b&&!form.querySelector('#jalo-whatsapp2')){
  const phone=form.querySelector('#cphone');
  if(phone)phone.insertAdjacentHTML('afterend',`<div class="jalo-contact-settings"><label>Nombre del primer WhatsApp<input id="jalo-whatsapp-label" maxlength="40" value="${esc(b.whatsappLabel||'Reservaciones')}"></label><label>Segundo WhatsApp (opcional)<input id="jalo-whatsapp2" type="tel" maxlength="25" value="${esc(b.whatsapp2||'')}" placeholder="10 dígitos"></label><label>Nombre del segundo WhatsApp<input id="jalo-whatsapp2-label" maxlength="40" value="${esc(b.whatsapp2Label||'Información')}"></label><label>Recibir avisos de anticipos y domicilio en<select id="jalo-whatsapp-alerts"><option value="primary">Primer WhatsApp</option><option value="secondary" ${b.whatsappAlerts==='secondary'?'selected':''}>Segundo WhatsApp</option></select></label><p class="mini-note">Los dos números se muestran al cliente con su propósito. Solo el número elegido recibe los comprobantes y solicitudes.</p></div>`);
 }
 return result;
};
cloudAPI=async function(action,body,...args){
 if(action==='business-save'&&body&&document.querySelector('#jalo-whatsapp2')){
  body={...body,whatsapp2:document.querySelector('#jalo-whatsapp2').value,whatsappLabel:document.querySelector('#jalo-whatsapp-label').value,whatsapp2Label:document.querySelector('#jalo-whatsapp2-label').value,whatsappAlerts:document.querySelector('#jalo-whatsapp-alerts').value};
  if(body.whatsappAlerts==='secondary'&&!body.whatsapp2.trim())throw Error('Configura el segundo WhatsApp antes de seleccionarlo para avisos.');
 }
 return api(action,body,...args);
};
const initial=location.hash.match(/^#\/negocio\/([^/?]+)/);
if(initial)try{window.JALO_DIRECT_BUSINESS_ID=decodeURIComponent(initial[1]);}catch{}
 else if(history.state?.jaloScoped&&/^#\/(citas|perfil|confirmacion|soporte|notificaciones)/.test(location.hash))window.JALO_DIRECT_BUSINESS_ID=history.state.jaloScoped;
const previousBook=book;book=function(id,i){if(cloudReady&&data.role==='cliente'&&find(id)?.services?.[Number(i)])return window.jaloReserveV18(find(id),[Number(i)]);return previousBook(id,i);};
const oldRoute=route;let pending=null,loaded=null;
function scope(){return window.jaloScopedBusiness?.();}
function scopedLinks(){
 const id=scope();if(!id||data.role!=='cliente')return;
 const direct='#/negocio/'+encodeURIComponent(id);
 document.querySelectorAll('.jalo-city-selector,.client-city,.client-top-actions [aria-label="Notificaciones"]').forEach(el=>el.hidden=true);
 for(const el of document.querySelectorAll('.client-sidebar nav a,.client-bottom a,.jd-back,.client-brand,.client-content a[href="#/"],.client-content a[href="#/ofertas"],.client-content a[href="#/fidelidad"]')){
  const href=el.getAttribute('href');
  if(href==='#/'||href==='#'){el.href=direct;if(el.matches('nav a,.client-bottom a')){el.innerHTML=icon('home')+'<span>Negocio</span>';}else if(el.classList.contains('jd-back'))el.hidden=true;}
  else if(el.matches('nav a,.client-bottom a')&&!['#/citas','#/perfil','#/soporte',direct].includes(href))el.hidden=true;
  else if(el.closest('.client-content')&&['#/ofertas','#/fidelidad'].includes(href))el.hidden=true;
 }
 document.querySelectorAll('.client-content .jd-back').forEach(el=>el.hidden=true);
}
const oldShell=shell;shell=function(...args){const result=oldShell(...args);scopedLinks();return result;};
route=function(...args){
 const id=scope();
 if(window.JALO_STARTING||!cloudReady&&id)return;
 if(cloudReady&&id&&data.role!=='cliente'&&!data.businessPending&&!data.me?.mustChangePassword&&window.JALO_ENTRY_BUSINESS?.id===id&&(!location.hash||location.hash==='#/negocio/'+encodeURIComponent(id))){
  return window.jaloRenderDirectBusiness(id,window.JALO_ENTRY_BUSINESS);
 }
 if(!cloudReady||data.role!=='cliente'||!id){const result=oldRoute(...args);if(cloudReady)setTimeout(window.jaloRecoverBooking,300);return result;}
 const correct='#/negocio/'+encodeURIComponent(id);
 history.replaceState({...history.state,jaloScoped:id},'',location.href);
 const hash=location.hash;
 // Nunca abrir el catálogo en un enlace individual; solo cuenta, citas y perfil de ese negocio.
 if(isGuest()&&hash!==correct){history.replaceState({...history.state,jaloScoped:id},'',location.pathname+correct);}
 else if(!/^#\/(citas(?:-anteriores)?|perfil|confirmacion\/[^/]+|soporte)(?:[/?]|$)/.test(hash)&&hash!==correct){history.replaceState({...history.state,jaloScoped:id},'',location.pathname+correct);}
 if(location.hash===correct){
  const b=window.JALO_ENTRY_BUSINESS?.id===id?window.JALO_ENTRY_BUSINESS:loaded;
  if(b){const index=data.businesses.findIndex(x=>x.id===id);if(index<0)data.businesses.push(b);else data.businesses[index]={...data.businesses[index],...b};}
  if(!isGuest()&&!find(id)?.services?.length&&!pending){
   pending=wf('public-detail',{business:id}).then(r=>{loaded=r.business;pending=null;if(scope()===id&&location.hash===correct)route();}).catch(e=>{pending=null;shell('<section class="box"><h2>Negocio no disponible</h2><p>'+esc(e.message)+'</p><button type="button" class="secondary" onclick="route()">Reintentar</button></section>');});return;
  }
  if(pending)return;
 }
 const result=oldRoute(...args);scopedLinks();setTimeout(()=>{scopedLinks();window.jaloRecoverBooking();},400);return result;
};
let scheduled=false;new MutationObserver(()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;scopedLinks();});}).observe(document.body,{childList:true,subtree:true});
})();
