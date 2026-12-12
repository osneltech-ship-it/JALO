(() => {
 'use strict';
 const businessId=()=>typeof wfBusinessId==='function'?wfBusinessId():data.currentBusiness;
 let busy=false;
 function footer(){
  if(data.role!=='negocio')return;
  const host=document.getElementById('jbp-payments');if(!host||host.querySelector('#jalo-contract-footer'))return;
  (host.querySelector('#jb21-payment-visibility')||host).insertAdjacentHTML(host.querySelector('#jb21-payment-visibility')?'beforebegin':'beforeend',`<details id="jalo-contract-footer" class="jalo-contract-footer"><summary>Administrar contrato</summary><p>Para cancelar se liquida el saldo emitido y el ciclo en curso, incluida la mensualidad completa, comisiones y publicidad. Al validar el pago el negocio deja de aparecer y se suspende por 60 días. Después se da de baja; administración conserva el historial.</p><div id="jalo-contract-state"></div><button type="button" id="jalo-contract-cancel">Solicitar cancelación</button></details>`);
  document.getElementById('jalo-contract-cancel').onclick=confirmCancel;
  document.getElementById('jalo-contract-footer').addEventListener('toggle',e=>{if(e.target.open)status();});
 }
 async function status(){if(busy)return;busy=true;const id=businessId();try{
  const r=await wf('contract-status',{business:id});const host=document.getElementById('jalo-contract-state');if(!host||id!==businessId())return;
  const labels={active:'Contrato activo',settlement:'Liquidación pendiente',suspended:'Suspensión temporal',archived:'Negocio dado de baja'};
  const html=`<p><strong>${esc(labels[r.state]||r.state)}</strong>${r.state==='settlement'?` · ${money(r.balanceCents/100)} por liquidar`:''}${r.expiresAt?`<br>Plazo hasta ${esc(new Date(r.expiresAt).toLocaleDateString('es-MX'))}`:''}</p>${r.invoice?`<button type="button" id="jalo-contract-invoice">Ver liquidación</button>`:''}`;
  if(host.innerHTML!==html)host.innerHTML=html;
  const button=document.getElementById('jalo-contract-cancel');if(button)button.hidden=r.state!=='active';
  document.getElementById('jalo-contract-invoice')?.addEventListener('click',async()=>{await refreshCloud(false);showInvoice(r.invoice);});
 }catch(error){cloudError(error);}finally{busy=false;}}
 function confirmCancel(){modal(`<h2>¿Solicitar la cancelación?</h2><p>Se emitirá la liquidación del ciclo en curso y se impedirán nuevas reservas y promociones. El negocio se ocultará cuando administración valide todos los pagos. Las citas existentes se conservan: coordina su atención con tus clientes.</p><div class="row"><button type="button" class="secondary" id="jalo-contract-back">Volver</button><button type="button" class="primary" id="jalo-contract-confirm">Confirmar solicitud</button></div>`);
  document.getElementById('jalo-contract-back').onclick=closeModal;
  document.getElementById('jalo-contract-confirm').onclick=async e=>{const button=e.currentTarget;button.disabled=true;try{await wf('contract-cancel',{business:businessId(),confirm:true});await refreshCloud(false);closeModal();await window.jaloRefreshPayments?.();footer();await status();}catch(error){cloudError(error);if(button.isConnected)button.disabled=false;}};
 }
 let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;footer();});}).observe(document.body,{childList:true,subtree:true});footer();
})();
