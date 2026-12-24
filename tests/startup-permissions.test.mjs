import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/startup-permissions.js',import.meta.url),'utf8');

function runtime({direct=false,guest=false,permission='prompt',push='pending'}={}){
 let card=null,now=10000,timer=null;const saved=new Map(),events={},buttons={},geoPermission={state:permission};
 const host={appendChild:c=>{card=c;}};
 const navigator={permissions:{query:async()=>geoPermission},geolocation:{getCurrentPosition:ok=>ok({coords:{}})}};
 const window={JALO_DIRECT_VISIT:direct,jaloStartupPushState:()=>push,addEventListener:(n,f)=>{events[n]=f;},jaloEnableStartupPush:async()=>{push='active';}};
 const ctx={window,navigator,data:{role:'cliente',me:{id:'u',guest}},cloudReady:true,location:{hash:'#/'},icon:()=>'',esc:String,
  localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},Date:{now:()=>now},setTimeout:f=>{timer=f;return 1;},clearTimeout:()=>{timer=null;},cloudLogin:()=>{events.login=true;},
  requestAnimationFrame:fn=>fn(),MutationObserver:class{observe(){}},
  document:{body:host,getElementById:id=>id==='jalo-setup-card'?card:{},querySelector:()=>null,createElement:()=>({isConnected:true,addEventListener(){},dataset:{},setAttribute(){},remove(){card=null;},querySelector:selector=>{if(selector.startsWith('[data')&&!card?.innerHTML.includes('data-setup-action="'+(selector.includes('push')?'push':'geo')+'"'))return null;return buttons[selector]||=( {} );}}),addEventListener:(n,f)=>{events[n]=f;}}};
 vm.runInNewContext(source,ctx);
 return {get card(){return card;},events,buttons,geoPermission,expire:()=>timer(),advance:ms=>{now+=ms;events.focus();},setPush:v=>{push=v;events['jalo:permissions-changed']();}};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('ubicación y avisos se marcan por separado y el panel desaparece al completar ambos',async()=>{
 const r=runtime();await flush();
 assert.match(r.card.innerHTML,/0 de 2 activados/);
 await r.buttons['[data-setup-action=geo]'].onclick();await flush();
 assert.match(r.card.innerHTML,/1 de 2 activados/);assert.match(r.card.innerHTML,/Activado/);
 await r.buttons['[data-setup-action=push]'].onclick();await flush();assert.equal(r.card,null);
});
test('un permiso denegado no se presenta como activado',async()=>{
 const r=runtime({permission:'denied',push:'blocked'});await flush();
 assert.match(r.card.innerHTML,/0 de 2 activados/);assert.equal((r.card.innerHTML.match(/Bloqueado/g)||[]).length,2);
});
test('la bienvenida no bloquea el perfil abierto desde un enlace',async()=>{
 const r=runtime({direct:true});await flush();assert.equal(r.card,null);
});
test('el invitado puede iniciar sesión desde el panel sin fingir que los avisos están activos',async()=>{
 const r=runtime({guest:true,push:'guest'});await flush();assert.match(r.card.innerHTML,/Iniciar sesión/);
 await r.buttons['[data-setup-action=push]'].onclick();assert.equal(r.events.login,true);
});

test('cerrar o agotar el tiempo aplaza el aviso durante siete días',async()=>{
 for(const action of ['close','auto']){
  const r=runtime();await flush();
  if(action==='close')r.buttons['.jsetup-later'].onclick();else r.expire();
  assert.equal(r.card,null);r.advance(6*86400000);await flush();assert.equal(r.card,null);
  r.advance(86400000);await flush();assert.ok(r.card);
 }
});
