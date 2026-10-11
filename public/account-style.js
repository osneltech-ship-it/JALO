/* JALO · Cargar al final de los scripts. No requiere cambios en Supabase. */
(() => {
  'use strict';
  const previousProfile=clientProfile;
  const logoURL=new URL('./logo-jalo.png',document.baseURI).href;
  function markLogo(el){
    if(!el || el.querySelector('.ja-app-logo'))return;
    const img=document.createElement('img');img.src=logoURL;img.alt='JALO';img.className='ja-app-logo';
    el.replaceChildren(img);
  }
  function brandLabels(){
    document.querySelectorAll('.eyebrow,.demo-pill,.brand-word,.app-wordmark,.jp-loyalty-head>span,.jd-photo-placeholder,.wf-admin-access .app-name').forEach(el=>{
      if(!el.querySelector('img') && /^jalo$/i.test(el.textContent.trim()))markLogo(el);
    });
    document.querySelectorAll('.jr-top>strong').forEach(el=>{
      if(el.querySelector('img'))return;
      const label=document.createElement('span');label.textContent='Reels';
      markLogo(el);el.appendChild(label);
    });
  }
  let brandingScheduled=false;
  new MutationObserver(()=>{
    if(brandingScheduled)return;brandingScheduled=true;
    requestAnimationFrame(()=>{brandingScheduled=false;brandLabels();});
  }).observe(document.body,{childList:true,subtree:true});
  brandLabels();

  clientProfile=function(){
    previousProfile();
    if(data.role!=='cliente' || isGuest())return;
    const content=document.querySelector('.client-content');if(!content)return;
    content.classList.add('ja-account-page');
    const heading=content.querySelector('.client-page-heading');
    if(heading)heading.innerHTML='<h1>Mi cuenta</h1>';
    const cards=content.querySelectorAll('.account-grid>.account-card');
    if(cards[0])cards[0].classList.add('ja-account-personal');
    if(cards[1])cards[1].classList.add('ja-account-tools');
    const photo=content.querySelector('.profile-photo');if(photo){photo.classList.add('ja-account-photo');photo.title='Cambiar y encuadrar foto';}
    const input=document.querySelector('#profilephoto');
    if(input){input.accept='image/jpeg,image/png,image/webp';input.onchange=async event=>{
      const file=event.target.files[0];event.target.value='';if(!file)return;
      if(!['image/jpeg','image/png','image/webp'].includes(file.type))return toast('Selecciona una foto JPG, PNG o WebP.');
      if(file.size>15728640)return toast('Selecciona una foto de hasta 15 MB.');
      try{await cropPhoto(file);}catch(error){cloudError(error);}
    };}
    if(photo && input){photo.setAttribute('role','button');photo.tabIndex=0;photo.setAttribute('aria-label','Cambiar y encuadrar foto de perfil');photo.onclick=()=>input.click();photo.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();input.click();}};}
    const tools=content.querySelector('.ja-account-tools');
    if(tools){
      tools.innerHTML=`<h2>Tu espacio</h2><div class="ja-account-links"><a href="#/citas-anteriores">${icon('calendar')}<span>Citas anteriores</span><b>›</b></a><a href="#/comprobantes">${icon('bag')}<span>Mis comprobantes</span><b>›</b></a><button id="ja-account-security">${icon('user')}<span>Correo y contraseña</span><b>›</b></button>${typeof jaloCommunicationPreferences==='function'?`<button id="ja-account-preferences">${icon('bell')}<span>Comunicaciones y recordatorios</span><b>›</b></button>`:''}<a href="#/denuncias">${icon('settings')}<span>Mis reportes</span><b>›</b></a><a href="#/soporte">${icon('phone')}<span>Ayuda y soporte</span><b>›</b></a></div><button id="ja-account-logout" class="ja-account-logout">Cerrar sesión</button>`;
      tools.querySelector('#ja-account-security').onclick=editCustomerSecurity;
      const preferences=tools.querySelector('#ja-account-preferences');if(preferences)preferences.onclick=jaloCommunicationPreferences;
      tools.querySelector('#ja-account-logout').onclick=logoutCloud;
    }
    const identity=content.querySelector('.profile-identity');
    if(identity && !identity.querySelector('.ja-photo-hint'))identity.insertAdjacentHTML('afterend','<p class="ja-photo-hint">Toca tu foto para moverla y ajustar el encuadre.</p>');
  };

  async function cropPhoto(file){
    const url=URL.createObjectURL(file),image=new Image();
    try{await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('No se pudo abrir esta fotografía'));image.src=url;});}catch(error){URL.revokeObjectURL(url);throw error;}
    const drafts=[...document.querySelectorAll('#customerprofile input,#customerprofile select')].map(el=>({id:el.id,value:el.value,checked:el.checked}));
    modal('<section class="ja-crop"><h2>Acomoda tu foto</h2><p>Arrastra la imagen y ajusta el zoom. El círculo muestra cómo se verá en JALO.</p><div id="ja-crop-area"><img id="ja-crop-image" alt="Vista previa de tu foto"><div class="ja-crop-mask"></div></div><label class="ja-crop-zoom">Zoom<input id="ja-crop-zoom" type="range" min="1" max="3" step="0.01" value="1"></label><div class="ja-crop-controls"><button type="button" id="ja-crop-reset" class="secondary">Centrar</button><button type="button" id="ja-crop-save" class="primary">Guardar foto</button></div><small id="ja-crop-status" role="status">Se usará este mismo encuadre en toda la app.</small></section>');
    const area=document.querySelector('#ja-crop-area'),preview=document.querySelector('#ja-crop-image'),slider=document.querySelector('#ja-crop-zoom'),save=document.querySelector('#ja-crop-save');
    preview.src=url;preview.draggable=false;
    let zoom=1,x=0,y=0,drag=null;
    function geometry(){
      const size=area.clientWidth,scale=Math.max(size/image.naturalWidth,size/image.naturalHeight)*zoom;
      const width=image.naturalWidth*scale,height=image.naturalHeight*scale;
      x=Math.max(-(width-size)/2,Math.min((width-size)/2,x));y=Math.max(-(height-size)/2,Math.min((height-size)/2,y));
      return {size,scale,width,height};
    }
    function draw(){const g=geometry();preview.style.width=g.width+'px';preview.style.height=g.height+'px';preview.style.left=(g.size-g.width)/2+x+'px';preview.style.top=(g.size-g.height)/2+y+'px';}
    draw();slider.oninput=()=>{zoom=Number(slider.value);draw();};
    document.querySelector('#ja-crop-reset').onclick=()=>{zoom=1;x=0;y=0;slider.value='1';draw();};
    area.onpointerdown=event=>{drag={id:event.pointerId,x:event.clientX,y:event.clientY};area.setPointerCapture(event.pointerId);};
    area.onpointermove=event=>{if(!drag || event.pointerId!==drag.id)return;x+=event.clientX-drag.x;y+=event.clientY-drag.y;drag.x=event.clientX;drag.y=event.clientY;draw();};
    area.onpointerup=area.onpointercancel=()=>{drag=null;};
    const resize=new ResizeObserver(draw);resize.observe(area);
    document.querySelector('#modal').addEventListener('close',()=>{resize.disconnect();URL.revokeObjectURL(url);},{once:true});
    save.onclick=async()=>{
      save.disabled=true;document.querySelector('#ja-crop-status').textContent='Guardando tu foto…';
      try{
        const g=geometry(),canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
        const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,512,512);
        ctx.drawImage(image,((g.width-g.size)/2-x)/g.scale,((g.height-g.size)/2-y)/g.scale,g.size/g.scale,g.size/g.scale,0,0,512,512);
        const result=canvas.toDataURL('image/jpeg',.88);
        await cloudAPI('avatar-upload',{base64:result.split(',')[1]});
        await refreshCloud(false);closeModal();clientProfile();
        for(const draft of drafts){const el=document.getElementById(draft.id);if(el){el.value=draft.value;if(el.type==='checkbox')el.checked=draft.checked;}}
        toast('Tu foto quedó actualizada.');
      }catch(error){cloudError(error);if(save.isConnected){save.disabled=false;document.querySelector('#ja-crop-status').textContent='No se guardó la foto. Puedes volver a intentarlo.';}}
    };
  }
  downloadCustomerReceipt=async function(id){const r=(data.receipts||[]).find(x=>x.id===id);if(!r)return;const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=1350;const c=canvas.getContext('2d');c.fillStyle='#f3f6f4';c.fillRect(0,0,1000,1350);c.fillStyle='#fff';c.fillRect(55,55,890,1230);c.fillStyle='#07382b';c.fillRect(55,55,890,200);c.fillStyle='#fff';c.font='bold 65px sans-serif';try{const logo=new Image();await new Promise((resolve,reject)=>{logo.onload=resolve;logo.onerror=reject;logo.src=logoURL;});const scale=Math.min(240/logo.naturalWidth,65/logo.naturalHeight);const w=logo.naturalWidth*scale,h=logo.naturalHeight*scale;c.fillStyle='#fff';c.fillRect(105,90,260,85);c.drawImage(logo,115+(240-w)/2,100+(65-h)/2,w,h);}catch{c.fillStyle='#fff';c.font='bold 38px sans-serif';c.fillText('Comprobante',105,155);}c.fillStyle='#fff';c.font='20px sans-serif';c.fillText('NAVOJOA · TU CIUDAD, TU PRÓXIMO LUGAR',105,209);c.fillStyle='#b99953';c.fillRect(55,255,890,7);let y=330;const line=(t,size=24,color='#172b23',bold=false)=>{c.fillStyle=color;c.font=(bold?'bold ':'')+size+'px sans-serif';const words=String(t).split(' ');let row='';for(const word of words){if(c.measureText(row+word).width>760){c.fillText(row,105,y);y+=size+10;row='';}row+=word+' ';}c.fillText(row,105,y);y+=size+18;};line('COMPROBANTE DE VISITA',21,'#087c59',true);line(r.businessName,34,'#142b21',true);line('Folio: '+r.id,18,'#718077');line('Fecha: '+r.date+' · Pago: '+r.paymentMethod,22);y+=25;line('Cliente',18,'#718077');line(r.name,26);line('Servicio',18,'#718077');line(r.service,26);line('Cita: '+r.appointmentDate+' · '+r.time,21);y+=28;c.strokeStyle='#e1e9e4';c.beginPath();c.moveTo(105,y);c.lineTo(895,y);c.stroke();y+=48;line('Subtotal: '+(r.subtotalCents===null?'pendiente de definir':money(r.subtotalCents/100)),24);line('IVA '+(r.vatRate===null?'por definir':r.vatRate==='exento'?'exento':r.vatRate+'%')+': '+(r.vatCents===null?'pendiente':money(r.vatCents/100)),24);y+=14;line('TOTAL PAGADO: '+money(r.totalCents/100),36,'#087c59',true);line('Precios totales; el IVA configurado está incluido.',18,'#718077');y=Math.max(y+30,1130);line('Comprobante comercial. No es una factura fiscal CFDI.',18,'#718077');line('Soporte: 642 150 7130 · osneltech@gmail.com',18,'#718077');canvas.toBlob(blob=>{if(!blob)return toast('No se pudo generar la imagen');const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='JALO-comprobante-'+r.date+'-'+r.id.slice(0,8)+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},'image/png');};
  if(location.hash.replace(/\/$/,)==='#/perfil' && data.role==='cliente' && !isGuest())clientProfile();
})();
