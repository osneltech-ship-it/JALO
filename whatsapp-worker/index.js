import makeWASocket, {
  DisconnectReason,
  jidDecode
} from '@whiskeysockets/baileys';

import pino from 'pino';
import { auth } from './session.js';
import { req, one } from './db.js';
import { phone, message, alertPhone, businessMessage } from './message.js';

const log = pino({ level: 'silent' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

if (!process.env.SUPABASE_URL ||
    !(process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY)) {
  throw Error('Faltan variables Supabase');
}

if (process.env.WA_SEND_ENABLED === 'true' &&
    process.env.WA_ALLOW_ALL !== 'true' && !phone(process.env.WA_TEST_PHONE)) {
  throw Error('Piloto: WA_TEST_PHONE válido obligatorio');
}

if (process.env.WA_ALLOW_ALL === 'true' && !Number.isFinite(Date.parse(process.env.WA_GENERAL_SINCE || ''))) throw Error('WA_GENERAL_SINCE obligatorio');
let sock;
let connected = false;
let busy = false;
let stopped = false;
let probeAttempted = false;
let reconnecting = false;
let bajaPending = 0;

const session = await auth();

async function connect() {
  console.log('Usando version de protocolo incluida en Baileys');

  const current = makeWASocket({
    auth: session.state,
    logger: log,
    markOnlineOnConnect: false,
    syncFullHistory: false
  });

  sock = current;
  current.ev.on('creds.update', update => {
    Object.assign(session.state.creds, update);
    session.save().catch(() => {
      console.error('Error guardando sesión');
      process.exit(1);
    });
  });

  let pairing = false;

  current.ev.on('connection.update', async u => {
    if (sock !== current) return;
    console.log(
      'Conexion:', u.connection || '-',
      'QR disponible:', !!u.qr
    );

    if (u.lastDisconnect) {
      console.log(
        'Codigo de desconexion:',
        u.lastDisconnect.error?.output?.statusCode
      );
    }

    if (u.qr &&
        !session.state.creds.registered &&
        !pairing &&
        process.env.WA_PAIR_PHONE) {
      pairing = true;

      try {
        console.log(
          'Código temporal de vinculación:',
          await sock.requestPairingCode(
            process.env.WA_PAIR_PHONE
          )
        );
      } catch {
        console.error('No se pudo solicitar código');
      }
    }

    if (u.connection === 'open') {
      connected = true;
      console.log('WhatsApp conectado');
      if (process.env.WA_PROBE_ONCE === 'true' && !probeAttempted) {
        probeAttempted = true;
        setTimeout(() => probe().catch(e => report('Prueba fallida', e)), 5000);
      }
    }

    if (u.connection === 'close') {
      connected = false;

      if (u.lastDisconnect?.error?.output?.statusCode
          === DisconnectReason.loggedOut) {
        stopped = true;
        console.error(
          'Sesión desvinculada; requiere intervención'
        );
        return;
      }

      if (reconnecting) return;
      reconnecting = true;
      await sleep(10000);
      reconnecting = false;
      if (!stopped && sock === current && !connected) connect().catch(() => process.exit(1));
    }
  });

  current.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const m of messages) {
      if (m.key.fromMe) continue;
      const remote = m.key.remoteJid || '';
      if (!/@(?:s\.whatsapp\.net|lid)$/.test(remote)) continue;
      let pn = [remote, m.key.remoteJidAlt].find(x => x?.endsWith('@s.whatsapp.net'));
      const t0 = m.message?.conversation || m.message?.extendedTextMessage?.text;
      if (String(t0 || '').trim().toUpperCase() !== 'BAJA') continue;
      bajaPending++;
      try {
        if (!pn) pn = await sock.signalRepository?.lidMapping?.getPNForLID(remote);
      } catch { /* unresolved identity: fail closed below */ }
      const n = pn?.endsWith('@s.whatsapp.net') ? phone(jidDecode(pn)?.user) : null;
      if (!n) { stopped = true; console.error('BAJA sin identidad telefonica; envios pausados'); bajaPending--; continue; }

      const t = m.message?.conversation ||
        m.message?.extendedTextMessage?.text;

      if (n && String(t || '').trim().toUpperCase() === 'BAJA') {
        try {
          await req(
            'manual_whatsapp_optouts?on_conflict=phone',
            'POST',
            { phone: n },
            'resolution=ignore-duplicates,return=minimal'
          );
        } catch {
          console.error('Error registrando BAJA');
          stopped = true;
        }
      }
      bajaPending--;
    }
  });
}

