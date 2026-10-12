/* Cargar después de business-detail.js */
(() => {
  'use strict';
  confirm=function(id){
    const a=(data.bookings || []).find(x=>x.id===id);if(!a)return notFound();
    if(isGuest())return needAccount();
    shell(`<section class="jp-confirm"><div class="jp-confirm-heading"><span>${icon('check')}</span><div><h1>${a.status==='cancelada'?'Tu cita fue cancelada':a.status==='completada'?'Tu visita está completada':'Tu cita está confirmada'}</h1><p>${esc(a.businessName || find(a.business)?.name || '')}</p></div></div><div class="jp-confirm-service"><strong>${esc(a.service)}</strong><span>${esc(prettyDate(a.date))} · ${esc(String(a.time).slice(0,5))}</span>${a.staff?`<small>Con ${esc(a.staff)}</small>`:''}</div><div class="jp-confirm-payment"><span>Pago en efectivo en el local</span><strong>${money(Number(a.price))}</strong></div>${a.notes?`<p class="jp-notes">${esc(a.notes)}</p>`:''}<div class="jp-confirm-actions"><a class="primary" href="#/citas">Ver mis citas</a>${a.status==='confirmada'?`<button class="secondary" id="jp-calendar" type="button">${icon('calendar')} Añadir al calendario</button>`:''}</div><a class="jp-business-link" href="#/negocio/${encodeURIComponent(a.business)}">Ver negocio →</a></section>`,'citas');
    const calendarButton=document.querySelector('#jp-calendar');
    if(calendarButton)calendarButton.onclick=()=>{
      modal('<h2>Añadir tu cita</h2><p class="jp-muted">Elige dónde guardar esta reservación.</p><div class="jp-calendar-options"><button id="jp-google" class="primary full">Google Calendar</button><button id="jp-device" class="secondary full">Calendario del teléfono · archivo .ics</button></div>');
      document.querySelector('#jp-google').onclick=async()=>{closeModal();try{await googleCalendar(id);}catch(error){cloudError(error);}};
      document.querySelector('#jp-device').onclick=()=>{try{downloadCalendar(id);closeModal();}catch(error){cloudError(error);}};
    };
  };
  reportFromBusiness=function(id){location.hash=`#/denuncias/${encodeURIComponent(id)}`;};
  clientReports=function(){
    if(isGuest())return needAccount();
    const [page,encoded]=location.hash.replace(/^#\/?/,'').split('/');
    const fixedId=page==='denuncias' && encoded?decodeURIComponent(encoded):'';
    const fixed=fixedId?find(fixedId):null;
    if(fixedId && !fixed)return notFound();
    shell(`<section class="jp-reports"><div class="jp-page-heading"><h1>Reportar un negocio</h1><p>Cuéntanos qué ocurrió. Tu reporte lo revisa JALO.</p></div><form id="jp-report-form" class="jp-report-card">${fixed?`<div class="jp-report-business">${fixed.logo?`<img src="${esc(fixed.logo)}" alt="">`:'<span>◇</span>'}<div><small>Negocio que estás reportando</small><strong>${esc(fixed.name)}</strong><p>${esc(fixed.address || '')}</p></div><span aria-label="Negocio seleccionado">✓</span></div>`:`<label>Negocio<select name="business" required>${data.businesses.map(b=>`<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('')}</select></label>`}<label>Motivo<select name="reason" required>${['Negocio falso','Actividad ilícita','Contenido inapropiado','Otro'].map(v=>`<option>${v}</option>`).join('')}</select></label><label>Describe lo sucedido<textarea name="description" required minlength="15" maxlength="1500" rows="4" placeholder="Escribe los detalles que nos ayuden a revisar el caso."></textarea></label><small class="jp-muted">El reporte es privado y no se publica como comentario del negocio.</small><button class="primary full" type="submit" ${!fixed && !data.businesses.length?'disabled':''}>Enviar reporte</button></form><section class="jp-report-history"><h2>Mis reportes</h2>${(data.reports || []).map(r=>`<article><div><strong>${esc(find(r.business_id)?.name || 'Negocio')}</strong><span>${esc(r.reason)}</span></div><small>${esc(r.status)}</small></article>`).join('') || '<p class="jp-muted">Todavía no has enviado reportes.</p>'}</section></section>`,'denuncias');
    const form=document.querySelector('#jp-report-form');
    form.onsubmit=async event=>{event.preventDefault();const button=event.submitter;button.disabled=true;try{
      await cloudAPI('business-report',{business:fixed?fixed.id:form.elements.business.value,reason:form.elements.reason.value,description:form.elements.description.value.trim()});
      await refreshCloud(false);clientReports();toast('Tu reporte fue enviado a JALO.');
    }catch(error){cloudError(error);button.disabled=false;}};
  };
  clientLoyalty=function(){
    if(isGuest())return needAccount();
    const own=(data.bookings || []).filter(a=>a.userId===data.me.id || a.customerKey===data.me.id);
    const list=(data.businesses || []).filter(b=>b.reward && own.some(a=>a.business===b.id && a.status!=='cancelada'));
    shell(`<section class="jp-loyalty-page"><div class="jp-page-heading"><h1>Tu fidelidad tiene recompensa</h1><p>Tus visitas, tus beneficios.</p></div><div class="jp-loyalty-grid">${list.map(b=>{
      const goal=Math.max(1,Math.trunc(Number(b.goal)||1)),count=Math.max(0,Math.trunc(Number(balanceFor(data.me.id,b.id))||0));
      const progress=Math.min(count,goal),percent=Math.round(progress/goal*100);
      return `<article class="jp-loyalty-card"><div class="jp-loyalty-head"><div class="jp-loyalty-logo">${b.logo?`<img src="${esc(b.logo)}" alt="">`:esc(b.tag || b.name.slice(0,2))}</div><div><small>${esc(b.cat)}</small><h2>${esc(b.name)}</h2></div><span>${count>=goal?'Lista para canjear':'JALO'}</span></div><div class="jp-loyalty-reward"><small>Tu recompensa</small><strong>${esc(b.reward)}</strong></div><div class="jp-loyalty-stamps">${Array.from({length:Math.min(goal,24)},(_,i)=>`<span class="${i<progress?'is-filled':''}" aria-label="Sello ${i+1}${i<progress?' conseguido':''}">${i<progress?'✓':i+1}</span>`).join('')}</div><div class="jp-loyalty-progress" role="progressbar" aria-label="Progreso hacia la recompensa" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${progress}"><span style="width:${percent}%"></span></div><div class="jp-loyalty-foot"><strong>${count} / ${goal} sellos</strong><span>${count>=goal?'Consulta el canje en el negocio':`Te faltan ${goal-count}`}</span></div><a href="#/negocio/${encodeURIComponent(b.id)}">Reservar otra visita →</a></article>`;
    }).join('') || '<div class="jp-empty"><strong>Tu primera recompensa empieza con una visita</strong><p>Reserva en un negocio con fidelidad activada.</p><a class="primary" href="#/">Explorar negocios</a></div>'}</div><p class="jp-loyalty-note">Los sellos se añaden cuando el negocio marca tu visita como completada.</p></section>`,'fidelidad');
  };
  let loyaltyBusy=false;
  setInterval(async()=>{
    if(document.hidden || loyaltyBusy || !cloudReady || isGuest() || data.role!=='cliente' || location.hash!=='#/fidelidad' || document.querySelector('#modal[open]'))return;
    loyaltyBusy=true;try{const y=window.scrollY;await refreshCloud(false);if(location.hash==='#/fidelidad'){document.dispatchEvent(new CustomEvent('jalo:data-updated'));}}catch{}finally{loyaltyBusy=false;}
  },15000);
  if(document.querySelector('.client-content'))route();
})();
