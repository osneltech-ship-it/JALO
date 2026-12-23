/* JALO · Cargar al final, después de customer-reservations.js */
(() => {
  'use strict';
  const baseRoute = route, baseReviews = loadBusinessReviews, baseCard = clientCard;
  const selected = new Map();
  let reviewItems = [], reviewBusiness = '', draftRating = 0, reviewAppointment = '';
  const reactions = {like:['👍','Me gusta'],heart:['💚','Me encanta'],laugh:['😆','Me divierte'],wow:['😮','Me asombra']};
  const starts = a => Date.parse(a.startsAt || `${a.date}T${String(a.time).slice(0,5)}:00-07:00`);
  const ownPast = id => (data.bookings || []).filter(a =>
    (a.userId === data.me?.id || a.customerKey === data.me?.id) &&
    a.business === id && a.status !== 'cancelada' && starts(a) <= Date.now()
  ).sort((a,b) => starts(b)-starts(a));
  const summary = id => (data.businessRatings || []).find(r => r.business_id === id);
  function badge(id) {
    const r=summary(id), count=Number(r?.total || 0),votes=Number(r?.votes || 0);
    const average=r ? Number(r.average).toFixed(1) : '5.0';
    return `<span class="jd-rating" data-business="${esc(id)}"><span aria-hidden="true">★</span> <strong>${average}</strong> <small>${count ? `(${count} opiniones)` : votes ? '· sin comentarios' : '· inicial'}</small></span>`;
  }
  clientCard = function(b) {
    const t = document.createElement('template'); t.innerHTML = baseCard(b);
    t.content.querySelectorAll('.jalo-rating,.jd-rating').forEach(el => el.remove());
    t.content.querySelector('.market-cover')?.insertAdjacentHTML('beforeend',badge(b.id));
    return t.innerHTML;
  };
  function mapURL(b) {
    const valid = b.lat!==null && b.lat!==undefined && b.lng!==null && b.lng!==undefined && Number.isFinite(Number(b.lat)) && Number.isFinite(Number(b.lng));
    const query=valid ? `${Number(b.lat)},${Number(b.lng)}` : `${b.address || b.name}, Navojoa, Sonora, México`;
    return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(query);
  }
  window.jaloPublicProfileMarkup = function(b){const id=b.id,photos=[...new Set([b.banner,...(b.gallery || [])].filter(Boolean))];return `<section class="jd-profile">
      <div class="jd-gallery" aria-label="Fotos de ${esc(b.name)}">
        <div class="jd-photo-track">${photos.length ? photos.map((url,i) => `<img src="${esc(url)}" alt="${esc(b.name)} · fotografía ${i+1}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}>`).join('') : '<div class="jd-photo-placeholder">JALO</div>'}</div>
        ${photos.length>1 ? '<button type="button" class="jd-photo-prev" aria-label="Foto anterior">‹</button><button type="button" class="jd-photo-next" aria-label="Foto siguiente">›</button>' : ''}
        <span class="jd-photo-counter">1 / ${Math.max(photos.length,1)}</span>
      </div>
      <div class="jd-identity">
        <div class="jd-logo">${b.logo ? `<img src="${esc(b.logo)}" alt="Logo de ${esc(b.name)}">` : esc(b.tag || b.name.slice(0,2))}</div>
        <div class="jd-name"><span>${esc(b.cat)}</span><h1>${esc(b.name)}</h1>${badge(id)}</div>
        <button class="jd-share" type="button" aria-label="Compartir negocio">${icon('share')}</button>
      </div>
      <p class="jd-description">${esc(b.description || '')}</p>
      <div class="jd-contact"><a class="jd-map-link" href="${esc(mapURL(b))}" target="_blank" rel="noopener noreferrer" aria-label="Ver ubicación en Google Maps">${icon('pin')}${esc(b.address || 'Navojoa')} ↗</a>${b.phone ? `<a href="tel:${esc(b.phone)}">${icon('phone')} Llamar</a>` : ''}${/^52\d{10}$/.test(String(b.phone).replace(/\D/g,"")) ? ` <a href="https://wa.me/${String(b.phone).replace(/\D/g,"")}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ""}</div>
      <div class="jd-customer-rating" id="jd-top-rating"></div>
    </section>`;};
  function showDetail(id) {
    const b = find(id);
    if (!b || isBlocked(b) || isGuest()) return;
    const banner = document.querySelector('.detail-banner');
    const layout = document.querySelector('.detail-layout');
    if (!banner || !layout) return;
    const photos = [...new Set([b.banner,...(b.gallery || [])].filter(Boolean))];
    selected.set(id,new Set());
    banner.outerHTML = window.jaloPublicProfileMarkup(b);
    layout.outerHTML = `<section class="jd-services"><div class="jd-section-title"><h2>Elige tus servicios</h2><span>Pago en el local</span></div>
      <p class="jd-hint">Puedes añadir varios servicios para la misma visita y profesional.</p>
      <div class="jd-service-list">${jaloCatalogMenu(b.services)}</div>
      <div class="jd-selection"><div><strong id="jd-total">Selecciona un servicio</strong><small id="jd-duration">Una sola reservación</small></div><button type="button" class="primary" id="jd-reserve" disabled>Reservar →</button></div>
    </section>${b.reward ? `<section class="jd-loyalty"><strong>${esc(b.reward)}</strong><span>${Number(b.goal)} visitas completadas</span><a href="#/fidelidad">Ver fidelidad →</a></section>` : ''}`;
    document.querySelectorAll('.jalo-detail-rating,#jalo-experience').forEach(el => el.remove());
    document.querySelector('.jd-share').onclick = () => shareBusiness(id);
    const track = document.querySelector('.jd-photo-track');
    document.querySelector('.jd-photo-prev')?.addEventListener('click',() => track.scrollBy({left:-track.clientWidth,behavior:'smooth'}));
    document.querySelector('.jd-photo-next')?.addEventListener('click',() => track.scrollBy({left:track.clientWidth,behavior:'smooth'}));
    track.addEventListener('scroll',() => {
      document.querySelector('.jd-photo-counter').textContent = `${Math.round(track.scrollLeft / Math.max(track.clientWidth,1))+1} / ${Math.max(photos.length,1)}`;
    },{passive:true});
    jaloBindCatalog(document.querySelector('.jd-service-list'));
    document.querySelectorAll('.jd-service input').forEach(input => input.onchange = () => {
      const set = selected.get(id), index = Number(input.value);
      if (input.checked && set.size >= 10) {input.checked=false;return toast('Puedes seleccionar hasta 10 servicios por cita.');}
      if (input.checked) set.add(index); else set.delete(index);
      const items = [...set].map(i => b.services[i]);
      document.querySelector('#jd-total').textContent = items.length ? `${items.length} servicio${items.length>1?'s':''} · Estimado ${money(items.reduce((v,s)=>v+Number(s.price),0))}` : 'Selecciona un servicio';
      document.querySelector('#jd-duration').textContent = items.length ? `${items.reduce((v,s)=>v+Number(s.duration),0)} minutos en total` : 'Una sola reservación';
      document.querySelector('#jd-reserve').disabled = !items.length;
    });
    document.querySelector('#jd-reserve').onclick = () => reserveMultiple(id,[...selected.get(id)]);
    const back=[...document.querySelectorAll('.client-content > a.text-link')].find(el=>el.getAttribute('href')==='#/');
    if(back){back.classList.add('jd-back');back.innerHTML='<span aria-hidden="true">‹</span> Volver a explorar';}
    renderTopRating(id);
  }
  function updateStats(stats) {
    if (!stats) return;
    data.businessRatings = (data.businessRatings || []).filter(r=>r.business_id!==stats.business_id);
    data.businessRatings.push(stats);
    document.querySelectorAll('.jd-rating[data-business]').forEach(el=>{
      if(el.dataset.business===stats.business_id)el.outerHTML=badge(stats.business_id);
    });
  }
  function paintStars(value) {
    draftRating=Number(value);
    document.querySelectorAll('#jd-top-rating input').forEach(input=>{
      input.checked=Number(input.value)===draftRating;
      input.closest('label').classList.toggle('is-gold',Number(input.value)<=draftRating);
    });
    const label=document.querySelector('#jd-star-value');
    if(label)label.textContent=draftRating?`${draftRating} de 5`:'Selecciona tus estrellas';
  }
  let savedRating=0, ratingBusy=false, commentsPage=1, serverOffset=0, ratingRevision=0;
  const serverTime=()=>Date.now()+serverOffset;
  function renderTopRating(id) {
    const host=document.querySelector('#jd-top-rating');if(!host)return;
    savedRating=0;draftRating=0;commentsPage=1;
    const eligible=ownPast(id).length>0;
    host.innerHTML=`<form id="jd-review-form" class="jd-composer jd-composer-top"><div class="jd-composer-heading"><strong>Comparte tu experiencia</strong><small>${eligible?'Las estrellas se guardan al seleccionarlas.':'Disponible después de tu primera cita.'}</small></div><div class="jd-stars-row"><fieldset class="jd-stars" ${eligible?'':'disabled'}><legend class="jd-sr">Tu calificación</legend>${[1,2,3,4,5].map(n=>`<label><input type="radio" name="jd-rating" value="${n}"><span aria-hidden="true">★</span><span class="jd-sr">${n} estrellas</span></label>`).join('')}</fieldset><span id="jd-star-value">Selecciona tus estrellas</span></div>${eligible?'<textarea id="jd-review-textarea" form="jd-review-form" required minlength="3" maxlength="1500" rows="2" placeholder="Escribe tu experiencia…"></textarea><div><small class="jd-edit-note">Cada comentario conserva sus estrellas originales.</small><button id="jd-review-submit" form="jd-review-form" class="primary" type="submit" disabled>Publicar</button></div>':''}</form>`;
    const form=host.querySelector('form');
    host.querySelectorAll('input').forEach(input=>input.onchange=async()=>{
      if(ratingBusy)return;ratingRevision++;const previous=savedRating;
      ratingBusy=true;paintStars(input.value);
      host.querySelectorAll('input').forEach(el=>el.disabled=true);
      const submit=document.getElementById('jd-review-submit');if(submit)submit.disabled=true;
      document.querySelector('#jd-star-value').textContent='Guardando…';
      try {
        const result=await wf('rating-save',{business:id,rating:draftRating});
        updateStats(result.stats);if(!host.isConnected)return;savedRating=draftRating;paintStars(savedRating);
        document.querySelector('#jd-star-value').textContent=`${savedRating} de 5 · guardado`;
      }catch(error){if(host.isConnected)paintStars(previous);cloudError(error);}
      finally{ratingBusy=false;if(host.isConnected){host.querySelectorAll('input').forEach(el=>el.disabled=false);if(submit)submit.disabled=!savedRating;}}
    });
    form.onsubmit=async event=>{
      event.preventDefault();if(ratingBusy || !savedRating)return toast('Primero guarda tu calificación.');
      const button=document.getElementById('jd-review-submit'),textarea=document.getElementById('jd-review-textarea');button.disabled=true;
      try {
        const result=await wf('review-save',{business:id,action:'comentar',text:textarea.value.trim()});
        updateStats(result.stats);textarea.value='';commentsPage=1;
        await loadBusinessReviews(id,'#wfpublicreviews',false);toast('Comentario publicado.');
      }catch(error){cloudError(error);}finally{if(button.isConnected)button.disabled=false;}
    };
  }
  async function editComment(r,id) {
    modal(`<form id="jd-edit-comment"><h2>Editar comentario</h2><p class="jd-hint">Se conservan las ${r.rating || '—'} estrellas originales.</p><textarea name="text" required minlength="3" maxlength="1500" rows="4">${esc(r.comment)}</textarea><button type="submit" class="primary full">Guardar cambios</button></form>`);
    const form=document.querySelector('#jd-edit-comment');
    form.onsubmit=async event=>{event.preventDefault();const button=event.submitter;button.disabled=true;try{
      const result=await wf('review-save',{business:id,review:r.id,action:'comentar',text:form.elements.text.value.trim()});
      updateStats(result.stats);closeModal();await loadBusinessReviews(id,'#wfpublicreviews',false);
    }catch(error){cloudError(error);button.disabled=false;}};
  }
  async function removeComment(r,id) {
    modal('<h2>¿Eliminar tu comentario?</h2><p class="jd-hint">Tu calificación del negocio se conserva.</p><button id="jd-remove-comment" class="primary full">Eliminar comentario</button>');
    document.querySelector('#jd-remove-comment').onclick=async event=>{event.currentTarget.disabled=true;try{
      const result=await wf('review-save',{business:id,review:r.id,action:'eliminar'});
      updateStats(result.stats);closeModal();await loadBusinessReviews(id,'#wfpublicreviews',false);
    }catch(error){cloudError(error);if(event.target.isConnected)event.target.disabled=false;}};
  }
  let feedbackLoading=false;
  loadBusinessReviews=async function(id,selector,ownerView){
    if(ownerView || data.role!=='cliente')return baseReviews(id,selector,ownerView);
    const revision=ratingRevision;
    const result=await wf('reviews',{business:id,page:commentsPage});
    if(result.serverNow)serverOffset=Date.parse(result.serverNow)-Date.now();
    if(!location.hash.includes(`/negocio/${id}`) && !location.hash.includes(`/negocio/${encodeURIComponent(id)}`))return;
    const host=document.querySelector(selector);if(!host)return;
    updateStats(result.stats);reviewItems=result.items || [];reviewBusiness=id;
    if(!ratingBusy && revision===ratingRevision){savedRating=Number(result.myRating || 0);paintStars(savedRating);const submit=document.getElementById('jd-review-submit');if(submit)submit.disabled=!savedRating;}
    host.classList.add('jd-comments');
    host.innerHTML=`<div class="jd-section-title"><h2>Experiencias de clientes</h2>${badge(id)}</div><div class="jd-comment-list">${reviewItems.map(r=>{
      const editable=r.customer_id===data.me.id && serverTime()<Date.parse(r.created_at)+3600000;
      const counts=(result.reactions || []).filter(x=>x.review_id===r.id);
      return `<article class="jd-comment"><div class="jd-comment-avatar">${esc((r.customer_name || 'J').slice(0,1))}</div><div class="jd-comment-main"><div class="jd-comment-bubble"><strong>${esc(r.customer_name || 'Cliente')}</strong>${r.rating?`<span class="jd-comment-stars">${'★'.repeat(Number(r.rating))}<span>${'★'.repeat(5-Number(r.rating))}</span></span>`:''}<p>${esc(r.comment)}</p></div><div class="jd-comment-meta"><time>${esc(wfDate(r.created_at))}</time>${editable?`<button type="button" data-edit="${esc(r.id)}">Editar</button><button type="button" data-delete="${esc(r.id)}">Eliminar</button>`:''}</div><div class="jd-reactions">${Object.entries(reactions).map(([key,[emoji,label]])=>{const v=counts.find(x=>x.reaction===key);return `<button type="button" aria-label="${label}" aria-pressed="${!!v?.mine}" data-review="${esc(r.id)}" data-reaction="${key}" class="${v?.mine?'is-active':''}">${emoji}<small>${Number(v?.total || 0)}</small></button>`;}).join('')}</div>${r.response?`<div class="jd-owner-reply"><strong>${esc(find(id)?.name || 'Negocio')}</strong><p>${esc(r.response)}</p></div>`:''}</div></article>`;
    }).join('') || '<p class="jd-hint">Todavía no hay comentarios.</p>'}</div><div class="jd-comment-pagination"><button type="button" id="jd-comments-prev" ${commentsPage<=1?'disabled':''}>Anterior</button><span>${commentsPage}</span><button type="button" id="jd-comments-next" ${commentsPage*30>=Number(result.stats?.total || 0)?'disabled':''}>Siguiente</button></div>`;
    host.querySelectorAll('[data-edit]').forEach(button=>button.onclick=()=>editComment(reviewItems.find(r=>r.id===button.dataset.edit),id));
    host.querySelectorAll('[data-delete]').forEach(button=>button.onclick=()=>removeComment(reviewItems.find(r=>r.id===button.dataset.delete),id));
    host.querySelectorAll('[data-reaction]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{
      await wf('review-react',{business:id,review:button.dataset.review,reaction:button.getAttribute('aria-pressed')==='true'?null:button.dataset.reaction});
      await loadBusinessReviews(id,selector,false);
    }catch(error){cloudError(error);button.disabled=false;}});
    host.querySelector('#jd-comments-prev').onclick=()=>{commentsPage--;loadBusinessReviews(id,selector,false).catch(cloudError);};
    host.querySelector('#jd-comments-next').onclick=()=>{commentsPage++;loadBusinessReviews(id,selector,false).catch(cloudError);};
  };
  setInterval(async()=>{
    if(document.hidden || feedbackLoading || ratingBusy || document.querySelector('#modal[open]') || data.role!=='cliente' || isGuest())return;
    const [page,id]=location.hash.replace(/^#\/?/,'').split('/');
    if(page!=='negocio' || !document.querySelector('#wfpublicreviews'))return;
    feedbackLoading=true;try{await loadBusinessReviews(decodeURIComponent(id),'#wfpublicreviews',false);}catch{}finally{feedbackLoading=false;}
  },15000);
  async function reserveMultiple(id,indices) {
    const b=find(id); if (!b || !indices.length)return;
    const items=indices.map(i=>b.services[i]);
    const duration=items.reduce((n,s)=>n+Number(s.duration),0),price=items.reduce((n,s)=>n+Number(s.price),0);
    modal(`<form id="jd-book-form" class="jd-book"><h2>Tu reservación</h2><p>${esc(b.name)}</p><div class="jd-book-items">${items.map(s=>`<div><span>${esc(s.name)}</span><strong>${money(Number(s.price))}</strong></div>`).join('')}</div><div class="jd-book-total"><strong>Importe provisional: ${money(price)}</strong><span>${duration} min · pago en el local</span></div><p class="jd-hint">El importe puede variar tras la valoración presencial. El negocio deberá informarte antes de realizar el servicio.</p><div class="form-row"><label>Profesional<select name="staff" required>${(b.staff || []).map(s=>`<option>${esc(s)}</option>`).join('')}</select></label><label>Fecha<input name="date" type="date" value="${today()}" min="${today()}" required></label></div><label>Horario<select name="time" required><option value="">Consultando…</option></select></label><label>Nombre de la persona que asistirá<input name="name" required maxlength="80" value="${esc(data.profile?.name || '')}"></label><label>Teléfono de contacto de la cita<input name="phone" type="tel" autocomplete="tel" required maxlength="30" value="${esc(data.profile?.phone || '')}"></label><p class="jd-hint">Puedes reservar para otra persona. Estos datos no cambian tu perfil.</p><label>Indicaciones · opcional<textarea name="notes" maxlength="500" rows="2"></textarea></label><p class="jd-hint">Al confirmar, aceptas recibir avisos de esta cita por WhatsApp y confirmas que tienes permiso del titular del número.</p><p id="jd-book-error" role="alert" class="jd-hint"></p><button type="submit" class="primary full">Confirmar reservación</button></form>`);
    const form=document.querySelector('#jd-book-form');let request=0;
    async function refresh() {
      const seq=++request,staff=form.elements.staff.value,date=form.elements.date.value;
      form.elements.time.innerHTML='<option value="">Consultando…</option>';
      try {
        const result=await cloudAPI('availability',null,{business:id,date});
        if(seq!==request || !form.isConnected)return;
        const weekday=new Date(`${date}T12:00:00Z`).getUTCDay(),daily=window.jaloHoursFor(b.hours,weekday);
        const slots=[],open=minutes(daily.open || '00:00'),close=minutes(daily.close || '00:00');
        if(!daily.closed) for(let m=open;m+duration<=close;m+=15){
          const time=`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
          const blocked=(result.busy || []).some(a=>a.staff===staff && m<minutes(a.time)+Number(a.duration) && m+duration>minutes(a.time));
          if(window.jaloFitsHours(daily,m,duration) && !blocked && Date.parse(`${date}T${time}:00-07:00`)>Date.now())slots.push(time);
        }
        form.elements.time.innerHTML=slots.length ? '<option value="">Selecciona un horario</option>'+slots.map(t=>`<option>${t}</option>`).join('') : '<option value="">No hay horarios para estos servicios</option>';
      }catch(error){if(seq===request && form.isConnected)form.elements.time.innerHTML='<option value="">No se pudieron consultar horarios</option>';cloudError(error);}
    }
    form.elements.staff.onchange=refresh;form.elements.date.onchange=refresh;refresh();
    form.onsubmit=async event=>{
      event.preventDefault();const button=form.querySelector('[type="submit"]');button.disabled=true;
      try {
        const fields=Object.fromEntries(new FormData(form));
        const result=await cloudAPI('book',{...fields,business:id,serviceIndices:indices,whatsappConsent:true});
        if(result.status==='anticipo'){jaloDepositPayment(result);return;}
        await refreshCloud(false);closeModal();location.hash=`#/confirmacion/${result.id}`;route();
      }catch(error){form.querySelector("#jd-book-error").textContent=error.message || "No se pudo reservar";cloudError(error);button.disabled=false;}
    };
  }
  window.jaloPolishBusinessDetail=showDetail;
  route=function(){
    const result=baseRoute();
    const [page,id]=location.hash.replace(/^#\/?/,'').split('/');
    if(page==='negocio' && data.role==='cliente' && !isGuest())showDetail(decodeURIComponent(id || ''));
    return result;
  };
  if(document.querySelector('.client-content'))route();
})();
