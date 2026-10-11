import * as db from './db.js';
import {text} from './core.js';
const enc = v => encodeURIComponent(String(v));
export async function feedbackWorkflow(action,body,a,live) {
  if (!['biz-reviews','biz-rating-save','biz-review-save','biz-review-react'].includes(action)) return null;
  if (!a || a.disabled) {const e=new Error('Inicia sesión para continuar');e.status=401;throw e;}
  const uuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
  let comment = null;
  // appointment es el identificador del comentario en los formularios antiguos
  // de respuestas. La cita real se conserva en visit_id al devolver los datos.
  const review = body.review || (body.action !== 'comentar' ? body.appointment : null);
  if (review) {
    if (!uuid(review)) throw new Error('Comentario inválido');
    comment = await db.one('business_comments','id=eq.'+enc(review));
    if (!comment || comment.deleted) throw new Error('Comentario no disponible');
  }
  const business = comment?.business_id || text(body.business,140);
  const b=await db.one('businesses','id=eq.'+enc(business));
  if (!b || (a.role!=='creador' && b.owner_id!==a.id && !(await live(business)))) {
    const e=new Error('Negocio no disponible');e.status=403;throw e;
  }
  if (action==='biz-reviews') {
    const page = Math.max(1,Math.min(10000,Math.trunc(Number(body.page)||1)));
    const items = await db.list('business_comments','business_id=eq.'+enc(business)+'&deleted=eq.false&order=created_at.desc,id.desc&limit=30&offset='+((page-1)*30));
    const own = a.role==='cliente' ? await db.one('business_customer_ratings','business_id=eq.'+enc(business)+'&customer_id=eq.'+enc(a.id)) : null;
    const stats = await db.rpc('jalo_business_feedback_stats');
    return {
      items:items.map(r=>({...r,visit_id:r.appointment_id,appointment_id:r.id})),
      reactions:await db.rpc('jalo_feedback_counts',{p_business:business,p_actor:a.id}),
      myRating:own?.rating || 0,
      stats:stats.find(r=>r.business_id===business) || {business_id:business,average:5,total:0,votes:0},
      page,serverNow:new Date().toISOString()
    };
  }
  if (action==='biz-rating-save') {
    const rating=Number(body.rating);
    if (!Number.isInteger(rating) || rating<1 || rating>5) throw new Error('Selecciona entre 1 y 5 estrellas');
    await db.rpc('jalo_rating_set',{p_actor:a.id,p_business:business,p_rating:rating});
  } else if (action==='biz-review-react') {
    if (!comment) throw new Error('Comentario inválido');
    await db.rpc('jalo_feedback_react',{p_actor:a.id,p_review:review,p_reaction:body.reaction});
  } else {
    if (!['comentar','eliminar','responder'].includes(body.action)) throw new Error('Acción inválida');
    await db.rpc('jalo_feedback_action',{
      p_actor:a.id,p_business:business,p_review:review || null,
      p_action:body.action,p_text:text(body.text,1500),p_reason:text(body.reason,1000)
    });
  }
  const stats=await db.rpc('jalo_business_feedback_stats');
  return {ok:true,stats:stats.find(r=>r.business_id===business),serverNow:new Date().toISOString()};
}
