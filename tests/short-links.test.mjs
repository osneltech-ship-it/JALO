import test from 'node:test';import assert from 'node:assert/strict';import {Readable} from 'node:stream';
import handler from '../api/index.js';import {validUsername,normalizeUsername} from '../server/usernames.js';
const id='11111111-1111-4111-8111-111111111111';
function setup({privateHandle=false,blocked=false,lifecycle=null}={}){
 Object.assign(process.env,{SUPABASE_URL:'https://test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public',SUPABASE_SECRET_KEY:'sb_secret_test',APP_URL:'https://jalo.test',COOKIE_SECRET:'test'.repeat(20)});
 global.fetch=async(raw,options={})=>{
  const url=String(raw);
  if(url.endsWith('/auth/v1/user'))return Response.json({id,email:null});
  if(url.includes('/rest/v1/profiles'))return Response.json([{id,role:'cliente',name:'',phone:'',disabled:false}]);
  if(url.includes('/rest/v1/jalo_usernames'))return Response.json([{username:'barber',is_current:true,business_id:privateHandle?null:'barber-id',profile_id:privateHandle?id:null}]);
  if(url.includes('/rest/v1/businesses'))return Response.json([{id:'barber-id',approved:true,manual_blocked:blocked,owner_id:'private-owner',body:{name:'Barber',phone:'526421234567',services:[{name:'Corte',price:150,duration:30}],staff:['Osnel'],contract:'private-contract'}}]);
  if(url.includes('/rest/v1/invoices'))return Response.json([]);
  if(url.includes('/rest/v1/business_contract_lifecycle'))return Response.json(lifecycle?[{state:lifecycle}]:[]);
  if(url.includes('/rest/v1/rpc/jalo_deposit_expire'))return Response.json(null);
  if(url.includes('/rest/v1/appointments'))return Response.json([{business_id:'barber-id',staff:'Osnel',starts_at:'2026-12-01T17:00:00Z',ends_at:'2026-12-01T17:30:00Z',status:'confirmada',body:{time:'10:00',duration:30,name:'Private customer',phone:'Private phone'}}]);
  if(url.includes('/rest/v1/rpc/jalo_book_v18')){const p=JSON.parse(options.body);assert.equal(p.p_customer,id);assert.equal(p.p_name,'Ana');assert.equal(p.p_phone,'526421234567');assert.equal(p.p_terms,'2026-10-09.1');return Response.json({id:'booking-id'});}
  throw new Error('Consulta inesperada: '+url);
 };
}
async function request(action,body=null,authenticated=false,params={}){
 const req=Readable.from(body?[JSON.stringify(body)]:[]);req.method=body?'POST':'GET';req.url='/api/index?'+new URLSearchParams({action,...params});req.headers={origin:'https://jalo.test','content-type':'application/json',...(authenticated?{authorization:'Bearer actual-token'}:{})};
 const res={status:0,body:null,setHeader(){},writeHead(n){this.status=n;},end(raw){this.body=JSON.parse(raw);}};await handler(req,res);return res;
}
test('usuario normaliza mayúsculas y rechaza rutas reservadas',()=>{assert.equal(normalizeUsername(' Barber-Pro '),'barber-pro');for(const s of ['admin','api','aa','-barber','barber-','bar ber','ábc'])assert.equal(validUsername(s),false);assert.equal(validUsername('barber-pro'),true);});
test('enlace corto público resuelve negocio sin datos privados',async()=>{setup();const r=await request('handle-resolve',{username:'Barber'});assert.equal(r.status,200);assert.equal(r.body.business.id,'barber-id');assert.equal(r.body.business.username,'barber');assert.match(r.body.visitor,/^[0-9a-f-]{36}$/);assert.ok(!JSON.stringify(r.body).includes('private-owner'));assert.ok(!JSON.stringify(r.body).includes('private-contract'));});
test('usuario personal no expone un perfil público',async()=>{setup({privateHandle:true});assert.equal((await request('handle-resolve',{username:'ana'})).status,404);});
test('negocio bloqueado no se abre por enlace corto',async()=>{setup({blocked:true});assert.notEqual((await request('handle-resolve',{username:'barber'})).status,200);});
test('invitado consulta horarios sin recibir datos del cliente',async()=>{setup();const r=await request('availability',null,false,{business:'barber-id',date:'2026-12-01'});assert.equal(r.status,200);assert.equal(r.body.busy[0].time,'10:00');assert.ok(!JSON.stringify(r.body).includes('Private'));});
test('checkout autenticado registra aceptación en RPC sin bloqueo previo de preferencias',async()=>{setup();const r=await request('biz-quick-book',{business:'barber-id',name:'Ana',phone:'6421234567',services:[0],staff:'Osnel',date:'2026-12-01',time:'11:00',accept:true,requestKey:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'},true);assert.equal(r.status,200);assert.equal(r.body.id,'booking-id');});
test('checkout no admite invitados sin sesión ni aceptación',async()=>{setup();const base={business:'barber-id',name:'Ana',phone:'6421234567',services:[0],accept:true};assert.equal((await request('biz-quick-book',base)).status,401);assert.notEqual((await request('biz-quick-book',{...base,accept:false},true)).status,200);});
test('edición de usuario requiere autenticación',async()=>{setup();assert.equal((await request('handle-set',{username:'barber'})).status,401);});

test('enlace directo no muestra un negocio con contrato inactivo',async()=>{setup({lifecycle:'cancelled'});assert.notEqual((await request('handle-resolve',{username:'barber'})).status,200);});
test('bootstrap directo para invitado no pide catálogo ni facturación',async()=>{setup();global.fetch=async()=>{throw Error('No debe consultar Supabase');};const r=await request('bootstrap',null,false,{direct:'1'});assert.equal(r.status,200);assert.equal(r.body.me.guest,true);assert.deepEqual(r.body.businesses,[]);});
