/* Identifica y solicita la ficha desde el head, antes de la sesión y del catálogo. */
(() => {
 'use strict';
 const match=location.pathname.match(/^\/([a-zA-Z0-9][a-zA-Z0-9-]{1,28}[a-zA-Z0-9])\/?$/);
 const hashMatch=location.hash.match(/^#\/negocio\/([^/?]+)/);
 let hashId=null;try{if(hashMatch)hashId=decodeURIComponent(hashMatch[1]);}catch{}
 window.JALO_ENTRY_USERNAME=match?match[1].toLowerCase():null;
 window.JALO_ENTRY_BUSINESS=null;
 window.JALO_ENTRY_VISITOR=null;
 window.JALO_DIRECT_VISIT=!!window.JALO_ENTRY_USERNAME||!!hashMatch;
 window.jaloHasDirectEntry=()=>window.JALO_DIRECT_VISIT;
 if(hashId)window.JALO_DIRECT_BUSINESS_ID=hashId;
 let pending=null;
 function resolve(){
  if(!window.JALO_DIRECT_VISIT)return Promise.resolve(null);
  if(pending)return pending;
  const username=window.JALO_ENTRY_USERNAME;
  const action=username?'handle-resolve':'biz-public-detail';
  const body=username?{username}:{business:hashId};
  pending=(async()=>{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
   try{
    const response=await fetch('/api/index?action='+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal});
    const result=await response.json();
    if(!response.ok||!result.business?.id)throw new Error(result.error||'Este enlace no está disponible');
    window.JALO_ENTRY_BUSINESS=result.business;
    window.JALO_ENTRY_VISITOR=result.visitor||null;
    window.JALO_DIRECT_BUSINESS_ID=result.business.id;
    return result.business;
   }finally{clearTimeout(timer);}
  })();
  // Una respuesta rápida puede llegar antes de que cloud.js se cargue.
  pending.catch(()=>{});
  return pending;
 }
 window.jaloResolveEntry=resolve;
 if(window.JALO_DIRECT_VISIT)resolve();
})();
