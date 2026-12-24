import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

test('live-sync concentra las lecturas y actualiza al creador sin redibujar el panel del negocio',async()=>{
  const source=readFileSync(new URL('../public/live-sync.js',import.meta.url),'utf8');
  const calls=[];let callback;
  const context={
    window:{addEventListener(){},jaloRefreshBusinessVisible:async()=>calls.push('negocio')},
    document:{hidden:false,querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},dispatchEvent(){}},
    navigator:{onLine:true},location:{hash:'#/negocio-panel/agenda'},
    data:{role:'negocio',bookings:[]},cloudReady:true,
    refreshCloud:async()=>{context.data.bookings.push({id:context.data.bookings.length});calls.push('refresh');},
    route:()=>calls.push('route'),CustomEvent:class{},
    setInterval:(fn,ms)=>{if(ms===25000)callback=fn;},
    fetch:async()=>({ok:false}),
  };
  vm.runInNewContext(source,context);
  await callback();assert.deepEqual(calls,['refresh','negocio']);
  calls.length=0;context.data.role='creador';context.location.hash='#/admin';
  await callback();assert.deepEqual(calls,['refresh','route']);
});

test('el resumen del negocio muestra todas las herramientas y las próximas visitas', async () => {
  const source = readFileSync(new URL('../public/business-layout.js', import.meta.url), 'utf8');
  const business = { id: 'studio', name: 'Estudio JALO' };
  let html = '';
  const empty = { querySelectorAll: () => [], querySelector: () => null };
  const metric = { querySelector: () => ({ textContent: '1' }) };
  const content = { ...empty, querySelectorAll: selector => selector === '.wf-stat' ? [metric] : [] };
  const context = {
    window: { jaloMorph: (_, value) => { html = value; } },
    document: {
      head: { appendChild() {} },
      createElement: () => ({}),
      querySelector: selector => selector === '.content' ? content : null,
      getElementById: () => ({}),
    },
    location: { hash: '#/prueba' },
    data: { role: 'negocio', currentBusiness: business.id, businesses: [business], bookings: [] },
    find: () => business,
    esc: String,
    icon: () => '',
    isBlocked: () => false,
    contactClient() {},
    jaloEditAppointment() {},
    complete() {},
    cancelBooking() {},
    today: () => '2026-12-01',
    workflowState: { month: '2026-11' },
    businessWorkspace: async () => {},
    businessDashboard: () => {},
  };
  vm.runInNewContext(source, context);
  await context.businessWorkspace('resumen');
  for (const tab of ['agenda', 'imagen', 'fidelidad', 'pagos', 'publicidad', 'comentarios', 'chat'])
    assert.ok(html.includes(`href="#/negocio-panel/${tab}"`), tab);
  assert.match(html, /Próximas visitas/);
  assert.match(html, /Atención sin cita/);
});
