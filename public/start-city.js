(() => {
'use strict';
const key='jalo-selected-city';
let selected={city:'Navojoa',state:'Sonora'};
try{const stored=JSON.parse(localStorage.getItem(key));if(stored?.city==='Navojoa' && stored?.state==='Sonora')selected=stored;}catch{}
window.jaloSelectedLocation=selected;
const pin='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>';
function chooseCity(){
 modal('<h2>¿Dónde quieres buscar?</h2><p class="jalo-city-note">Elige la ciudad para explorar sus negocios.</p><button type="button" id="jalo-city-navojoa" class="jalo-city-choice"><span><strong>Navojoa</strong><small>Sonora, México</small></span><b aria-hidden="true">✓</b></button><p class="jalo-city-note">Por ahora JALO está disponible en Navojoa. Aquí aparecerán las próximas ciudades cuando se habiliten.</p>');
 document.getElementById('jalo-city-navojoa').onclick=()=>{selected={city:'Navojoa',state:'Sonora'};window.jaloSelectedLocation=selected;try{localStorage.setItem(key,JSON.stringify(selected));}catch{}closeModal();if(typeof resetClientFilters==='function')resetClientFilters();else{location.hash='#/';route();}};
}
const previousResults=clientResults;
clientResults=function(){const all=data.businesses;data.businesses=all.filter(b=>(b.city || 'Navojoa')===selected.city && (b.state || 'Sonora')===selected.state);try{return previousResults();}finally{data.businesses=all;}};
const originalAPI=cloudAPI;
cloudAPI=async function(action,body,...args){
 if(action==='business-save' && body){const city=document.getElementById('jalo-business-city'),state=document.getElementById('jalo-business-state');if(city && state)body={...body,city:city.value.trim(),state:state.value.trim()};}
 return originalAPI(action,body,...args);
};
function enhance(){
 const top=document.querySelector('.client-top');if(data.role==='cliente' && top && !top.querySelector('.jalo-city-selector')){
 const button=document.createElement('button');button.type='button';button.className='jalo-city-selector';button.setAttribute('aria-label','Seleccionar ciudad. Navojoa, Sonora');button.innerHTML=`${pin}<span><small>Buscar en</small><strong>Navojoa, Sonora</strong></span><b aria-hidden="true">⌄</b>`;button.onclick=chooseCity;
 const existing=top.querySelector('.client-city');if(existing)existing.replaceWith(button);else{const logo=top.querySelector('.client-brand');if(logo)logo.after(button);else top.prepend(button);}
 }
 const form=document.querySelector('#cloudbusiness');if(form && !form.querySelector('#jalo-business-city')){
 const address=form.querySelector('#caddress');if(address){const b=(data.businesses || []).find(x=>x.name===form.querySelector('#cname')?.value && x.address===address.value);const location=document.createElement('div');location.className='jalo-business-location';location.innerHTML=`<label>Ciudad<input id="jalo-business-city" required maxlength="80" autocomplete="address-level2" value="${esc(b?.city || 'Navojoa')}"></label><label>Estado<input id="jalo-business-state" required maxlength="80" autocomplete="address-level1" value="${esc(b?.state || 'Sonora')}"></label>`;address.before(location);}
 }
 const first=document.querySelectorAll('.market-cover img');first.forEach((img,i)=>{if(img.dataset.jaloSpeed)return;img.dataset.jaloSpeed='1';img.decoding='async';img.loading=i<4?'eager':'lazy';if(i<2)img.fetchPriority='high';});
 document.querySelectorAll('.jd-photo-track img').forEach((img,i)=>{if(img.dataset.jaloSpeed)return;img.dataset.jaloSpeed='1';img.decoding='async';img.loading=i===0?'eager':'lazy';if(i===0)img.fetchPriority='high';});
 document.querySelectorAll('.profile-photo img,.mini-avatar,.client-bottom img').forEach(img=>{img.loading='eager';img.decoding='async';img.fetchPriority='high';});
 document.querySelectorAll('.ja-card-media video').forEach(video=>{if(video.poster){video.preload='none';}else video.preload='metadata';});
}
// Optimiza las nuevas imágenes que pasan por el cargador existente, antes de subirlas.
if(typeof readImage==='function')readImage=async function(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Usa JPG, PNG o WebP.');
 if(file.size>15728640)throw new Error('Imagen de hasta 15 MB.');
 const src=URL.createObjectURL(file),image=new Image();
 try{await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('No se pudo abrir la imagen.'));image.src=src;});const scale=Math.min(1,1280/Math.max(image.naturalWidth,image.naturalHeight));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);let quality=.85,result;do{result=canvas.toDataURL('image/webp',quality);quality-=.1;}while(result.length>1350000&&quality>.35);if(result.length>1390000)throw new Error('La imagen sigue siendo demasiado pesada. Elige una más pequeña.');return result;}finally{URL.revokeObjectURL(src);}
};
let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;enhance();});}).observe(document.body,{childList:true,subtree:true});enhance();
})();
