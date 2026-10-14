import * as db from './db.js';
const tables={profiles:['name','first_name','last_name','phone','gender','colony','disabled'],businesses:['body','owner_id','approved','manual_blocked','monthly_cents','penalty_cents'],appointments:[],business_reports:['status'],business_comments:['deleted'],business_ads:['active','title','description'],notifications:[],audit:[],invoices:[],business_charges:[],business_contract_lifecycle:[],offers:['title','description','discount','starts_on','ends_on','active']};
export async function creatorConsole(action,body,a){
 if(!action.startsWith('creator-'))return null;
 if(!a||a.disabled||a.role!=='creador'){const e=new Error('Solo administración puede acceder');e.status=403;throw e;}
 const table=String(body.table||'');if(!Object.hasOwn(tables,table))throw new Error('Apartado no permitido');
 const key=table==='business_contract_lifecycle'?'business_id':'id';
 if(action==='creator-account-create'){
  const email=String(body.email||'').trim().toLowerCase(),password=String(body.password||''),name=String(body.name||'').trim(),role=body.role;
  if(table!=='profiles'||!['cliente','negocio'].includes(role)||!name||name.length>120||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<12||password.length>200)throw new Error('Revisa nombre, correo, tipo y contraseña (mínimo 12 caracteres)');
  await db.insert('audit',{actor_id:a.id,action:'admin_account_create_requested',entity_id:role});
  const result=await db.request('/auth/v1/admin/users',{method:'POST',body:{email,password,email_confirm:true,user_metadata:{name,phone:String(body.phone||'').slice(0,30)}}});
  const user=result.user||result;if(!user.id)throw new Error('No se recibió el usuario creado');
  try{await db.upsert('profiles',{id:user.id,name,phone:String(body.phone||'').slice(0,30),role,disabled:false});}
  catch(error){throw new Error('Cuenta Auth creada con ID '+user.id+'. Falta completar el perfil desde administración. No repetir la creación.');}
  await db.insert('audit',{actor_id:a.id,action:'admin_account_created',entity_id:user.id});
  return {ok:true,id:user.id};
 }

 if(action==='creator-list'){
  const page=Number(body.page||0);if(!Number.isInteger(page)||page<0)throw new Error('Página inválida');
  const rows=await db.request('/rest/v1/'+table+'?select=*&order='+key+'.asc&limit=51&offset='+page*50);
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
