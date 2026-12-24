import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import handler from '../api/index.js';
const id='11111111-1111-4111-8111-111111111111';

test('la carga paralela mantiene las cuentas reales, filtros privados y las preferencias', async()=>{
 Object.assign(process.env,{SUPABASE_URL:'https://test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public',SUPABASE_SECRET_KEY:'sb_secret_test',APP_URL:'https://jalo.test',COOKIE_SECRET:'test'.repeat(20)});
 let concurrent=0,peak=0;const calls=[];
 global.fetch=async(raw,options={})=>{
  const url=String(raw);calls.push(url);concurrent++;peak=Math.max(peak,concurrent);
  await new Promise(resolve=>setTimeout(resolve,2));concurrent--;
  if(url.endsWith('/auth/v1/user'))return Response.json({id,email:'client@example.test'});
  if(url.includes('/rest/v1/profiles'))return Response.json([{id,role:'cliente',name:'Ana',disabled:false,phone:'6421111111'}]);
  if(url.includes('/rest/v1/businesses')){assert.ok(url.includes('id=in.(b)'), 'No debe descargar todo el catálogo');return Response.json([{id:'b',approved:true,manual_blocked:false,commission_enabled:true,body:{name:'Estudio'}}]);}
  if(url.includes('/rest/v1/jalo_usernames'))return Response.json([{business_id:'b',username:'estudio'},{profile_id:id,username:'ana'}]);
  if(url.includes('/rest/v1/settings'))return Response.json([{id:1,commission:1,annual_cents:19900}]);
  if(url.includes('/rest/v1/user_preferences'))return Response.json([{user_id:id,terms_status:'accepted',terms_version:'2026-10-09.1'}]);
  if(url.includes('/rest/v1/rpc/jalo_notification_inbox'))return Response.json({items:[]});
  if(url.includes('/rest/v1/rpc/jalo_billing')||url.includes('/rest/v1/rpc/jalo_deposit_expire'))return Response.json(null);
  if(url.includes('/rest/v1/appointments')){assert.ok(url.includes('customer_id=eq.'+id),'No exponer citas ajenas');return Response.json(url.includes('status=eq.completada')?[]:[{id:'a',customer_id:id,business_id:'b',status:'confirmada',body:{business:'b',name:'Ana'}}]);}
  return Response.json([]);
 };
 const req=Readable.from([]);req.method='GET';req.url='/api/index?action=bootstrap&direct=1';req.headers={authorization:'Bearer token'};
 const res={status:0,body:null,setHeader(){},writeHead(n){this.status=n;},end(raw){this.body=JSON.parse(raw);}};
 await handler(req,res);
 assert.equal(res.status,200,JSON.stringify(res.body));
 assert.equal(res.body.me.id,id);assert.equal(res.body.me.role,'cliente');assert.equal(res.body.me.username,'ana');
 assert.equal(res.body.businesses[0].id,'b');assert.equal(res.body.preferences.terms_status,'accepted');
 assert.ok(!calls.some(url=>url.includes('jalo_business_popularity')||url.includes('/rest/v1/offers')));
 assert.ok(peak>2,'Las lecturas independientes no deben esperar una a una');
});
