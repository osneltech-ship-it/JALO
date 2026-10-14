import * as db from './db.js';
export async function businessLifecycle(action,body,a){
 if(!['biz-contract-status','biz-contract-cancel','biz-contract-resume'].includes(action))return null;
 if(!a||a.disabled)throw new Error('Inicia sesión para continuar');
 return await db.rpc('jalo_contract_action',{p_actor:a.id,p_business:body.business,p_action:action.slice(4),p_confirm:body.confirm===true});
}
// Llamar antes de business-save para impedir reabrir una baja desde el editor.
export async function guardContractEdit(a,business){
 if(a?.role==='creador')return;
 const lc=await db.one('business_contract_lifecycle','business_id=eq.'+encodeURIComponent(String(business)));
 if(lc&&lc.state!=='active')throw new Error('Contrato en proceso de baja. Contacta a soporte para reactivarlo.');
}
