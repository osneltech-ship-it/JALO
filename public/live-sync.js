(() => {
'use strict';
let busy=false,pending=false,updatePending=false;
const dirty=new Set();
document.addEventListener('input',e=>{const form=e.target.closest('form');if(form && !form.matches('#clientsearchform'))dirty.add(form);},true);
document.addEventListener('change',e=>{const form=e.target.closest('form');if(form && !form.matches('#clientsearchform'))dirty.add(form);},true);
function safe(){for(const form of dirty)if(!form.isConnected)dirty.delete(form);return !dirty.size && !document.querySelector('dialog[open]') && !document.querySelector('#jd-book-form') && !/^#\/(reservar|confirmacion)/.test(location.hash) && !document.activeElement?.matches('input,textarea,select,[contenteditable=true]');}
function fingerprint(){return JSON.stringify({role:data.role,me:data.me,profile:data.profile,businesses:data.businesses,bookings:data.bookings,invoices:data.invoices,users:data.users,reports:data.reports,receipts:data.receipts,loyalty:data.loyaltyBalances,favorites:data.favorites,settings:data.settings,offers:data.offers},(key,value)=>['avatar','avatarURL','signedURL'].includes(key)?undefined:value);}
function redraw(){if(!safe()){pending=true;return;}const x=window.scrollX,y=window.scrollY,containers=[...document.querySelectorAll('.client-content,main')].map(el=>({selector:el.className,top:el.scrollTop}));route();window.scrollTo(x,y);for(const c of containers){const el=[...document.querySelectorAll('.client-content,main')].find(el=>el.className===c.selector);if(el)el.scrollTop=c.top;}pending=false;}
async function sync(){
 if(busy||document.hidden||!navigator.onLine||typeof cloudReady==='undefined'||!cloudReady)return;
 busy=true;const hash=location.hash,identity=data.me?.id,before=fingerprint();
 try{await refreshCloud(false);if(hash===location.hash && identity===data.me?.id && before!==fingerprint()){if(hash.startsWith('#/comprobantes'))receiptResults();else if(hash.startsWith('#/denuncias'))window.jaloPaintReports?.();else redraw();}if(pending&&safe())redraw();}catch{}finally{busy=false;}
}
async function checkRelease(){
 if(document.hidden||!navigator.onLine)return;
 try{const r=await fetch(new URL('./version.json',document.baseURI),{cache:'no-store'});if(!r.ok)return;const v=await r.json();if(!v.build||!window.JALO_BUILD_VERSION)return;updatePending=v.build!==window.JALO_BUILD_VERSION;const registration=await navigator.serviceWorker?.getRegistration();await registration?.update();if(updatePending&&safe())location.reload();}catch{}
}
setInterval(sync,10000);setInterval(checkRelease,60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){sync();checkRelease();}});window.addEventListener('online',()=>{sync();checkRelease();});
setInterval(()=>{if(!document.hidden&&safe()){if(updatePending)location.reload();else if(pending)redraw();}},3000);
checkRelease();
})();
