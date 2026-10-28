import * as db from './db.js';
const enc=v=>encodeURIComponent(String(v));
const clean=(v,n=150)=>String(v||'').trim().slice(0,n);
const uuid=v=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v||''));
function fail(message,status=400){throw Object.assign(new Error(message),{status});}
async function creator(a){if(a?.role!=='creador'||(await db.one('admin_control','id=eq.1'))?.owner_id!==a.id)fail('Solo el creador puede revisar pagos',403);}
export async function transferPayments(action,body,a){
 if(!action.startsWith('transfer-'))return null;
 if(!a||a.disabled||a.deleted_at)fail('Inicia sesión para continuar',401);
 if(action==='transfer-destination'){await creator(a);return await db.one('payment_destination','id=eq.1')||{};}
 if(action==='transfer-destination-save'){
  await creator(a);const bank=clean(body.bank,100),holder=clean(body.holder,150),clabe=String(body.clabe||'').replace(/\s/g,'');
  if(bank.length<2||holder.length<3||!/^\d{18}$/.test(clabe))fail('Indica banco, titular y una CLABE de 18 dígitos');
  await db.upsert('payment_destination',{id:1,bank,holder,clabe,instructions:clean(body.instructions,500),updated_at:new Date().toISOString()});
  await db.insert('audit',{actor_id:a.id,action:'cuenta_cobro_actualizada',entity_id:'1',details:{bank}});return {ok:true};
 }
 if(action==='transfer-context'){
  const i=await db.one('invoices','id=eq.'+enc(body.invoice));if(!i)fail('Estado de cuenta no encontrado',404);
  const b=await db.one('businesses','id=eq.'+enc(i.business_id));if(b?.owner_id!==a.id)await creator(a);
  const [destination,reports]=await Promise.all([db.one('payment_destination','id=eq.1'),db.list('transfer_reports','invoice_id=eq.'+enc(i.id)+'&order=created_at.desc')]);
  return {invoice:i,businessName:b?.body?.name||'Negocio',destination,reports,totalCents:Number(i.base_cents)+Number(i.commission_cents)+Number(i.late_cents||0)};
 }
 if(action==='transfer-submit'){
  if(!uuid(body.requestKey)||!Number.isSafeInteger(body.amountCents)||body.amountCents<=0)fail('Importe o solicitud inválidos');
  const row=await db.rpc('jalo_transfer_submit',{p_actor:a.id,p_invoice:clean(body.invoice,180),p_key:body.requestKey,p_amount:body.amountCents,p_reference:clean(body.reference),p_receipt:clean(body.receiptPath,300),p_notes:clean(body.notes,500)});
  return {ok:true,report:row};
 }
 if(action==='transfer-list'){
  await creator(a);const status=['pending','approved','rejected'].includes(body.status)?body.status:'pending',page=Math.max(0,Math.min(10000,Math.floor(Number(body.page)||0)));
  const records=await db.request(`/rest/v1/transfer_reports?select=*&status=eq.${status}&order=created_at.desc,id&limit=26&offset=${page*25}`);
  const rows=[];for(const r of records.slice(0,25)){const b=await db.one('businesses','id=eq.'+enc(r.business_id));rows.push({...r,businessName:b?.body?.name||r.business_id});}
  return {rows,more:records.length>25,page};
 }
 if(action==='transfer-receipt'){
  if(!uuid(body.id))fail('Comprobante inválido');
  const r=await db.one('transfer_reports','id=eq.'+enc(body.id));if(!r)fail('Comprobante no encontrado',404);
  const b=await db.one('businesses','id=eq.'+enc(r.business_id));if(b?.owner_id!==a.id)await creator(a);
  const signed=await db.request('/storage/v1/object/sign/jalo-receipts/'+r.receipt_path,{method:'POST',body:{expiresIn:300}});
  return {url:new URL('/storage/v1'+signed.signedURL,process.env.SUPABASE_URL).href};
 }
 if(action==='transfer-review'){
  await creator(a);if(!uuid(body.id)||typeof body.approve!=='boolean')fail('Revisión inválida');
  return {ok:true,report:await db.rpc('jalo_transfer_review',{p_actor:a.id,p_report:body.id,p_approve:body.approve,p_note:clean(body.note,500)})};
 }
 fail('Acción no disponible');
}
