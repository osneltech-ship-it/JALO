import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../public/booking-v18.js',import.meta.url),'utf8').split('/* Contactos separados')[0].trim();
const instrumented=source.replace(/\}\)\(\);$/, 'window.__test={markForm,forgetMarker,isCurrentDraft,save,read,formIsOpen,activate(form,b,requestKey){activeForm={form,business:b,storageKey:key(b),requestKey};markForm(b,requestKey);}};})();');
const initial={stage:'form',requestKey:'request-1',indices:[0],signature:JSON.stringify([{name:'Corte'}]),fields:{notes:'Conservar al recargar'}};
function runtime({stored=new Map(),state={jaloScoped:'b'},navigation='reload'}={}){
 const events={},dialogEvents={};
 const dialog={open:false,addEventListener:(name,fn)=>{dialogEvents[name]=fn;}};
 const history={state,replaceState(next){this.state=next;}};
 const localStorage={get length(){return stored.size;},key:i=>[...stored.keys()][i],getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)};
 const location={pathname:'/',hash:'#/negocio/b',href:'https://example.test/#/negocio/b'};
 const business={id:'b',services:[{name:'Corte'}]};
 const calls=[];
 const window={addEventListener:(name,fn)=>{events[name]=fn;},performance:{getEntriesByType:()=>[{type:navigation}]}};
 const c={window,document:{getElementById:()=>dialog,querySelector:()=>dialog.open?dialog:null},data:{role:'cliente',me:{id:'u'}},history,location,localStorage,cloudReady:true,
  closeModal(){dialog.open=false;},logoutCloud(){},isGuest:()=>false,find:()=>business,cloudAPI:async(action)=>{calls.push(action);return action==='deposit-resume'?{status:'anticipo',id:'deposit-1'}:{found:false};},jaloDepositPayment:d=>calls.push(d),toast:m=>calls.push(m)};
 vm.runInNewContext(instrumented,c);
 const helpers=window.__test;
 window.jaloReserveV18=(b,indices,d)=>calls.push(d);
 const form={isConnected:true,closest:()=>dialog.open?dialog:null};
 function start(){dialog.open=true;helpers.activate(form,'b',initial.requestKey);helpers.save('b',initial);}
 return {helpers,dialog,history,location,stored,c,window,calls,form,start,events,dialogEvents};
}

test('recargar mientras la reserva sigue abierta recupera el borrador',async()=>{
 const original=runtime();original.start();
 const reloaded=runtime({stored:original.stored,state:original.history.state});
 await reloaded.window.jaloRecoverBooking();
 assert.equal(reloaded.calls[0],'reservation-result');
 assert.equal(reloaded.calls[1].fields.notes,initial.fields.notes);
 assert.equal(reloaded.history.state.jaloScoped,'b');
});
test('cerrar con X descarta el formulario y no lo abre al recargar',async()=>{
 const original=runtime();original.start();original.c.closeModal();
 assert.equal(original.helpers.read('b'),null);
 assert.equal(original.helpers.formIsOpen(original.form),false);
 assert.equal(original.history.state.jaloBookingDraft,undefined);
 assert.equal(original.history.state.jaloScoped,'b');
 const reloaded=runtime({stored:original.stored,state:original.history.state});
 await reloaded.window.jaloRecoverBooking();
 assert.deepEqual(reloaded.calls,[]);
});
test('Atrás y Escape descartan el formulario sin que se reactive',async()=>{
 for(const event of ['popstate','cancel']){
  const r=runtime();r.start();
  if(event==='popstate'){r.history.state={jaloScoped:'b'};r.events.popstate();}
  else{r.dialogEvents.cancel();r.dialog.open=false;}
  assert.equal(r.helpers.read('b'),null);
  assert.equal(r.helpers.formIsOpen(r.form),false);
  await r.window.jaloRecoverBooking();assert.deepEqual(r.calls,[]);
 }
});
test('no se restauran borradores abandonados de versiones anteriores ni al reconstruir historial',async()=>{
 const r=runtime();r.helpers.save('b',initial);
 await r.window.jaloRecoverBooking();assert.deepEqual(r.calls,[]);
 r.start();
 const back=runtime({stored:r.stored,state:r.history.state,navigation:'back_forward'});
 await back.window.jaloRecoverBooking();assert.deepEqual(back.calls,[]);
});
test('cerrar una ventana no elimina el anticipo ya generado y se puede recuperar',async()=>{
 const r=runtime();r.start();r.helpers.save('b',{stage:'deposit',id:'deposit-1'});
 r.c.closeModal();assert.equal(r.helpers.read('b').stage,'deposit');
 const reload=runtime({stored:r.stored,state:r.history.state});
 await reload.window.jaloRecoverBooking();assert.equal(reload.calls[0],'deposit-resume');
 assert.equal(reload.calls[1].id,'deposit-1');
});
test('una consulta de horarios tardía no debe reescribir el borrador tras cerrar',()=>{
 const r=runtime();r.start();r.c.closeModal();assert.equal(r.helpers.formIsOpen(r.form),false);
 assert.match(source,/function persist\(\)\{if\(!formIsOpen\(form\)\)return;/);
 assert.match(source,/if\(n!==seq\|\|!formIsOpen\(form\)\)return;/);
});
test('la descripción pública tiene acceso de edición y conserva el campo original de guardado',()=>{
 const editor=readFileSync(new URL('../public/business-image.js',import.meta.url),'utf8');
 assert.match(editor,/editButton\('description','Editar descripción'\)/);
 assert.match(editor,/\['description','Descripción del perfil'\]/);
 assert.match(editor,/if\(ids.includes\('cdescription'\)\|\|label==='cdescription'\)current='description'/);
 assert.match(editor,/description:f\('cdescription'\).value/);
});
