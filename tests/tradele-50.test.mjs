import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {calendar,grid,professional} from '../server/tradele/layout.js';
import {availableWindows} from '../server/tradele/bridge.js';
import {mirror} from '../server/tradele/sync.js';

const window={};
runInNewContext(readFileSync('public/availability.js','utf8'),{window});
const date='2027-01-14',staff='Edgar Gámez';
const agenda={liveSheet:true,windows:[{staff,windows:[{start:'09:00',end:'10:00'},{start:'10:00',end:'11:00'}]}]};
const times=(r,d=50,original='')=>Array.from(window.jaloAvailableTimes(r,staff,date,d,original,0));
test('TRADELE: el servicio de 50 y el de 60 requieren el mismo bloque',()=>{
  assert.deepEqual(times(agenda),['09:00','10:00']);
  assert.deepEqual(times(agenda,60),['09:00','10:00']);
  for(const n of [30,45,49,51,90,100,120])assert.deepEqual(times(agenda,n),[]);
  assert.deepEqual(times(agenda,50,'09:05'),['09:00','10:00']);
  assert.deepEqual(times({liveSheet:true,windows:[{staff,windows:[{start:'09:00',end:'09:50'},{start:'11:15',end:'12:15'}]}]}),[]);
});
test('TRADELE: los últimos 10 minutos cuentan; se conserva el otro profesional',()=>{
  for(const time of ['09:00','09:30','09:50','09:59']){
    const busy=[{staff,time,duration:1}];
    assert.deepEqual(times({...agenda,busy}),['10:00']);
    assert.deepEqual(times({...agenda,busy:[{...busy[0],staff:'Dulce Millan'}]}),['09:00','10:00']);
  }
  assert.deepEqual(times({...agenda,busy:[{staff,time:'09:00',duration:50}]}),['10:00']);
  assert.deepEqual(times({...agenda,busy:[{staff,time:'10:00',duration:50}]}),['09:00']);
});
test('otros negocios conservan 50 minutos y sus intervalos de quince minutos',()=>{
  const windows=[{staff,windows:[{start:'09:00',end:'11:00'}]}];
  assert.deepEqual(times({windows}),['09:00','09:15','09:30','09:45','10:00']);
  assert.deepEqual(times({windows:[{staff,windows:[{start:'09:00',end:'09:50'}]}]}),['09:00']);
});
test('14/01: se escribe solamente C51, nunca se sustituye un dato manual',async()=>{
  const rows=Array.from({length:53},()=>({values:[{},{},{},{}]}));
  const tab={properties:{title:'ENERO 2027',sheetId:271609466},data:[{rowData:rows}]};
  rows[50].values[0].formattedValue='JUEVES';
  rows[51].values[0].effectiveValue={numberValue:calendar(date).serial};
  for(const [col,label] of [[2,'9:00 - 10:00'],[3,'10:00 - 11:00']]){
    rows[5].values[col].formattedValue=label;
    rows[50].values[col].effectiveFormat={backgroundColor:{red:146/255,green:208/255,blue:80/255}};
  }
  const cell=rows[50].values[2];let writes=0;
  const sheets={slots:async()=>grid(tab,date),batch:async ops=>{
    assert.equal(ops.length,1);writes++;
    const u=ops[0].updateCells;
    assert.deepEqual([u.range.startRowIndex,u.range.startColumnIndex,u.range.endRowIndex,u.range.endColumnIndex],[50,2,51,3]);
    assert.equal(u.fields,'userEnteredValue');
    cell.userEnteredValue=u.rows[0].values[0].userEnteredValue;return {replies:[{}]};
  }};
  const desired={date,time:'09:00',person:professional(staff),name:'Reserva ficticia'};
  cell.userEnteredValue={stringValue:'Ya reservado'};
  await assert.rejects(mirror({desired},sheets),e=>e.code==='destino');assert.equal(writes,0);
  delete cell.userEnteredValue;
  const r=await mirror({desired},sheets);assert.deepEqual([r.row,r.col],[51,3]);
  await mirror({desired,applied:r},sheets);assert.equal(writes,1);
  const windows=availableWindows([{staff,windows:[{start:'09:00',end:'11:00'}]}],grid(tab,date));
  assert.deepEqual(times({windows,liveSheet:true}),['10:00']);
});
test('la migración no toca appointments ni cambia la hora de salida',()=>{
 const s=readFileSync('database/20c_tradele_50_y_recuperar.sql','utf8');
 assert.match(s,/instante\+interval '50 minutes'/);
 assert.match(s,/a\.starts_at<instante\+interval '1 hour'/);
 assert.match(s,/on conflict \(appointment_id\) do nothing/);
 assert.doesNotMatch(s,/(update|insert into|delete from)\s+(public\.)?appointments\b/i);
});