function report(label, e) {
  console.error(label, 'Tipo:', e?.name, 'Codigo:', e?.output?.statusCode || e?.code || '-', 'Motivo:', String(e?.message || '').replace(/\d{7,}/g, '[oculto]').slice(0, 160));
}

async function probe() {
  if (process.env.WA_SEND_ENABLED === 'true') throw Error('Desactivar cola antes de prueba');
  const n = phone(process.env.WA_TEST_PHONE);
  if (!n || !connected || stopped) throw Error('Prueba no disponible');
  const opted = await one('manual_whatsapp_optouts', 'phone=eq.' + n);
  if (opted) throw Error('Numero de prueba dado de baja');
  const result = await sock.onWhatsApp(n + '@s.whatsapp.net');
  if (!result?.[0]?.exists) throw Error('Destinatario no localizado');
  if (!connected || stopped) throw Error('Conexion no disponible');
  console.log('Prueba: destinatario localizado');
  const sent = await sock.sendMessage(result[0].jid, {text:'JALO: prueba de funcionamiento de notificaciones.'});
  if (!sent?.key?.id) throw Error('Sin identificador de mensaje');
  console.log('Prueba aceptada por biblioteca; confirmar recepcion en telefono');
}

await connect();

async function depositTick(){
 if(process.env.WA_DEPOSITS_ENABLED!=='true')return;
 await req('rpc/jalo_deposit_expire','POST',{});
 await req('appointment_deposits?wa_state=eq.sending&wa_claimed_at=lt.'+encodeURIComponent(new Date(Date.now()-600000).toISOString()),'PATCH',{wa_state:'uncertain'});
 const rows=await req('rpc/jalo_deposit_alert_due','POST',{p_phone:process.env.WA_ALLOW_ALL==='true'?null:phone(process.env.WA_TEST_PHONE)});
 for(const d of rows){
 if(!connected||stopped||bajaPending)break;
 const a=await one('appointments','id=eq.'+d.appointment_id);if(!a||a.status!=='revision'||Date.parse(a.starts_at)<=Date.now()){await req('appointment_deposits?appointment_id=eq.'+d.appointment_id+'&wa_state=eq.pending','PATCH',{wa_state:'skipped'});continue;}
 const b=await one('businesses','id=eq.'+encodeURIComponent(a.business_id));const n=alertPhone(b);
 if(process.env.WA_ALLOW_ALL!=='true'&&n!==phone(process.env.WA_TEST_PHONE))continue;
 if(!n||!b?.approved||b.manual_blocked||b.deleted_at||await one('manual_whatsapp_optouts','phone=eq.'+n)){await req('appointment_deposits?appointment_id=eq.'+d.appointment_id+'&wa_state=eq.pending','PATCH',{wa_state:'skipped'});continue;}
 const filter='appointment_deposits?appointment_id=eq.'+d.appointment_id;
 const claimed=await req(filter+'&wa_state=eq.pending','PATCH',{wa_state:'sending',wa_claimed_at:new Date().toISOString()});if(!claimed.length)continue;
 try{
 const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
 const r=await fetch(process.env.SUPABASE_URL+'/storage/v1/object/authenticated/jalo-deposits/'+d.receipt_path,{headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key})},signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Comprobante no disponible');
 const image=Buffer.from(await r.arrayBuffer());if(image.length>1048576)throw Error('Comprobante demasiado grande');
 const result=await sock.onWhatsApp(n+'@s.whatsapp.net');if(!result?.[0]?.exists)throw Error('Destinatario no localizado');
 const latest=await one('appointments','id=eq.'+a.id);const fresh=await one('businesses','id=eq.'+encodeURIComponent(a.business_id));if(!connected||stopped||bajaPending||latest?.status!=='revision'||!fresh?.approved||fresh.manual_blocked||fresh.deleted_at||alertPhone(fresh)!==n||await one('manual_whatsapp_optouts','phone=eq.'+n)){await req(filter,'PATCH',{wa_state:'pending',wa_claimed_at:null});continue;}
 const caption=businessMessage(latest,fresh,d);
 const sent=await sock.sendMessage(result[0].jid,{image,caption,mimetype:d.receipt_mime});if(!sent?.key?.id)throw Error('Sin identificador');await req(filter,'PATCH',{wa_state:'sent'});
 }catch{await req(filter,'PATCH',{wa_state:'uncertain'});console.error('Anticipo: envío incierto');}
 await sleep(1500);
 }
}

