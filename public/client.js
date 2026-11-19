'use strict';
// JALO 2.0 · Recorridos de cliente. Las autorizaciones siguen en la API.
const clientBaseRoute=route, clientBaseShell=shell, clientBaseBusiness=business, clientBaseNotifications=notifications;
const clientState={search:'',category:'Todos',colony:'',min:'',max:'',open:false,sort:'name',page:1,receiptStart:'',receiptEnd:'',receiptSearch:'',receiptPage:1};
const isGuest=()=>!data.me||data.me.guest===true;
const isPreview=()=>window.JALO_PREVIEW===true;
function needAccount(){modal(`<div class="access-state">${icon('user')}<h2>Tu próximo lugar te espera</h2><p>Inicia sesión para conocer el negocio completo, reservar y disfrutar de tus beneficios.</p><button class="primary full" onclick="cloudLogin()">Iniciar sesión</button><button class="secondary full" onclick="cloudSignup('cliente')">Crear cuenta</button></div>`);}
const customerNav=[['','home','Explorar'],['ofertas','spark','Ofertas'],['citas','calendar','Mis citas'],['fidelidad','gift','Fidelidad'],['perfil','user','Mi cuenta']];
function supportHTML(){return `<div class="support-links"><a href="tel:6421507130">${icon('phone')}642 150 7130</a><a href="mailto:osneltech@gmail.com">${icon('bell')}osneltech@gmail.com</a></div>`;}
shell=function(body,active=''){
 if(data.role!=='cliente')return clientBaseShell(body,active);
 const menu=[...customerNav,['comprobantes','bag','Comprobantes'],['denuncias','settings','Denuncias'],['soporte','phone','Soporte']];
 $('#app').innerHTML=`<div class="client-layout"><aside class="client-sidebar"><a href="#/" class="client-brand"><img src="logo-jalo.png" alt="JALO"></a><span class="city-label">NAVOJOA · SONORA</span><nav aria-label="Principal">${menu.map(([r,i,t])=>`<a class="${active===r?'selected':''}" href="#/${r}">${icon(i)}${t}</a>`).join('')}</nav><div class="client-side-foot"><p>${isGuest()?'Exploras como invitado':esc(data.profile.firstName||data.profile.name||'Mi cuenta')}</p><button class="text-link" onclick="${isGuest()?'cloudLogin()':'logoutCloud()'}">${isGuest()?'Iniciar sesión':'Cerrar sesión'}</button><a class="preview-link" href="preview.html">Revisar las tres vistas · provisional</a></div></aside><main class="client-main"><header class="client-top"><a class="client-brand" href="#/"><img src="logo-jalo.png" alt="JALO"></a><span class="client-city">${icon('pin')} Navojoa</span><div class="client-top-actions"><button aria-label="Notificaciones" onclick="notifications()">${icon('bell')}${data.notices?.length?'<span class="notification-dot"></span>':''}</button><button aria-label="Mi cuenta" onclick="${isGuest()?'cloudLogin()':"location.hash='/perfil'"}">${data.profile.avatar?`<img class="mini-avatar" src="${esc(data.profile.avatar)}" alt="Mi foto">`:icon('user')}</button></div></header>${isPreview()?previewToolbar():''}<section class="content client-content">${body}</section><footer class="client-footer"></footer></main><nav class="client-bottom" aria-label="Navegación móvil">${customerNav.map(([r,i,t])=>`<a class="${active===r?'selected':''}" href="#/${r}">${icon(i)}<span>${t}</span></a>`).join('')}</nav></div>`;
};
function previewToolbar(){return `<div class="preview-toolbar"><span>VISTA PROVISIONAL · datos de muestra · sin cambios reales</span><div>${[['cliente','Cliente'],['invitado','Invitado'],['negocio','Negocio'],['creador','Creador']].map(([r,t])=>`<button onclick="previewRole('${r}')">${t}</button>`).join('')}<a href="./">Salir</a></div></div>`;}
function minPrice(b){return b.services?.length?Math.min(...b.services.map(s=>Number(s.price))):null;}
function clientCard(b){const price=minPrice(b);return `<article class="market-card"><a class="market-cover" style="background:${esc(b.bg||'#123c2b')}" href="#/negocio/${esc(b.id)}" aria-label="Ver ${esc(b.name)}">${b.banner?`<img src="${esc(b.banner)}" alt="${esc(b.name)}" loading="lazy">`:'<span class="cover-lines"></span>'}<span class="market-logo">${b.logo?`<img src="${esc(b.logo)}" alt="Logo">`:esc(b.tag||b.name.slice(0,2))}</span></a><div class="market-info"><span class="market-category">${esc(b.cat)}</span><a class="market-name" href="#/negocio/${esc(b.id)}">${esc(b.name)}</a><p>${esc(b.address||'Navojoa, Sonora')}</p>${isGuest()?'<span class="market-guest">Conoce más al iniciar sesión</span>':`<div class="market-price">${price!==null?`Desde <strong>${money(price)}</strong>`:'Consulta servicios'}</div><div class="market-tags">${b.reward?'<span>Fidelidad</span>':''}${businessIsOpen(b)?'<span class="open-tag">Abierto</span>':''}</div>`}</div></article>`;}
function clientHome(){
 const cats=['Todos',...new Set(data.businesses.map(b=>b.cat))];
 shell(`<div class="market-welcome"><div><h1>Tu próxima cita, cerca de ti.</h1><p>Encuentra servicios en Navojoa y elige tu horario.</p></div><span class="welcome-symbol">${icon('spark')}</span></div><form class="market-search" id="clientsearchform">${icon('search')}<input id="clientsearch" type="search" placeholder="¿Qué servicio buscas?" value="${esc(clientState.search)}" aria-label="Buscar negocios"><button aria-label="Buscar">${icon('search')}</button></form><div class="market-categories">${cats.map(c=>`<button class="${c===clientState.category?'selected':''}" data-client-category="${esc(c)}">${icon(categoryIcon(c))}${esc(c)}</button>`).join('')}</div><div class="market-filter-top"><button class="filter-toggle" onclick="$('#advancedfilters').classList.toggle('expanded')">${icon('settings')} Filtros</button><button class="filter-toggle" onclick="clientNearby()">${icon('pin')} Cerca de mí</button><select id="clientsort" aria-label="Orden"><option value="name">Nombre</option><option value="price">Menor precio</option><option value="distance">Más cercanos</option></select></div><div id="advancedfilters" class="advanced-filters"><label>Colonia o dirección<input id="clientcolony" value="${esc(clientState.colony)}" placeholder="Centro, Reforma…"></label>${isGuest()?'<p>Inicia sesión para filtrar por precio y horarios.</p>':`<label>Precio mínimo<input id="clientmin" type="number" min="0" value="${clientState.min}" placeholder="MXN"></label><label>Precio máximo<input id="clientmax" type="number" min="0" value="${clientState.max}" placeholder="MXN"></label><label class="inline-check"><input id="clientopen" type="checkbox" ${clientState.open?'checked':''}>Abiertos ahora</label>`}</div><div class="market-section-head"><h2>Negocios para ti</h2><span id="clientcount"></span></div><div id="clientresults" class="market-grid"></div><div class="reward-teaser">${icon('gift')}<div><strong>Las visitas se convierten en beneficios</strong><p>Descubre tus tarjetas de fidelidad.</p></div><a href="#/fidelidad">Ver tarjetas →</a></div>`);
 $('#clientsearch').oninput=e=>{clientState.search=e.target.value;clientState.page=1;clientResults();};$('#clientsearchform').onsubmit=e=>{e.preventDefault();clientResults();};
 document.querySelectorAll('[data-client-category]').forEach(el=>el.onclick=()=>{clientState.category=el.dataset.clientCategory;clientState.page=1;clientHome();});
 $('#clientsort').value=clientState.sort;$('#clientsort').onchange=e=>{clientState.sort=e.target.value;clientResults();};
 for(const [id,key] of [['clientcolony','colony'],['clientmin','min'],['clientmax','max']]){const el=$('#'+id);if(el)el.oninput=e=>{clientState[key]=e.target.value;clientState.page=1;clientResults();};}
 if($('#clientopen'))$('#clientopen').onchange=e=>{clientState.open=e.target.checked;clientResults();};clientResults();
}
function clientResults(){
 let list=data.businesses.filter(b=>!isBlocked(b)&&(clientState.category==='Todos'||b.cat===clientState.category)&&normalized([b.name,b.cat,...(b.services||[]).map(s=>s.name)].join(' ')).includes(normalized(clientState.search))&&normalized(b.address||'').includes(normalized(clientState.colony)));
 if(!isGuest())list=list.filter(b=>{
   const price=minPrice(b);
   return (!clientState.open||businessIsOpen(b)) &&
     ((!clientState.min&&!clientState.max) || (price!==null &&
       (!clientState.min||price>=Number(clientState.min)) &&
       (!clientState.max||price<=Number(clientState.max))));
 });
 if(nearbyMode&&nearbyPosition)list=list.filter(b=>b.lat!=null&&b.lng!=null&&kmBetween(nearbyPosition,b)<=radiusKm);
 list.sort(clientState.sort==='price'?(a,b)=>(minPrice(a)??Infinity)-(minPrice(b)??Infinity):clientState.sort==='distance'&&nearbyPosition?(a,b)=>(a.lat==null?Infinity:kmBetween(nearbyPosition,a))-(b.lat==null?Infinity:kmBetween(nearbyPosition,b)):(a,b)=>a.name.localeCompare(b.name,'es'));
 $('#clientcount').textContent=list.length+' resultados';$('#clientresults').innerHTML=list.length?list.slice(0,clientState.page*12).map(clientCard).join('')+(list.length>clientState.page*12?'<button class="secondary load-more" onclick="clientState.page++;clientResults()">Ver más negocios</button>':''):`<div class="client-empty">${icon('search')}<h3>${data.businesses.length?'No encontramos coincidencias':'Tu ciudad estará aquí'}</h3><p>${data.businesses.length?'Prueba otra búsqueda o ajusta tus filtros.':'Los negocios aparecerán cuando sean publicados.'}</p><button class="text-link" onclick="resetClientFilters()">Restablecer búsqueda</button></div>`;
}
function resetClientFilters(){Object.assign(clientState,{search:'',category:'Todos',colony:'',min:'',max:'',open:false,page:1});nearbyMode=false;clientHome();}
function clientNearby(){if(isGuest())return needAccount();if(!navigator.geolocation)return toast('Ubicación no disponible');navigator.geolocation.getCurrentPosition(p=>{nearbyPosition={lat:p.coords.latitude,lng:p.coords.longitude};nearbyMode=true;clientState.sort='distance';clientHome();},()=>toast('Activa el permiso de ubicación para buscar cerca de ti.'));}
function clientHeading(title,description){return `<div class="client-page-heading"><span class="eyebrow">MI JALO</span><h1>${title}</h1><p>${description}</p></div>`;}
function clientOffers(){shell(clientHeading('Algo bueno para ti','Consulta las condiciones de cada oferta con el negocio. Antes de confirmar verás el precio registrado para tu cita.')+`<div class="offer-grid">${(data.offers||[]).map(o=>{const b=find(o.business_id);return `<article class="offer-card"><div class="offer-discount">${o.discount?o.discount+'%':'OFERTA'}</div><span class="market-category">${esc(b?.name||'Negocio')}</span><h2>${esc(o.title)}</h2><p>${esc(o.description)}</p><span class="small">Hasta ${esc(o.ends_on)}</span><a class="primary" href="#/negocio/${esc(o.business_id)}">Ver negocio</a></article>`;}).join('')||'<div class="client-empty"><h3>Aún no hay ofertas disponibles</h3><p>Vuelve pronto para descubrir nuevas promociones.</p></div>'}</div>`,'ofertas');}
function clientLoyalty(){const list=data.businesses.filter(b=>b.reward&&data.bookings.some(a=>a.business===b.id&&a.status!=='cancelada'));
 shell(clientHeading('Cada visita cuenta','Tus tarjetas de los negocios donde ya reservaste.')+`<div class="loyalty-grid">${list.map(b=>{const n=balanceFor(data.me.id,b.id);return `<article class="customer-loyalty"><span class="eyebrow">${esc(b.cat)}</span><h2>${esc(b.name)}</h2><p>${esc(b.reward)}</p><div class="loyalty-stamps">${Array.from({length:b.goal},(_,i)=>`<span class="${i<n?'filled':''}">${i<n?icon('check'):i+1}</span>`).join('')}</div><strong>${n} / ${b.goal} sellos</strong><p class="small">Los sellos se añaden cuando el negocio completa tu visita.</p><a href="#/negocio/${esc(b.id)}">Volver al negocio →</a></article>`;}).join('')||'<div class="client-empty"><h3>Tu primera tarjeta comienza con una cita</h3><p>Reserva en un negocio que tenga fidelidad activada.</p><a class="primary" href="#/">Explorar negocios</a></div>'}</div>`,'fidelidad');}
