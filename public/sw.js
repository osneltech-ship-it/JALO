// JALO build 8de2b31e13ad819e4cb3
const CACHE='jalo-auto-v3';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('jalo-') && key!==CACHE)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname.endsWith('/version.json'))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  try{const response=await fetch(req,{cache:'no-cache'});if(response.ok)await cache.put(req,response.clone());return response;}
  catch{const cached=await cache.match(req);if(cached)return cached;if(req.mode==='navigate'){const home=await cache.match(new URL('./index.html',self.location.href).href)||await cache.match(new URL('./',self.location.href).href);if(home)return home;}return Response.error();}
 })());
});
self.addEventListener("push", (event) => {
  let p = { title: "JALO", body: "Tienes una novedad en JALO", url: "/" };
  try {
    p = { ...p, ...event.data.json() };
  } catch {}
  event.waitUntil(
    self.registration.showNotification(p.title, {
      body: p.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      data: { url: p.url },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(
    event.notification.data?.url || "/",
    self.location.origin,
  );
  if (url.origin !== self.location.origin) return;
  event.waitUntil(clients.openWindow(url.href));
});
