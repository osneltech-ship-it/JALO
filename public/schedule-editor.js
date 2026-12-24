/* Editor de disponibilidad del negocio. Los cambios se guardan juntos y con versión. */
(() => {
 'use strict';
 const weekdays=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
 const order=[1,2,3,4,5,6,0];
 const dateText=d=>new Date(d+'T12:00:00Z').toLocaleDateString('es-MX',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
 const description=b=>b.full?'Día no laborable':b.start+' – '+b.end;
 const current=b=>b.bookingSchedule||{revision:0,blocks:[],staff:[]};
 const e=esc;
 function shifts(b,day){
  const h=window.jaloHoursFor(b.hours,day);
  if(h.closed)return [];
  if(h.breakStart)return [{start:h.open,end:h.breakStart},{start:h.breakEnd,end:h.close}];
  return [{start:h.open,end:h.close}];
 }
 function editor(host,b,date){
  const existing=current(b),todayDate=today(),staff=b.staff||[];
  const blocks=existing.blocks.filter(x=>x.date>=todayDate).map(x=>({...x}));
  const people=structuredClone(existing.staff.filter(x=>staff.includes(x.name)));
  const lookup=name=>people.find(s=>s.name===name);
  let index=0;
  host.innerHTML=`<div class="jsched-head"><h2>Disponibilidad</h2><p>${e(b.name)}</p></div>
   <div class="jsched-tabs" role="group" aria-label="Tipo de disponibilidad">
   <button type="button" data-view="blocks" aria-pressed="true">Bloqueos</button>
   <button type="button" data-view="staff" aria-pressed="false">Profesionales</button></div>
   <section data-panel="blocks">
    <p>Bloquea un día o una parte de la jornada para todo el equipo.</p>
    <label>Fecha<input type="date" data-date min="${todayDate}" value="${e(date>=todayDate?date:todayDate)}"></label>
    <label class="jsched-check"><input type="checkbox" data-full checked> Día completo</label>
    <div class="jsched-pair" data-part hidden><label>Desde<input type="time" data-from value="13:00"></label><label>Hasta<input type="time" data-until value="15:00"></label></div>
    <button type="button" data-add>Agregar bloqueo</button>
    <div data-blocks></div>
   </section>
   <section data-panel="staff" hidden>
    <label>Profesional<select data-person>${staff.map((name,i)=>`<option value="${i}">${e(name)}</option>`).join('')}</select></label>
    <label class="jsched-check"><input type="checkbox" data-inherit> Todo el horario del negocio</label>
    <p data-explain></p><div data-shifts></div>
   </section>
   <p class="jsched-status" aria-live="polite" role="status"></p>
   <button type="button" class="primary full" data-save>Guardar disponibilidad</button>`;
  const $=sel=>host.querySelector(sel);
  const status=$('.jsched-status');
  const report=(message,error=false)=>{status.textContent=message;status.classList.toggle('is-error',error);};
  const dirty=()=>report('Cambios sin guardar.');
  const showBlocks=()=>{
   $('[data-blocks]').innerHTML=blocks.length?blocks.map((item,i)=>`<div class="jsched-block"><div><strong>${e(dateText(item.date))}</strong><small>${e(description(item))}</small></div><button type="button" data-remove="${i}" aria-label="Quitar bloqueo de ${e(dateText(item.date))}">Quitar</button></div>`).join(''):'<p class="jsched-none">No hay bloqueos próximos.</p>';
   host.querySelectorAll('[data-remove]').forEach(btn=>btn.onclick=()=>{blocks.splice(Number(btn.dataset.remove),1);showBlocks();dirty();});
  };
  const showStaff=()=>{
   const person=lookup(staff[index]),inherit=$('[data-inherit]');
   inherit.checked=!person;
   $('[data-explain]').textContent=person?'Elige los días y turnos. Las pausas y bloqueos del negocio siempre se respetan.':'Se aplica el horario general, incluidas las pausas y los bloqueos.';
   const container=$('[data-shifts]');
   if(!person){container.innerHTML='';return;}
   container.innerHTML=order.map(d=>{
    const base=shifts(b,d),list=person.days[d];
    return `<div class="jsched-day" data-day-index="${d}">
     <label class="jsched-check"><input type="checkbox" data-working ${list.length?'checked':''} ${base.length?'':'disabled'}> ${weekdays[d]}<small>${base.length?base.map(description).join(' / '):'Negocio cerrado'}</small></label>
     ${base.length?list.map((w,i)=>`<div class="jsched-pair jsched-turn"><input type="time" data-start="${i}" aria-label="Inicio del turno ${i+1} de ${weekdays[d]}" value="${e(w.start)}"><input type="time" data-end="${i}" aria-label="Fin del turno ${i+1} de ${weekdays[d]}" value="${e(w.end)}"><button type="button" data-delete="${i}" aria-label="Quitar turno ${i+1} de ${weekdays[d]}">×</button></div>`).join(''):''}
     ${base.length&&list.length&&list.length<4?'<button type="button" data-extra>+ Otro turno</button>':''}
    </div>`;
   }).join('');
   container.querySelectorAll('[data-day-index]').forEach(row=>{
    const d=Number(row.dataset.dayIndex),list=person.days[d];
    row.querySelector('[data-working]').onchange=ev=>{person.days[d]=ev.target.checked?shifts(b,d):[];showStaff();dirty();};
    row.querySelectorAll('input[type=time]').forEach(input=>input.oninput=()=>{
     if(input.hasAttribute('data-start'))list[Number(input.dataset.start)].start=input.value;
     else list[Number(input.dataset.end)].end=input.value;
     dirty();
    });
    row.querySelectorAll('[data-delete]').forEach(btn=>btn.onclick=()=>{list.splice(Number(btn.dataset.delete),1);showStaff();dirty();});
    const add=row.querySelector('[data-extra]');
    if(add)add.onclick=()=>{list.push({start:'',end:''});showStaff();dirty();container.querySelector('[data-day-index="'+d+'"] [data-start="'+(list.length-1)+'"]')?.focus();};
   });
  };
  host.querySelectorAll('[data-view]').forEach(btn=>btn.onclick=()=>{
   host.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',String(x===btn)));
   host.querySelectorAll('[data-panel]').forEach(x=>x.hidden=x.dataset.panel!==btn.dataset.view);
  });
  $('[data-full]').onchange=()=>{$('[data-part]').hidden=$('[data-full]').checked;};
  $('[data-add]').onclick=()=>{
   const field=$('[data-date]'),date=field.value,full=$('[data-full]').checked;
   if(!date||!field.checkValidity())return report('Elige una fecha desde hoy en adelante.',true);
   const item={date,full};
   if(!full){
    item.start=$('[data-from]').value;item.end=$('[data-until]').value;
    if(!item.start||!item.end||item.start>=item.end)return report('La hora de inicio debe ser anterior a la de fin.',true);
   }
   if(blocks.some(x=>x.date===date&&(x.full||full||x.start<item.end&&item.start<x.end)))return report('Ya hay un bloqueo que coincide. Quítalo antes de reemplazarlo.',true);
   blocks.push(item);blocks.sort((a,b)=>a.date.localeCompare(b.date)||String(a.start).localeCompare(String(b.start)));
   showBlocks();dirty();
  };
  $('[data-person]').onchange=ev=>{index=Number(ev.target.value);showStaff();};
  $('[data-inherit]').onchange=ev=>{
   const name=staff[index];
   if(ev.target.checked){const i=people.findIndex(x=>x.name===name);if(i>=0)people.splice(i,1);}
   else if(!lookup(name))people.push({name,days:Object.fromEntries(order.map(d=>[d,shifts(b,d)]))});
   showStaff();dirty();
  };
  showBlocks();showStaff();
  $('[data-save]').onclick=async()=>{
   for(const p of people)for(const day of order){
    const list=p.days[day];
    if(list.some((w,i)=>!w.start||!w.end||w.start>=w.end||list.some((other,j)=>i!==j&&other.start<w.end&&other.end>w.start))){
     report('Revisa los turnos de '+p.name+' el '+weekdays[day]+': deben estar completos y no solaparse.',true);return;
    }
   }
   const controls=[...host.querySelectorAll('input,select,button')].filter(el=>!el.disabled);
   controls.forEach(x=>x.disabled=true);report('Guardando…');
   try{
    const result=await cloudAPI('business-schedule-save',{business:b.id,revision:existing.revision,schedule:{blocks,staff:people}});
    const live=find(b.id);if(live)live.bookingSchedule=result.schedule;
    b.bookingSchedule=result.schedule;existing.revision=result.schedule.revision;
    if(host.isConnected&&host.closest('dialog')?.open&&host.id==='jsched-modal')closeModal();
    else report('Disponibilidad guardada.');
    document.dispatchEvent(new CustomEvent('jalo:data-updated'));
    if(data.role==='negocio')window.jaloRefreshBusinessVisible?.().catch(()=>{});
    toast('Disponibilidad guardada');
   }catch(err){report(err.message||'No se pudo guardar. Inténtalo de nuevo.',true);}
   finally{controls.forEach(x=>x.disabled=false);}
  };
 }
 window.jaloScheduleEditor=(id,date=today())=>{
  const b=find(id);
  if(!b||!['negocio','creador'].includes(data.role)||!b.staff?.length)return toast('Agrega profesionales antes de configurar la disponibilidad.');
  modal('<section class="jsched" id="jsched-modal"></section>');
  editor(document.getElementById('jsched-modal'),b,date);
 };
 window.jaloScheduleSummary=(b,date)=>current(b).blocks.filter(x=>x.date===date).map(description).join(' · ');
 // El creador puede editar el horario sin perder el borrador de la ficha.
 const previous=cloudBusinessEditor;
 cloudBusinessEditor=function(id,...args){
  const output=previous(id,...args);
  const form=document.getElementById('cloudbusiness'),b=find(id);
  if(data.role==='creador'&&form&&b?.staff?.length){
   const box=document.createElement('details');box.className='jsched jsched-inline';
   box.innerHTML='<summary>Disponibilidad y profesionales</summary><div></div>';
   form.querySelector('#jb4-week')?.after(box);
   box.ontoggle=()=>{if(box.open&&!box.lastElementChild.hasChildNodes())editor(box.lastElementChild,b,today());};
  }
  return output;
 };
})();
