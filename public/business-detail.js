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
    const r = summary(id), count = Number(r?.total || 0);
    return `<span class="jd-rating"><span aria-hidden="true">★</span> <strong>${count ? Number(r.average).toFixed(1) : '5.0'}</strong> <small>${count ? `(${count} opiniones)` : '· inicial'}</small></span>`;
  }
  clientCard = function(b) {
    const t = document.createElement('template'); t.innerHTML = baseCard(b);
    t.content.querySelectorAll('.jalo-rating,.jd-rating').forEach(el => el.remove());
    t.content.querySelector('.market-cover')?.insertAdjacentHTML('beforeend',badge(b.id));
    return t.innerHTML;
  };
  function showDetail(id) {
    const b = find(id);
    if (!b || isBlocked(b) || isGuest()) return;
    const banner = document.querySelector('.detail-banner');
    const layout = document.querySelector('.detail-layout');
    if (!banner || !layout) return;
    const photos = [...new Set([b.banner,...(b.gallery || [])].filter(Boolean))];
    selected.set(id,new Set());
    banner.outerHTML = `<section class="jd-profile">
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
      <div class="jd-contact"><span>${icon('pin')}${esc(b.address || 'Navojoa')}</span>${b.phone ? `<a href="tel:${esc(b.phone)}">${icon('phone')} Llamar</a>` : ''}</div>
      <div class="jd-customer-rating" id="jd-top-rating"></div>
    </section>`;
    layout.outerHTML = `<section class="jd-services"><div class="jd-section-title"><h2>Elige tus servicios</h2><span>Pago en el local</span></div>
      <p class="jd-hint">Puedes añadir varios servicios para la misma visita y profesional.</p>
      <div class="jd-service-list">${(b.services || []).map((s,i) => `<label class="jd-service"><input type="checkbox" value="${i}"><span><strong>${esc(s.name)}</strong><small>${Number(s.duration)} min</small></span><b>${money(Number(s.price))}</b></label>`).join('')}</div>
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
    document.querySelectorAll('.jd-service input').forEach(input => input.onchange = () => {
      const set = selected.get(id), index = Number(input.value);
      if (input.checked && set.size >= 10) {input.checked=false;return toast('Puedes seleccionar hasta 10 servicios por cita.');}
      if (input.checked) set.add(index); else set.delete(index);
      const items = [...set].map(i => b.services[i]);
      document.querySelector('#jd-total').textContent = items.length ? `${items.length} servicio${items.length>1?'s':''} · ${money(items.reduce((v,s)=>v+Number(s.price),0))}` : 'Selecciona un servicio';
      document.querySelector('#jd-duration').textContent = items.length ? `${items.reduce((v,s)=>v+Number(s.duration),0)} minutos en total` : 'Una sola reservación';
      document.querySelector('#jd-reserve').disabled = !items.length;
    });
    document.querySelector('#jd-reserve').onclick = () => reserveMultiple(id,[...selected.get(id)]);
    renderTopRating(id);
  }
  function paintStars(value) {
    draftRating = Number(value);
    document.querySelectorAll('#jd-top-rating input').forEach(input => {
      input.checked = Number(input.value) === draftRating;
      input.closest('label').classList.toggle('is-gold',Number(input.value)<=draftRating);
    });
    const valueLabel = document.querySelector('#jd-star-value');
    if (valueLabel) valueLabel.textContent = draftRating ? `${draftRating} de 5` : 'Selecciona';
  }
  function renderTopRating(id) {
    const host = document.querySelector('#jd-top-rating'); if (!host) return;
    const eligible = ownPast(id);
    reviewAppointment = eligible[0]?.id || '';
    draftRating = 0;
    host.innerHTML = `<div><strong>Tu opinión</strong><small>${eligible.length ? 'Elige tus estrellas y escribe abajo tu experiencia.' : 'Disponible después de tu primera cita.'}</small></div><fieldset class="jd-stars" ${eligible.length ? '' : 'disabled'}><legend class="jd-sr">Tu calificación</legend>${[1,2,3,4,5].map(n=>`<label><input type="radio" name="jd-rating" value="${n}"><span aria-hidden="true">★</span><span class="jd-sr">${n} estrellas</span></label>`).join('')}</fieldset><span id="jd-star-value">Selecciona</span>`;
    host.querySelectorAll('input').forEach(input => input.onchange = () => paintStars(input.value));
  }
  function configureComposer(id) {
    const form = document.querySelector('#jd-review-form'); if (!form) return;
    const picker = form.querySelector('[name="appointment"]');
    function update() {
      reviewAppointment = picker.value;
      const old = reviewItems.find(r => r.appointment_id===reviewAppointment && r.customer_id===data.me.id);
      const locked = old && Date.now() >= Date.parse(old.created_at)+3600000;
      form.querySelector('textarea').value = old?.comment || '';
      form.querySelector('textarea').disabled = !!locked;
      form.querySelector('[type="submit"]').disabled = !!locked;
      document.querySelectorAll('#jd-top-rating input').forEach(input => input.disabled = !!locked);
      paintStars(old?.rating || 0);
      form.querySelector('.jd-edit-note').textContent = locked ? 'Tu opinión ya fue publicada. El plazo de edición terminó.' : 'Puedes editar o eliminar tu comentario durante la primera hora.';
    }
    picker.onchange = update; update();
    form.onsubmit = async event => {
      event.preventDefault();
      if (!draftRating) return toast('Selecciona las estrellas en la parte superior.');
      const button = form.querySelector('[type="submit"]'); button.disabled=true;
      try {
        await wf('review-save',{appointment:reviewAppointment,action:'comentar',rating:draftRating,text:form.querySelector('textarea').value.trim()});
        await refreshCloud(false); route(); toast('Tu experiencia fue publicada.');
      } catch(error) {cloudError(error);button.disabled=false;}
    };
  }
  loadBusinessReviews = async function(id,selector,ownerView) {
    if (ownerView || data.role!=='cliente') return baseReviews(id,selector,ownerView);
    const result = await wf('reviews',{business:id});
    if (!location.hash.includes(`/negocio/${encodeURIComponent(id)}`) && !location.hash.includes(`/negocio/${id}`)) return;
    const host=document.querySelector(selector); if (!host) return;
    reviewItems=result.items || []; reviewBusiness=id;
    const eligible=ownPast(id);
    host.classList.add('jd-comments');
    host.innerHTML=`<div class="jd-section-title"><h2>Experiencias de clientes</h2>${badge(id)}</div>
      ${eligible.length ? `<form id="jd-review-form" class="jd-composer"><label>Tu visita<select name="appointment">${eligible.map(a=>`<option value="${esc(a.id)}">${esc(a.service)} · ${esc(prettyDate(a.date))}</option>`).join('')}</select></label><textarea required minlength="3" maxlength="1500" rows="3" placeholder="¿Cómo fue tu experiencia?"></textarea><div><small class="jd-edit-note"></small><button class="primary" type="submit">Publicar</button></div></form>` : '<p class="jd-hint">Reserva una cita para compartir tu experiencia después de tu visita.</p>'}
      <div class="jd-comment-list">${reviewItems.map(r=>{
        const mine=r.customer_id===data.me.id, editable=mine && Date.now()<Date.parse(r.created_at)+3600000;
        const counts=(result.reactions || []).filter(x=>x.review_id===r.id);
        return `<article class="jd-comment"><div class="jd-comment-avatar">${esc((r.customer_name || 'J').slice(0,1))}</div><div class="jd-comment-main"><div class="jd-comment-bubble"><strong>${esc(r.customer_name || 'Cliente')}</strong>${r.rating ? `<span class="jd-comment-stars" aria-label="${Number(r.rating)} de 5">${'★'.repeat(Number(r.rating))}<span>${'★'.repeat(5-Number(r.rating))}</span></span>` : ''}<p>${esc(r.comment)}</p></div><div class="jd-comment-meta"><time>${esc(wfDate(r.created_at))}</time>${editable ? `<button type="button" data-edit="${esc(r.appointment_id)}">Editar</button><button type="button" data-delete="${esc(r.appointment_id)}">Eliminar</button>` : ''}</div><div class="jd-reactions">${Object.entries(reactions).map(([key,[emoji,label]])=>{
          const value=counts.find(x=>x.reaction===key);
          return `<button type="button" aria-label="${label}" aria-pressed="${!!value?.mine}" data-review="${esc(r.id)}" data-reaction="${key}" class="${value?.mine?'is-active':''}">${emoji}<small>${Number(value?.total || 0)}</small></button>`;
        }).join('')}</div>${r.response ? `<div class="jd-owner-reply"><strong>${esc(find(id)?.name || 'Negocio')}</strong><p>${esc(r.response)}</p></div>` : ''}</div></article>`;
      }).join('') || '<p class="jd-hint">Sé la primera persona en compartir tu experiencia.</p>'}</div>`;
    configureComposer(id);
    host.querySelectorAll('[data-edit]').forEach(button=>button.onclick=()=>{
      const picker=host.querySelector('[name="appointment"]'); if (!picker)return;
      picker.value=button.dataset.edit;picker.dispatchEvent(new Event('change'));
      host.querySelector('textarea').focus();
    });
    host.querySelectorAll('[data-delete]').forEach(button=>button.onclick=()=>deleteBusinessReview(button.dataset.delete));
    host.querySelectorAll('[data-reaction]').forEach(button=>button.onclick=async()=>{
      button.disabled=true;
      try {
        await wf('review-react',{review:button.dataset.review,reaction:button.getAttribute('aria-pressed')==='true'?null:button.dataset.reaction});
        await loadBusinessReviews(id,selector,false);
      } catch(error){cloudError(error);button.disabled=false;}
    });
  };
  async function reserveMultiple(id,indices) {
    const b=find(id); if (!b || !indices.length)return;
    const items=indices.map(i=>b.services[i]);
    const duration=items.reduce((n,s)=>n+Number(s.duration),0),price=items.reduce((n,s)=>n+Number(s.price),0);
    modal(`<form id="jd-book-form" class="jd-book"><h2>Tu reservación</h2><p>${esc(b.name)}</p><div class="jd-book-items">${items.map(s=>`<div><span>${esc(s.name)}</span><strong>${money(Number(s.price))}</strong></div>`).join('')}</div><div class="jd-book-total"><strong>${money(price)}</strong><span>${duration} min · pago en el local</span></div><div class="form-row"><label>Profesional<select name="staff" required>${(b.staff || []).map(s=>`<option>${esc(s)}</option>`).join('')}</select></label><label>Fecha<input name="date" type="date" value="${today()}" min="${today()}" required></label></div><label>Horario<select name="time" required><option value="">Consultando…</option></select></label><label>Tu nombre<input name="name" required maxlength="80" value="${esc(data.profile?.name || '')}"></label><label>Teléfono<input name="phone" type="tel" required maxlength="30" value="${esc(data.profile?.phone || '')}"></label><label>Indicaciones · opcional<textarea name="notes" maxlength="500" rows="2"></textarea></label><button type="submit" class="primary full">Confirmar reservación</button></form>`);
    const form=document.querySelector('#jd-book-form');let request=0;
    async function refresh() {
      const seq=++request,staff=form.elements.staff.value,date=form.elements.date.value;
      form.elements.time.innerHTML='<option value="">Consultando…</option>';
      try {
        const result=await cloudAPI('availability',null,{business:id,date});
        if(seq!==request || !form.isConnected)return;
        const slots=[],open=minutes(b.hours.open),close=minutes(b.hours.close);
        const weekday=new Date(`${date}T12:00:00-07:00`).getDay();
        if((b.hours.days || []).includes(weekday)) for(let m=open;m+duration<=close;m+=15){
          const time=`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
          const blocked=(result.busy || []).some(a=>a.staff===staff && m<minutes(a.time)+Number(a.duration) && m+duration>minutes(a.time));
          if(!blocked && Date.parse(`${date}T${time}:00-07:00`)>Date.now())slots.push(time);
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
        await refreshCloud(false);closeModal();location.hash=`#/confirmacion/${result.id}`;route();
      }catch(error){cloudError(error);button.disabled=false;refresh();}
    };
  }
  route=function(){
    const result=baseRoute();
    const [page,id]=location.hash.replace(/^#\/?/,'').split('/');
    if(page==='negocio' && data.role==='cliente' && !isGuest())showDetail(decodeURIComponent(id || ''));
    return result;
  };
  if(document.querySelector('.client-content'))route();
})();
