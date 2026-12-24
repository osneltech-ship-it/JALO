// JALO build 02fb17bac0a89687df31
const CACHE='jalo-auto-v19';
const immutable=url=>/\/[a-zA-Z0-9_-]+-[a-f0-9]{12}\.(?:js|css)$/.test(url.pathname);
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('jalo-') && key!==CACHE)await caches.delete(key);const cache=await caches.open(CACHE),keys=(await cache.keys()).filter(req=>immutable(new URL(req.url)));for(const req of keys.slice(0,Math.max(0,keys.length-160)))await cache.delete(req);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname.endsWith('/version.json'))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  if(immutable(url)){const hit=await cache.match(req);if(hit)return hit;}
  try{const response=await fetch(req,{cache:immutable(url)?'default':'no-cache'});if(response.ok)try{await cache.put(req,response.clone());}catch{}return response;}
  catch{const cached=await cache.match(req);if(cached)return cached;if(req.mode==='navigate'){const home=await cache.match(new URL('./index.html',self.location.href).href)||await cache.match(new URL('./',self.location.href).href);if(home)return home;}return Response.error();}
 })());
});
importScripts("./push-worker.js");
