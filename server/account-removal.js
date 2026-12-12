import * as db from './db.js';
const q=id=>'id=eq.'+encodeURIComponent(id);
const path=id=>'/auth/v1/admin/users/'+encodeURIComponent(id);
export async function retireAccount(id,actor){
 const p=await db.one('profiles',q(id));
 if(!p||p.role==='creador'||id===actor.id)throw new Error('Cuenta protegida o inexistente');
 await db.patch('profiles',q(id),{disabled:true,deleted_at:p.deleted_at||new Date().toISOString()});
 await db.patch('businesses','owner_id=eq.'+encodeURIComponent(id),{approved:false,manual_blocked:true});
 const email='retired-'+id+'@accounts.invalid';
 let account;
 try{account=await db.request(path(id));}catch(e){if(e.status!==404)throw e;}
 if(account){
  await db.request(path(id),{method:'PUT',body:{email,email_confirm:true,ban_duration:'876000h'}});
  const check=await db.request(path(id));
  if((check.user||check).email!==email)throw new Error('No se pudo verificar la liberación del correo');
 }
 const check=await db.one('profiles',q(id));
 if(!check?.disabled||!check.deleted_at)throw new Error('No se pudo verificar la baja');
}
export async function releasePreviouslyDeleted(email,actor){
 for(let page=1;page<=200;page++){
  const result=await db.request('/auth/v1/admin/users?page='+page+'&per_page=100');
  const users=result.users||[];
  const user=users.find(u=>String(u.email||'').toLowerCase()===email);
  if(user){const p=await db.one('profiles',q(user.id));if(p?.deleted_at&&p.disabled&&p.role!=='creador')await retireAccount(user.id,actor);return;}
  if(users.length<100)return;
 }
 throw new Error('No se pudo comprobar el correo');
}
