import { experienceBootstrap } from "./experience.js";
import crypto from 'node:crypto';
import * as db from './db.js';
import { text, dateOnly, receiptAmounts } from './core.js';
const eq=v=>encodeURIComponent(String(v));
function requireUser(a){if(!a){const e=new Error('Inicia sesión para continuar');e.status=401;throw e;}}
async function accessBusiness(a,id){requireUser(a);const b=await db.one('businesses','id=eq.'+eq(id));if(!b || (a.role!=='creador' && b.owner_id!==a.id)){const e=new Error('No tienes permiso para este negocio');e.status=403;throw e;}return b;}
export async function clientBootstrap(a,ids,liveIds){
  const today=dateOnly();
  const filter=a.role==='creador'?'':a.role==='negocio'?'business_id=in.('+ids.map(eq).join(',')+')':`active=eq.true&starts_on=lte.${today}&ends_on=gte.${today}`;
  const offers=a.role==='negocio'&&!ids.length?[]:await db.list('offers',filter+'&order=created_at.desc');
  const reports=a.role==='creador'?await db.list('business_reports','order=created_at.desc&limit=100'):await db.list('business_reports','customer_id=eq.'+a.id+'&order=created_at.desc');
  const appointments=await db.list('appointments','customer_id=eq.'+a.id+'&status=eq.completada&order=starts_at.desc');
  const receipts=appointments.map(x=>({id:x.id,date:x.body.completedAt?.slice(0,10)||x.body.date,
    business:x.business_id,businessName:x.body.businessName,name:x.body.name,service:x.body.service,
    issuedAt:x.body.completedAt||null,appointmentDate:x.body.date,time:x.body.time,
    paymentMethod:'Efectivo',...receiptAmounts(Number(x.price_cents),x.body.vatRate)}));
  let avatar=null;
  if(a.avatar_path){const signed=await db.request('/storage/v1/object/sign/jalo-profile-images/'+a.avatar_path,{method:'POST',body:{expiresIn:3600}});avatar=process.env.SUPABASE_URL+'/storage/v1'+signed.signedURL;}
  const experience = await experienceBootstrap(a);

return {
  offers: a.role === "cliente"
    ? offers.filter(o => liveIds.includes(o.business_id))
    : offers,
  reports,
  receipts,
  avatar,
  ...experience,

  businessRatings: await db.rpc("jalo_business_feedback_stats"),
};
}
export async function clientAction(action,body,a){
  if(!['offer-save','business-report','report-status','avatar-upload','account-update'].includes(action))return null;
  requireUser(a);
  if(action==='offer-save'){
    await accessBusiness(a,body.business);
    const discount=Number(body.discount||0);
    if(!Number.isInteger(discount)||discount<0||discount>100)throw new Error('Descuento inválido');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(body.start||'')||!/^\d{4}-\d{2}-\d{2}$/.test(body.end||'')||body.end<body.start)throw new Error('Fechas inválidas');
    const values={business_id:body.business,title:text(body.title,100),description:text(body.description,500),discount,starts_on:body.start,ends_on:body.end,active:body.active!==false};
    if(!values.title)throw new Error('Escribe el título de la oferta');
    if(body.id){const old=await db.one('offers','id=eq.'+eq(body.id));if(!old || old.business_id!==body.business)throw new Error('Oferta no autorizada');await db.patch('offers','id=eq.'+eq(body.id),values);}else await db.insert('offers',values);
    return {ok:true};
  }
  if(action==='business-report'){
    const b=await db.one('businesses','id=eq.'+eq(body.business));if(!b?.approved)throw new Error('Negocio no disponible');
    const reason=text(body.reason,80),description=text(body.description,1500);
    if(!['Negocio falso','Actividad ilícita','Contenido inapropiado','Otro'].includes(reason)||description.length<15)throw new Error('Describe lo sucedido con al menos 15 caracteres');
    const recent=await db.list('business_reports','customer_id=eq.'+a.id+'&created_at=gte.'+eq(new Date(Date.now()-86400000).toISOString()));if(recent.length>=5)throw new Error('Ya enviaste varias denuncias. Espera antes de enviar otra.');
    await db.insert('business_reports',{business_id:b.id,customer_id:a.id,reason,description});
    return {ok:true};
  }
  if(action==='report-status'){
    if(a.role!=='creador'){const e=new Error('No autorizado');e.status=403;throw e;}
    if(!['pendiente','en revisión','resuelta'].includes(body.status))throw new Error('Estado inválido');
    await db.patch('business_reports','id=eq.'+eq(body.id),{status:body.status});return {ok:true};
  }
  if(action==='avatar-upload'){
    const file=Buffer.from(String(body.base64||''),'base64');
    if(!file.length||file.length>1048576)throw new Error('Foto: máximo 1 MB');
    const png=file.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    const jpg=file[0]===255&&file[1]===216&&file[2]===255;
    const webp=file.toString('ascii',0,4)==='RIFF'&&file.toString('ascii',8,12)==='WEBP';
    if(!png&&!jpg&&!webp)throw new Error('Usa PNG, JPG o WebP');
    const path=a.id+'/'+crypto.randomUUID()+'.'+(png?'png':jpg?'jpg':'webp');
    const response=await fetch(process.env.SUPABASE_URL+'/storage/v1/object/jalo-profile-images/'+path,{method:'POST',headers:{...db.serviceHeaders(),'Content-Type':png?'image/png':jpg?'image/jpeg':'image/webp'},body:file,signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw new Error('No se pudo subir tu foto');
    await db.patch('profiles','id=eq.'+a.id,{avatar_path:path});return {ok:true,path};
  }
  // Cambios de correo/contraseña: sesión actual y reautenticación con contraseña vigente.
  if(action==='account-update'){
    const verified=await fetch(process.env.SUPABASE_URL+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:db.publicKey(),'Content-Type':'application/json'},body:JSON.stringify({email:a.email,password:String(body.currentPassword||'')}),signal:AbortSignal.timeout(15000)});
    const session=await verified.json();if(!verified.ok||session.user?.id!==a.id)throw new Error('La contraseña actual no coincide');
    const values={};if(body.email)values.email=text(body.email,200);if(body.password){if(String(body.password).length<12)throw new Error('Contraseña: mínimo 12 caracteres');values.password=String(body.password);}
    if(!Object.keys(values).length)throw new Error('Indica un cambio');
    const response=await fetch(process.env.SUPABASE_URL+'/auth/v1/user',{method:'PUT',headers:{apikey:db.publicKey(),Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify(values),signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw new Error('No se pudo actualizar la cuenta. Revisa la configuración de correo de Supabase.');return {ok:true};
  }
}
