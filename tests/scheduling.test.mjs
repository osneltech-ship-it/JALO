import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {availabilityWindows,normalizeSchedule,emptySchedule} from '../server/scheduling.js';
import {publicBusiness,privateBusiness} from '../server/core.js';

const source=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const window={};
vm.runInNewContext(source('public/availability.js'),{window});
const date='2027-01-04',next='2027-01-11';
const body={staff:['Ana','Luz'],hours:{days:[1],open:'08:00',close:'20:00'}};
const day=(...shifts)=>Object.fromEntries(Array.from({length:7},(_,i)=>[i,i===1?shifts:[]]));
const interval=(start,end)=>({start,end});
const custom={name:'Ana',days:day(interval('09:00','12:00'),interval('15:00','18:00'))};
const schedule=normalizeSchedule({staff:[custom],blocks:[{date,full:false,start:'13:00',end:'15:00'},{date:next,full:true}]},body.staff);
const slots=(name,length,busy=[],d=date)=>Array.from(window.jaloAvailableTimes({windows:availabilityWindows(body,schedule,d),busy},name,d,length,'',0));

test('todos los profesionales heredan el horario general si no hay reglas propias',()=>{
 assert.deepEqual(availabilityWindows(body,emptySchedule(),date),body.staff.map(staff=>({staff,windows:[interval('08:00','20:00')]})));
 assert.deepEqual(availabilityWindows(body,null,'2027-01-05').map(p=>p.windows),[[],[]]);
});
test('un día no laborable bloquea a todos, no se repite en las demás semanas',()=>{
 assert.deepEqual(slots('Ana',30,[],next),[]);assert.deepEqual(slots('Luz',30,[],next),[]);
 assert.ok(slots('Luz',30,[],'2027-01-18').includes('13:30'));
});
test('bloqueos parciales y turnos se cruzan considerando el servicio completo',()=>{
 const luz=slots('Luz',60),ana=slots('Ana',60);
 assert.ok(luz.includes('12:00'));assert.ok(!luz.includes('12:15'));assert.ok(!luz.includes('14:45'));assert.ok(luz.includes('15:00'));
 assert.ok(!ana.includes('08:00'));assert.ok(ana.includes('09:00'));assert.ok(ana.includes('11:00'));assert.ok(!ana.includes('11:15'));assert.ok(!ana.includes('17:15'));
});
test('una cita pendiente ocupa solo a su profesional, sin afectar al resto',()=>{
 const busy=[{staff:'Ana',time:'09:30',duration:60,status:'revision'}];
 assert.ok(!slots('Ana',30,busy).includes('09:15'));assert.ok(slots('Ana',30,busy).includes('09:00'));
 assert.ok(slots('Ana',30,busy).includes('10:30'));assert.ok(slots('Luz',30,busy).includes('09:30'));
});
test('la pausa y el cierre semanal prevalecen sobre turnos amplios',()=>{
 const weekly={1:{closed:false,open:'10:00',close:'18:00',breakStart:'11:00',breakEnd:'12:00'},2:{closed:true}};
 const b={...body,hours:{weekly}};
 assert.deepEqual(availabilityWindows(b,schedule,date)[0].windows,[interval('10:00','11:00'),interval('15:00','18:00')]);
 assert.deepEqual(availabilityWindows(b,schedule,'2027-01-05')[1].windows,[]);
});
test('varios bloqueos parciales y horarios distintos del cuarto de hora',()=>{
 const s={blocks:[{date,...interval('08:00','09:05')},{date,...interval('11:00','12:00')},{date,...interval('16:00','18:00')}],staff:[]};
 const windows=availabilityWindows(body,s,date);
 assert.deepEqual(windows[0].windows,[interval('09:05','11:00'),interval('12:00','16:00'),interval('18:00','20:00')]);
 assert.equal(window.jaloAvailableTimes({windows},'Ana',date,30,'',0)[0],'09:05');
});
test('no se acepta un horario inventado, incompleto, invertido o superpuesto',()=>{
 for(const block of [{date:'2027-02-30',full:true},{date,...interval('16:00','15:00')},{date,...interval('24:00','24:15')},{date,start:'13:00'}]){
  assert.throws(()=>normalizeSchedule({blocks:[block],staff:[]},body.staff));
 }
 for(const person of [{...custom,name:'Otra'},{...custom,days:{1:[]}},{...custom,days:day(interval('08:00','10:00'),interval('09:00','11:00'))}]){
  assert.throws(()=>normalizeSchedule({blocks:[],staff:[person]},body.staff));
 }
});
test('la agenda privada no se envía al perfil público',()=>{
 const row={id:'spa',body,booking_schedule:schedule};
 assert.equal(publicBusiness(row).bookingSchedule,undefined);
 assert.deepEqual(privateBusiness(row).bookingSchedule,schedule);
});
test('las tres vías de reserva consultan la disponibilidad y la migración protege cambios',()=>{
 for(const f of ['booking-v18.js','business-tools.js','cloud.js'])assert.match(source('public/'+f),/window\.jaloAvailableTimes/);
 const sql=source('database/19_disponibilidad.sql');
 assert.match(sql,/before insert or update of business_id,starts_at,ends_at,staff,status/);
 assert.match(sql,/new\.staff,new\.starts_at,new\.ends_at/);
 assert.match(sql,/before update of body,booking_schedule/);
 assert.match(sql,/for share/);assert.match(sql,/for update/);
 assert.match(sql,/revoke all on function public\.jalo_save_booking_schedule/);
 assert.match(sql,/p_revision\+1/);
});
test('el perfil público solo conoce los cierres del día actual',async()=>{
 const {dateOnly}=await import('../server/core.js');
 const b=publicBusiness({id:'spa',body,booking_schedule:{blocks:[{date:dateOnly(),full:true},{date:'2099-01-01',full:true}]}});
 assert.deepEqual(b.todayBlocks,[{date:dateOnly(),full:true}]);assert.equal(b.bookingSchedule,undefined);
});