async function homeTick(){
 if(process.env.WA_DEPOSITS_ENABLED!=='true')return;
 await req('jalo_home_alerts?state=eq.sending&claimed_at=lt.'+encodeURIComponent(new Date(Date.now()-600000).toISOString()),'PATCH',{state:'uncertain'});
 const rows=await req('rpc/jalo_home_alert_due','POST',{p_phone:process.env.WA_ALLOW_ALL==='true'?null:phone(process.env.WA_TEST_PHONE)});
 for(const job of rows){
  if(!connected||stopped||bajaPending)break;
  const filter='jalo_home_alerts?appointment_id=eq.'+job.appointment_id;
  const a=await one('appointments','id=eq.'+job.appointment_id);
  if(!a||a.status!=='revision'||a.body?.mode!=='domicilio'||a.body?.depositCents||Date.parse(a.starts_at)<=Date.now()){await req(filter+'&state=eq.pending','PATCH',{state:'skipped'});continue;}
  const b=await one('businesses','id=eq.'+encodeURIComponent(a.business_id)),n=alertPhone(b);
  if(process.env.WA_ALLOW_ALL!=='true'&&n!==phone(process.env.WA_TEST_PHONE))continue;
  if(!n||!b?.approved||b.manual_blocked||b.deleted_at||await one('manual_whatsapp_optouts','phone=eq.'+n)){await req(filter+'&state=eq.pending','PATCH',{state:'skipped'});continue;}
  const claimed=await req(filter+'&state=eq.pending','PATCH',{state:'sending',claimed_at:new Date().toISOString()});if(!claimed.length)continue;
  try{
   const rec=await sock.onWhatsApp(n+'@s.whatsapp.net');if(!rec?.[0]?.exists)throw Error('Destinatario no localizado');
   const latest=await one('appointments','id=eq.'+a.id),fresh=await one('businesses','id=eq.'+encodeURIComponent(a.business_id));
   if(!connected||stopped||bajaPending||latest?.status!=='revision'||!fresh?.approved||fresh.manual_blocked||fresh.deleted_at||alertPhone(fresh)!==n||await one('manual_whatsapp_optouts','phone=eq.'+n)){await req(filter,'PATCH',{state:'pending',claimed_at:null});continue;}
   const sent=await sock.sendMessage(rec[0].jid,{text:businessMessage(latest,fresh)});if(!sent?.key?.id)throw Error('Sin identificador');await req(filter,'PATCH',{state:'sent'});
  }catch{await req(filter,'PATCH',{state:'uncertain'});console.error('Domicilio: envío incierto');}
  await sleep(1500);
 }
}

