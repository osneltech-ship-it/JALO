import * as db from './db.js';
import {directAccess} from './direct-access.js';
export const reservedUsernames=new Set(['api','admin','perfil','explorar','negocio','assets','icons','public','server','scripts','index','favicon','manifest','config','soporte','terminos','privacidad','notificaciones','reservar','confirmacion','citas','ofertas','fidelidad','favoritos','comprobantes','denuncias','citas-anteriores','negocio-panel','login','logout','registro','www','auth','preview','account','business','settings','version','database','backups','tests']);
export function normalizeUsername(value){return String(value??'').trim().toLowerCase();}
export function validUsername(value){return /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(value)&&!reservedUsernames.has(value);}
const enc=value=>encodeURIComponent(String(value));
export async function usernameAction(action,body,a){
 if(!['handle-resolve','handle-check','handle-mine','handle-set'].includes(action))return null;
 const username=normalizeUsername(body.username);
 if(action==='handle-resolve'){
  if(!validUsername(username))throw new Error('Enlace no disponible');
  const row=await db.one('jalo_usernames','username=eq.'+enc(username));
  // Los usuarios personales no tienen un perfil público que exponga sus datos.
  if(!row?.business_id){const e=new Error('No encontramos un negocio en este enlace');e.status=404;throw e;}
  const [result,current]=await Promise.all([directAccess('biz-public-detail',{business:row.business_id},null),db.one('jalo_usernames','business_id=eq.'+enc(row.business_id)+'&is_current=eq.true')]);
  return {business:{...result.business,username:current?.username},username:current?.username};
 }
 if(!a||a.disabled){const e=new Error('Inicia sesión para editar tu usuario');e.status=401;throw e;}
 if(action==='handle-mine'){
  const profile=await db.one('jalo_usernames','profile_id=eq.'+a.id+'&is_current=eq.true');
  const businesses=await db.list('businesses',a.role==='creador'?'':'owner_id=eq.'+a.id);
  const owned=businesses.length?await db.list('jalo_usernames','is_current=eq.true&business_id=in.('+businesses.map(b=>enc(b.id)).join(',')+')'):[];
  return {username:profile?.username||null,businesses:owned.map(r=>({business:r.business_id,username:r.username}))};
 }
 if(!validUsername(username))return action==='handle-check'?{available:false,reason:'Usa de 3 a 30 letras, números o guiones; sin espacios ni guiones en los extremos.'}:Promise.reject(new Error('Usuario inválido o reservado'));
 if(action==='handle-check'){
  const row=await db.one('jalo_usernames','username=eq.'+enc(username));
  const same=!!row&&(body.business?row.business_id===body.business:row.profile_id===a.id);
  if(body.business){const b=await db.one('businesses','id=eq.'+enc(body.business));if(!b||(a.role!=='creador'&&b.owner_id!==a.id))throw new Error('Negocio no autorizado');}
  return {available:!row||same};
 }
 const saved=await db.rpc('jalo_username_change',{p_actor:a.id,p_business:body.business||null,p_username:username});
 return {ok:true,username:saved};
}
