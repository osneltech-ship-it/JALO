import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {generateKeyPairSync} from 'node:crypto';
import {calendar,daysOfMonth,grid,locateDay,makeMonth,professional,readDate} from '../server/tradele/layout.js';
import {availableWindows,commit,availability,preflight} from '../server/tradele/bridge.js';
import {mirror,plan,flush} from '../server/tradele/sync.js';
import * as api from '../server/tradele/google.js';

const may='2027-05-03', june='2027-06-01';
const window={};
runInNewContext(readFileSync('public/availability.js','utf8'),{window});
function sheet(date=may) {
  const data=Array.from({length:113},()=>({values:Array.from({length:13},()=>({}))}));
  const tab={properties:{sheetId:202705,title:calendar(date).title,gridProperties:{rowCount:1000,columnCount:26}},data:[{rowData:data}]};
  for(let h=8;h<20;h++) {
    const clock=n=>(n%12||12)+':00';
    data[h===19?4:5].values[h-7].formattedValue=clock(h)+' - '+clock(h+1);
  }
  daysOfMonth(date).forEach((d,i)=>{
    const base=6+i*4;
    data[base].values[0].formattedValue=calendar(d).weekday;
    data[base+1].values[0].effectiveValue={numberValue:calendar(d).serial};
    for(let p=0;p<3;p++)for(let col=1;col<=12;col++) {
      const rgbColor=[{red:146/255,green:208/255,blue:80/255},{red:245/255,green:113/255,blue:144/255},{red:1}][p];
      data[base+p].values[col].effectiveFormat={backgroundColorStyle:{rgbColor}};
    }
  });
  return tab;
}
const value=(s,r,c)=>s.data[0].rowData[r-1].values[c-1];
function set(s,r,c,name) {
  const v=value(s,r,c);
  if(name==null){delete v.userEnteredValue;delete v.effectiveValue;delete v.formattedValue;return;}
  v.userEnteredValue={stringValue:name};v.effectiveValue={stringValue:name};v.formattedValue=name;
}
const booking={date:may,time:'09:00',person:0,name:'Persona de prueba'};
const options=['Edga','Dulce','Manuel'].map(staff=>({staff,windows:[{start:'08:00',end:'20:00'}]}));
function simulate(init=sheet()) {
  const tabs=new Map([[init.properties.title,init]]);
  const writes=[];
  function apply(requests) {
    const replies=[];
    for(const {duplicateSheet,repeatCell,updateCells,copyPaste,findReplace} of requests) {
      if(duplicateSheet) {
        const s=structuredClone(init);
        s.properties.title=duplicateSheet.newSheetName;s.properties.sheetId=duplicateSheet.newSheetId;
        tabs.set(s.properties.title,s); replies.push({});continue;
      }
      const range=repeatCell?.range||updateCells?.range||copyPaste?.destination||findReplace?.range;
      const tab=[...tabs.values()].find(s=>s.properties.sheetId===range.sheetId);
      for(let r=range.startRowIndex+1;r<=range.endRowIndex;r++)for(let c=range.startColumnIndex+1;c<=range.endColumnIndex;c++){
        const v=value(tab,r,c);
        if(repeatCell){set(tab,r,c,null);delete v.note;if(repeatCell.fields.includes('Format'))delete v.effectiveFormat;}
        if(updateCells){
          const u=updateCells.rows[0].values[0].userEnteredValue;
          if(u.numberValue){v.effectiveValue=u;v.userEnteredValue=u;}else set(tab,r,c,u.stringValue);
        }
        if(copyPaste)tab.data[0].rowData[r-1].values[c-1]=structuredClone(value(tab,r-4,c));
        if(findReplace) {
          const ok=v.userEnteredValue?.stringValue===findReplace.find;
          if(ok)set(tab,r,c,findReplace.replacement||null);
          replies.push({findReplace:{occurrencesChanged:ok?1:0}});
        }
      }
      if(!findReplace)replies.push({});
    }
    return {replies};
  }
  return {tabs,writes,apply,slots:async d=>grid(tabs.get(calendar(d).title),d),
    batch:async req=>{writes.push(req);return apply(req);}};
}
test('cada profesional tiene una fila independiente, y no hay sustitutos',()=>{
  assert.deepEqual(['Edga','EDGAR',' Dulce ','Manuel','Ana'].map(professional),[0,0,1,2,-1]);
  assert.deepEqual(grid(sheet(),may).filter(s=>s.time==='09:00').map(s=>[s.row,s.col,s.allowed]),[[11,3,true],[12,3,true],[13,3,true]]);
});
test('las fechas se validan por valor, día de semana y mes, no por posición',()=>{
  const s=sheet();assert.equal(locateDay(s,may),11);
  value(s,12,1).effectiveValue.numberValue=calendar('2025-05-03').serial;
  assert.equal(locateDay(s,may),null);
  assert.equal(readDate({formattedValue:'16/017/2027'}),null);
  assert.equal(readDate({formattedValue:'7/1/2027'}),'2027-01-07');
  assert.equal(locateDay(s,'2027-05-02'),null);
  assert.throws(()=>calendar('2027-02-29'));
  const t=sheet();value(t,16,1).effectiveValue.numberValue=calendar(may).serial;
  assert.equal(locateDay(t,may),null);
});
test('el bloqueo manual sólo quita esa hora y sólo de esa fila, sin exponer contenido',()=>{
  const s=sheet();set(s,12,3,'Texto privado');
  const windows=availableWindows(options,grid(s,may));
  assert.ok(!JSON.stringify(windows).includes('Texto privado'));
  const times=staff=>window.jaloAvailableTimes({windows,liveSheet:true},staff,may,60,'',0);
  assert.ok(times('Edga').includes('09:00'));assert.ok(!times('Dulce').includes('09:00'));assert.ok(times('Manuel').includes('09:00'));
  set(s,12,3,null);assert.ok(availableWindows(options,grid(s,may))[1].windows.some(x=>x.start==='09:00'));
});
test('se respetan los descansos y no se ofrece media hora en TRADELE',()=>{
  const windows=availableWindows([{staff:'Edga',windows:[{start:'08:30',end:'13:00'},{start:'15:30',end:'20:00'}]}],grid(sheet(),may));
  const times=n=>Array.from(window.jaloAvailableTimes({windows,liveSheet:true},'Edga',may,n,'',0));
  assert.deepEqual(times(60),['09:00','10:00','11:00','12:00','16:00','17:00','18:00','19:00']);
  assert.deepEqual(times(30),[]);assert.deepEqual(times(90),[]);
});
test('se bloquean notas, fórmulas que aparentan estar vacías, colores no laborables y celdas fusionadas',()=>{
  const s=sheet();
  value(s,11,3).userEnteredValue={formulaValue:'=""'};value(s,11,4).note='Reservado';
  value(s,11,5).effectiveFormat.backgroundColorStyle.rgbColor={red:1,green:1};
  s.merges=[{startRowIndex:10,endRowIndex:11,startColumnIndex:5,endColumnIndex:7}];
  const hours=availableWindows(options,grid(s,may))[0].windows.map(x=>x.start);
  for(const hour of ['09:00','10:00','11:00','12:00','13:00'])assert.ok(!hours.includes(hour));
});
test('alta, reintento sin duplicado, cambio de profesional y cancelación',async()=>{
  const sim=simulate();
  const a=await mirror({desired:booking},sim);
  assert.equal(value(sim.tabs.get('MAYO 2027'),11,3).formattedValue,booking.name);
  assert.deepEqual(await mirror({desired:booking,applied:a},sim),a);assert.equal(sim.writes.length,1);
  const b=await mirror({applied:a,desired:{...booking,person:2,time:'11:00'}},sim);
  assert.equal(sim.writes[1].length,2);assert.equal(b.row,13);assert.equal(b.col,5);
  assert.equal(value(sim.tabs.get('MAYO 2027'),11,3).formattedValue,undefined);
  assert.equal(await mirror({applied:b,desired:null},sim),null);
  assert.equal(value(sim.tabs.get('MAYO 2027'),13,5).formattedValue,undefined);
  assert.equal(await mirror({applied:b,desired:null},sim),null);assert.equal(sim.writes.length,3);
});
test('nombres iguales no dan permiso para borrar o adoptar citas ajenas',async()=>{
  const s=sheet();set(s,11,3,booking.name);
  const sim=simulate(s);
  await assert.rejects(mirror({desired:booking},sim),e=>e.code==='destino');
  assert.equal(sim.writes.length,0);
  const slot=grid(s,may).find(x=>x.row===11&&x.col===3);
  const applied={...booking,sheetId:slot.sheetId,row:11,col:3};
  set(s,11,3,'Otro nombre');
  await assert.rejects(mirror({applied,desired:null},sim),e=>e.code==='origen');
  await assert.rejects(mirror({applied,desired:{...booking,person:2}},sim),e=>e.code==='origen');
  assert.equal(sim.writes.length,0);
});
test('un cambio a una celda ocupada conserva la cita original',async()=>{
  const sim=simulate();const a=await mirror({desired:booking},sim);
  set(sim.tabs.get('MAYO 2027'),12,3,'Reservada');
  await assert.rejects(mirror({applied:a,desired:{...booking,person:1}},sim),e=>e.code==='destino');
  assert.equal(sim.writes.length,1);assert.equal(value(sim.tabs.get('MAYO 2027'),11,3).formattedValue,booking.name);
});
test('una edición autorizada puede conservar la hora original sin desbloquear las demás',async()=>{
  const s=sheet();const a=await mirror({desired:booking},simulate(s));
  assert.ok(availableWindows(options,grid(s,may),a)[0].windows.some(x=>x.start==='09:00'));
  assert.ok(!availableWindows(options,grid(s,may))[0].windows.some(x=>x.start==='09:00'));
  set(s,11,3,'Reserva diferente');assert.ok(!availableWindows(options,grid(s,may),a)[0].windows.some(x=>x.start==='09:00'));
});
test('nuevos meses de 24 a 27 jornadas, sin copiar pacientes ni notas',()=>{
  for(const date of ['2027-06-01','2027-07-01','2028-02-01','2029-02-01','2028-01-01','2027-08-01']){
    const s=sheet();set(s,11,3,'Prueba');value(s,11,4).note='No duplicar';
    const sim=simulate(s);sim.apply(makeMonth(s,date,429));
    const t=sim.tabs.get(calendar(date).title);
    assert.equal(value(t,2,2).formattedValue,'AGENDA '+calendar(date).title);
    daysOfMonth(date).forEach((d,i)=>{
      assert.equal(locateDay(t,d),7+4*i);
      assert.equal(grid(t,d).length,36);assert.ok(grid(t,d).every(x=>x.blank));
    });
    assert.equal(value(s,11,3).formattedValue,'Prueba');
  }
});
test('una plantilla con fechas inconsistentes no se copia',()=>{
 const s=sheet();value(s,12,1).effectiveValue.numberValue=0;
 assert.throws(()=>makeMonth(s,june,999),e=>e.code==='plantilla');
});
test('el worker distingue intervención humana de un fallo temporal y no pierde la revisión',async()=>{
  const job={appointment_id:'abc',business_id:'tr',revision:7,lease:'l',desired:booking};
  const calls=[];
  const storage={rpc:async(k,p)=>{if(k.endsWith('claim'))return job;calls.push(p);return true;}};
  const s=sheet();set(s,11,3,'Otro');assert.equal(await flush('tr',null,storage,simulate(s)),'conflict');
  assert.equal(calls[0].p_revision,7);assert.equal(calls[0].p_lease,'l');assert.equal(calls[0].p_error,'destino');
  assert.equal(await flush('tr',null,storage,{slots:async()=>{throw Error('Otro');}}),'pending');
  assert.equal(calls[1].p_error,'google');
});

