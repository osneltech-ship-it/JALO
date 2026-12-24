/* Cargar al final de todos los scripts de JALO. */
(() => {
  'use strict';
  const previousWorkspace=businessWorkspace, previousRoute=route;
  let items=[],counts=[],page=1,hasMore=false,loading=false,offset=0,portalBusy=false;
  let player=null,observer=null,origin=null,muted=false,playingId=null,autoOpen=false;
  const viewTimers=new Map(),seen=new Set(),reactionBusy=new Set();
  function stopView(id){clearTimeout(viewTimers.get(id));viewTimers.delete(id);}
  function startView(id){if(seen.has(id)||viewTimers.has(id)||document.hidden)return;viewTimers.set(id,setTimeout(async()=>{viewTimers.delete(id);if(!player||playingId!==id||document.hidden)return;const el=[...player.querySelectorAll('.jr-item')].find(x=>x.dataset.reelId===id),track=player.querySelector('.jr-track');if(!el||!track)return;const r=el.getBoundingClientRect(),t=track.getBoundingClientRect();if(Math.max(0,Math.min(r.bottom,t.bottom)-Math.max(r.top,t.top))/r.height<.7)return;try{await wf('ad-view',{id});seen.add(id);}catch{}},3000));}
  const emojis={like:['👍','Me gusta'],heart:['💚','Me encanta'],laugh:['😆','Me divierte'],wow:['😮','Me asombra']};
  const now=()=>Date.now()+offset;
  const valid=ad=>Date.parse(ad.endsAt || ad.ends_at)>now();
  const onOffers=()=>location.hash.replace(/\/$/,'')==='#/ofertas' && data.role==='cliente';
  const reactionPaths={
    heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
    like:'<path d="M7 10v11H3V10h4Zm0 0 5-7a2 2 0 0 1 2 2l-1 5h6a2 2 0 0 1 2 2l-2 7a3 3 0 0 1-3 2H7"/>',
    laugh:'<circle cx="12" cy="12" r="9"/><path d="m6 9 2-1 2 1m4 0 2-1 2 1M7 13h10a5 5 0 0 1-10 0Z"/>',
    wow:'<circle cx="12" cy="12" r="9"/><path d="M8 8v2m8-2v2"/><ellipse cx="12" cy="15" rx="2" ry="3"/>'
  };
  const vector=key=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${reactionPaths[key]}</svg>`;
  const compact=value=>new Intl.NumberFormat('es-MX',{notation:value>=10000?'compact':'standard',maximumFractionDigits:1}).format(value);
  function reactionButtons(ad){
    const rows=counts.filter(r=>r.ad_id===ad.id),mine=rows.find(r=>r.mine)?.reaction;
    const total=rows.reduce((n,r)=>n+Number(r.total || 0),0);
    return `<div class="je-reaction-control"><button type="button" class="je-main ${mine?'is-active':''}" data-ad="${esc(ad.id)}" data-reaction="${mine || 'heart'}" aria-label="${mine?'Quitar tu reacción':'Me encanta'}" aria-pressed="${!!mine}">${vector(mine || 'heart')}<small>${compact(total)}</small></button><button type="button" class="je-more" aria-label="Elegir otra reacción" aria-expanded="false"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg></button><div class="je-picker" hidden>${Object.entries(emojis).map(([key,[,label]])=>`<button type="button" data-ad="${esc(ad.id)}" data-reaction="${key}" class="${mine===key?'is-active':''}" aria-label="${label}" title="${label}" aria-pressed="${mine===key}">${vector(key)}</button>`).join('')}</div></div>`;
  }
  async function react(id,reaction){
    if(reactionBusy.has(id))return;reactionBusy.add(id);
    document.querySelectorAll(`[data-reactions-for="${id}"] button`).forEach(b=>b.disabled=true);
    try{
      const result=await wf('ad-react',{id,reaction});
      counts=counts.filter(r=>r.ad_id!==id).concat(result.reactions || []);
      document.querySelectorAll(`[data-reactions-for="${id}"]`).forEach(group=>{
        const ad=items.find(r=>r.id===id);if(ad){group.innerHTML=reactionButtons(ad);bindReactions(group);}
      });
    }catch(error){cloudError(error);}finally{reactionBusy.delete(id);document.querySelectorAll(`[data-reactions-for="${id}"] button`).forEach(b=>b.disabled=false);}
  }
  function bindReactions(host){
    host.querySelectorAll('[data-reaction]').forEach(button=>button.onclick=()=>react(button.dataset.ad,button.getAttribute('aria-pressed')==='true'?null:button.dataset.reaction));
    host.querySelectorAll('.je-more').forEach(button=>button.onclick=()=>{
      const picker=button.parentElement.querySelector('.je-picker'),open=picker.hidden;
      document.querySelectorAll('.je-picker').forEach(p=>p.hidden=true);
      document.querySelectorAll('.je-more').forEach(b=>b.setAttribute('aria-expanded','false'));
      picker.hidden=!open;button.setAttribute('aria-expanded',String(open));
    });
  }
  document.addEventListener('pointerdown',event=>{if(event.target.closest('.je-reaction-control'))return;document.querySelectorAll('.je-picker').forEach(p=>p.hidden=true);document.querySelectorAll('.je-more').forEach(b=>b.setAttribute('aria-expanded','false'));});
  document.addEventListener('keydown',event=>{if(event.key==='Escape')document.querySelectorAll('.je-picker:not([hidden])').forEach(p=>{p.hidden=true;const button=p.parentElement.querySelector('.je-more');button.setAttribute('aria-expanded','false');button.focus();event.preventDefault();event.stopPropagation();});},true);
  function media(ad,reel=false){
    if(ad.media_type!=='video')return `<img src="${esc(ad.mediaURL)}" alt="${esc(ad.title)}" loading="lazy">`;
    if(!reel && ad.thumbnailURL)return `<img src="${esc(ad.thumbnailURL)}" alt="Vista previa de ${esc(ad.title)}" loading="lazy">`;
    return `<video src="${esc(ad.mediaURL)}${!reel?'#t=0.1':''}" ${ad.thumbnailURL?`poster="${esc(ad.thumbnailURL)}"`:''} ${reel?'loop playsinline':'muted playsinline'} preload="${reel?'none':'metadata'}" aria-label="${esc(ad.title)}"></video>`;
  }
  function card(ad){return `<article class="ja-card"><button type="button" class="ja-card-media" data-open-reel="${esc(ad.id)}" aria-label="Ver anuncio de ${esc(ad.businessName)}">${media(ad)}<span class="ja-media-label">${ad.media_type==='video'?'▶ Video':'▣ Foto'}</span>${ad.discount?`<span class="ja-discount">${Number(ad.discount)}% OFF</span>`:''}</button><div class="ja-card-info"><small>PUBLICIDAD · ${esc(ad.businessName)}</small><h2>${esc(ad.title)}</h2><p>${esc(ad.description)}</p><div class="ja-reactions" data-reactions-for="${esc(ad.id)}">${reactionButtons(ad)}</div><a class="ja-business" href="#/negocio/${encodeURIComponent(ad.business_id)}">Ver negocio →</a></div></article>`;}
  function renderFeed(){
    const target=document.querySelector('#ja-feed');if(!target)return;
    const signature=JSON.stringify({items:items.filter(valid),counts});if(target.dataset.mediaSignature===signature)return;target.dataset.mediaSignature=signature;
    target.innerHTML=items.filter(valid).map(card).join('') || '<div class="ja-empty"><strong>Las próximas ofertas están por llegar</strong><p>Aquí aparecerán los anuncios de negocios con publicidad activa.</p><a href="#/">Explorar negocios →</a></div>';
    target.querySelectorAll('[data-open-reel]').forEach(button=>button.onclick=()=>openReels(button.dataset.openReel,button));
    bindReactions(target);
    const more=document.querySelector('#ja-more');if(more){more.hidden=!hasMore;more.disabled=loading;}
  }
  async function loadFeed(append=false){
    if(loading)return;loading=true;
    try{
      const result=await wf('ads-feed',{page:append?page+1:1});
      if(result.serverNow)offset=Date.parse(result.serverNow)-Date.now();
      page=result.page;hasMore=result.hasMore;
      items=append?items.concat(result.items.filter(a=>!items.some(b=>b.id===a.id))):result.items;
      counts=append?counts.concat(result.reactions || []):result.reactions || [];
      if(onOffers()){renderFeed();if(autoOpen && !append && items.some(valid)){autoOpen=false;openReels(items.find(valid).id,document.querySelector("#ja-open-reels"));}}
      return result.items;
    }catch(error){
      if(!items.length && onOffers()){
        const feed=document.querySelector('#ja-feed');if(feed)feed.innerHTML='<div class="ja-empty"><p>No pudimos cargar los anuncios.</p><button id="ja-retry" class="secondary">Reintentar</button></div>';
        document.querySelector('#ja-retry')?.addEventListener('click',()=>loadFeed());
      }else cloudError(error);
    }finally{loading=false;const more=document.querySelector('#ja-more');if(more)more.disabled=false;}
  }
  clientOffers=function(){
    if(isGuest())return needAccount();
    items=[];counts=[];page=1;hasMore=false;autoOpen=true;
    shell(`<section class="ja-page"><div class="ja-heading"><div><h1>¿JALAS un ofertón?</h1></div><button id="ja-open-reels" type="button">▶ Ver reels</button></div><div id="ja-feed" class="ja-grid"><div class="ja-empty">Cargando anuncios…</div></div><button id="ja-more" class="secondary ja-more" hidden>Cargar más</button></section>`,'ofertas');
    document.querySelector('#ja-open-reels').onclick=event=>{
      if(!items.some(valid))return toast('Todavía no hay anuncios activos.');
      openReels(items.find(valid).id,event.currentTarget);
    };
    document.querySelector('#ja-more').onclick=()=>loadFeed(true);
    loadFeed();
  };
  function reel(ad){return `<article class="jr-item" data-reel-id="${esc(ad.id)}"><div class="jr-media">${media(ad,true)}</div><div class="jr-gradient"></div><div class="jr-caption"><div class="jr-business-head">${ad.logo?`<img src="${esc(ad.logo)}" alt="">`:'<span class="jr-logo-placeholder">J</span>'}<div><strong>${esc(ad.businessName)}</strong><small>Publicidad en JALO</small></div></div><h2>${esc(ad.title)}</h2><p>${esc(ad.description)}</p>${ad.discount?`<span class="jr-off">${Number(ad.discount)}% de descuento</span>`:''}<button class="jr-visit" data-visit="${esc(ad.business_id)}">Ver negocio y reservar →</button></div><div class="jr-actions ja-reactions" data-reactions-for="${esc(ad.id)}">${reactionButtons(ad)}</div>${ad.media_type==='video'?'<button class="jr-play" aria-label="Reproducir o pausar video">Ⅱ</button>':''}</article>`;}
  function cleanupPlayer(){
    if(!player)return;
    player.querySelectorAll('video').forEach(video=>video.pause());observer?.disconnect();observer=null;
    for(const id of viewTimers.keys())stopView(id);
    player.close();player.remove();player=null;playingId=null;
    if(origin?.isConnected)origin.focus();
  }
  function closePlayer(){if(history.state?.jaloAdsOverlay)history.back();else cleanupPlayer();}
  window.addEventListener('popstate',()=>{if(player && !history.state?.jaloAdsOverlay)cleanupPlayer();});
  async function appendReels(){
    if(!player || !hasMore || loading)return;
    const added=await loadFeed(true);if(!player || !added)return;
    const track=player.querySelector('.jr-track');
    for(const ad of added.filter(valid)){track.insertAdjacentHTML('beforeend',reel(ad));const article=track.lastElementChild;observer.observe(article);}
    bindPlayer();
  }
  function bindPlayer(){
    if(!player)return;bindReactions(player);
    player.querySelectorAll('.jr-media').forEach(media=>{
      let lastTap=0,lastX=0,lastY=0;
      media.onpointerup=event=>{
        const time=Date.now(),double=time-lastTap<320 && Math.hypot(event.clientX-lastX,event.clientY-lastY)<25;
        lastTap=time;lastX=event.clientX;lastY=event.clientY;if(!double)return;lastTap=0;
        const article=media.closest('.jr-item'),id=article.dataset.reelId;
        if(!counts.some(r=>r.ad_id===id && r.mine && r.reaction==='heart'))react(id,'heart');
        article.querySelector('.je-heart-burst')?.remove();
        const burst=document.createElement('span');burst.className='je-heart-burst';burst.innerHTML=vector('heart');burst.setAttribute('aria-hidden','true');media.appendChild(burst);setTimeout(()=>burst.remove(),750);
      };
    });
    player.querySelectorAll('[data-visit]').forEach(button=>button.onclick=()=>{
      const state={...history.state};delete state.jaloAdsOverlay;
      history.replaceState(state,'',`#/negocio/${encodeURIComponent(button.dataset.visit)}`);
      cleanupPlayer();route();
    });
    player.querySelectorAll('.jr-play').forEach(button=>button.onclick=async()=>{
      const video=button.closest('.jr-item').querySelector('video');
      if(video.paused){try{video.muted=muted;await video.play();button.textContent='Ⅱ';}catch{toast('No se pudo reproducir este video.');}}
      else{video.pause();button.textContent='▶';}
    });
  }
  function openReels(id,button){
    if(player)return;autoOpen=false;origin=button;muted=false;
    const dialog=document.createElement('dialog');dialog.className='jr-dialog';dialog.setAttribute('aria-label','Anuncios de negocios');
    dialog.innerHTML=`<div class="jr-top"><strong>JALO <span>Reels</span></strong><div><button class="jr-sound" aria-label="Silenciar">🔊</button><button class="jr-close" aria-label="Cerrar reels">×</button></div></div><div class="jr-track">${items.filter(valid).map(reel).join('')}</div>`;
    document.body.appendChild(dialog);player=dialog;dialog.showModal();
    history.pushState({...history.state,jaloAdsOverlay:true},'',location.href);
    const track=dialog.querySelector('.jr-track');
    observer=new IntersectionObserver(entries=>{
      for(const entry of entries){
        const video=entry.target.querySelector('video');
        if(entry.isIntersecting && entry.intersectionRatio>=.7){
          playingId=entry.target.dataset.reelId;startView(playingId);
          const next=entry.target.nextElementSibling?.querySelector('video');if(next && !navigator.connection?.saveData && !['slow-2g','2g'].includes(navigator.connection?.effectiveType))next.preload='metadata';
          if(video){video.muted=muted;video.play().catch(()=>{const play=entry.target.querySelector('.jr-play');if(play){play.textContent='▶';play.setAttribute('aria-label','Toca para reproducir con sonido');}});}
          if(entry.target===track.lastElementChild)appendReels();
        }else {stopView(entry.target.dataset.reelId);if(video)video.pause();}
      }
    },{root:track,threshold:[0,.7]});
    track.querySelectorAll('.jr-item').forEach(article=>observer.observe(article));
    bindPlayer();dialog.querySelector('.jr-close').onclick=closePlayer;
    dialog.addEventListener('cancel',event=>{event.preventDefault();closePlayer();});
    dialog.querySelector('.jr-sound').onclick=event=>{
      muted=!muted;dialog.querySelectorAll('video').forEach(video=>video.muted=muted);
      event.currentTarget.textContent=muted?'🔇':'🔊';event.currentTarget.setAttribute('aria-label',muted?'Activar sonido':'Silenciar');
    };
    dialog.addEventListener('keydown',event=>{
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();track.scrollBy({top:track.clientHeight*(event.key==='ArrowDown'?1:-1),behavior:'smooth'});}
    });
    const target=[...track.children].find(el=>el.dataset.reelId===id);if(target)track.scrollTop=target.offsetTop-track.offsetTop;
    dialog.querySelector('.jr-close').focus();
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){for(const id of viewTimers.keys())stopView(id);player?.querySelectorAll('video').forEach(video=>video.pause());}
    else if(player && playingId)startView(playingId);
  });
  setInterval(()=>{
    if(document.hidden)return;
    if(player && playingId && !valid(items.find(a=>a.id===playingId) || {endsAt:0})){closePlayer();toast('Esta publicidad terminó.');}
    if(onOffers() && !player && items.some(ad=>!valid(ad))){items=items.filter(valid);renderFeed();}
  },1000);
  let portalBusiness=null,editing=false;
  async function renderCampaigns(business){
    const host=document.querySelector('#ja-campaigns');if(!host)return;
    let result;
    try{result=await wf('ads-campaigns',{business});}catch{
      if(host.isConnected&&!host.querySelector('h2, #ja-campaign-retry')){host.innerHTML='<p class="ja-muted">No se pudieron consultar tus publicaciones.</p><button id="ja-campaign-retry" class="secondary">Reintentar</button>';host.querySelector('#ja-campaign-retry').onclick=()=>renderCampaigns(business);}
      return;
    }
    if(!host.isConnected)return;
    const html=`<h2>Mis ofertas y reels</h2><p class="ja-muted">Una publicación por promoción pagada. Fotos JPG, PNG, WebP o videos MP4 y WebM, hasta 20 MB.</p>${result.items.map(p=>`<article class="ja-campaign" data-item-id="campaign-${esc(p.id)}"><div><strong>${esc(p.ad?.title || `${Number(p.blocks)*2} días de publicidad`)}</strong><small>${p.allowed?`Vigente hasta ${esc(new Date(p.ends_at).toLocaleString('es-MX',{timeZone:'America/Hermosillo',dateStyle:'short',timeStyle:'short'}))}`:p.paymentStatus==='pagado'?'Promoción terminada o negocio no disponible':'Pendiente de validación del pago'}</small></div>${p.ad?`<div class="ja-ad-stats"><strong>${Number(p.ad.stats?.views || 0).toLocaleString('es-MX')}<small>Visualizaciones</small></strong><strong>${Number(p.ad.stats?.people || 0).toLocaleString('es-MX')}<small>Personas</small></strong><div class="ja-stat-reactions">${Object.entries(emojis).map(([key,[emoji,label]])=>`<span title="${label}">${emoji} <b>${Number(p.ad.stats?.reactions?.[key] || 0)}</b></span>`).join('')}</div></div>`:''}<button type="button" data-campaign="${esc(p.id)}" ${p.allowed?'':'disabled'}>${p.ad?'Editar anuncio':'Subir anuncio'}</button></article>`).join('') || '<p class="ja-muted">Solicita publicidad arriba para comenzar.</p>'}`;
    if(host.dataset.campaigns!==html || !host.querySelector('h2')){
      window.jaloMorph(host,html);
      host.dataset.campaigns=html;
    }
    host.querySelectorAll('[data-campaign]').forEach(button=>button.onclick=()=>editAd(result.items.find(p=>p.id===button.dataset.campaign),business));
  }
  businessWorkspace=async function(tab='resumen',forcedId=null){
    const startHash=location.hash;
    const result=await previousWorkspace(tab,forcedId);
    if(location.hash!==startHash)return result;
    portalBusiness=tab==='publicidad'?(forcedId || wfBusinessId()):null;
    if(portalBusiness && !document.querySelector('#ja-campaigns')){
      document.querySelector('.wf-ad-panel')?.insertAdjacentHTML('afterend','<section id="ja-campaigns" class="wf-panel">Consultando publicaciones…</section>');
      await renderCampaigns(portalBusiness);
    }
    return result;
  };
  async function uploadFile(plan,file,progress,signal){
    const token=await accessToken();if(!token)throw new Error('Vuelve a iniciar sesión');
    return new Promise((resolve,reject)=>{
      const xhr=new XMLHttpRequest();xhr.open('POST',plan.uploadURL);xhr.timeout=180000;
      xhr.setRequestHeader('apikey',plan.publicKey);xhr.setRequestHeader('Authorization','Bearer '+token);
      xhr.setRequestHeader('Content-Type',file.type);xhr.setRequestHeader('x-upsert','false');
      xhr.upload.onprogress=event=>{if(event.lengthComputable)progress(Math.round(event.loaded/event.total*100));};
      xhr.onload=()=>xhr.status>=200 && xhr.status<300?resolve():reject(new Error('No se pudo subir el archivo. Comprueba que la promoción siga vigente.'));
      xhr.onerror=()=>reject(new Error('Falló la conexión durante la subida. Vuelve a intentarlo.'));
      xhr.ontimeout=()=>reject(new Error('La subida tardó demasiado. Vuelve a intentarlo.'));
      xhr.onabort=()=>reject(new Error('Subida cancelada'));
      if(signal.aborted){reject(new Error('Subida cancelada'));return;}
      signal.addEventListener('abort',()=>xhr.abort(),{once:true});
      xhr.send(file);
    });
  }
  async function compressAdImage(file){
    const url=URL.createObjectURL(file),image=new Image();
    try{await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('No se pudo abrir la foto.'));image.src=url;});
      const scale=Math.min(1,1280/Math.max(image.naturalWidth,image.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.round(image.naturalWidth*scale);canvas.height=Math.round(image.naturalHeight*scale);canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('No se pudo optimizar la foto.')),'image/webp',.82));
    }finally{URL.revokeObjectURL(url);}
  }
  async function makeThumbnail(file){
    const video=document.createElement('video'),src=URL.createObjectURL(file);
    video.muted=true;video.playsInline=true;video.preload='auto';
    try{return await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>fail(),20000);
      const fail=()=>{clearTimeout(timer);reject(new Error('No se pudo generar la miniatura. Prueba un video MP4 compatible.'));};
      const capture=()=>{
        if(!video.videoWidth)return fail();
        const canvas=document.createElement('canvas'),scale=Math.min(1,720/video.videoWidth);
        canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
        canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
        canvas.toBlob(blob=>{clearTimeout(timer);if(blob)resolve(blob);else fail();},'image/jpeg',.85);
      };
      video.onerror=fail;video.onloadeddata=()=>{const t=Math.min(.5,Math.max(0,(video.duration || 0)/2));if(t>0){video.onseeked=capture;video.currentTime=t;}else capture();};
      video.src=src;
    });}finally{video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(src);}
  }
  function editAd(p,business){
    editing=true;const ad=p.ad;
    modal(`<form id="ja-editor"><h2>${ad?'Editar publicación':'Publicar oferta o reel'}</h2><p class="ja-muted">${esc(find(business)?.name || 'Tu negocio')} · promoción pagada</p><label>Título<input name="title" required minlength="3" maxlength="100" value="${esc(ad?.title || '')}"></label><label>Descripción<textarea name="description" maxlength="1500" rows="3">${esc(ad?.description || '')}</textarea></label><label>Descuento · opcional<input name="discount" type="number" min="0" max="100" step="1" value="${Number(ad?.discount || 0)}"></label><label>Foto o video<input name="media" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" ${ad?'':'required'}></label>${ad?'<small class="ja-muted">Deja el archivo vacío para conservar el actual.</small>':''}<label class="ja-checkbox"><input name="active" type="checkbox" ${ad?.active===false?'':'checked'}>Solicitar publicación (revisión hasta 24 horas)</label><p id="ja-upload-status" role="status"></p><button type="submit" class="primary full">Guardar publicación</button></form>`);
    const form=document.querySelector('#ja-editor'),uploadAbort=new AbortController();let previewURL=null;
    form.elements.media.closest('label').insertAdjacentHTML('afterend','<div class="ja-editor-preview" id="ja-preview"></div>');
    const preview=form.querySelector('#ja-preview');
    if(ad)preview.innerHTML=ad.media_type==='video'?`<video src="${esc(ad.mediaURL)}" controls playsinline preload="metadata"></video>`:`<img src="${esc(ad.mediaURL)}" alt="Tu anuncio">`;
    form.elements.media.onchange=()=>{
      if(previewURL)URL.revokeObjectURL(previewURL);
      const file=form.elements.media.files[0];if(!file)return;
      if(!['image/jpeg','image/png','image/webp','video/mp4','video/webm'].includes(file.type)||file.size>20971520){form.elements.media.value='';preview.innerHTML='';return toast('Selecciona una foto JPG, PNG o WebP, o video MP4 o WebM de hasta 20 MB.');}
      previewURL=URL.createObjectURL(file);preview.innerHTML=file.type.startsWith('video/')?`<video src="${previewURL}" controls playsinline preload="metadata"></video>`:`<img src="${previewURL}" alt="Vista previa del anuncio">`;
    };
    document.querySelector('#modal').addEventListener('close',()=>{editing=false;uploadAbort.abort();if(previewURL)URL.revokeObjectURL(previewURL);},{once:true});
    form.onsubmit=async event=>{
      event.preventDefault();const button=event.submitter;button.disabled=true;
      const status=form.querySelector('#ja-upload-status');
      try{
        let thumbnailPath=ad?.thumbnail_path || null;let path=ad?.media_path;let file=form.elements.media.files[0];if(file?.type.startsWith('image/'))file=await compressAdImage(file);
        if(file){
          const plan=await wf('ad-upload',{promotion:p.id,mime:file.type,size:file.size});
          await uploadFile(plan,file,percent=>status.textContent=`Subiendo archivo: ${percent}%`,uploadAbort.signal);path=plan.path;
          thumbnailPath=null;
          if(file.type.startsWith('video/')){
            status.textContent='Generando miniatura…';
            const thumbnail=await makeThumbnail(file);
            const posterPlan=await wf('ad-upload',{promotion:p.id,mime:'image/jpeg',size:thumbnail.size});
            await uploadFile(posterPlan,thumbnail,()=>{},uploadAbort.signal);thumbnailPath=posterPlan.path;
          }
        }
        if(!path)throw new Error('Selecciona una foto o video');
        if(uploadAbort.signal.aborted || !form.isConnected)throw new Error('Publicación cancelada');
        status.textContent='Guardando publicación…';
        await wf('ad-publish',{promotion:p.id,title:form.elements.title.value.trim(),description:form.elements.description.value.trim(),discount:Number(form.elements.discount.value || 0),path,thumbnailPath,active:form.elements.active.checked});
        closeModal();editing=false;await renderCampaigns(business);toast('Anuncio enviado a revisión (hasta 24 horas).');
      }catch(error){if(!uploadAbort.signal.aborted){cloudError(error);status.textContent='No se guardó la publicación. Puedes volver a intentarlo.';button.disabled=false;}}
    };
  }
  window.jaloAdminAdEditor=async function(){
    if(data.role!=='creador')return;
    modal(`<h2>Publicar en nombre de un negocio</h2><label>Negocio<select id="ja-admin-business">${data.businesses.map(b=>`<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('')}</select></label><button type="button" class="primary full" id="ja-admin-load">Consultar campañas</button><div id="ja-campaigns" aria-live="polite"></div><hr><label>Bloques pagados (2 días por bloque)<input id="ja-admin-blocks" type="number" min="1" max="30" value="1"></label><p>$93 MXN por bloque según tarifa existente.</p><button id="ja-admin-create" type="button" class="primary full">Registrar campaña pagada y subir anuncio</button>`);
    document.getElementById('ja-admin-create').onclick=async e=>{const button=e.currentTarget,business=document.getElementById('ja-admin-business').value,blocks=Number(document.getElementById('ja-admin-blocks').value);if(!business||!Number.isInteger(blocks)||blocks<1||blocks>30)return toast('Selecciona negocio y bloques válidos');if(!confirm(`¿Confirmas haber recibido $${blocks*93} MXN por ${blocks*2} días?`))return;button.disabled=true;try{const r=await wf('ad-admin-create',{business,blocks,paymentConfirmed:true});editAd({id:r.id,blocks},business);}catch(error){cloudError(error);button.disabled=false;}};
    document.getElementById('ja-admin-load').onclick=()=>{const id=document.getElementById('ja-admin-business').value;if(id)renderCampaigns(id);};
  };
  if(typeof customerOfferEditor==='function')customerOfferEditor=function(id){location.hash='#/negocio-panel/publicidad';businessWorkspace('publicidad',id).catch(cloudError);};
  if(typeof hideOffer==='function')hideOffer=function(){location.hash='#/negocio-panel/publicidad';};
  setInterval(async()=>{
    if(document.hidden || portalBusy || editing || document.querySelector('#modal[open]'))return;
    portalBusy=true;try{
      if(portalBusiness && document.querySelector('#ja-campaigns'))await renderCampaigns(portalBusiness);
      else if(onOffers() && !player && page===1)await loadFeed();
    }catch{}finally{portalBusy=false;}
  },15000);
  route=function(){const result=previousRoute();const report=document.querySelector('.detail-report'),services=document.querySelector('.jd-services');if(report && services)services.after(report);return result;};
  if(document.querySelector('.client-content'))route();
})();
