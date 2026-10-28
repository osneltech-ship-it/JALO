import test from 'node:test';import assert from 'node:assert/strict';
import {transferPayments} from '../server/transfer-payments.js';
import {processDeviceOutbox} from '../server/device-outbox.js';
const owner='00000000-0000-4000-8000-000000000001',biz='00000000-0000-4000-8000-000000000002',other='00000000-0000-4000-8000-000000000003';
test('Payment APIs deny guests and unrelated accounts; only owner creator reviews',async()=>{
 await assert.rejects(transferPayments('transfer-context',{},null),{status:401});
 const original=globalThis.fetch;process.env.SUPABASE_URL='https://example.test';
 globalThis.fetch=async url=>{const p=new URL(url).pathname;const rows=p.endsWith('/admin_control')?[{owner_id:owner}]:p.endsWith('/invoices')?[{id:'i1',business_id:'b'}]:p.endsWith('/businesses')?[{id:'b',owner_id:biz}]:[];return new Response(JSON.stringify(rows));};
 try{await assert.rejects(transferPayments('transfer-context',{invoice:'i1'},{id:other,role:'cliente'}),{status:403});await assert.rejects(transferPayments('transfer-review',{id:owner,approve:true,note:'OK'},{id:biz,role:'negocio'}),{status:403});await assert.rejects(transferPayments('transfer-destination-save',{clabe:'123'},{id:owner,role:'creador'}),/CLABE/);}finally{globalThis.fetch=original;}
});
test('Device worker records accepted endpoints once, retries only known rate limits, expires invalid endpoints',async()=>{
 const original=globalThis.fetch;process.env.SUPABASE_URL='https://example.test';process.env.VAPID_PUBLIC_KEY='test';process.env.VAPID_PRIVATE_KEY='test';process.env.VAPID_SUBJECT='mailto:test@example.com';
 const job={id:owner,notification_id:biz,target_key:biz,title:'JALO',body:'Nueva cita',attempts:1};
 const subs=['a','b','c'].map((id,i)=>({id,customer_key:biz,subscription:{endpoint:'https://fcm.googleapis.com/fcm/send/'+id,keys:{p256dh:'B'.repeat(87),auth:'A'.repeat(22)}}}));
 const deliveries=new Map();let sends=[];let removed=[];
 globalThis.fetch=async(url,options={})=>{const u=new URL(url),p=u.pathname;const body=options.body?JSON.parse(options.body):null;let result=[];
  if(p.endsWith('/jalo_device_claim'))result=[job];
  else if(p.endsWith('/profiles'))result=[{id:biz,role:'negocio'}];
  else if(p.endsWith('/push_subscriptions')){if(options.method==='DELETE'){removed.push(u.searchParams.get('id'));}else result=u.searchParams.has('id')?subs.filter(s=>'eq.'+s.id===u.searchParams.get('id')):subs;}
  else if(p.endsWith('/device_deliveries')){if(options.method==='POST'){deliveries.set(body.subscription_id,body);result=[body];}else result=[...deliveries.values()];}
  return new Response(JSON.stringify(result));
 };
 const transport={setVapidDetails(){},async sendNotification(s){const id=s.endpoint.slice(-1);sends.push(id);if(id==='b'&&job.attempts===1)throw Object.assign(new Error('rate limit'),{statusCode:429});if(id==='c')throw Object.assign(new Error('gone'),{statusCode:410});}};
 try{await processDeviceOutbox({transport});assert.deepEqual(sends,['a','b','c']);assert.equal(deliveries.get('a').status,'accepted');assert.equal(deliveries.get('b').status,'retry');assert.equal(deliveries.get('c').status,'expired');assert.deepEqual(removed,['eq.c']);job.attempts=2;sends=[];await processDeviceOutbox({transport});assert.deepEqual(sends,['b']);}finally{globalThis.fetch=original;}
});
test('No VAPID keys leaves pending phone messages untouched',async()=>{
 const previous=process.env.VAPID_PRIVATE_KEY;delete process.env.VAPID_PRIVATE_KEY;try{assert.deepEqual(await processDeviceOutbox(),{configured:false,processed:0});}finally{if(previous)process.env.VAPID_PRIVATE_KEY=previous;}
});
