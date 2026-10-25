/* Último script. Usuarios únicos y acceso /usuario sin rediseñar los módulos existentes. */
(() => {
'use strict';
const originalRoute=route;
function publicOrigin(){try{const url=new URL(cloudConfig?.appUrl||location.origin);if(['https:','http:'].includes(url.protocol))return url.origin;}catch{}return location.origin;}
route=function(...args){
 const entry=window.JALO_ENTRY_BUSINESS;
 if(cloudReady&&entry&&!location.hash&&window.JALO_ENTRY_USERNAME&&location.pathname.replace(/\/$/,'').toLowerCase()==='/'+window.JALO_ENTRY_USERNAME){
  const i=data.businesses.findIndex(b=>b.id===entry.id);if(i<0)data.businesses.push(entry);else data.businesses[i]={...data.businesses[i],...entry};
  if(isGuest()||data.role!=='cliente')return window.jaloRenderDirectBusiness(entry.id,entry);
  if(typeof jaloNeedsTerms==='function'&&jaloNeedsTerms())return originalRoute(...args);
  closeModal();business(entry.id);window.jaloPolishBusinessDetail?.(entry.id);return;
 }
 return originalRoute(...args);
};
function currentUsername(business){return business?find(business)?.username:data.me?.username;}
function updateUsername(business,username){if(business){const b=find(business);if(b)b.username=username;if(window.JALO_ENTRY_BUSINESS?.id===business)window.JALO_ENTRY_BUSINESS.username=username;}else data.me.username=username;}
window.jaloEditUsername=function(business=null){
 if(isGuest())return needAccount();
 const current=currentUsername(business)||'';
 modal(`<form id="jshort-form" class="jshort-form"><h2>${business?'Enlace de tu negocio':'Tu usuario en JALO'}</h2><p>${business?'Comparte un enlace corto que abre directamente tus servicios y reservas.':'Elige tu identificador único. Tus datos personales siguen siendo privados.'}</p><label>Usuario<div class="jshort-input"><span>@</span><input name="username" value="${esc(current)}" minlength="3" maxlength="30" pattern="[a-zA-Z0-9][a-zA-Z0-9-]{1,28}[a-zA-Z0-9]" autocomplete="off" autocapitalize="none" spellcheck="false" required></div></label><small>3–30 letras, números o guiones. Sin espacios ni acentos.</small><div id="jshort-preview" class="jshort-preview"></div><p id="jshort-state" role="status" aria-live="polite"></p><button type="submit" class="primary full">Guardar usuario</button>${business?'<small>Los enlaces anteriores de este negocio seguirán funcionando.</small>':''}</form>`);
 const form=document.getElementById('jshort-form'),input=form.elements.username,status=form.querySelector('#jshort-state'),preview=form.querySelector('#jshort-preview');let timer,seq=0;
 const normalized=()=>input.value.trim().toLowerCase();
 const paint=()=>{preview.textContent=business?publicOrigin()+'/'+normalized():'@'+normalized();};paint();
 input.oninput=()=>{paint();status.textContent='';clearTimeout(timer);const n=++seq;timer=setTimeout(async()=>{if(!input.checkValidity())return;status.textContent='Comprobando disponibilidad…';try{const r=await cloudAPI('handle-check',{business,username:normalized()});if(n!==seq||!form.isConnected)return;status.textContent=r.available?'Disponible':r.reason||'Ese usuario ya está ocupado.';}catch(error){if(n===seq&&form.isConnected)status.textContent=error.message;}},450);};
 form.onsubmit=async event=>{event.preventDefault();const button=form.querySelector('[type=submit]');button.disabled=true;clearTimeout(timer);seq++;try{const r=await cloudAPI('handle-set',{business,username:normalized()});updateUsername(business,r.username);closeModal();enhance();toast('Usuario actualizado');}catch(error){if(form.isConnected)status.textContent=error.message;}finally{if(button.isConnected)button.disabled=false;}};
};
shareBusiness=async function(id){
 const b=find(id);if(!b)return;
 try{
  if(!b.username){const mine=await cloudAPI('handle-mine',{});for(const row of mine.businesses)updateUsername(row.business,row.username);}
  if(!b.username)throw new Error('Todavía no tiene usuario. Ejecuta la actualización SQL y vuelve a abrir JALO.');
  const url=new URL('/'+encodeURIComponent(b.username),publicOrigin()).href;
  const message=`✨ ¡Tu próxima visita te espera en ${b.name}!\n\n📍 ${b.address||''}${b.address?', ':''}${b.city||'Navojoa'}, ${b.state||'Sonora'}\n📅 Elige tus servicios y reserva desde tu teléfono.\n💵 Paga en el local.\n\n${url}\n\nJALO · ¡Busca un negocio!`;
  modal(`<section class="ja5-share jshort-share"><h2>Comparte tu negocio</h2><p>${esc(b.name)}</p><div class="jshort-preview">${esc(url)}</div><a class="primary full" href="https://wa.me/?text=${encodeURIComponent(message)}" target="_blank" rel="noopener noreferrer">Enviar por WhatsApp</a><button class="secondary full" id="jshort-native">Compartir en otra aplicación</button><button class="secondary full" id="jshort-copy">Copiar solo enlace</button><button class="text-link" id="jshort-edit">Editar usuario del negocio</button><p id="jshort-share-state" role="status"></p></section>`);
  document.getElementById('jshort-copy').onclick=async()=>{try{await navigator.clipboard.writeText(url);document.getElementById('jshort-share-state').textContent='Enlace copiado';}catch{document.getElementById('jshort-share-state').textContent='Mantén presionado el enlace para copiarlo.';}};
  document.getElementById('jshort-native').onclick=async()=>{if(!navigator.share)return toast('Utiliza WhatsApp o copia el enlace');try{await navigator.share({title:b.name,text:message});}catch(error){if(error.name!=='AbortError')toast('No se pudo abrir el menú para compartir');}};
  const own=data.role==='creador'||data.role==='negocio'&&data.businesses.some(x=>x.id===b.id);const edit=document.getElementById('jshort-edit');edit.hidden=!own;edit.onclick=()=>window.jaloEditUsername(b.id);
 }catch(error){cloudError(error);}
};
function block(host,business){
 const key=business||'personal';let card=host.querySelector('[data-jshort="'+CSS.escape(key)+'"]');
 if(!card){card=document.createElement('section');card.className='jshort-card';card.dataset.jshort=key;card.innerHTML='<div><small></small><strong></strong></div><button type="button">Editar</button>';const anchor=host.querySelector('.jb3-preview-note')||host.querySelector('.jb2-overview-toolbar');if(anchor)anchor.after(card);else host.appendChild(card);card.querySelector('button').onclick=()=>window.jaloEditUsername(business);}
 const username=currentUsername(business)||'Asignando usuario…',label=business?'Enlace directo de tu negocio':'Tu usuario';
 const text=business&&currentUsername(business)?publicOrigin()+'/'+username:'@'+username;
 const small=card.querySelector('small'),strong=card.querySelector('strong');if(small.textContent!==label)small.textContent=label;if(strong.textContent!==text)strong.textContent=text;
}
function enhance(){if(!cloudReady||isGuest())return;
 if(data.role==='cliente'){const host=document.querySelector('.ja-account-personal')||document.querySelector('.account-grid>.account-card');if(host)block(host,null);}
 if(data.role==='negocio'){const b=find(data.currentBusiness),host=document.querySelector('.jb3-preview-note')?.parentElement||document.querySelector('.jb2-overview');if(b&&host)block(host,b.id);}
}
let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;enhance();});}).observe(document.body,{childList:true,subtree:true});enhance();
})();