async function tick() {
  if (process.env.WA_PROBE_ONCE === 'true' || busy ||
      !connected ||
      stopped || bajaPending ||
      process.env.WA_SEND_ENABLED !== 'true') {
    return;
  }

  busy = true;

  try {
    await req('rpc/jalo_wa_seed', 'POST', {});

    const jobs = await req('rpc/jalo_wa_due', 'POST', {p_phone: process.env.WA_ALLOW_ALL === 'true' ? null : phone(process.env.WA_TEST_PHONE)});

    for (const j of jobs) {
      if (!connected || stopped) break;

      const a = await one(
        'appointments',
        'id=eq.' + j.appointment_id
      );

      const n = phone(a?.body?.phone);
      const test = phone(process.env.WA_TEST_PHONE);

      if (process.env.WA_ALLOW_ALL !== 'true' && (!test || n !== test)) continue;

      const pref = a?.customer_id
        ? await one(
            'user_preferences',
            'user_id=eq.' + a.customer_id
          )
        : null;

      const opted = n
        ? await one(
            'manual_whatsapp_optouts',
            'phone=eq.' + n
          )
        : null;

      const b = a
        ? await one(
            'businesses',
            'id=eq.' + encodeURIComponent(a.business_id)
          )
        : null;

      const valid =
        (process.env.WA_ALLOW_ALL !== 'true' || j.kind.startsWith('reminder') || Date.parse(j.created_at) >= Date.parse(process.env.WA_GENERAL_SINCE)) &&
        a &&
        b &&
        n &&
        a.body?.whatsappConsent === true &&
        pref?.wa_explicit_optout !== true && (a.body?.waBookingNotice === true || pref?.whatsapp_reminders !== false) &&
        !opted &&
        Date.parse(a.starts_at) === Date.parse(j.starts_at) && Number(a.wa_revision) === Number(j.revision) &&
        (
          j.kind === 'cancel'
            ? a.status === 'cancelada'
            : a.status === 'confirmada' &&
              Date.parse(a.starts_at) > Date.now()
        ) &&
        Date.now() - Date.parse(j.due_at) <
        (j.kind.startsWith('reminder') ? 3600000 : 86400000);

      const filter =
        'jalo_wa_jobs?id=eq.' + j.id + '&state=eq.pending';

      if (!valid) {
        await req(filter, 'PATCH', { state: 'skipped' });
        continue;
      }

      const claimed = await req(
        filter,
        'PATCH',
        { state: 'sending', claimed_at: new Date().toISOString() }
      );

      if (!claimed.length) continue;

      let etapa = 'Preparar mensaje';

      try {
        const texto = message(
          a,
          b,
          j.kind,
          process.env.WA_INCLUDE_DETAILS === 'true'
        );

        etapa = 'Consultar destinatario';

        const jid = n + '@s.whatsapp.net';
        const resultado = await sock.onWhatsApp(jid);

        console.log(
          'Destinatario registrado:',
          !!resultado?.[0]?.exists
        );

        if (!resultado?.[0]?.exists) {
          throw new Error('Destinatario no localizado');
        }

        etapa = 'Enviar WhatsApp';

        const latest = await one('appointments','id=eq.'+j.appointment_id);
        const opt = await one('manual_whatsapp_optouts','phone=eq.'+n);
        const freshPref = latest?.customer_id ? await one('user_preferences','user_id=eq.'+latest.customer_id) : null;
        if (!latest || Number(latest.wa_revision)!==Number(j.revision) || latest.status!==a.status || phone(latest.body?.phone)!==n || opt || freshPref?.wa_explicit_optout===true || (!latest.body?.waBookingNotice && freshPref?.whatsapp_reminders===false)) { await req('jalo_wa_jobs?id=eq.'+j.id,'PATCH',{state:'skipped'}); continue; }
        if (!connected || stopped || bajaPending) { await req('jalo_wa_jobs?id=eq.'+j.id,'PATCH',{state:'pending',claimed_at:null}); break; }
        const enviado = await sock.sendMessage(
          resultado[0].jid,
          { text: texto }
        );

        console.log(
          'Respuesta de envio:',
          !!enviado?.key?.id
        );

        if (!enviado?.key?.id) {
          throw new Error('Sin identificador de mensaje');
        }

        etapa = 'Registrar envio en Supabase';

        await req(
          'jalo_wa_jobs?id=eq.' + j.id,
          'PATCH',
          { state: 'sent', provider_id: enviado.key.id }
        );

        console.log('Mensaje procesado', j.id);

      } catch (e) {
        console.error(
          'Envio incierto:', j.id,
          'Etapa:', etapa,
          'Tipo:', e?.name,
          'Codigo:', e?.output?.statusCode || e?.code || '-',
          'Motivo:', 'Consultar estado de cola'
        );

        await req(
          'jalo_wa_jobs?id=eq.' + j.id,
          'PATCH',
          { state: 'uncertain' }
        );
      }

      await sleep(1500);
    }

  } catch {
    console.error(
      'Error procesando cola; se reintentará la consulta'
    );
  } finally {
    try { await depositTick(); } catch { console.error("Cola de anticipos no disponible"); }
    try { await homeTick(); } catch { console.error("Cola de domicilio no disponible"); }
    busy = false;
  }
}

setInterval(tick, 30000);