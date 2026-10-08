import test from 'node:test';import assert from 'node:assert/strict';
import { businessExterior,receiptAmounts,phone } from '../server/core.js';
test('un invitado solo obtiene la fachada del negocio',()=>{
 const b=businessExterior({id:'b',body:{name:'Lugar',cat:'Spa',tag:'S',services:[{name:'Servicio privado',price:100}],phone:'private',gallery:['private'],description:'private',staff:['private']}});
 assert.equal(b.name,'Lugar');assert.deepEqual(b.services,[]);assert.deepEqual(b.gallery,[]);assert.equal(b.phone,undefined);assert.equal(b.description,undefined);
});
test('IVA incluido: subtotal e impuesto conservan el total en centavos',()=>{
 assert.deepEqual(receiptAmounts(23200,16),{totalCents:23200,subtotalCents:20000,vatCents:3200,vatRate:16});
 for(const total of [0,1,99,18000,99999]){const r=receiptAmounts(total,16);assert.equal(r.subtotalCents+r.vatCents,total);}
 assert.equal(receiptAmounts(23200,'exento').vatCents,0);
 assert.equal(receiptAmounts(23200,null).subtotalCents,null);
});
test('captura mexicana sin prefijo, sin verificar posesión del teléfono',()=>{assert.equal(phone('642 150 7130'),'526421507130');});
