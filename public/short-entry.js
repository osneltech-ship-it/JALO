/* Se carga antes de app.js: guarda el destino antes de la bienvenida y autenticación. */
(() => {
 const match=location.pathname.match(/^\/([a-zA-Z0-9][a-zA-Z0-9-]{1,28}[a-zA-Z0-9])\/?$/);
 window.JALO_ENTRY_USERNAME=match?match[1].toLowerCase():null;
 window.JALO_ENTRY_BUSINESS=null;
 window.JALO_DIRECT_VISIT=!!window.JALO_ENTRY_USERNAME||/^#\/negocio\//.test(location.hash);
 window.jaloHasDirectEntry=()=>!!window.JALO_ENTRY_USERNAME||/^#\/negocio\//.test(location.hash);
 window.jaloResolveEntry=async()=>{
  if(!window.JALO_ENTRY_USERNAME)return null;
  const response=await fetch('/api/index?action=handle-resolve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:window.JALO_ENTRY_USERNAME}),signal:AbortSignal.timeout(15000)});
  const result=await response.json();if(!response.ok)throw new Error(result.error||'Este enlace no está disponible');
  window.JALO_ENTRY_BUSINESS=result.business;return result.business;
 };
})();
