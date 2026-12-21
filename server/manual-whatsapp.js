import * as db from './db.js';
const ZONE = 'America/Hermosillo';
const enc = value => encodeURIComponent(String(value));
const uuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ''));
function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }
export function localDay(value) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(value);
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export const addDay = (day, n) => localDay(new Date(Date.parse(day + 'T12:00:00-07:00') + n * 86400000));
const tidy = (value, max = 120) => String(value || '').replace(/[\r\n\t*~`_<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export function mexicanPhone(value) {
  let n = String(value || '').replace(/\D/g, '');
  if (n.length === 10) n = '52' + n;
  if (/^521\d{10}$/.test(n)) n = '52' + n.slice(-10);
  return /^52\d{10}$/.test(n) ? n : null;
}
export function plan(a, now = new Date()) {
  const start = Date.parse(a.starts_at), end = Date.parse(a.ends_at);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  const today = localDay(now), day = localDay(new Date(start));
  if (a.status === 'confirmada' && start > now.getTime()) {
    if (day === addDay(today, 2)) return { kind: 'two_days', batch_date: today, due_at: today + 'T07:00:00-07:00' };
    if (day === today && start >= Date.parse(today + 'T07:00:00-07:00')) return { kind: 'today', batch_date: today, due_at: today + 'T07:00:00-07:00' };
  }
  if (a.status === 'completada' && end <= now.getTime() && localDay(new Date(end)) >= addDay(today, -1)) {
    let due = Math.max(end + 3600000, Date.parse(today + 'T10:00:00-07:00'));
    // A visit ending just before midnight is offered at 10 the following morning.
    if (localDay(new Date(due)) !== today) return null;
    return { kind: 'review', batch_date: today, due_at: new Date(due).toISOString() };
  }
  return null;
}
function businessLink(b) {
  const origin = new URL(process.env.APP_URL || 'https://jalo-sigma.vercel.app');
  if (origin.protocol !== 'https:' || origin.username || origin.password) fail('APP_URL debe ser un origen HTTPS válido');
  return new URL('/#/negocio/' + encodeURIComponent(b.id), origin.origin).href;
}
export function message(a, b, kind, url) {
  const name = tidy(a.body?.name), business = tidy(b.body?.name) || 'el negocio de tu reservación';
  const hello = `${name ? 'Hola, ' + name : '¡Hola!'} 👋\nTe saluda JALO, en nombre de ${business}.`;
  if (kind === 'review') return `${hello}\n\nGracias por tu visita. Nos encantará saber cómo fue tu experiencia. Tu valoración ayuda al negocio y a otras personas a elegir con confianza. 💚\n\nComparte tu opinión aquí:\n${url}\n\nSi prefieres no recibir estos avisos, responde BAJA.`;
  const when = new Intl.DateTimeFormat('es-MX', { timeZone: ZONE, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(a.starts_at));
  // Avoid exposing service details (especially healthcare) in a WhatsApp notification preview.
  return `${hello}\n\n${kind === 'today' ? '¡Tu cita es hoy! Te esperamos.' : 'Tu próxima visita será dentro de dos días. Te la recordamos con gusto.'}\n\n📅 ${when}\n${b.body?.address ? '📍 ' + tidy(b.body.address, 180) + '\n' : ''}\nConsulta el negocio y gestiona tu reservación desde JALO:\n${url}\n\nSi necesitas hacer un cambio, hazlo con anticipación. ¡Gracias por reservar con JALO! 💚\n\nSi prefieres no recibir estos avisos, responde BAJA.`;
}
async function lookup(table, column, values) {
  const ids = [...new Set(values.filter(Boolean))], map = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const filter = ids.slice(i, i + 100).map(v => enc('"' + String(v).replace(/["\\]/g, '') + '"')).join(',');
    const group = await db.list(table, column + '=in.(' + filter + ')');
    group.forEach(row => map.set(row[column], row));
  }
  return map;
}
async function candidates(now) {
  const day = localDay(now);
  const rows = await db.list('appointments', `starts_at=gte.${enc(addDay(day, -2) + 'T00:00:00-07:00')}&starts_at=lt.${enc(addDay(day, 3) + 'T00:00:00-07:00')}&order=starts_at.asc`);
  const diagnostics = { noConsent: 0, invalidPhone: 0, optedOut: 0 };
  const scheduled = rows.filter(a => plan(a, now));
  const [businesses, prefs, optouts] = await Promise.all([
    lookup('businesses', 'id', scheduled.map(a => a.business_id)),
    lookup('user_preferences', 'user_id', scheduled.map(a => a.customer_id)),
    lookup('manual_whatsapp_optouts', 'phone', scheduled.map(a => mexicanPhone(a.body?.phone)))
  ]);
  const items = [];
  for (const a of scheduled) {
    const phone = mexicanPhone(a.body?.phone);
    if (a.body?.whatsappConsent !== true) { diagnostics.noConsent++; continue; }
    if (!phone) { diagnostics.invalidPhone++; continue; }
    if (prefs.get(a.customer_id)?.wa_explicit_optout === true || (!a.body?.waBookingNotice && prefs.get(a.customer_id)?.whatsapp_reminders === false) || optouts.has(phone)) { diagnostics.optedOut++; continue; }
    const b = businesses.get(a.business_id); if (!b) continue;
    items.push({ appointment_id: a.id, starts_at: a.starts_at, appointment_end: a.ends_at, ...plan(a, now), phone, name: tidy(a.body?.name) || 'Cliente', business: tidy(b.body?.name) || 'Negocio', text: message(a, b, plan(a, now).kind, businessLink(b)) });
  }
  return { items, diagnostics };
}
const identity = r => r.appointment_id + '|' + Date.parse(r.starts_at) + '|' + r.kind;
export async function manualWhatsapp(action, body, a) {
  if (!String(action).startsWith('manual-wa-')) return null;
  if (!a || a.role !== 'creador') fail('Acceso exclusivo del creador', 403);
  const control = await db.one('admin_control', 'id=eq.1');
  if (control?.owner_id !== a.id) fail('No autorizado', 403);
  const now = new Date(), day = localDay(now);
  if (action === 'manual-wa-list') {
    const { items, diagnostics } = await candidates(now);
    if (items.length) await db.rpc('jalo_manual_whatsapp_seed', { p_items: items.map(({ name, business, phone, text, ...r }) => ({ ...r, customer_name: name, business_name: business })) });
    const records = await db.list('manual_whatsapp', 'batch_date=eq.' + day + '&order=due_at.asc,starts_at.asc');
    const live = new Map(items.map(r => [identity(r), r]));
    return { day, serverNow: now.toISOString(), diagnostics, rows: records.map(r => {
      const item = live.get(identity(r)), terminal = ['sent', 'skipped'].includes(r.status);
      return { ...r, name: r.customer_name, business: r.business_name, ...(terminal ? {} : item || {}), text: terminal ? r.message_snapshot : item?.text || r.message_snapshot, phone: terminal ? r.phone_snapshot : item?.phone || r.phone_snapshot, available: !!item && Date.parse(r.due_at) <= now.getTime(), obsolete: !item && !terminal };
    }) };
  }
  if (action === 'manual-wa-history') {
    const date = String(body.date || day);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + 'T12:00:00Z')) || new Date(date + 'T12:00:00Z').toISOString().slice(0, 10) !== date || date > day || date < addDay(day, -90)) fail('Elige una fecha de los últimos 90 días');
    const page = Math.max(0, Math.min(10000, Math.floor(Number(body.page) || 0)));
    const rows = await db.request(`/rest/v1/manual_whatsapp?select=*&batch_date=eq.${date}&status=in.(sent,skipped)&order=confirmed_at.desc,id&limit=26&offset=${page * 25}`);
    return { day: date, page, more: rows.length > 25, rows: rows.slice(0, 25).map(r => ({ ...r, name: r.customer_name, business: r.business_name, text: r.message_snapshot, phone: r.phone_snapshot })) };
  }
  if (!['open', 'sent', 'skip', 'stop', 'release'].some(x => action === 'manual-wa-' + x)) fail('Acción desconocida');
  if (!uuid(body.id) || !uuid(body.token)) fail('Identificador de mensaje o sesión inválido');
  const verb = action.slice(10);
  let item = null;
  if (verb === 'open') {
    if (process.env.WHATSAPP_DELIVERY_MODE === 'worker') fail('Pausa el motor automático y cambia a modalidad manual antes de enviar desde esta bandeja.');
    const row = await db.one('manual_whatsapp', 'id=eq.' + enc(body.id));
    if (!row) fail('Recordatorio no encontrado', 404);
    const { items } = await candidates(now); item = items.find(x => identity(x) === identity(row));
    if (!item) fail('La cita cambió, venció o no tiene permiso de WhatsApp. Actualiza la bandeja.');
  }
  const result = await db.rpc('jalo_manual_whatsapp_v2', { p_id: body.id, p_actor: a.id, p_action: verb, p_token: body.token, p_text: item?.text || null });
  const r = Array.isArray(result) ? result[0] : result;
  return verb === 'open' ? { url: 'https://wa.me/' + r.phone_snapshot + '?text=' + encodeURIComponent(r.message_snapshot), row: r } : { ok: true, row: r };
}
