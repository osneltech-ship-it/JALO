/* Cargado únicamente desde sw.js. Mantiene las estrategias de caché existentes. */
self.addEventListener('push',event=>{
 let p={};try{p=event.data?.json()||{};}catch{}
 const target=new URL('./',self.registration.scope);target.hash='/notificaciones';
 event.waitUntil((async()=>{await self.registration.showNotification(String(p.title||'JALO'),{
  body:String(p.body||'Tienes una novedad en JALO'),icon:new URL('./icon-192.png',self.registration.scope).href,
  tag:String(p.tag||'jalo-'+Date.now()),data:{url:target.href},silent:false
 });const windows=await clients.matchAll({type:'window',includeUncontrolled:true});for(const w of windows)w.postMessage({type:'JALO_PUSH_SHOWN',tag:p.tag});})());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const target=new URL('./',self.registration.scope);target.hash='/notificaciones';
 event.waitUntil((async()=>{
  const windows=await clients.matchAll({type:'window',includeUncontrolled:true});
  const candidate=windows.find(w=>new URL(w.url).origin===target.origin&&w.url.startsWith(self.registration.scope));
  if(candidate){try{candidate.postMessage({type:'JALO_OPEN_NOTIFICATIONS'});await candidate.focus();return;}catch{}}
  await clients.openWindow(target.href);
 })());
});