test('sólo el ID elegido consulta Google. El resto conserva los RPC y horarios originales', async t=>{
  const original=global.fetch;
  const env={...process.env};
  t.after(()=>{global.fetch=original;for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k];Object.assign(process.env,env);});
  Object.assign(process.env,{SUPABASE_URL:'https://test.invalid',SUPABASE_SECRET_KEY:'sb_secret_prueba',TRADELE_BUSINESS_ID:'tr'});
  const urls=[];
  global.fetch=async (raw,init)=>{
    const url=String(raw);urls.push(url);
    if(url.includes('/rpc/jalo_book_v18'))return Response.json({id:'fake'});
    if(url.includes('/jalo_tradele_config?'))return Response.json([]);
    throw Error('Inesperado');
  };
  const w=await availability('otro',may,options,null);assert.deepEqual(w,{windows:options});
  assert.equal((await commit('book',{p_business:'otro'})).id,'fake');
  assert.equal(urls.length,1);
  assert.deepEqual(await availability('tr',may,options,null),{windows:options});
  assert.equal(urls.length,2);
});
test('la verificación final rechaza una hora ocupada después de abrir el formulario',async t=>{
  const original=global.fetch;
  const env={...process.env};
  t.after(()=>{global.fetch=original;for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k];Object.assign(process.env,env);});
  const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'});
  Object.assign(process.env,{SUPABASE_URL:'https://test.invalid',SUPABASE_SECRET_KEY:'sb_secret_prueba',TRADELE_BUSINESS_ID:'tr',
    TRADELE_GOOGLE_JSON:JSON.stringify({type:'service_account',client_email:'test@demo.iam.gserviceaccount.com',private_key:key})});
  const calls=[];
  const today=new Date(Date.now()+5*86400000);
  if(today.getUTCDay()===0)today.setUTCDate(today.getUTCDate()+1);
  const date=today.toISOString().slice(0,10);
  const live=sheet(date);
  const args={p_business:'tr',p_staff:'Dulce',p_date:date,p_time:'09:00'};
  global.fetch=async(raw,init)=>{
    const url=String(raw);calls.push(url);
    if(url.startsWith('https://oauth2.googleapis.com/'))return Response.json({access_token:'demo',expires_in:3600});
    if(url.startsWith('https://sheets.googleapis.com/')){
      assert.equal(init.headers.Authorization,'Bearer demo');
      return Response.json({sheets:[url.includes('ranges=')?live:{properties:live.properties}]});
    }
    if(url.includes('/jalo_tradele_config?'))return Response.json([{business_id:'tr',enabled:true}]);
    if(url.includes('rpc/jalo_tradele_commit'))return Response.json({ok:true});
    throw Error('Inesperado');
  };
  const result=await availability('tr',date,options);
  assert.equal(result.liveSheet,true);
  assert.ok(result.windows[1].windows.some(s=>s.start==='09:00'));
  set(live,locateDay(live,date)+1,3,'Bloqueado');
  await assert.rejects(commit('book',args),/ya no está disponible/);
  assert.ok(!calls.some(x=>x.includes('rpc/jalo_tradele_commit')));
  assert.equal((await commit('business',{...args,p_staff:'Manuel'})).ok,true);
  await assert.rejects(preflight('tr',{...args,p_time:'09:30'}),/hora en punto/);
  assert.equal(calls.filter(x=>x.includes('oauth2')).length,1);
});
test('si Google falla, no se usa una disponibilidad local por defecto',async t=>{
  const original=global.fetch,env={...process.env};
  t.after(()=>{global.fetch=original;for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k];Object.assign(process.env,env);});
  Object.assign(process.env,{SUPABASE_URL:'https://test.invalid',SUPABASE_SECRET_KEY:'sb_secret_prueba',TRADELE_BUSINESS_ID:'tr',TRADELE_GOOGLE_JSON:'{}'});
  global.fetch=async url=>{assert.match(String(url),/jalo_tradele_config/);return Response.json([{enabled:true}]);};
  await assert.rejects(availability('tr',may,options),e=>e.status===503);
});
test('la migración cubre cancelación y borrado físico, no expone el registro de citas',()=>{
  const sql=readFileSync('database/20_tradele.sql','utf8');
  assert.match(sql,/after insert or update or delete\s+on public.appointments/i);
  assert.match(sql,/revoke all on public.jalo_tradele_config,public.jalo_tradele_queue from public,anon,authenticated/);
  assert.match(sql,/q.revision<>p_revision/);assert.match(sql,/q.lease=p_lease/);
  assert.match(sql,/old.id; target:=old.business_id/);
  assert.match(sql,/new.ends_at-new.starts_at<>interval '1 hour'/);
});

