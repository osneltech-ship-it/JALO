import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingArgs,catalogueVisible} from '../server/booking-rules.js';
import {normalizeContacts} from '../server/whatsapp-contacts.js';
import {cleanBusiness,publicBusiness} from '../server/core.js';
import {businessMessage,alertPhone} from '../whatsapp-worker/message.js';
import {readFileSync} from 'node:fs';
const id='00000000-0000-4000-8000-000000000001';
test('domicilio requiere dirección; local descarta datos de domicilio',()=>{
 const base={business:'b',name:'Ana',phone:'6421234567',staff:'A',date:'2026-12-24',time:'11:00',requestKey:id};
 assert.throws(()=>bookingArgs({...base,mode:'domicilio',address:'x'},{id},[0]),/dirección/);
 const home=bookingArgs({...base,mode:'domicilio',address:'Calle 123, Centro'},{id},[0]);
 assert.equal(home.p_address,'Calle 123, Centro');assert.equal(home.p_mode,'domicilio');assert.equal(home.p_phone,'526421234567');assert.equal(home.p_key,id);
 assert.equal(bookingArgs({...base,address:'privada'},{id},[0]).p_address,'');
 assert.throws(()=>bookingArgs({...base,mode:'falso'},{id},[0]),/Modalidad/);
});
test('contactos y elección se conservan al editar; no se duplica número',()=>{
 const old=normalizeContacts({whatsapp2:'+52 642 222 2222',whatsappAlerts:'secondary',whatsapp2Label:'Pagos'},'6421111111');
 assert.equal(old.whatsapp2,'526422222222');assert.equal(old.whatsappAlerts,'secondary');
 assert.deepEqual(normalizeContacts({},old.phone,old),old);
 assert.throws(()=>normalizeContacts({whatsapp2:'6421111111'},'6421111111'),/diferentes/);
 assert.equal(normalizeContacts({whatsapp2:''},old.phone,old).whatsappAlerts,'primary');
 const publicView=publicBusiness({body:old,id:'b'});assert.equal(publicView.whatsapp2,old.whatsapp2);assert.equal(publicView.whatsappAlerts,undefined);
});
test('la visibilidad opcional respeta los tres meses de gracia, incluido fin de mes',()=>{
 const b={opened:'2026-01-31',commission_enabled:false};
 assert.equal(catalogueVisible(b,new Date('2026-04-29T18:00:00Z')),true);
 assert.equal(catalogueVisible(b,new Date('2026-04-30T18:00:00Z')),false);
 assert.equal(catalogueVisible({...b,commission_enabled:true},new Date('2026-12-30T18:00:00Z')),true);
});
test('el mensaje de negocio no filtra dirección y dirige a la cita exacta',()=>{
 const a={id,starts_at:'2026-12-24T17:00:00Z',price_cents:25000,staff:'Ana',body:{name:'Cliente',phone:'526421234567',service:'Corte',mode:'domicilio',homeAddress:'DIRECCIÓN PRIVADA'}};
 const b={body:{name:'JALO demo',phone:'526421111111',whatsapp2:'526422222222',whatsappAlerts:'secondary'}};
 const msg=businessMessage(a,b,{amount_cents:7000});
 assert.match(msg,/Anticipo por verificar/);assert.match(msg,/70\.00/);assert.match(msg,/180\.00/);assert.match(msg,/Solicitud a domicilio/);assert.ok(msg.includes('?cita='+id));assert.ok(!msg.includes('DIRECCIÓN PRIVADA'));
 assert.equal(alertPhone(b),'526422222222');
});
test('migración incluye idempotencia y estados pendientes, sin exposición de cola',()=>{
 const sql=readFileSync(new URL('../database/18_domicilio_reservas.sql',import.meta.url),'utf8');
 assert.match(sql,/unique index.*booking_request/);assert.match(sql,/p_mode='domicilio' then 'revision'/);assert.match(sql,/status='completada'/);assert.match(sql,/revoke all on public.jalo_home_alerts from public,anon,authenticated/);
});
