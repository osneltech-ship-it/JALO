import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeWeeklyHours} from '../server/week-hours.js';
import {cleanBusiness} from '../server/core.js';
const weekly=Object.fromEntries(Array.from({length:7},(_,d)=>[d,d===1?{closed:false,open:'08:00',close:'20:00',breakStart:'13:00',breakEnd:'15:00'}:{closed:true}]));
test('conserva pausa semanal y compatibilidad con horario continuo',()=>{
 const result=normalizeWeeklyHours({weekly},{});assert.deepEqual(result.weekly[1],weekly[1]);assert.deepEqual(result.days,[1]);assert.equal(result.open,'08:00');
 const legacy={open:'09:00',close:'19:00',days:[1]};assert.equal(normalizeWeeklyHours({},legacy),legacy);
});
test('rechaza pausas incompletas, invertidas o fuera del horario',()=>{
 for(const change of [{breakEnd:null},{breakEnd:'12:00'},{breakStart:'07:00'},{breakEnd:'20:00'}])assert.throws(()=>normalizeWeeklyHours({weekly:{...weekly,1:{...weekly[1],...change}}},{}),/pausa/);
});
test('alta rápida permite catálogo vacío solo con permiso explícito',()=>{
 const input={name:'Prueba',cat:'Otros',tag:'PR',bg:'#123c2b',fg:'#ffffff',staff:['Profesional'],services:[],hours:{open:'09:00',close:'19:00',days:[1]}};
 assert.throws(()=>cleanBusiness(input),/servicio/);assert.deepEqual(cleanBusiness(input,{}, {allowEmptyServices:true}).services,[]);
});
