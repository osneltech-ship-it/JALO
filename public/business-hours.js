/* Añadir después de todos los scripts existentes. */
(() => {
  'use strict';
  const names=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
  const zone='America/Hermosillo';
  const clock='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  function localNow(){
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(p=>[p.type,p.value]));
    return {date:parts.year+'-'+parts.month+'-'+parts.day,day:new Date(Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day))).getUTCDay(),minute:Number(parts.hour)*60+Number(parts.minute)};
  }
  const minute=value=>/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value))?Number(value.slice(0,2))*60+Number(value.slice(3)):null;
  function dayHours(hours,day){
    if(hours?.weekly){const row=hours.weekly[String(day)];if(!row || row.closed)return {closed:true};const open=minute(row.open),close=minute(row.close);return open===null||close===null?null:{open,close,breakStart:minute(row.breakStart),breakEnd:minute(row.breakEnd)};}
    if(!hours || !Array.isArray(hours.days))return null;
    if(!hours.days.map(Number).includes(day))return {closed:true};
    const open=minute(hours.open),close=minute(hours.close);
    return open===null||close===null?null:{open,close};
  }
  function timeLabel(m){return `${m%720<60?12:Math.floor((m%720)/60)}:${String(m%60).padStart(2,'0')} ${m<720?'a. m.':'p. m.'}`;}
  function label(row){return !row?'Sin horario publicado':row.closed?'Cerrado':row.open===row.close?'Abierto 24 horas':`${timeLabel(row.open)} – ${row.breakStart!=null?timeLabel(row.breakStart)+" / "+timeLabel(row.breakEnd)+" – ":""}${timeLabel(row.close)}${row.close<row.open?' · día siguiente':''}`;}
  function status(hours,now){
    const row=dayHours(hours,now.day),previous=dayHours(hours,(now.day+6)%7);
    if(!row)return {text:'Horario por confirmar',kind:'unknown'};
    if(previous && !previous.closed && previous.close<previous.open && now.minute<previous.close)return {text:'Abierto ahora',kind:'open'};
    const open=!row.closed && (row.open===row.close || (row.close>row.open?now.minute>=row.open&&now.minute<row.close:now.minute>=row.open));
    return {text:open && (row.breakStart==null||now.minute<row.breakStart||now.minute>=row.breakEnd)?'Abierto ahora':'Cerrado ahora',kind:open && (row.breakStart==null||now.minute<row.breakStart||now.minute>=row.breakEnd)?'open':'closed'};
  }
  function render(b,expanded){
    const now=localNow(),today=dayHours(b.hours,now.day);
    const blocks=(b.bookingSchedule?.blocks||b.todayBlocks||[]).filter(x=>x.date===now.date);
    const closed=blocks.some(x=>x.full);
    const blocked=closed||blocks.some(x=>now.minute>=minute(x.start)&&now.minute<minute(x.end));
    const state=blocked?{text:'Cerrado ahora',kind:'closed'}:status(b.hours,now);
    const display=closed?'Día no laborable':label(today)+(blocks.length?' · Bloqueado: '+blocks.map(x=>timeLabel(minute(x.start))+' – '+timeLabel(minute(x.end))).join(', '):'');
    return `<details class="jh-hours" ${expanded?'open':''}><summary><span class="jh-clock">${clock}</span><span class="jh-summary"><span class="jh-top"><strong>Horario de hoy</strong><span class="jh-status jh-${state.kind}"><i></i>${esc(state.text)}</span></span><span class="jh-today">${esc(display)}</span></span><svg class="jh-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></summary><div class="jh-week"><span class="jh-week-title">Horario semanal · Navojoa</span>${[1,2,3,4,5,6,0].map(day=>`<div class="jh-day ${day===now.day?'is-today':''}"><span>${names[day]}${day===now.day?'<small>Hoy</small>':''}</span><strong>${esc(label(dayHours(b.hours,day)))}</strong></div>`).join('')}<p>Consulta con el negocio los horarios de días festivos.</p></div></details>`;
  }
  let queued=false;
  function mount(force=false){
    const match=location.hash.match(/^#\/negocio\/([^/?]+)/)||(!location.hash&&window.JALO_ENTRY_BUSINESS?[null,window.JALO_ENTRY_BUSINESS.id]:null),profile=document.querySelector('.jd-profile');
    if(!match||!profile||typeof find!=='function')return;
    let id;try{id=decodeURIComponent(match[1]);}catch{return;}
    const business=find(id);if(!business)return;
    const signature=JSON.stringify([business.hours,business.bookingSchedule?.blocks||business.todayBlocks,localNow()]);
    const existing=profile.querySelector('.jh-hours');
    if(existing && existing.dataset.signature===signature && !force)return;
    const box=document.createElement('div');box.innerHTML=render(business,existing?.open);
    const next=box.firstElementChild;next.dataset.signature=signature;
    if(existing)existing.replaceWith(next);else{const contact=profile.querySelector('.jd-contact');if(contact)contact.after(next);else profile.appendChild(next);}
  }
  const observer=new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;mount();});});
  observer.observe(document.querySelector('#app') || document.body,{childList:true,subtree:true});
  window.addEventListener('hashchange',()=>mount());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)mount();});
  setInterval(()=>{if(!document.hidden)mount();},30000);
  mount();
})();