test('consultar el mes futuro no crea una pestaña; al guardar se crea sólo una',async t=>{
  const original=global.fetch,env={...process.env};
  t.after(()=>{global.fetch=original;for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k];Object.assign(process.env,env);});
  const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'});
  process.env.TRADELE_GOOGLE_JSON=JSON.stringify({type:'service_account',client_email:'test@demo.iam.gserviceaccount.com',private_key:key});
  const sim=simulate();
  set(sim.tabs.get('MAYO 2027'),11,3,'No copiar');
  const writes=[];
  global.fetch=async(raw,init)=>{
    const url=new URL(raw);
    if(url.hostname==='oauth2.googleapis.com')return Response.json({access_token:'test',expires_in:3600});
    if(url.pathname.endsWith(':batchUpdate')){
      const requests=JSON.parse(init.body).requests;writes.push(requests);
      return Response.json(sim.apply(requests));
    }
    const title=url.searchParams.get('ranges')?.split("'")[1];
    return Response.json({sheets:title?[sim.tabs.get(title)]:Array.from(sim.tabs.values(),t=>({properties:t.properties}))});
  };
  const preview=await api.slots(june);
  assert.ok(preview.every(s=>s.preview&&s.blank));assert.equal(writes.length,0);
  const ref=await mirror({desired:{...booking,date:june}},api);
  assert.equal(writes.length,2);
  assert.equal(writes[0][0].duplicateSheet.newSheetName,'JUNIO 2027');
  assert.equal(ref.row,7);assert.equal(ref.col,3);
  assert.equal((await api.slots(june,true)).filter(s=>!s.blank).length,1);
  assert.equal(writes.length,2);
  assert.equal(value(sim.tabs.get('MAYO 2027'),11,3).formattedValue,'No copiar');
  assert.equal(value(sim.tabs.get('JUNIO 2027'),11,3).formattedValue,undefined);
});

test('los nombres completos de la agenda real apuntan sólo a sus propias filas',()=>{
  const names=['Edgar Gámez','Dulce Millan','Manuel López'];
  assert.deepEqual(names.map(professional),[0,1,2]);
  assert.deepEqual([' Edgar  Gámez ','DULCE MILLÁN','Manuel Lopez'].map(professional),[0,1,2]);
  assert.deepEqual(['Edgar García','Dulce Sol','Manuel Pérez','Edgar Gámez Jr.'].map(professional),[-1,-1,-1,-1]);
  const tab=sheet();
  set(tab,11,3,'Ocupado');
  const windows=availableWindows(options.map((o,i)=>({...o,staff:names[i]})),grid(tab,may));
  assert.deepEqual(windows.map(w=>w.windows.some(x=>x.start==='09:00')),[false,true,true]);
  assert.deepEqual(windows.map(w=>w.windows.some(x=>x.start==='09:15')),[false,false,false]);
});
