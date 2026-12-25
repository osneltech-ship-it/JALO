/* Cargar después de business-pro.js y business-statements.js. */
(() => {
'use strict';
const previousWorkspace=businessWorkspace,previousDashboard=businessDashboard;
let current='resumen',filter='all';
const tabs={resumen:'Mi negocio',agenda:'Mi agenda'};
const business=()=>find(data.currentBusiness) || data.businesses[0];
const bookings=()=>{const b=business();return (data.bookings || []).filter(a=>a.business===b?.id);};
const at=a=>Date.parse(a.startsAt || `${a.date}T${String(a.time).slice(0,5)}:00-07:00`);
const e=esc;
const labels={anticipo:'Esperando anticipo',revision:'Verificar anticipo',confirmada:'Confirmada',completada:'Completada',cancelada:'Cancelada'};
function header(){const b=business();return `<header class="jbp-header jb2-header"><div>${b.logo?`<img src="${e(b.logo)}" alt="Logo de ${e(b.name)}">`:'<span class="jb2-initial">'+e((b.tag || b.name).slice(0,2))+'</span>'}<span><small>${tabs[current] || 'Panel del negocio'}</small><strong>${e(b.name)}</strong><em>${e(b.city || 'Navojoa')}, ${e(b.state || 'Sonora')}</em></span></div><button type="button" id="jbp-share" aria-label="Compartir negocio">${icon('share')}</button></header>`;}
const shortcuts=[
 ['agenda','calendar','Agenda','Consulta y atiende tus citas'],
 ['clientes','user','Mis clientes','Consulta y contacta a tus clientes'],
 ['imagen','spark','Mi imagen','Edita tu perfil público'],
 ['fidelidad','gift','Fidelidad','Consulta visitas y recompensas'],
 ['pagos','bag','Estado de cuenta','Consulta cortes y pagos'],
 ['publicidad','spark','Publicidad','Gestiona promociones y reels'],
 ['comentarios','star','Comentarios','Lee y responde opiniones'],
 ['chat','phone','Soporte','Escribe al equipo de JALO'],
];
function quickLinks(){
 return '<nav class="jb-work-links" aria-label="Herramientas del negocio">'+shortcuts.map(([path,symbol,title,description])=>
  `<a href="#/negocio-panel/${path}"><span class="jb-work-icon" aria-hidden="true">${icon(symbol)}</span><span><strong>${title}</strong><small>${description}</small></span><span class="jb-work-arrow" aria-hidden="true">›</span></a>`
 ).join('')+'</nav>';
}
function nextAppointments(){
 const next=bookings().filter(a=>['confirmada','revision','anticipo'].includes(a.status)&&at(a)>=Date.now()).sort((a,b)=>at(a)-at(b)).slice(0,3);
 return next.map(compactAppointment).join('') || '<p class="jb2-simple-empty">Todavía no tienes próximas citas.</p>';
}
function businessPicker(){
 if(data.businesses.length<2)return '';
 return `<label class="jb-work-picker">Negocio<select id="jb-work-business">${data.businesses.map(b=>`<option value="${e(b.id)}" ${b.id===business().id?'selected':''}>${e(b.name)}</option>`).join('')}</select></label>`;
}
function bindBusinessPicker(content,tab){
 const picker=content.querySelector('#jb-work-business');
 if(!picker)return;
 picker.value=business().id;
 picker.onchange=()=>{
  data.currentBusiness=picker.value;
  businessWorkspace(tab,picker.value).catch(cloudError);
 };
}
function statusNote(){const b=business();if(b.setupPending)return '<p class="jb2-warning">Completa tu perfil en Imagen del negocio para publicar y recibir citas.</p>';if(b.approved===false)return '<p class="jb2-warning">Tu negocio está pendiente de aprobación.</p>';return isBlocked(b)?'<p class="jb2-warning">El negocio está suspendido para clientes. Puedes consultar tus citas y regularizarlo en Estado de cuenta.</p>':'';}
// Sólo en memoria y sólo dentro de Mi agenda. No insertar en data.bookings.
const tradeleId='negocio-38de0e4f-34a3-4a07-8e12-960953f668ea';
let reception=null,requestId=0,busyKey='',lastPoll=0;
const contextKey=()=>data.role==='negocio'&&business()?.id===tradeleId&&current==='agenda'?
 [data.me?.id||data.profile?.id||'',tradeleId,selectedBusinessDate||today()].join('|'):'';
async function pollReception(force=false){
 const key=contextKey();
 if(!key||!document.querySelector('.jb2-agenda')||document.hidden||navigator.onLine===false){
  if(!key||!document.querySelector('.jb2-agenda')){requestId++;reception=null;busyKey='';}
  return;
 }
 if(busyKey===key||(!force&&Date.now()-lastPoll<11000))return;
 const id=++requestId,day=selectedBusinessDate||today();
 lastPoll=Date.now();busyKey=key;
 let next;
 try{
  const result=await cloudAPI('tradele-agenda',{business:tradeleId,date:day});
  next={key,items:result.items||[],review:result.review||[],notice:result.notice||''};
 }catch{
  next={key,items:reception?.key===key?reception.items:[],review:[],
   notice:'No se pudo actualizar el Excel. Reintentando automáticamente.'};
 }
 if(requestId!==id)return;
 busyKey='';
 if(key!==contextKey()||!document.querySelector('.jb2-agenda')||document.hidden)return;
 const changed=JSON.stringify(next)!==JSON.stringify(reception);
 reception=next;
 if(changed)renderAgenda();
}
if(typeof setInterval==='function')setInterval(()=>pollReception(),15000);
document.addEventListener?.('visibilitychange',()=>{if(!document.hidden)pollReception(true);});
window.addEventListener?.('online',()=>pollReception(true));
function compactAppointment(a){
 if(a.fromExcel)return `<article class="jb2-appointment" data-item-id="appointment-${e(a.id)}"><div class="jb2-time"><strong>${e(a.time)}</strong><small>60 min</small></div><div class="jb2-appt-body"><div class="jb2-appt-title"><h3>${e(a.name)}</h3><span class="jb2-status ${a.review?'is-pending':''}">${a.review?'Revisar':'Excel · Recepción'}</span></div><div class="jb2-appt-meta"><span>${e(a.staff)}</span><span>Sin teléfono</span></div></div></article>`;
 return `<article class="jb2-appointment" data-item-id="appointment-${e(a.id)}"><div class="jb2-time"><strong>${e(String(a.time).slice(0,5))}</strong><small>${e(current==='resumen'?a.date:a.duration?`${a.duration} min`:a.date)}</small></div><div class="jb2-appt-body"><div class="jb2-appt-title"><h3>${e(a.name || 'Cliente')}</h3><span class="jb2-status ${a.status==='cancelada'?'is-cancelled':a.status==='completada'?'is-completed':['anticipo','revision'].includes(a.status)?'is-pending':''}">${e(a.status==='revision'&&a.mode==='domicilio'&&!a.depositCents?'Domicilio por confirmar':labels[a.status] || a.status)}</span></div><p>${e(a.service)}${a.mode==='domicilio'?' · A domicilio':''}</p>${a.mode==='domicilio'&&a.homeAddress?`<details class="jb2-notes"><summary>Dirección del servicio</summary><p>${e(a.homeAddress)}</p></details>`:''}<div class="jb2-appt-meta"><span>${e(a.staff || 'Profesional')}</span><strong>${money(Number(a.price || 0))}</strong></div>${a.notes?`<details class="jb2-notes"><summary>Indicaciones del cliente</summary><p>${e(a.notes)}</p></details>`:''}<div class="jb2-appt-actions"><button type="button" data-contact="${e(a.id)}">${icon('phone')} Contactar</button>${a.status==='revision'&&a.mode==='domicilio'&&!a.depositCents?`<button type="button" onclick="jaloHomeReview('${e(a.id)}',true)">Confirmar domicilio</button><button type="button" onclick="jaloHomeReview('${e(a.id)}',false)">Rechazar solicitud</button>`:a.status==='revision'?`<button type="button" onclick="jaloDepositReview('${e(a.id)}')">Revisar y confirmar anticipo</button>`:''}${a.status==='confirmada'?`<button type="button" data-edit="${e(a.id)}">Editar cita</button><button type="button" class="jb2-complete" data-complete="${e(a.id)}">Completar visita</button><button type="button" class="jb2-cancel" data-cancel="${e(a.id)}">Cancelar</button>`:''}</div></div></article>`;}
function bindAppointments(host){for(const [selector,fn] of [['data-edit',jaloEditAppointment],['data-contact',contactClient],['data-complete',complete],['data-cancel',cancelBooking]])host.querySelectorAll(`[${selector}]`).forEach(button=>button.onclick=()=>fn(button.getAttribute(selector)));}
function renderAgenda(){
 if(data.role!=='negocio' || !business())return;current='agenda';
 const content=document.querySelector('.content');if(!content)return;
 const key=contextKey();
 const external=key&&reception?.key===key?reception:null;
 if(!key){reception=null;requestId++;busyKey='';}
 const hint=key&&!external?'Consultando Excel…':external?.review.length?'Revisar Excel: '+external.review.join(', '):external?.notice||'';
 const day=selectedBusinessDate || today(),all=bookings().filter(a=>a.date===day).concat(external?.items||[]).sort((a,b)=>String(a.time).localeCompare(String(b.time))),list=all.filter(a=>filter==='all'||(filter==='pending'?['anticipo','revision'].includes(a.status):a.status===filter));
 const title=new Date(day+'T12:00:00-07:00').toLocaleDateString('es-MX',{timeZone:'America/Hermosillo',weekday:'long',day:'numeric',month:'long',year:'numeric'});
 window.jaloMorph(content,header()+businessPicker()+`<section class="jb2-agenda">${statusNote()}${hint?`<p class="jb2-modal-note" role="status">${e(hint)}</p>`:``}<div class="jb2-agenda-toolbar"><div><strong>${e(title)}</strong><span>${all.filter(a=>a.status!=='cancelada').length} citas activas</span></div><div class="jb-work-date"><button type="button" class="secondary" id="jb-prev-week" aria-label="Semana anterior">‹</button><button type="button" class="secondary" id="jb-work-today">Hoy</button><label class="jb2-date">${icon('calendar')}<input type="date" id="jb2-date" aria-label="Elegir fecha" value="${e(day)}"></label><button type="button" class="secondary" id="jb-next-week" aria-label="Semana siguiente">›</button></div></div><div class="jsched-entry"><div><strong>${e(window.jaloScheduleSummary?.(business(),day)||'Disponibilidad')}</strong><small>Bloqueos y horarios por profesional</small></div><button type="button" id="jsched-open">Configurar</button></div><div class="jb2-week" aria-label="Días de la agenda">${Array.from({length:7},(_,i)=>{const d=shiftDate(day,i-3),count=bookings().filter(a=>a.date===d&&a.status!=='cancelada').length;return `<button type="button" data-day="${d}" ${d===day?'aria-current="date"':''}><small>${e(new Date(d+'T12:00:00-07:00').toLocaleDateString('es-MX',{timeZone:'America/Hermosillo',weekday:'short'}))}</small><strong>${Number(d.slice(-2))}</strong><i class="${count?'has-bookings':''}" aria-label="${count} citas"></i></button>`;}).join('')}</div><div class="jb2-filter" aria-label="Filtrar citas">${[['all','Todas'],['pending','Pendientes'],['confirmada','Confirmadas'],['completada','Completadas'],['cancelada','Canceladas']].map(([key,label])=>`<button type="button" data-status="${key}" aria-pressed="${filter===key}">${label}</button>`).join('')}</div><div class="jb2-agenda-list">${list.map(compactAppointment).join('') || '<div class="jb2-empty">'+icon('calendar')+'<strong>No hay citas para esta selección</strong><span>Elige otro día o cambia el filtro.</span></div>'}</div></section>`);
 bindBusinessPicker(content,current);
 document.getElementById('jbp-share').onclick=()=>shareBusiness(business().id);
 document.getElementById('jsched-open').onclick=()=>window.jaloScheduleEditor(business().id,day);
 document.getElementById('jb-work-today').onclick=()=>{selectedBusinessDate=today();renderAgenda();};
 document.getElementById('jb-prev-week').onclick=()=>{selectedBusinessDate=shiftDate(day,-7);renderAgenda();};
 document.getElementById('jb-next-week').onclick=()=>{selectedBusinessDate=shiftDate(day,7);renderAgenda();};
 document.getElementById('jb2-date').onchange=event=>{if(!event.target.value)return;selectedBusinessDate=event.target.value;renderAgenda();};
 content.querySelectorAll('[data-day]').forEach(button=>button.onclick=()=>{selectedBusinessDate=button.dataset.day;renderAgenda();});
 content.querySelectorAll('[data-status]').forEach(button=>button.onclick=()=>{filter=button.dataset.status;renderAgenda();});bindAppointments(content);
 if(key&&!external)pollReception(true);
}
function renderSummary(){
 if(data.role!=='negocio' || !business())return;current='resumen';
 const content=document.querySelector('.content');if(!content)return;
 const metrics=[...content.querySelectorAll('.wf-stat')].map(card=>({title:card.querySelector('span')?.textContent || '',value:card.querySelector('strong')?.textContent || '0',hint:card.querySelector('small')?.textContent || ''}));
 if(!metrics.length)return;
 const balance=content.querySelector('#jbp-summary')?.innerHTML || '';
 window.jaloMorph(content,header()+businessPicker()+`<section class="jb2-overview">${statusNote()}<section class="jb21-today"><div><small>TU NEGOCIO HOY</small><h2>Tu día, bajo control</h2><p>Consulta tus próximas visitas y administra tu negocio.</p></div><div class="jb21-counts">${[["Citas",bookings().filter(a=>a.date===today()&&a.status!=="cancelada").length],["Confirmadas",bookings().filter(a=>a.date===today()&&a.status==="confirmada").length],["Completadas",bookings().filter(a=>a.date===today()&&a.status==="completada").length]].map(([label,count])=>`<a href="#/negocio-panel/agenda"><strong>${count}</strong><span>${label}</span></a>`).join("")}</div></section><section class="jb2-settings-card"><div><strong>Anticipos de reservaciones</strong><small>Configura el porcentaje y los datos bancarios.</small></div><button type="button" class="secondary full" onclick="jaloDepositSettings('${e(business().id)}')">Configurar anticipos</button><button type="button" class="secondary full" onclick="jaloDeviceSettings()">Notificaciones y ubicación</button><button type="button" class="secondary full" id="jsched-summary">Disponibilidad y profesionales</button></section>${quickLinks()}<div class="jb-work-overview-grid"><section class="jb2-next"><div class="jb-work-section-head"><h2>Próximas visitas</h2><a href="#/negocio-panel/agenda">Ver agenda</a></div><div id="jb-work-next">${nextAppointments()}</div></section><div class="jb-work-activity"><div class="jb2-overview-toolbar"><span>Actividad del negocio</span><label><span class="jb2-sr">Mes de estadísticas</span><span class="jb21-month-picker"><span aria-hidden="true">${e(workflowState.month.slice(5,7)+"/"+workflowState.month.slice(0,4))}</span><input type="month" id="jb2-month" aria-label="Mes de estadísticas" value="${e(workflowState.month)}"></span></label></div><div class="jb2-metrics">${metrics.map((m,i)=>`<article><span>${e(m.title)}</span><strong>${e(m.value)}</strong><small>${e(m.hint)}</small><i aria-hidden="true">${icon(i<2?'user':i===4?'calendar':'check')}</i></article>`).join('')}</div><div class="jbp-summary jb2-balance" id="jbp-summary">${balance}</div></div></div><div class="jb2-walkin"><div><strong>Atención sin cita</strong><span>Registra una visita presencial adicional.</span></div><button type="button" id="jb2-walkin">Registrar</button></div></section>`);
 bindBusinessPicker(content,current);
 document.getElementById('jbp-share').onclick=()=>shareBusiness(business().id);

 document.getElementById('jsched-summary').onclick=()=>window.jaloScheduleEditor(business().id);
 document.getElementById('jb2-month').onchange=event=>{if(!event.target.value)return;workflowState.month=event.target.value;event.target.parentElement.firstElementChild.textContent=workflowState.month.slice(5,7)+"/"+workflowState.month.slice(0,4);window.jaloRefreshBusinessVisible().catch(cloudError);};
 document.getElementById('jb2-walkin').onclick=()=>{modal('<h2>Registrar visitas sin cita</h2><p class="jb2-modal-note">No incluyas visitas que ya completaste desde la agenda.</p><label>Cantidad<input id="wfwalkins" type="number" min="1" max="100" value="1" required></label><label>Fecha<input id="wfwalkindate" type="date" value="'+e(today())+'" required></label><button type="button" class="primary full" id="jb2-save-walkin">Registrar visitas</button>');document.getElementById('jb2-save-walkin').onclick=async()=>{const count=Number(document.getElementById('wfwalkins').value);if(!Number.isInteger(count)||count<1||count>100||!document.getElementById('wfwalkindate').value)return toast('Revisa cantidad y fecha.');const button=document.getElementById('jb2-save-walkin');button.disabled=true;try{await wf('walkin',{business:business().id,quantity:count,date:document.getElementById('wfwalkindate').value});closeModal();await businessWorkspace('resumen');toast('Visitas registradas');}catch(error){cloudError(error);if(button.isConnected)button.disabled=false;}};};bindAppointments(content);
}
businessWorkspace=async function(tab='resumen',id=null){const hash=location.hash;const result=await previousWorkspace(tab,id);if(data.role==='negocio'&&location.hash===hash){if(tab==='agenda')renderAgenda();else if(tab==='resumen')renderSummary();}return result;};
businessDashboard=function(tab='resumen'){const result=previousDashboard(tab);if(data.role==='negocio' && tab==='agenda'){if(result?.then)result.then(renderAgenda).catch(cloudError);else renderAgenda();}return result;};
window.jaloOpenAgendaAppointment=async function(id){
 await refreshCloud(false);
 if(data.role!=='negocio')throw Error('Inicia sesión con la cuenta del negocio.');
 const a=data.bookings.find(x=>x.id===id);
 if(!a||!data.businesses.some(b=>b.id===a.business))throw Error('Esta cita no está disponible en tu cuenta.');
 data.currentBusiness=a.business;selectedBusinessDate=a.date;filter='all';
 history.replaceState(null,'','#/negocio-panel/agenda');
 await businessWorkspace('agenda',a.business);
 const item=[...document.querySelectorAll('[data-item-id]')].find(x=>x.dataset.itemId==='appointment-'+id);
 if(item){item.classList.add('jb2-highlight');item.scrollIntoView({block:'center',behavior:'smooth'});}
};
window.jaloRefreshBusinessVisible=async function(){
 if(document.querySelector('dialog[open]'))return;
 const tab=location.hash.split('/')[2] || 'resumen';
 if(tab==='agenda'&&document.querySelector('.jb2-agenda'))renderAgenda();
 if(tab==='resumen'){
  const id=business()?.id,month=workflowState.month,section=document.querySelector('.jb2-overview');
  if(!id||!section)return;
  const r=await wf('workspace',{business:id,month});
  if(!section.isConnected||business()?.id!==id||workflowState.month!==month)return;
  const values=[r.stats.profileViews,r.stats.uniqueVisitors,r.stats.monthAppointments,r.stats.physicalVisits,r.stats.averageSeconds+' s',r.stats.cancelled];
  document.querySelectorAll('.jb2-metrics article>strong').forEach((node,i)=>{if(node.textContent!==String(values[i]))node.textContent=values[i];});
  const host=section.querySelector('#jb-work-next');
  if(host){window.jaloMorph(host,nextAppointments());bindAppointments(host);}
 }
};
// Ocultar la navegación superior en todos los apartados, sin alterar la inferior.
const css=document.createElement('style');css.textContent='.jalo-business-pro .content .jbp-nav,.jalo-business-pro .content .wf-tabs,.jalo-business-pro .content .subnav{display:none!important}';document.head.appendChild(css);
if(data.role==='negocio' && location.hash.includes('negocio-panel')){const tab=location.hash.split('/')[2] || 'resumen';if(tab==='agenda')renderAgenda();else if(tab==='resumen')businessWorkspace(tab).catch(cloudError);}
})();
