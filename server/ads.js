import crypto from 'node:crypto';
import * as db from './db.js';
import {text} from './core.js';
const enc=v=>encodeURIComponent(String(v));
const uuid=v=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','video/mp4':'mp4','video/webm':'webm'};
const url=path=>process.env.SUPABASE_URL.replace(/\/$/,'')+'/storage/v1/object/public/jalo-ads/'+path.split('/').map(enc).join('/');
export async function adsWorkflow(action,body,a){
  if(!['biz-ads-feed','biz-ads-campaigns','biz-ad-upload','biz-ad-publish','biz-ad-react','biz-ad-view','biz-ad-admin-create'].includes(action))return null;
  if(!a || a.disabled){const e=new Error('Inicia sesión para continuar');e.status=401;throw e;}
  if(action==='biz-ad-admin-create'){
    if(a.role!=='creador')throw Object.assign(new Error('Solo administración'),{status:403});
    const blocks=Number(body.blocks);
    if(!Number.isInteger(blocks)||blocks<1||blocks>30||body.paymentConfirmed!==true)throw new Error('Confirma el pago y selecciona de 1 a 30 bloques');
    const id=await db.rpc('jalo_admin_ad_create',{p_actor:a.id,p_business:text(body.business,140),p_blocks:blocks});
    return {ok:true,id};
  }
  if(action==='biz-ads-feed'){
    const page=Math.max(1,Math.min(10000,Math.trunc(Number(body.page)||1)));
    const rows=await db.rpc('jalo_ad_feed',{p_page:page});
    const items=rows.slice(0,30).map(r=>({...r,mediaURL:url(r.media_path),thumbnailURL:r.thumbnail_path?url(r.thumbnail_path):null}));
    return {items,page,hasMore:rows.length>30,reactions:items.length?await db.rpc('jalo_ad_counts',{p_actor:a.id,p_ads:items.map(r=>r.id)}):[],serverNow:new Date().toISOString()};
  }
  if(action==='biz-ad-view'){
    if(!uuid(body.id))throw new Error('Anuncio inválido');
    await db.rpc('jalo_ad_view',{p_actor:a.id,p_ad:body.id});return {ok:true};
  }
  if(action==='biz-ad-react'){
    if(!uuid(body.id))throw new Error('Anuncio inválido');
    if(body.reaction!==null && !['like','heart','laugh','wow'].includes(body.reaction))throw new Error('Reacción inválida');
    await db.rpc('jalo_ad_react',{p_actor:a.id,p_ad:body.id,p_reaction:body.reaction});
    return {ok:true,reactions:await db.rpc('jalo_ad_counts',{p_actor:a.id,p_ads:[body.id]})};
  }
  if(action==='biz-ads-campaigns'){
    const b=await db.one('businesses','id=eq.'+enc(body.business));
    if(!b || (a.role!=='creador' && (a.role!=='negocio' || b.owner_id!==a.id)))throw new Error('Negocio no autorizado');
    const promos=await db.rpc('jalo_ad_campaigns',{p_actor:a.id,p_business:b.id});
    const items=promos.map(p=>({...p,ad:p.ad?{...p.ad,mediaURL:url(p.ad.media_path),thumbnailURL:p.ad.thumbnail_path?url(p.ad.thumbnail_path):null}:null}));
    return {items};
  }
  if(!uuid(body.promotion))throw new Error('Promoción inválida');
  if(!(await db.rpc('jalo_ad_paid',{p_actor:a.id,p_promotion:body.promotion})))throw new Error('La publicidad debe estar pagada y vigente');
  if(action==='biz-ad-upload'){
    const extension=types[body.mime];
    const size=Number(body.size);
    if(!extension || !Number.isInteger(size) || size<1 || size>20971520)throw new Error('Usa JPG, PNG, WebP, MP4 o WebM de hasta 20 MB');
    const path=body.promotion+'/'+crypto.randomUUID()+'.'+extension;
    return {path,uploadURL:process.env.SUPABASE_URL.replace(/\/$/,'')+'/storage/v1/object/jalo-ads/'+path,publicKey:db.publicKey()};
  }
  const discount=Number(body.discount || 0);
  if(!Number.isInteger(discount)||discount<0||discount>100)throw new Error('Descuento inválido');
  const id=await db.rpc('jalo_ad_save',{p_actor:a.id,p_promotion:body.promotion,p_title:text(body.title,100),p_description:text(body.description,1500),p_discount:discount,p_path:text(body.path,300),p_active:false});
  await db.rpc('jalo_ad_thumbnail',{p_actor:a.id,p_ad:id,p_path:body.thumbnailPath || null});

  return {ok:true,id};
}
