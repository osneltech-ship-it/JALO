(() => {
'use strict';
let busy=false,updatePending=false;const dirty=new Set();
for(const type of ['input','change'])document.addEventListener(type,event=>{const form=event.target.closest('form');if(form&&!form.matches('#clientsearchform'))dirty.add(form);},true);
function safe(){for(const f of dirty)if(!f.isConnected||f.closest("dialog")&&!f.closest("dialog").open)dirty.delete(f);return !dirty.size&&!document.querySelector('dialog[open]')&&!document.activeElement?.matches('input,textarea,select,[contenteditable=true]')&&!/^#\/(reservar|confirmacion)/.test(location.hash)&&!document.querySelector('.jd-service input:checked');}
// Cambia solo lo que varió: mantiene imágenes, desplazamiento y elementos existentes.
window.jaloMorph=function(host,html){if(!host)return;const template=document.createElement('template');template.innerHTML=html;
 const key=n=>n.nodeType!==1?'':n.id||n.getAttribute('data-comment-id')||n.getAttribute('data-item-id')||(n.classList.contains('jb2-appointment')?n.querySelector('[data-contact]')?.getAttribute('data-contact'):'')||'';
 function patch(old,node){if(old.nodeType!==node.nodeType||(old.nodeType===1&&old.tagName!==node.tagName)){const replacement=node.cloneNode(true);old.replaceWith(replacement);return replacement;}if(old.nodeType!==1){if(old.nodeValue!==node.nodeValue)old.nodeValue=node.nodeValue;return;}
  if(old.id==='jb3-reviews'&&old.children.length&&node.textContent.includes('Consultando experiencias'))return;
  for(const a of [...old.attributes])if(a.name!=='open'&&!node.hasAttribute(a.name))old.removeAttribute(a.name);
  for(const a of [...node.attributes]){if(a.name==='open')continue;if(old.getAttribute(a.name)!==a.value){if(a.name==='src'&&old.tagName==='IMG'&&old.complete){try{if(new URL(old.src).pathname===new URL(a.value,document.baseURI).pathname)continue;}catch{}}old.setAttribute(a.name,a.value);}}
  if(old.matches('input,textarea,select')&&document.activeElement===old)return;
  children(old,node);
 }
 function children(parent,next){let cursor=parent.firstChild;for(const node of [...next.childNodes]){const k=key(node);let existing=k?[...parent.childNodes].find(x=>key(x)===k):cursor;if(existing&&k&&existing!==cursor)parent.insertBefore(existing,cursor);if(!existing){existing=node.cloneNode(true);parent.insertBefore(existing,cursor);}else existing=patch(existing,node)||existing;cursor=existing.nextSibling;}while(cursor){const next=cursor.nextSibling;cursor.remove();cursor=next;}}
 children(host,template.content);
};
function fingerprint(){return JSON.stringify({role:data.role,profile:data.profile,businesses:data.businesses,bookings:data.bookings,invoices:data.invoices,reports:data.reports,receipts:data.receipts,balances:data.loyaltyBalances,favorites:data.favorites},(key,value)=>['avatar','signedURL','avatarURL'].includes(key)?undefined:value);}
async function sync(){if(busy||(data.me?.guest&&window.jaloHasDirectEntry?.())||(data.role==='negocio'&&!safe())||document.hidden||!navigator.onLine||typeof cloudReady==='undefined'||!cloudReady)return;busy=true;const hash=location.hash,before=fingerprint();try{await refreshCloud(false);if(hash===location.hash&&before!==fingerprint()){document.dispatchEvent(new CustomEvent('jalo:data-updated'));if(data.role==='negocio')await window.jaloRefreshBusinessVisible?.();else if(data.role==='creador'&&/^#\/admin(?:\/(?:resumen|cobranza|avisos))?$/.test(hash)&&safe())route();else if(data.role==='cliente'){if(hash.startsWith('#/comprobantes'))receiptResults();else if(hash.startsWith('#/denuncias'))window.jaloPaintReports?.();else if(['#/','#',''].includes(hash)&&document.getElementById('clientresults'))clientResults();else if(/^#\/citas(?:-anteriores)?$/.test(hash)&&safe())route();document.querySelectorAll('.mini-avatar,.client-bottom img,.profile-photo img').forEach(img=>{if(data.profile?.avatar && img.src!==data.profile.avatar)img.src=data.profile.avatar;});}}}catch{}finally{busy=false;}}
async function release(){if(document.hidden||!navigator.onLine)return;try{const r=await fetch('./version.json',{cache:'no-store'});if(!r.ok)return;const v=await r.json();updatePending=!!v.build&&!!window.JALO_BUILD_VERSION&&v.build!==window.JALO_BUILD_VERSION;await (await navigator.serviceWorker?.getRegistration())?.update();if(updatePending)document.dispatchEvent(new CustomEvent('jalo:release-available'));}catch{}}
setInterval(sync,25000);setInterval(release,60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){sync();release();}});window.addEventListener('online',()=>{sync();release();});release();
})();
