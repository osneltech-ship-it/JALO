import * as db from './db.js';
const enc=v=>encodeURIComponent(String(v));
export async function businessLedger(action,body,a){
 if(!['biz-billing-snapshot','biz-ad-request','biz-charge-report','biz-charge-paid'].includes(action))return null;
 if(!a || a.disabled){const e=new Error('Inicia sesión para continuar');e.status=401;throw e;}
 if(action==='biz-charge-report'||action==='biz-charge-paid'){
  const c=await db.one('business_charges','id=eq.'+enc(body.id));
  if(c?.bill_next_cycle)throw new Error('Esta publicidad se liquida dentro de su estado de cuenta mensual.');
  return null;
 }
 if(action==='biz-billing-snapshot'){
  await db.rpc('jalo_billing');
  return await db.rpc('jalo_business_statement',{p_actor:a.id,p_business:body.business});
 }
 const blocks=Number(body.blocks);
 if(!Number.isInteger(blocks)||blocks<1||blocks>30)throw new Error('Selecciona de 1 a 30 bloques');
 if(!/^[0-9a-f-]{36}$/i.test(body.requestKey || ''))throw new Error('Solicitud inválida');
 return await db.rpc('jalo_deferred_ad_request',{p_actor:a.id,p_business:body.business,p_blocks:blocks,p_key:body.requestKey});
}
