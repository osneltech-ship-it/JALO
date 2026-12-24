/* El arranque real permanece visible hasta la primera pantalla. Sin esperas
   artificiales ni pantallas superpuestas al volver a una pestaña. */
(() => {
 'use strict';
 let queued=false;
 function warm(){
  queued=false;
  const app=document.getElementById('app');if(!app)return;
  const imgs=app.querySelectorAll('.jd-photo-track img,.market-cover img');
  imgs.forEach((img,i)=>{if(img.dataset.jaloWarm)return;img.dataset.jaloWarm='1';img.decoding='async';img.loading=i===0?'eager':'lazy';if(i===0)img.fetchPriority='high';});
 }
 const observer=new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(warm);});
 observer.observe(document.documentElement,{childList:true,subtree:true});
 if(document.body)warm();
})();
