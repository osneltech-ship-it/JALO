import test from 'node:test';
import assert from 'node:assert/strict';
import {plan,mexicanPhone,message,manualWhatsapp,localDay,addDay} from '../server/manual-whatsapp.js';
const now=new Date('2026-10-27T08:00:00-07:00');
const appointment=(start,status='confirmada',end=new Date(Date.parse(start)+3600000).toISOString())=>({starts_at:start,ends_at:end,status,body:{name:'Ana',service:'Servicio privado'}});
test('Navojoa calendar days and 7 am release',()=>{
 const r=plan(appointment('2026-10-29T17:00:00-07:00'),now);assert.equal(r.kind,'two_days');assert.equal(r.due_at,'2026-10-27T07:00:00-07:00');
 assert.equal(plan(appointment('2026-10-27T17:00:00-07:00'),now).kind,'today');assert.equal(plan(appointment('2026-10-28T17:00:00-07:00'),now),null);
 assert.equal(localDay(new Date('2026-10-28T03:00:00Z')),'2026-10-27');assert.equal(addDay('2026-12-31',1),'2027-01-01');
});
test('Cancelled, invalid, past and pre-7am appointments excluded',()=>{
 assert.equal(plan(appointment('2026-10-27T17:00:00-07:00','cancelada'),now),null);
 assert.equal(plan({starts_at:'bad',ends_at:'bad'},now),null);
 assert.equal(plan(appointment('2026-10-27T06:30:00-07:00'),new Date('2026-10-27T06:00:00-07:00')),null);
 assert.equal(plan(appointment('2026-10-27T07:00:00-07:00'),now),null);
});
test('Review needs completed visit, is locked until end+1h and at least 10 am',()=>{
 const a=appointment('2026-10-27T08:00:00-07:00','completada');
 assert.equal(plan(a,new Date('2026-10-27T08:30:00-07:00')),null);
 assert.equal(plan(a,new Date('2026-10-27T09:30:00-07:00')).due_at,'2026-10-27T17:00:00.000Z');
 assert.equal(plan({...a,status:'confirmada'},new Date('2026-10-27T10:00:00-07:00')),null);
 const late=appointment('2026-10-27T21:00:00-07:00','completada','2026-10-27T23:45:00-07:00');
 assert.equal(plan(late,new Date('2026-10-27T23:50:00-07:00')),null);
 assert.equal(plan(late,new Date('2026-10-28T08:00:00-07:00')).due_at,'2026-10-28T17:00:00.000Z');
});
test('Phone normalization shares canonical format with SQL',()=>{
 for(const n of ['6421507130','+52 6421507130','5216421507130'])assert.equal(mexicanPhone(n),'526421507130');
 assert.equal(mexicanPhone('123'),null);assert.equal(mexicanPhone('16421507130'),null);
});
test('Messages identify business and omit sensitive service details',()=>{
 const text=message(appointment('2026-10-27T17:00:00-07:00'),{body:{name:'Barber',address:'Centro'}},'today','https://example.com');
 for(const value of ['Ana','Barber','hoy','BAJA','https://example.com'])assert.ok(text.includes(value));
 assert.ok(!text.includes('Servicio privado'));
});
test('Permission denied before database access',async()=>{
 await assert.rejects(manualWhatsapp('manual-wa-list',{},null),{status:403});await assert.rejects(manualWhatsapp('manual-wa-list',{}, {role:'negocio'}),{status:403});assert.equal(await manualWhatsapp('other',{},null),null);
});
test('API validates token, snapshots message and permits confirmation after appointment change',async()=>{
 const day=localDay(new Date()),start=addDay(day,2)+'T18:00:00-07:00';
 const appt={...appointment(start),id:'00000000-0000-4000-8000-000000000002',business_id:'barber',body:{name:'Ana',phone:'6421507130',whatsappConsent:true}};
 const row={id:'00000000-0000-4000-8000-000000000004',appointment_id:appt.id,starts_at:start,kind:'two_days',batch_date:day,due_at:day+'T07:00:00-07:00',status:'pending'};
 const original=globalThis.fetch;process.env.SUPABASE_URL='https://example.test';let rpcAction,denied=false;
 globalThis.fetch=async(url,options={})=>{let result=[];const p=new URL(url).pathname;
 if(p.endsWith('/admin_control'))result=[{owner_id:'owner'}];
 else if(p.endsWith('/appointments'))result=[appt];
 else if(p.endsWith('/businesses'))result=[{id:'barber',body:{name:'Barber'}}];
 else if(p.endsWith('/manual_whatsapp_optouts'))result=denied?[{phone:'526421507130'}]:[];
 else if(p.endsWith('/manual_whatsapp'))result=[row];
 else if(p.endsWith('/jalo_manual_whatsapp_v2')){const args=JSON.parse(options.body);rpcAction=args.p_action;result={...row,phone_snapshot:'526421507130',message_snapshot:args.p_text||'snapshot'};}
 return new Response(JSON.stringify(result),{status:200});};
 try{const a={id:'owner',role:'creador'},token='00000000-0000-4000-8000-000000000005';
 const list=await manualWhatsapp('manual-wa-list',{},a);assert.equal(list.rows[0].name,'Ana');
 await assert.rejects(manualWhatsapp('manual-wa-open',{id:row.id},a),/sesión/);
 const result=await manualWhatsapp('manual-wa-open',{id:row.id,token},a);assert.equal(rpcAction,'open');assert.ok(result.url.startsWith('https://wa.me/526421507130?text='));
 denied=true;await assert.rejects(manualWhatsapp('manual-wa-open',{id:row.id,token},a),/permiso/);
 appt.status='cancelada';await manualWhatsapp('manual-wa-sent',{id:row.id,token},a);assert.equal(rpcAction,'sent');
 await assert.rejects(manualWhatsapp('manual-wa-history',{date:'2026-02-31'},a),/fecha/);
 }finally{globalThis.fetch=original;}
});
