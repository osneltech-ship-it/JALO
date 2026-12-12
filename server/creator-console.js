import {retireAccount,releasePreviouslyDeleted} from './account-removal.js';
import * as db from './db.js';
const tables={profiles:['name','first_name','last_name','phone','gender','colony','disabled'],businesses:['body','approved','manual_blocked','monthly_cents','penalty_cents'],appointments:[],business_reports:['status'],business_comments:['deleted'],business_ads:[],notifications:[],audit:[],invoices:[],business_charges:[],business_contract_lifecycle:[],offers:['title','description','discount','starts_on','ends_on','active']};
export async function creatorConsole(action,body,a){
 if(!action.startsWith('creator-'))return null;
 if(!a||a.disabled||a.role!=='creador'){const e=new Error('Solo administración puede acceder');e.status=403;throw e;}
 const table=String(body.table||'');if(!Object.hasOwn(tables,table))throw new Error('Apartado no permitido');
 const key=table==='business_contract_lifecycle'?'business_id':'id';
 if(action==='creator-account-create'){
  const email=String(body.email||'').trim().toLowerCase(),password=String(body.password||''),name=String(body.name||'').trim(),role=body.role;
  if(table!=='profiles'||!['cliente','negocio'].includes(role)||!name||name.length>120||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<12||password.length>200)throw new Error('Revisa nombre, correo, tipo y contraseña (mínimo 12 caracteres)');
  await db.insert('audit',{actor_id:a.id,action:'admin_account_create_requested',entity_id:role});
  await releasePreviouslyDeleted(email,a);
  const result=await db.request('/auth/v1/admin/users',{method:'POST',body:{email,password,email_confirm:true,user_metadata:{name,phone:String(body.phone||'').slice(0,30)}}});
  const user=result.user||result;if(!user.id)throw new Error('No se recibió el usuario creado');
  try{await db.upsert('profiles',{id:user.id,name,phone:String(body.phone||'').slice(0,30),role,disabled:false});}
  catch(error){throw new Error('Cuenta Auth creada con ID '+user.id+'. Falta completar el perfil desde administración. No repetir la creación.');}
  await db.insert('audit',{actor_id:a.id,action:'admin_account_created',entity_id:user.id});
  return {ok:true,id:user.id};
 }

 if(action==='creator-owner-lookup'||action==='creator-link-owner'){
  if(table!=='businesses')throw new Error('Negocio inválido');
  const id=String(body.id||''), email=String(body.email||'').trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('Correo inválido');
  const q='id=eq.'+encodeURIComponent(id), b=await db.one('businesses',q);
  if(!b)throw new Error('Negocio no encontrado');
  let user=null;
  for(let page=1;page<=200;page++){
   const result=await db.request('/auth/v1/admin/users?page='+page+'&per_page=100');
   const users=result.users||[];user=users.find(u=>String(u.email||'').toLowerCase()===email);
   if(user||users.length<100)break;
  }
  if(!user)throw new Error('No se encontró una cuenta con ese correo');
  const owner=user.id,p=await db.one('profiles','id=eq.'+encodeURIComponent(owner));
  if(!p||p.role!=='negocio'||p.disabled||p.deleted_at)throw new Error('La cuenta debe ser de tipo Negocio y estar activa');
  if(action==='creator-owner-lookup')return {owner,name:p.name,email,currentOwner:b.owner_id||null,alreadyLinked:b.owner_id===owner};
  if(body.owner!==owner||body.expectedOwner!==(b.owner_id||null))throw new Error('La cuenta o el titular cambió. Consulta nuevamente');
  if(b.owner_id===owner)return {ok:true};
  const reason=String(body.reason||'').trim().slice(0,250);
  if(b.owner_id&&(!reason||body.replace!==true))throw new Error('Confirma la sustitución e indica el motivo');
  await db.insert('audit',{actor_id:a.id,action:'owner_link_requested',entity_id:id,details:{previous:b.owner_id,next:owner,reason}});
  const changed=await db.patch('businesses',q+'&owner_id='+(b.owner_id?'eq.'+encodeURIComponent(b.owner_id):'is.null'),{owner_id:owner});
  if(changed.length!==1)throw new Error('El titular cambió; vuelve a consultar');
  await db.insert('audit',{actor_id:a.id,action:'owner_link_completed',entity_id:id});
  return {ok:true};
 }
 if(action==='creator-ad-preview'){
  if(table!=='business_ads')throw new Error('Anuncio inválido');
  const r=await db.one(table,'id=eq.'+encodeURIComponent(String(body.id)));if(!r?.media_path)throw new Error('Archivo no encontrado');
  return {url:process.env.SUPABASE_URL.replace(/\/$/,'')+'/storage/v1/object/public/jalo-ads/'+r.media_path.split('/').map(encodeURIComponent).join('/')};
 }
 if(action==='creator-ad-review'){
  if(table!=='business_ads'||typeof body.approve!=='boolean')throw new Error('Revisión inválida');
  const q='id=eq.'+encodeURIComponent(String(body.id)),old=await db.one(table,q);if(old?.moderation_status!=='pending')throw new Error('No está pendiente');
  await db.rpc('jalo_admin_ad_review',{p_actor:a.id,p_ad:old.id,p_approve:body.approve});
  await db.insert('audit',{actor_id:a.id,action:'ad_review',entity_id:old.id,details:{approved:body.approve}});return {ok:true};
 }
 if(action==='creator-moderate'){
  const id=String(body.id||''), reason=String(body.reason||'').trim().slice(0,250);
  if(!id||!reason||!['profiles','business_ads','businesses'].includes(table))throw new Error('Indica un motivo');
  const q='id=eq.'+encodeURIComponent(id),old=await db.one(table,q);if(!old)throw new Error('Registro no encontrado');
  if(table==='profiles'){
   if(old.role==='creador'||id===a.id)throw new Error('Cuenta protegida');
   await retireAccount(id,a);
  }else if(table==='businesses'){await db.patch(table,q,{approved:false,manual_blocked:true,deleted_at:new Date().toISOString()});}else await db.patch(table,q,{active:false,moderation_status:'removed'});
  await db.insert('audit',{actor_id:a.id,action:'moderacion:'+table,entity_id:id,details:{reason}});return {ok:true};
 }
 if(action==='creator-list'){
  const page=Number(body.page||0);if(!Number.isInteger(page)||page<0)throw new Error('Página inválida');
  const rows=await db.request('/rest/v1/'+table+'?select=*&'+(['profiles','businesses'].includes(table)?'deleted_at=is.null&':'')+'order='+key+'.asc&limit=51&offset='+page*50);
  return {rows:rows.slice(0,50),hasMore:rows.length>50,page,editable:tables[table],key};
 }
 if(action==='creator-update'){
  const id=String(body.id||'');if(!id)throw new Error('Selecciona un registro');
  const query=key+'=eq.'+encodeURIComponent(id),old=await db.one(table,query);if(!old)throw new Error('Registro no encontrado');
  const values={};for(const [k,v]of Object.entries(body.values||{})){if(!tables[table].includes(k))throw new Error('Campo protegido: '+k);values[k]=v;}
  if(!Object.keys(values).length)throw new Error('No hay cambios');
  if(table==='profiles'&&(old.role==='creador'||id===a.id))throw new Error('Las cuentas de administración se gestionan por permisos, no desde este editor');
  if(table==='business_comments'&&(!String(body.reason||'').trim()||typeof values.deleted!=='boolean'))throw new Error('Indica el motivo de moderación');
  for(const k of ['disabled','approved','manual_blocked','active','deleted'])if(k in values&&typeof values[k]!=='boolean')throw new Error('Valor inválido');
  for(const k of ['monthly_cents','penalty_cents'])if(k in values&&(!Number.isSafeInteger(values[k])||values[k]<0))throw new Error('Importe inválido');
  if(table==='businesses'&&'body'in values)throw new Error('Edita los datos del negocio desde su editor especializado');
  if(table==='businesses'&&values.owner_id){const p=await db.one('profiles','id=eq.'+encodeURIComponent(values.owner_id));if(!p||p.disabled||!['negocio','creador'].includes(p.role))throw new Error('Titular inválido');}
  if(table==='businesses'&&(values.approved===true||values.manual_blocked===false)){const lc=await db.one('business_contract_lifecycle','business_id=eq.'+encodeURIComponent(id));if(lc&&lc.state!=='active')throw new Error('Utiliza la reactivación del contrato');}
  if(table==='appointments'&&!['confirmada','cancelada','completada'].includes(values.status))throw new Error('Estado inválido');
  if(table==='business_reports'&&!['pendiente','en revisión','resuelta'].includes(values.status))throw new Error('Estado inválido');
  if(table==='offers'){if('discount'in values&&(!Number.isInteger(values.discount)||values.discount<0||values.discount>100))throw new Error('Descuento inválido');for(const k of ['starts_on','ends_on'])if(k in values&&!/^\d{4}-\d{2}-\d{2}$/.test(values[k]))throw new Error('Fecha inválida');if((values.ends_on||old.ends_on)<(values.starts_on||old.starts_on))throw new Error('Fechas inválidas');}
  await db.insert('audit',{actor_id:a.id,action:'admin_edit_requested:'+table+(table==='business_comments'?':'+String(body.reason).slice(0,100):''),entity_id:id});
  await db.patch(table,query,values);
  await db.insert('audit',{actor_id:a.id,action:'admin_edit_completed:'+table,entity_id:id});
  return {ok:true};
 }
 throw new Error('Acción no disponible');
}