function clientProfile(){const p=data.profile;
 shell(clientHeading('Tu cuenta, a tu manera','Actualiza tus datos y elige cómo mantenernos en contacto.')+`<div class="account-grid"><section class="account-card"><div class="profile-identity"><div class="profile-photo">${p.avatar?`<img src="${esc(p.avatar)}" alt="Foto de perfil">`:icon('user')}</div><div><h2>${esc(p.name||'Mi perfil')}</h2><p>${esc(data.me.email||'')}</p><label class="text-link photo-label">Cambiar foto<input id="profilephoto" type="file" accept="image/png,image/jpeg,image/webp"></label></div></div><form id="customerprofile"><div class="form-row"><label>Nombre<input id="customerfirst" required maxlength="80" value="${esc(p.firstName||p.name||'')}"></label><label>Apellidos<input id="customerlast" required maxlength="100" value="${esc(p.lastName||'')}"></label></div><label>Teléfono<input id="customerphone" type="tel" required maxlength="30" autocomplete="tel-national" value="${esc(String(p.phone||'').replace(/^52(?=\d{10}$)/,''))}" placeholder="642 000 0000"></label><div class="form-row"><label>Colonia<input id="customercolony" maxlength="80" value="${esc(p.colony==='Sin especificar'?'':p.colony||'')}" placeholder="Opcional"></label><label>Género<select id="customergender">${['Sin especificar','Hombre','Mujer','Otra identidad'].map(g=>`<option ${p.gender===g?'selected':''}>${g}</option>`).join('')}</select></label></div><label class="inline-check"><input id="customerinvites" type="checkbox" ${p.invites?'checked':''}>Recibir invitaciones cuando esté cerca de negocios donde reservé.</label><button class="primary">Guardar cambios</button></form></section><section class="account-card"><h2>Tu espacio personal</h2><div class="account-shortcuts"><a href="#/comprobantes">${icon('bag')}Mis comprobantes →</a><a href="#/denuncias">${icon('settings')}Mis denuncias →</a><button onclick="editCustomerSecurity()">${icon('user')}Correo y contraseña →</button><button onclick="requestPush()">${icon('bell')}Activar notificaciones →</button><button onclick="clientEnableInvites()">${icon('pin')}Activar ubicación →</button></div><p class="small">La ubicación se consulta con tu permiso mientras JALO está abierta.</p><div class="account-shortcuts">
  <a href="#/soporte">
    ${icon('phone')}Ayuda y soporte →
  </a>
</div><button class="secondary full" onclick="logoutCloud()">Cerrar sesión</button></section></div>`,'perfil');
 $('#customerprofile').onsubmit=e=>{e.preventDefault();cloudMutation('profile',{name:($('#customerfirst').value+' '+$('#customerlast').value).trim(),firstName:$('#customerfirst').value,lastName:$('#customerlast').value,phone:$('#customerphone').value,colony:$('#customercolony').value,gender:$('#customergender').value,invites:$('#customerinvites').checked},clientProfile);};
 $('#profilephoto').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;const url=await readImage(file);await cloudAPI('avatar-upload',{base64:url.split(',')[1]});await refreshCloud(false);clientProfile();toast('Foto actualizada');}catch(err){cloudError(err);}};
}
function editCustomerSecurity(){modal(`<h2>Correo y contraseña</h2><form id="customersecurity"><label>Contraseña actual<input id="securitycurrent" type="password" required autocomplete="current-password"></label><label>Correo<input id="securityemail" type="email" value="${esc(data.me.email||'')}" required autocomplete="email"></label><label>Nueva contraseña · opcional<input id="securitynew" type="password" minlength="12" autocomplete="new-password"></label><label>Repetir nueva contraseña<input id="securityrepeat" type="password" autocomplete="new-password"></label><button class="primary full">Guardar</button></form>`);$('#customersecurity').onsubmit=async e=>{e.preventDefault();if($('#securitynew').value!==$('#securityrepeat').value)return toast('Las contraseñas no coinciden');try{await cloudAPI('account-update',{currentPassword:$('#securitycurrent').value,email:$('#securityemail').value,password:$('#securitynew').value});await refreshCloud(false);closeModal();clientProfile();toast('Cuenta actualizada');}catch(err){cloudError(err);}};}
function clientReports(){shell(clientHeading('Ayúdanos a cuidar JALO','Reporta negocios falsos o actividades que consideres inapropiadas.')+`<div class="account-grid"><section class="account-card"><h2>Enviar una denuncia</h2><form id="customerreport"><label>Negocio<select id="reportbusiness" required>${data.businesses.map(b=>`<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('')}</select></label><label>Motivo<select id="reportreason">${['Negocio falso','Actividad ilícita','Contenido inapropiado','Otro'].map(x=>`<option>${x}</option>`).join('')}</select></label><label>¿Qué ocurrió?<textarea id="reportdescription" required minlength="15" maxlength="1500" placeholder="Describe lo sucedido para que podamos revisarlo."></textarea></label><p class="small">La denuncia es privada y la revisa la administración. No suspende automáticamente al negocio.</p><button class="primary" ${!data.businesses.length?'disabled':''}>Enviar denuncia</button></form></section><section class="account-card"><h2>Tus reportes</h2>${(data.reports||[]).map(x=>`<div class="report-item"><span class="status">${esc(x.status)}</span><h3>${esc(find(x.business_id)?.name||'Negocio')}</h3><p>${esc(x.reason)}</p><span class="small">${esc(x.created_at.slice(0,10))}</span></div>`).join('')||'<p class="muted">Todavía no has enviado denuncias.</p>'}</section></div>`,'denuncias');$('#customerreport').onsubmit=e=>{e.preventDefault();cloudMutation('business-report',{business:$('#reportbusiness').value,reason:$('#reportreason').value,description:$('#reportdescription').value},clientReports);};}
function clientReceipts(){shell(clientHeading('Tus comprobantes','Consulta tus visitas pagadas y descarga un comprobante en imagen.')+`<div class="receipt-filters"><label>Desde<input id="receiptfrom" type="date" value="${clientState.receiptStart}"></label><label>Hasta<input id="receiptto" type="date" value="${clientState.receiptEnd}"></label><label>Negocio o servicio<input id="receiptquery" type="search" value="${esc(clientState.receiptSearch)}" placeholder="Buscar comprobante"></label></div><div id="receiptsummary"></div><div class="receipt-grid" id="receiptlist"></div><p class="small">Comprobantes comerciales de visita. No son facturas fiscales CFDI.</p>`,'comprobantes');for(const[id,key]of[['receiptfrom','receiptStart'],['receiptto','receiptEnd'],['receiptquery','receiptSearch']])$('#'+id).oninput=e=>{clientState[key]=e.target.value;clientState.receiptPage=1;receiptResults();};receiptResults();}
function receiptResults(){const list=(data.receipts||[]).filter(r=>(!clientState.receiptStart||r.date>=clientState.receiptStart)&&(!clientState.receiptEnd||r.date<=clientState.receiptEnd)&&normalized(r.businessName+' '+r.service).includes(normalized(clientState.receiptSearch)));$('#receiptsummary').innerHTML=`<div class="receipt-summary"><strong>${list.length} comprobantes</strong><span>Total: ${money(list.reduce((n,r)=>n+r.totalCents,0)/100)}</span></div>`;$('#receiptlist').innerHTML=list.slice(0,clientState.receiptPage*12).map(r=>`<article class="receipt-card"><div><span class="receipt-mark">${icon('check')}</span><span class="status">Pagado</span></div><span class="small">${esc(r.date)}</span><h2>${esc(r.businessName)}</h2><p>${esc(r.service)}</p><strong class="receipt-total">${money(r.totalCents/100)}</strong><div class="receipt-breakdown"><span>Subtotal</span><span>${r.subtotalCents===null?'Pendiente':money(r.subtotalCents/100)}</span><span>IVA ${r.vatRate===null?'por definir':r.vatRate==='exento'?'exento':r.vatRate+'%'}</span><span>${r.vatCents===null?'Pendiente':money(r.vatCents/100)}</span></div><button class="secondary full" onclick="downloadCustomerReceipt('${r.id}')">${icon('bag')}Descargar PNG</button></article>`).join('')+(list.length>clientState.receiptPage*12?'<button class="secondary load-more" onclick="clientState.receiptPage++;receiptResults()">Ver más comprobantes</button>':'')||'<div class="client-empty"><h3>No hay comprobantes en este período</h3><p>Aparecen cuando el negocio confirma tu visita y el pago.</p></div>';}
function downloadCustomerReceipt(id){const r=(data.receipts||[]).find(x=>x.id===id);if(!r)return;const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=1350;const c=canvas.getContext('2d');c.fillStyle='#f3f6f4';c.fillRect(0,0,1000,1350);c.fillStyle='#fff';c.fillRect(55,55,890,1230);c.fillStyle='#07382b';c.fillRect(55,55,890,200);c.fillStyle='#fff';c.font='bold 65px sans-serif';c.fillText('JALO',105,155);c.font='20px sans-serif';c.fillText('NAVOJOA · TU CIUDAD, TU PRÓXIMO LUGAR',105,209);c.fillStyle='#b99953';c.fillRect(55,255,890,7);let y=330;const line=(t,size=24,color='#172b23',bold=false)=>{c.fillStyle=color;c.font=(bold?'bold ':'')+size+'px sans-serif';const words=String(t).split(' ');let row='';for(const word of words){if(c.measureText(row+word).width>760){c.fillText(row,105,y);y+=size+10;row='';}row+=word+' ';}c.fillText(row,105,y);y+=size+18;};line('COMPROBANTE DE VISITA',21,'#087c59',true);line(r.businessName,34,'#142b21',true);line('Folio: '+r.id,18,'#718077');line('Fecha: '+r.date+' · Pago: '+r.paymentMethod,22);y+=25;line('Cliente',18,'#718077');line(r.name,26);line('Servicio',18,'#718077');line(r.service,26);line('Cita: '+r.appointmentDate+' · '+r.time,21);y+=28;c.strokeStyle='#e1e9e4';c.beginPath();c.moveTo(105,y);c.lineTo(895,y);c.stroke();y+=48;line('Subtotal: '+(r.subtotalCents===null?'pendiente de definir':money(r.subtotalCents/100)),24);line('IVA '+(r.vatRate===null?'por definir':r.vatRate==='exento'?'exento':r.vatRate+'%')+': '+(r.vatCents===null?'pendiente':money(r.vatCents/100)),24);y+=14;line('TOTAL PAGADO: '+money(r.totalCents/100),36,'#087c59',true);line('Precios totales; el IVA configurado está incluido.',18,'#718077');y=Math.max(y+30,1130);line('Comprobante comercial. No es una factura fiscal CFDI.',18,'#718077');line('Soporte: 642 150 7130 · osneltech@gmail.com',18,'#718077');canvas.toBlob(blob=>{if(!blob)return toast('No se pudo generar la imagen');const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='JALO-comprobante-'+r.date+'-'+r.id.slice(0,8)+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},'image/png');}
function clientSupport(){shell(clientHeading('Estamos para ayudarte','Contacta directamente al equipo de JALO.')+`<section class="account-card support-card"><h2>Soporte JALO</h2><p>Elige cómo prefieres ponerte en contacto.</p>${supportHTML()}</section>`,'soporte');}
notifications=function(){if(isGuest())return needAccount();clientBaseNotifications();};
function clientRoute(){if(data.role!=='cliente')return clientBaseRoute();closeModal();const [r,id]=location.hash.replace(/^#\/?/,'').split('/');if(isGuest()&&r&&r!=='soporte'){clientHome();needAccount();return;}if(r==='ofertas')clientOffers();else if(r==='fidelidad')clientLoyalty();else if(r==='perfil')clientProfile();else if(r==='comprobantes')clientReceipts();else if(r==='denuncias')clientReports();else if(r==='soporte')clientSupport();else if(r==='negocio'){clientBaseBusiness(id);const b=find(id);if(b&&!isBlocked(b))$('.client-content')?.insertAdjacentHTML('beforeend',`<div class="detail-report"><button class="text-link" onclick="reportFromBusiness('${esc(id)}')">Denunciar este negocio</button></div>`);}else if(r==='citas'){appointments();}else if(r==='reservar'||r==='confirmacion')clientBaseRoute();else if(r==='admin'||r==='negocio-panel')clientBaseRoute();else clientHome();window.scrollTo(0,0);}
function reportFromBusiness(id){location.hash='/denuncias';setTimeout(()=>{if($('#reportbusiness'))$('#reportbusiness').value=id;},100);}
route=clientRoute;
home=function(){clientHome();};
profile=clientProfile;loyalty=clientLoyalty;
cloudSignup=function(type='cliente'){modal(`<h2>Crea tu cuenta ${type==='negocio'?'de negocio':''}</h2><p class="subtitle">Tu correo será tu usuario para iniciar sesión.</p><form id="cloudsignup"><div class="form-row"><label>Nombre<input id="signupname" required maxlength="80" autocomplete="given-name"></label><label>Apellidos<input id="signuplast" required maxlength="100" autocomplete="family-name"></label></div><label>Número telefónico<input id="signupphone" type="tel" required maxlength="30" autocomplete="tel-national" placeholder="642 000 0000"></label><label>Correo<input id="signupemail" type="email" required autocomplete="email"></label><label>Contraseña<input id="signuppass" type="password" required minlength="12" autocomplete="new-password"></label><label>Repetir contraseña<input id="signuprepeat" type="password" required minlength="12" autocomplete="new-password"></label><p class="small">Mínimo 12 caracteres. No solicitamos códigos de verificación.</p><button class="primary full">Crear cuenta</button><button type="button" class="text-link" onclick="cloudLogin()">Ya tengo cuenta</button></form>`);$('#cloudsignup').onsubmit=async e=>{e.preventDefault();if($('#signuppass').value!==$('#signuprepeat').value)return toast('Las contraseñas no coinciden');e.submitter.disabled=true;try{const first=$('#signupname').value.trim(),last=$('#signuplast').value.trim();await authRequest('signup',{email:$('#signupemail').value.trim(),password:$('#signuppass').value,data:{name:first+' '+last,first_name:first,last_name:last,phone:$('#signupphone').value.trim()}});if(type==='negocio')localStorage.setItem('jalo-business-intent','1');cloudSession=null;localStorage.removeItem('jalo-auth');modal('<h2>Cuenta creada</h2><p class="subtitle">Ahora inicia sesión con tu correo y contraseña.</p><button class="primary full" onclick="cloudLogin()">Iniciar sesión</button>');}catch(err){cloudError(err);e.submitter.disabled=false;}};};
const clientEditor=cloudBusinessEditor;
cloudBusinessEditor=function(id){clientEditor(id);const form=$('#cloudbusiness');if(!form)return;form.insertAdjacentHTML('afterbegin',`<label>IVA incluido en los precios<select id="cvat"><option value="">Pendiente de definir</option><option value="16">16 % incluido</option><option value="0">IVA 0 %</option><option value="exento">Exento de IVA</option></select></label><p class="small">Configura el tratamiento aplicable al negocio. No modifica el precio final.</p>`);$('#cvat').value=find(id)?.vatRate??'';};
function customerOfferEditor(id){const b=find(id);if(!b)return;modal(`<h2>Publicar una oferta</h2><form id="customernewOffer"><label>Título<input id="offertitle" required maxlength="100"></label><label>Condiciones<textarea id="offerdescription" required maxlength="500"></textarea></label><label>Descuento mostrado (%)<input id="offerdiscount" type="number" min="0" max="100" value="0"></label><div class="form-row"><label>Desde<input id="offerstart" type="date" required value="${today()}"></label><label>Hasta<input id="offerend" type="date" required value="${shiftDate(today(),7)}"></label></div><button class="primary full">Publicar</button></form>`);$('#customernewOffer').onsubmit=e=>{e.preventDefault();cloudMutation('offer-save',{business:id,title:$('#offertitle').value,description:$('#offerdescription').value,discount:Number($('#offerdiscount').value),start:$('#offerstart').value,end:$('#offerend').value},()=>businessDashboard('imagen'));};}
const customerBiz=businessDashboard;
businessDashboard=function(tab){customerBiz(tab);if(isPreview())$('.content')?.insertAdjacentHTML('afterbegin',previewToolbar());if(tab==='imagen'&&data.currentBusiness){const b=find(data.currentBusiness);$('.content')?.insertAdjacentHTML('beforeend',`<section class="box"><h2>Ofertas del negocio</h2><button class="primary" onclick="customerOfferEditor('${b.id}')">Crear oferta</button>${(data.offers||[]).filter(o=>o.business_id===b.id).map(o=>`<div class="list-item"><div><strong>${esc(o.title)}</strong><p>${esc(o.description)}</p></div><button class="text-link" onclick="hideOffer('${o.id}')">${o.active?'Desactivar':'Activar'}</button></div>`).join('')}</section>`);}};
function hideOffer(id){const o=(data.offers||[]).find(x=>x.id===id);if(o)cloudMutation('offer-save',{id:o.id,business:o.business_id,title:o.title,description:o.description,discount:o.discount,start:o.starts_on,end:o.ends_on,active:!o.active},()=>businessDashboard('imagen'));}
const customerAdmin=admin;
admin=function(tab){customerAdmin(tab);$('.content')?.insertAdjacentHTML('beforeend',`<section class="box"><h2>Denuncias de negocios</h2>${(data.reports||[]).map(r=>`<div class="report-item"><h3>${esc(find(r.business_id)?.name||'Negocio')} · ${esc(r.reason)}</h3><p>${esc(r.description)}</p><select aria-label="Estado de denuncia" onchange="cloudMutation('report-status',{id:'${r.id}',status:this.value},()=>admin('${esc(tab||'resumen')}'))">${['pendiente','en revisión','resuelta'].map(s=>`<option ${r.status===s?'selected':''}>${s}</option>`).join('')}</select></div>`).join('')||'<p>Sin denuncias pendientes.</p>'}</section>`);if(isPreview())$('.content')?.insertAdjacentHTML('afterbegin',previewToolbar());};
let customerGeoWatch=null;
function clientEnableInvites(){if(!navigator.geolocation)return toast('Ubicación no disponible');if(customerGeoWatch!==null)return;customerGeoWatch=navigator.geolocation.watchPosition(async pos=>{if(isGuest()||!data.profile.invites||document.visibilityState!=='visible')return;for(const b of data.businesses){if(b.lat==null||b.lng==null||!data.bookings.some(a=>a.business===b.id&&a.status!=='cancelada'))continue;if(kmBetween({lat:pos.coords.latitude,lng:pos.coords.longitude},b)<=.3){await cloudAPI('nearby-invite',{business:b.id,lat:pos.coords.latitude,lng:pos.coords.longitude}).catch(()=>{});}}},()=>toast('No pudimos consultar tu ubicación.'),{maximumAge:60000,enableHighAccuracy:false});}
const previewAPI=cloudAPI;
cloudAPI=async function(...args){if(isPreview())throw new Error('Vista provisional: esta acción requiere la aplicación conectada.');return previewAPI(...args);};
if(isPreview()){
 cloudConfig={mode:'preview',whatsapp:false,calendar:false};
 data.businesses=[{id:'preview-barber',name:'Barbería · vista de ejemplo',cat:'Barberías',tag:'B',bg:'#123c2b',fg:'#fff',address:'Centro · Navojoa',description:'Así se verá la descripción de un negocio real.',phone:'526420000000',staff:['Profesional'],services:[{name:'Corte de cabello',price:232,duration:30}],hours:{open:'09:00',close:'20:00',days:[0,1,2,3,4,5,6]},gallery:[],reward:'Una visita de cortesía',goal:6,approved:true,opened:today(),monthlyFee:499,penalty:50,vatRate:16}, {id:'preview-spa',name:'Spa · vista de ejemplo',cat:'Spa',tag:'S',bg:'#b6a169',fg:'#fff',address:'Reforma · Navojoa',description:'Espacio visual provisional.',phone:'',staff:['Especialista'],services:[{name:'Tratamiento',price:580,duration:60}],hours:{open:'09:00',close:'20:00',days:[0,1,2,3,4,5,6]},gallery:[],reward:null,goal:6,approved:true,opened:today(),monthlyFee:499,penalty:50,vatRate:16}];
 data.bookings=[{id:'preview-visit',business:'preview-barber',businessName:data.businesses[0].name,service:'Corte de cabello',staff:'Profesional',price:232,duration:30,date:today(),time:'12:00',status:'completada',name:'Cliente de vista provisional',phone:'',customerKey:'preview-customer',userId:'preview-customer',createdAt:new Date().toISOString()}];data.offers=[{id:'preview-offer',business_id:'preview-spa',title:'Un momento para ti',description:'Ejemplo de oferta y sus condiciones. Se sustituye por ofertas publicadas por negocios.',discount:15,starts_on:today(),ends_on:shiftDate(today(),7),active:true}];data.receipts=[{id:'preview-visit',business:'preview-barber',businessName:data.businesses[0].name,name:'Cliente de vista provisional',service:'Corte de cabello',date:today(),appointmentDate:today(),time:'12:00',totalCents:23200,subtotalCents:20000,vatCents:3200,vatRate:16,paymentMethod:'Efectivo'}];data.reports=[];data.loyaltyBalances={'preview-customer':{'preview-barber':2}};cloudPublic=data.businesses;previewRole('cliente');
} else if(data.me){route();}
function previewRole(role){if(!isPreview())return;data.role=role==='invitado'?'cliente':role;data.me={id:'preview-customer',role:data.role,guest:role==='invitado',email:'vista@ejemplo.com'};data.currentUser=role==='invitado'?null:'preview-customer';data.profile={name:'Cliente provisional',firstName:'Cliente',lastName:'Provisional',phone:'6420000000',gender:'Sin especificar',colony:'Centro',invites:false};data.currentBusiness=data.businesses[0]?.id;location.hash=data.role==='creador'?'#/admin':data.role==='negocio'?'#/negocio-panel':'#/';route();}

// Solo reutiliza ubicación automáticamente si el usuario ya concedió el permiso.
setInterval(async()=>{if(isPreview()||isGuest()||!data.profile.invites||customerGeoWatch!==null||!navigator.permissions)return;
 try{const permission=await navigator.permissions.query({name:'geolocation'});if(permission.state==='granted')clientEnableInvites();}catch{}
},30000);

/* JALO · Navegación del cliente */

function jaloAdjustClientNavigation() {
  const layout = document.querySelector(".client-layout");
  if (!layout) return;

  const header = layout.querySelector(".client-top");
  const brand = header?.querySelector(".client-brand");
  const actions = header?.querySelector(".client-top-actions");

  // Garantiza el orden del encabezado.
  if (header && brand && actions) {
    header.prepend(brand);
    header.append(actions);
  }

  // Mi cuenta solamente en la navegación inferior.
  actions?.querySelector(
    'button[aria-label="Mi cuenta"]'
  )?.remove();

  const account = layout.querySelector(
    '.client-bottom a[href="#/perfil"]'
  );

  if (account) {
    account.querySelectorAll("svg, .jalo-nav-avatar")
      .forEach(element => element.remove());

    const signedIn = data.me && data.me.guest !== true;
    const avatar = signedIn ? data.profile?.avatar : null;

    const showDefaultIcon = () => {
      account.insertAdjacentHTML("afterbegin", icon("user"));
    };

    if (avatar) {
      const image = document.createElement("img");
      image.className = "jalo-nav-avatar";
      image.src = avatar;
      image.alt = "";
      image.draggable = false;

      image.onerror = () => {
        image.remove();
        showDefaultIcon();
      };

      account.prepend(image);
    } else {
      showDefaultIcon();
    }
  }

  layout.querySelectorAll("img").forEach(image => {
    image.draggable = false;
  });
}

const jaloNavigationShell = shell;

shell = function (...args) {
  const result = jaloNavigationShell.apply(this, args);
  jaloAdjustClientNavigation();
  return result;
};

/* Conserva tu filtrado actual letra por letra. */
const jaloSearchHome = clientHome;

clientHome = function (...args) {
  const result = jaloSearchHome.apply(this, args);

  const input = document.getElementById("clientsearch");
  const content = document.querySelector(".client-content");

  if (!input || !content) return result;

  const updateSearchMode = () => {
    content.classList.toggle(
      "jalo-search-active",
      input.value.trim().length > 0
    );
  };

  input.addEventListener("input", updateSearchMode);
  updateSearchMode();

  return result;
};

jaloAdjustClientNavigation();