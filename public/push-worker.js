/* Cargado únicamente desde sw.js. Mantiene las estrategias de caché existentes. */
self.addEventListener('push',event=>{
 let p={};try{p=event.data?.json()||{};}catch{}
 const target=new URL('./',self.registration.scope);target.hash='/notificaciones';
 const requested=p.url;
 if(typeof requested==='string'&&/^\/#\/negocio-panel\/agenda\?cita=[0-9a-f-]{36}$/i.test(requested))target.hash=requested.slice(2);
 event.waitUntil((async()=>{await self.registration.showNotification(String(p.title||'JALO'),{
  body:String(p.body||'Tienes una novedad en JALO'),icon:new URL('./icon-192.png',self.registration.scope).href,
  tag:String(p.tag||'jalo-'+Date.now()),data:{url:target.href},silent:false
 });const windows=await clients.matchAll({type:'window',includeUncontrolled:true});for(const w of windows)w.postMessage({type:'JALO_PUSH_SHOWN',tag:p.tag});})());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const target=new URL('./',self.registration.scope);target.hash='/notificaciones';
 try{const u=new URL(event.notification.data?.url);if(u.origin===target.origin&&/^#\/negocio-panel\/agenda\?cita=[0-9a-f-]{36}$/i.test(u.hash))target.hash=u.hash;}catch{}
 event.waitUntil((async()=>{
  const windows=await clients.matchAll({type:'window',includeUncontrolled:true});
  const candidate=windows.find(w=>new URL(w.url).origin===target.origin&&w.url.startsWith(self.registration.scope));
  if(candidate){try{candidate.postMessage({type:'JALO_OPEN_NOTIFICATIONS',hash:target.hash});await candidate.focus();return;}catch{}}
  await clients.openWindow(target.href);
 })());
});
