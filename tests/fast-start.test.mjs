import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=file=>readFileSync(new URL('../public/'+file,import.meta.url),'utf8');
const business={id:'b',name:'Alkibell',services:[{name:'Corte',price:100}],staff:['Ana']};

test('el enlace corto y el hash previo inician una sola consulta pública desde el head',async()=>{
 for(const [pathname,hash,action] of [['/alkibell','','handle-resolve'],['/','#/negocio/b','biz-public-detail']]){
  const calls=[];const window={};
  const ctx={window,location:{pathname,hash},AbortController,setTimeout,clearTimeout,fetch:async(url,options)=>{calls.push([url,JSON.parse(options.body)]);return {ok:true,json:async()=>({business,visitor:'visitor'})};}};
  vm.runInNewContext(src('short-entry.js'),ctx);
  assert.equal(calls.length,1);
  const [one,two]=await Promise.all([window.jaloResolveEntry(),window.jaloResolveEntry()]);
  assert.equal(one,two);assert.equal(one.id,'b');assert.equal(calls.length,1);
  assert.match(calls[0][0],new RegExp(action));assert.equal(window.JALO_ENTRY_VISITOR,'visitor');
 }
});

function boot({direct=true,signed=false,fail=false,readyState='complete'}={}){
 const calls=[],el={innerHTML:''};let ready;
 const window={jaloHasDirectEntry:()=>direct,JALO_ENTRY_VISITOR:'visitor',JALO_ENTRY_BUSINESS:business,
  jaloResolveEntry:async()=>{calls.push('detail');if(fail)throw Error('Enlace no disponible');return business;}};
 const result={me:{id:'client',role:'cliente',guest:!signed,name:'Ana',phone:''},businesses:[{id:'other'}],publicBusinesses:[],bookings:[],invoices:[],favorites:[],notices:[]};
 const ctx={window,browserId:'initial',data:{businesses:[],profile:{}},location:{hash:'',pathname:'/alkibell'},history:{replaceState(){}},
  document:{readyState,addEventListener:(e,fn)=>{ready=fn;}},sessionStorage:{getItem:()=>null,setItem(){}},localStorage:{getItem:k=>signed&&k==='jalo-auth'?JSON.stringify({access_token:'token',expires_at:Date.now()+3600000}):null},
  fetch:async(url)=>{calls.push(String(url));return {ok:true,json:async()=>String(url).includes('action=config')?{mode:'connected'}:result};},
  URLSearchParams,$:()=>el,esc:String,installCloudOverrides:()=>{},route:()=>calls.push('route'),onboarding:()=>calls.push('welcome'),startCloudHeartbeat:()=>{},Date,JSON};
 vm.runInNewContext(src('cloud.js').split('function installCloudOverrides()')[0],ctx);
 return {ctx,calls,el,ready:()=>ready?.(),start:()=>vm.runInContext('initCloud()',ctx)};
}
test('invitado por enlace entra con solo su perfil y nunca descarga bootstrap ni catálogo',async()=>{
 const r=boot({readyState:'loading'});const p=r.start();
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(!r.calls.includes('route'));r.ready();await p;
 assert.equal(r.calls.filter(c=>c==='route').length,1);
 assert.ok(!r.calls.some(c=>c.includes('bootstrap')));
 assert.ok(!r.calls.includes('welcome'));
 assert.deepEqual(Array.from(r.ctx.data.businesses,b=>b.id),['b']);
 assert.equal(r.ctx.data.me.id,'visitor');
});
test('la cuenta autenticada conserva su sesión y se une a la ficha validada',async()=>{
 const r=boot({signed:true});await r.start();
 assert.equal(r.ctx.data.me.id,'client');
 assert.ok(r.calls.some(c=>c.includes('bootstrap')));
 assert.ok(r.ctx.data.businesses.some(b=>b.id==='b'));
 assert.equal(r.calls.at(-1),'route');
});
test('si falla un enlace no muestra catálogo por error',async()=>{
 const r=boot({fail:true});await r.start();
 assert.ok(!r.calls.includes('route'));assert.match(r.el.innerHTML,/No pudimos abrir este negocio/);
});
test('la portada no tiene una espera artificial ni capa al volver a la app',()=>{
 assert.doesNotMatch(src('launch-screen.js'),/MINIMUM|jalo-launch-overlay|setTimeout\(check/);
 assert.doesNotMatch(src('client.js'),/previewRole|previewToolbar|Revisar las tres vistas/);
});
test('agenda, imagen y soporte no esperan informes remotos para cambiar de pantalla',async()=>{
 const source=src('business-workflow.js');
 const segment=source.slice(source.indexOf('async function businessWorkspace('),source.indexOf('function wfMetric('));
 const calls=[];const ctx={workspaceGeneration:0,wfBusinessId:()=>'b',workflowState:{month:'2026-12'},data:{role:'negocio'},location:{hash:'#/negocio-panel/agenda'},
  find:()=>business,wf:async action=>{calls.push(action);throw Error('No debe consultar estadísticas');},businessDashboard:tab=>calls.push(tab),
  $:()=>({insertAdjacentHTML(){}}),shell:()=>calls.push('shell'),esc:String};
 vm.runInNewContext(segment,ctx);
 await ctx.businessWorkspace('agenda');await ctx.businessWorkspace('imagen');await ctx.businessWorkspace('chat');
 assert.deepEqual(calls,['agenda','imagen','shell']);
});
