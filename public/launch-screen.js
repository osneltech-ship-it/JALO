/* Cargar en head, después de start-city.css. No sustituye el arranque de la app. */
(() => {
'use strict';
const KEY='jalo-last-active-at-v1',GAP=30*60*1000,MINIMUM=2000;
let overlay=null,started=0,lastActive=Date.now(),wasHidden=false,timer=null,resuming=false;
function stored(){try{return Number(localStorage.getItem(KEY)) || 0;}catch{return 0;}}
function record(){lastActive=Date.now();try{localStorage.setItem(KEY,String(lastActive));}catch{}}
const previous=stored();
let initial= !previous || Date.now()-previous>=GAP;
function ready(){const app=document.getElementById('app');return !!app && app.children.length>0 && !app.querySelector('.boot-screen');}
function remove(){overlay?.remove();overlay=null;clearTimeout(timer);record();}
function check(){
 if(!overlay)return;
 if(document.hidden){clearTimeout(timer);return;}
 const left=MINIMUM-(Date.now()-started);
 if(left<=0 && ready() && !resuming){remove();return;}
 timer=setTimeout(check,left>0?Math.min(left,150):150);
}
function show(){
 if(overlay || !document.body)return;
 overlay=document.createElement('section');overlay.className='boot-screen jalo-launch-overlay';overlay.id='jalo-launch-overlay';overlay.setAttribute('aria-label','Iniciando JALO');
 overlay.innerHTML='<img src="./logo-jalo.png" alt="JALO" fetchpriority="high" decoding="async"><p>¡Busca un negocio!</p><div class="jalo-tech-progress" role="progressbar" aria-label="Cargando JALO"></div><span class="jalo-tech-caption">Conectando tu próximo lugar</span>';
 overlay.style.zIndex='10001';
 // Usa la misma imagen de fondo que el arranque actual cuando está disponible.
 const original=document.querySelector('#app .boot-screen');if(original){const style=getComputedStyle(original);overlay.style.setProperty('--jalo-start-background',style.backgroundImage);}
 document.body.appendChild(overlay);started=Date.now();check();
}
async function resume(){
 show();resuming=true;
 try{if(typeof refreshCloud==='function' && typeof cloudReady!=='undefined' && cloudReady){await refreshCloud(false);if(typeof clientResults==='function' && document.getElementById('clientresults'))clientResults();}}catch{}finally{resuming=false;warm();}
}
function warm(){
 if(!ready())return;
 // Solo las imágenes inmediatas de la pantalla actual. No descarga todo el catálogo.
 const images=[...document.querySelectorAll('#app .client-brand img,#app .mini-avatar,#app .client-bottom img,#app .profile-photo img,#app .market-cover img')].slice(0,7);
 images.forEach(img=>{img.loading='eager';img.decoding='async';img.fetchPriority='high';if(img.decode)img.decode().catch(()=>{});});
}
let warmed=false;
const observer=new MutationObserver(()=>{if(initial && document.body){initial=false;show();}if(ready()&&!warmed){warmed=true;warm();}});
observer.observe(document.documentElement,{childList:true,subtree:true});
if(document.body && initial){initial=false;show();}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){wasHidden=true;record();clearTimeout(timer);return;}
 const elapsed=Date.now()-lastActive;
 if(wasHidden && elapsed>=GAP){if(overlay){overlay.remove();overlay=null;}resume();}
 else if(overlay){started=Date.now();check();}
 wasHidden=false;record();
});
window.addEventListener('pagehide',record);
window.addEventListener('pageshow',event=>{if(event.persisted && Date.now()-lastActive>=GAP){resume();}if(!wasHidden)record();});
setInterval(()=>{if(!document.hidden)record();},15000);
record();
})();
