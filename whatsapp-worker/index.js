import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion
} from '@whiskeysockets/baileys';

import pino from 'pino';
import { auth } from './session.js';
import { req, one } from './db.js';
import { phone, message } from './message.js';

const log = pino({ level: 'silent' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

if (!process.env.SUPABASE_URL ||
    !(process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY)) {
  throw Error('Faltan variables Supabase');
}

if (process.env.WA_SEND_ENABLED === 'true' &&
    !phone(process.env.WA_TEST_PHONE)) {
  throw Error('Piloto: WA_TEST_PHONE válido obligatorio');
}

let sock;
let connected = false;
let busy = false;
let stopped = false;

const session = await auth();

async function connect() {
  const { version } = await fetchLatestBaileysVersion();

  console.log('Version WhatsApp:', version.join('.'));

  sock = makeWASocket({
    version,
    auth: session.state,
    logger: log,
    markOnlineOnConnect: false,
    syncFullHistory: false
  });

  sock.ev.on('creds.update', () => {
    session.save().catch(() => {
      console.error('Error guardando sesión');
      process.exit(1);
    });
  });

  let pairing = false;

  sock.ev.on('connection.update', async u => {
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

      await sleep(10000);

      if (!stopped) {
        connect().catch(() => process.exit(1));
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const m of messages) {
      if (m.key.fromMe ||
          !m.key.remoteJid?.endsWith('@s.whatsapp.net')) {
        continue;
      }

      const n = phone(m.key.remoteJid.split('@')[0]);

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
    }
  });
}

await connect();

async function tick() {
  if (busy ||
      !connected ||
      stopped ||
      process.env.WA_SEND_ENABLED !== 'true') {
    return;
  }

  busy = true;

  try {
    await req('rpc/jalo_wa_seed', 'POST', {});

    const jobs = await req(
      'jalo_wa_jobs?state=eq.pending&due_at=lte.' +
      encodeURIComponent(new Date().toISOString()) +
      '&order=id.asc&limit=10'
    );

    for (const j of jobs) {
      if (!connected || stopped) break;

      const a = await one(
        'appointments',
        'id=eq.' + j.appointment_id
      );

      const n = phone(a?.body?.phone);
      const test = phone(process.env.WA_TEST_PHONE);

      if (!test || n !== test) continue;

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
        a &&
        b &&
        n &&
        a.body?.whatsappConsent === true &&
        pref?.whatsapp_reminders !== false &&
        !opted &&
        Date.parse(a.starts_at) === Date.parse(j.starts_at) &&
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
        { state: 'sending' }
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
          { state: 'sent' }
        );

        console.log('Mensaje procesado', j.id);

      } catch (e) {
        console.error(
          'Envio incierto:', j.id,
          'Etapa:', etapa,
          'Tipo:', e?.name,
          'Codigo:', e?.output?.statusCode || e?.code || '-',
          'Motivo:', String(e?.message || '')
            .replace(/\d{7,}/g, '[oculto]')
            .slice(0, 200)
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
    busy = false;
  }
}

setInterval(tick, 30000);