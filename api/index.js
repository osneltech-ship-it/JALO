import {commit,availability,afterAction,check} from "../server/tradele/bridge.js";
import {dayAgenda} from '../server/tradele/excel-sync.js';
import {processTradele} from "../server/tradele/sync.js";
import {availabilityWindows,normalizeSchedule,emptySchedule} from "../server/scheduling.js";
import {bookingArgs,catalogueVisible} from "../server/booking-rules.js";
import { depositAction } from "../server/deposits.js";
import { transferPayments } from "../server/transfer-payments.js";
import { usernameAction } from "../server/usernames.js";
import { directAccess } from "../server/direct-access.js";
import { pushAction } from "../server/push-action.js";
import {
  experienceAction,
  TERMS_VERSION,
} from "../server/experience.js";
import { manualWhatsapp } from "../server/manual-whatsapp.js";
import { clientAction, clientBootstrap } from "../server/client.js";
import { businessExterior } from "../server/core.js";
import { adminAction } from "../server/admin.js";
import { creatorConsole } from "../server/creator-console.js";
import {
  businessWorkflow,
  businessPlan,
} from "../server/business-workflow.js";
import crypto from "node:crypto";
import * as db from "../server/db.js";
import {
  text,
  phone,
  cents,
  guestIdentity,
  constantEqual,
  cleanBusiness,
  publicBusiness,
  privateBusiness,
  appointment,
  invoice,
  billingState,
  dateOnly,
  total,
} from "../server/core.js";
import { processJobs, whatsappConfigured } from "../server/jobs.js";
const json = (res, status, body) => {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
};
const required = (a) => {
  if (!a) {
    const e = new Error("Inicia sesión");
    e.status = 401;
    throw e;
  }
  return a;
};
const owner = (a) => {
  required(a);
  if (a.role !== "creador") {
    const e = new Error("Solo la administración puede hacer esto");
    e.status = 403;
    throw e;
  }
};
const eq = (v) => encodeURIComponent(String(v));
async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  let body = "";
  for await (const c of req) {
    body += c;
    if (Buffer.byteLength(body) > 1800000) {
      const e = new Error(
        "Carga demasiado grande. Sube cada imagen por separado",
      );
      e.status = 413;
      throw e;
    }
  }
  return body ? JSON.parse(body) : {};
}
async function businessAccess(a, id) {
  required(a);
  const b = await db.one("businesses", "id=eq." + eq(id));
  if (!b) throw new Error("Negocio no encontrado");
  if (a.role !== "creador" && b.owner_id !== a.id) {
    const e = new Error("No tienes acceso a este negocio");
    e.status = 403;
    throw e;
  }
  return b;
}
async function blocked(b) {
  return (
    !b.approved ||
    b.deleted_at ||
    b.manual_blocked ||
    (
      await db.list(
        "invoices",
        "business_id=eq." + eq(b.id) + "&status=neq.pagado",
      )
    ).some((i) => billingState(i) === "suspendido")
  );
}
async function signatureReceipt(row) {
  if (!row.reported?.receiptPath) return row;
  const r = await db.request(
    "/storage/v1/object/sign/jalo-receipts/" + row.reported.receiptPath,
    { method: "POST", body: { expiresIn: 1800 } },
  );
  const signed = r.signedURL || r.signedUrl;
  return {
    ...row,
    reported: {
      ...row.reported,
      image: signed ? process.env.SUPABASE_URL + "/storage/v1" + signed : null,
    },
  };
}
export default async function handler(req, res) {
  try {
    const url = new URL(req.url, "http://localhost"),
      action = url.searchParams.get("action") || "config";
    if (action === "config")
      return json(res, 200, {
        mode: db.configured() ? "connected" : "setup",
        partial: !!process.env.SUPABASE_URL && !db.configured(),
        supabaseUrl: process.env.SUPABASE_URL || null,
        anonKey: db.publicKey() || null,
        pushKey: process.env.VAPID_PUBLIC_KEY || null,
        whatsapp: whatsappConfigured(),
        calendar: !!process.env.GOOGLE_CLIENT_ID,
        appUrl: process.env.APP_URL || null,
      });
    if (!db.configured())
      return json(res, 503, {
        error:
          "Configura las variables Supabase del servidor para activar el modo conectado",
      });
    if (["jobs","tradele-sync","tradele-check"].includes(action)) {
      if (
        !process.env.CRON_SECRET ||
        !constantEqual(
          req.headers.authorization,
          "Bearer " + process.env.CRON_SECRET,
        )
      )
        return json(res, 401, { error: "No autorizado" });
      if (action === "tradele-check") return json(res,200,await check());
      if (action === "tradele-sync") {
        if (req.method!=="POST") return json(res,405,{error:"Método no permitido"});
        if (process.env.TRADELE_BUSINESS_ID) await db.rpc("jalo_deposit_expire");
        return json(res,200,await processTradele());
      }
      return json(res, 200, { results: await processJobs() });
    }
    if (
      ![
        "bootstrap",
        "availability",
        "google-start",
        "google-callback",
      ].includes(action) &&
      req.method !== "POST"
    )
      return json(res, 405, { error: "Método no permitido" });
    const visitor = guestIdentity(req, res),
      a = await db.actor(req),
      key = a?.id || visitor;
    if (req.method !== "GET") {
      const origin = req.headers.origin;
      const allowedOrigins = new Set([
        new URL(process.env.APP_URL || "http://localhost:5173").origin,
        "https://jalocitas.com",
        "https://www.jalocitas.com",
      ]);
      for (const value of [process.env.VERCEL_URL,process.env.VERCEL_PROJECT_PRODUCTION_URL,process.env.VERCEL_BRANCH_URL,...String(process.env.APP_ALLOWED_ORIGINS||"").split(",")]) {
        if (!value?.trim()) continue;
        try { const u=new URL(value.includes("://")?value.trim():"https://"+value.trim()); if (["https:","http:"].includes(u.protocol)) allowedOrigins.add(u.origin); } catch {}
      }
      if (origin && !allowedOrigins.has(origin))
        return json(res, 403, { error: "Origen no autorizado" });
      if (req.headers["content-type"]?.split(";")[0] !== "application/json")
        return json(res, 415, { error: "Usa application/json" });
    }
   let body = req.method === "GET" ? {} : await readBody(req);
   // Una cuenta pendiente no recibe negocios ni información operativa.

    if (a?.must_change_password) {
  if (action === "business-first-password") {
    const current = String(body.current || "");
    const password = String(body.password || "");

    if (
      password.length < 12 ||
      password.length > 128 ||
      password !== body.repeat ||
      password === current
    ) {
      return json(res, 400, {
        error:
          "Confirma una contraseña nueva de 12 a 128 caracteres, diferente de la provisional.",
      });
    }

    const response = await fetch(
      process.env.SUPABASE_URL +
      "/auth/v1/token?grant_type=password",
      {
        method: "POST",
        headers: {
          apikey: db.publicKey(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: a.email,
          password: current,
        }),
        signal: AbortSignal.timeout(15000),
      }
    );

    const verified = await response.json();

    if (!response.ok || verified.user?.id !== a.id) {
      return json(res, 400, {
        error: "La contraseña provisional no es correcta",
      });
    }

    await db.request("/auth/v1/admin/users/" + a.id, {
      method: "PUT",
      body: { password },
    });

    await db.patch("profiles", "id=eq." + a.id, {
      must_change_password: false,
    });

    await db.insert("audit", {
      actor_id: a.id,
      action: "contraseña_provisional_reemplazada",
      entity_id: a.id,
    });

    return json(res, 200, { ok: true });
  }

  if (action !== "bootstrap") {
    return json(res, 403, {
      error: "Cambia tu contraseña provisional para continuar",
    });
  }

  // Respuesta mínima: todavía no entrega datos del negocio.
  return json(res, 200, {
    me: {
      id: a.id,
      role: "negocio",
      guest: false,
      name: a.name,
      phone: a.phone,
      mustChangePassword: true,
    },
    businesses: [],
    publicBusinesses: [],
    bookings: [],
    invoices: [],
    users: [],
    favorites: [],
    offers: [],
    receipts: [],
    reports: [],
    notices: [],
    reminders: [],
    loyaltyBalances: {},
    analytics: { sessions: [], views: [] },
    settings: { commission: 1 },
  });
}

if (a?.business_pending) {
  if (action === "bootstrap") {
    const pending = await db.one(
      "business_applications",
      "account_user=eq." + a.id
    );

    return json(res, 200, {
      me: {
        id: a.id,
        role: "negocio",
        guest: false,
        name: a.name,
        phone: a.phone,
        firstName: "",
        lastName: "",
        gender: a.gender,
        colony: a.colony,
        invites: false,
      },
      businessPending: true,
      pendingApplication: {
        name: pending?.business_name || a.name,
        status: pending?.status || "pendiente",
      },
      businesses: [],
      publicBusinesses: [],
      bookings: [],
      invoices: [],
      users: [],
      favorites: [],
      offers: [],
      receipts: [],
      reports: [],
      notices: [],
      reminders: [],
      loyaltyBalances: {},
      analytics: { sessions: [], views: [] },
      settings: { commission: 1 },
    });
  }

  if (action !== "biz-activate") {
    return json(res, 403, {
      error:
        "Tu cuenta está pendiente de activación. Solo puedes introducir tu código.",
    });
  }
}

// Centro del creador: mantiene primero los bloqueos de cuenta y activación.
const manualResult = await manualWhatsapp(action, body, a);
if (manualResult !== null) return json(res, 200, manualResult);
const transferResult = await transferPayments(action, body, a);
if (transferResult !== null) return json(res, 200, transferResult);

const creatorResult = await creatorConsole(action, body, a);

if (creatorResult !== null) {
  if(action==="creator-update"&&body.table==="appointments")await afterAction(body.id);
  return json(res, 200, creatorResult);
}

const pushResult = await pushAction(action, body, a);
if (pushResult !== null) return json(res, 200, pushResult);

const adminResult = await adminAction(action, body, a);

if (adminResult !== null) {
  return json(res, 200, adminResult);
}
    const usernameResult = await usernameAction(action, body, a);
    if (usernameResult !== null) return json(res, 200, action === "handle-resolve" ? {...usernameResult, visitor} : usernameResult);
    // Lectura pública y checkout directo antes del bloqueo de términos: el checkout
    // valida aceptación y la registra en la misma transacción que la reservación.
    if (["biz-public-detail", "biz-quick-book"].includes(action)) {
      const result = await directAccess(action, body, a);
      return json(res, 200, action === "biz-public-detail" ? {...result, visitor} : result);
    }
    if (action === "bootstrap") {
      // Un invitado que ya abrió un perfil no necesita descargar el catálogo.
      // Nunca se aplica este atajo a una cuenta autenticada.
      if (!a && url.searchParams.get("direct") === "1") return json(res, 200, {
        me:{id:visitor,role:"cliente",guest:true}, businesses:[],publicBusinesses:[],
        businessPopularity:[],businessRatings:[],bookings:[],invoices:[],users:[],favorites:[],
        offers:[],receipts:[],reports:[],notices:[],reminders:[],loyaltyBalances:{},
        analytics:{sessions:[],views:[]},settings:{commission:1}
      });
      const scopedClient=a?.role==="cliente"&&url.searchParams.get("direct")==="1";
      await db.rpc("jalo_billing");
      // En un enlace directo con cuenta real solo buscamos los negocios vinculados
      // a sus citas. La ficha de destino llega por la consulta pública validada.
      let scopedAppointments=null,scopeIds=[];
      if(scopedClient){
        await db.rpc("jalo_deposit_expire");
        scopedAppointments=await db.list("appointments","customer_id=eq."+a.id+"&order=created_at.desc");
        scopeIds=[...new Set(scopedAppointments.map(x=>x.business_id).filter(id=>typeof id==="string"&&/^[a-zA-Z0-9_-]+$/.test(id)))];
      }
      const idsFilter=scopeIds.map(eq).join(",");
      const [all,invoices,handles] = await Promise.all([
        scopedClient?(scopeIds.length?db.list("businesses","deleted_at=is.null&id=in.("+idsFilter+")&order=created_at.asc"):[]):db.list("businesses", "deleted_at=is.null&order=created_at.asc"),
        scopedClient?(scopeIds.length?db.list("invoices","business_id=in.("+idsFilter+")&order=cutoff.desc"):[]):db.list("invoices", "order=cutoff.desc"),
        scopedClient?db.list("jalo_usernames","is_current=eq.true&profile_id=eq."+eq(a.id)):db.list("jalo_usernames", "is_current=eq.true")
      ]);
      for (const b of all) b.username = handles.find(h => h.business_id === b.id)?.username || null;
      const live = all.filter(
        (b) =>
          b.approved &&
          !b.manual_blocked &&
          !invoices.some(
            (i) => i.business_id === b.id && billingState(i) === "suspendido",
          ),
      );
      const own = all.filter(
        (b) => a && (a.role === "creador" || b.owner_id === a.id),
      );
      const ids = own.map((b) => b.id);
      const isAdmin = a?.role === "creador",
        isBusiness = a?.role === "negocio";
      const directory = live.filter(b => catalogueVisible(b));
      const visible = isAdmin ? all : isBusiness ? own : directory;
      if(!scopedClient)await db.rpc("jalo_deposit_expire");
      const apptsRequest = scopedClient ? scopedAppointments : a ? db.list(
        "appointments",
        isAdmin
          ? "order=created_at.desc"
          : isBusiness
            ? ids.length
              ? "business_id=in.(" +
                ids.map(eq).join(",") +
                ")&order=created_at.desc"
              : "id=eq.00000000-0000-0000-0000-000000000000"
            : (a ? "customer_id=eq." + a.id : "visitor_id=eq." + visitor) +
              "&order=created_at.desc",
      ) : Promise.resolve([]);
      const loyaltyRequest = a ? db.list(
        "loyalty",
        isAdmin
          ? ""
          : isBusiness
            ? ids.length
              ? "business_id=in.(" + ids.map(eq).join(",") + ")"
              : "id=eq.00000000-0000-0000-0000-000000000000"
            : "customer_key=eq." + key,
      ) : Promise.resolve([]);
      const notificationsRequest = a ? db.list(
        "notifications",
        isAdmin
          ? "order=created_at.desc&limit=100"
          : "target_key=eq." + key + "&order=created_at.desc&limit=100",
      ) : Promise.resolve([]);
      const viewsRequest = isAdmin
        ? db.list("page_views")
        : isBusiness
          ? ids.length
            ? db.list(
                "page_views",
                "business_id=in.(" + ids.map(eq).join(",") + ")",
              )
            : []
          : [];
      const sessionsRequest = isAdmin ? db.list("sessions") : [];
      const usersRequest = isAdmin ? db.list("profiles", "deleted_at=is.null") : [];
      const ownInvoices = isAdmin
        ? invoices
        : invoices.filter((i) => ids.includes(i.business_id));
      const invoiceRowsRequest = Promise.all(ownInvoices.map(signatureReceipt));
      const favoritesRequest = a ? db.list("favorites", "customer_key=eq." + key) : [];
      const settingsRequest = db.one("settings", "id=eq.1");
      const jobsRequest = isAdmin
        ? db.list("jobs", "order=created_at.desc&limit=100")
        : isBusiness
          ? ids.length
            ? db.list(
                "jobs",
                "business_id=in.(" +
                  ids.map(eq).join(",") +
                  ")&order=created_at.desc&limit=100",
              )
            : []
          : a ? db.list(
              "jobs",
              "target_key=eq." + key + "&order=created_at.desc&limit=100",
            ) : [];
      const extrasRequest = a ? clientBootstrap(a, ids, directory.map(b=>b.id),{scoped:scopedClient}) : { offers:[],reports:[],receipts:[] };
      const [appts,loyalty,notifications,views,sessions,users,invoiceRows,favorites,settings,jobs,extras,popularity] = await Promise.all([
        apptsRequest,loyaltyRequest,notificationsRequest,viewsRequest,sessionsRequest,usersRequest,invoiceRowsRequest,
        favoritesRequest,settingsRequest,jobsRequest,extrasRequest,scopedClient?[]:db.rpc("jalo_business_popularity")
      ]);
      const balances = {};
      for (const l of loyalty) {
        balances[l.customer_key] ||= {};
        balances[l.customer_key][l.business_id] = l.stamps;
      }
      return json(res, 200, {
        ...extras,
        me: a
          ? {
              id: a.id,
              role: a.role,
              username: handles.find(h => h.profile_id === a.id)?.username || null,
              email: a.email,
              name: a.name,
              phone: a.phone,
              firstName:a.first_name,lastName:a.last_name,avatarPath:a.avatar_path,avatar:extras.avatar,
              gender: a.gender,
              colony: a.colony,
              invites: a.invites,
              mustChangePassword: a.must_change_password === true,
            }
          : { id: visitor, role: "cliente", guest: true },
        businesses: visible.map((b) =>
          isAdmin || isBusiness ? privateBusiness(b) : a ? publicBusiness(b) : businessExterior(b),
        ),
        publicBusinesses: directory.map(a ? publicBusiness : businessExterior),
        businessPopularity: popularity,
        bookings: a ? appts.map(appointment) : [],
        invoices: invoiceRows.map((i) =>
          invoice({
            ...i,
            businessName:
              all.find((b) => b.id === i.business_id)?.body.name || "",
          }),
        ),
        users: users.map((p) => ({
          ...p,
          type: p.role,
          createdAt: p.created_at,
        })),
        favorites: a ? favorites.map((f) => f.business_id) : [],
        loyaltyBalances: a ? balances : {},
        notices: (a ? notifications : []).map((n) => ({
          title: n.title,
          text: n.text,
          business: n.business_id,
          audience: n.business_id && isBusiness ? "negocio" : "cliente",
          customerKey: n.target_key,
        })),
        analytics: {
          sessions: sessions.map((s) => ({
            id: s.id,
            browserId: s.visitor_id,
            userId: s.user_id,
            gender: s.gender,
            colony: s.colony,
            activeSeconds: s.active_seconds,
          })),
          views: views.map((v) => ({
            business: v.business_id,
            browserId: v.visitor_id,
            gender: v.gender,
            colony: v.colony,
          })),
        },
        reminders: (a ? jobs : []).map((j) => ({
          id: j.id,
          booking: j.appointment_id,
          business: j.business_id,
          audience: j.target_key === key ? "cliente" : "negocio",
          kind: j.dedupe_key.startsWith("reminder-72")
            ? "3 días antes"
            : j.dedupe_key.startsWith("reminder-24")
              ? "1 día antes"
              : j.dedupe_key.startsWith("reminder-2-")
                ? "2 horas antes"
                : j.payload.kind === "billing"
                  ? "Cobranza"
                  : "Confirmación",
          at: j.due_at,
          status: {
            pending: "Pendiente de envío",
            processing: "En proceso",
            sent: "Enviado al proveedor",
            skipped: "Sin suscripción",
            failed: "Error de envío",
            uncertain: "Revisar entrega",
            cancelled: "Cancelado",
          }[j.status],
          channel: j.channel,
        })),
        settings: {
          monthlyFee: settings.monthly_cents / 100,
          annualFee: settings.annual_cents / 100,
          penalty: settings.penalty_cents / 100,
          commission: 1,
        },
      });
    }
    const experienceResult = await experienceAction(action, body, a);

if (experienceResult !== null) {
  return json(res, 200, experienceResult);
}

// Los clientes nuevos deben aceptar la versión vigente.
// Las cuentas de prueba existentes conservan su acceso.
if (a?.role === "cliente") {
  const preferences = await db.one(
    "user_preferences",
    "user_id=eq." + a.id
  );

  const accepted =
    preferences?.terms_status === "test_exempt" ||
    (
      preferences?.terms_status === "accepted" &&
      preferences?.terms_version === TERMS_VERSION
    );

  if (!accepted) {
    return json(res, 403, {
      error: "Acepta los términos y el aviso de privacidad para continuar",
    });
  }

  if (action === "book") {
    body = {
      ...body,
      whatsappConsent: body.whatsappConsent === true,
    };
  }
}
    const workflowResult = await businessWorkflow(
      action,
      body,
      a,
      visitor,
    );

    if (workflowResult !== null) {
      return json(res, 200, workflowResult);
    }
    const extraResult = await clientAction(action,body,a);
    if (extraResult !== null) return json(res,200,extraResult);
    if (!a && !["track", "availability"].includes(action)) return json(res,401,{error:"Inicia sesión para acceder a esta función"});
    if(action==='tradele-agenda'){
      if(!['negocio','creador'].includes(a?.role))return json(res,403,{error:'No autorizado'});
      const business=await businessAccess(a,body.business);
      return json(res,200,await dayAgenda(business,body.date));
    }
    const depositResult=await depositAction(action,body,a);
    if(depositResult!==null){
      if(action==='deposit-review')await afterAction(body.id);
      return json(res,200,depositResult);
    }
    if (action === "profile") {
      required(a);
      const values = {
        name: text(body.name, 80),
        first_name:text(body.firstName,80),last_name:text(body.lastName,100),
        avatar_path: body.avatarPath ? text(body.avatarPath,250) : a.avatar_path,
        phone: text(body.phone,30),
        gender: ["Hombre", "Mujer", "Otra identidad"].includes(body.gender)
          ? body.gender
          : "Sin especificar",
        colony: text(body.colony, 80) || "Sin especificar",
        invites: body.invites === true,
      };
      if (values.avatar_path && !values.avatar_path.startsWith(a.id+"/")) throw new Error("Foto no autorizada");
      await db.patch("profiles", "id=eq." + a.id, values);
      return json(res, 200, { ok: true });
    }
    if (action === "business-schedule-save") {
      required(a);
      if (!["creador","negocio"].includes(a.role)) return json(res,403,{error:"Acceso no autorizado"});
      const b = await businessAccess(a,body.business);
      if(b.deleted_at)throw Error("Negocio no disponible");
      const revision = body.revision;
      if (!Number.isSafeInteger(revision) || revision < 0) throw new Error("Versión de horario inválida");
      const schedule = normalizeSchedule(body.schedule,b.body.staff || []);
      const saved = await db.rpc("jalo_save_booking_schedule",{
        p_actor:a.id,p_business:b.id,p_revision:revision,p_schedule:schedule
      });
      return json(res,200,{schedule:saved});
    }
    if (action === "availability") {
      await db.rpc("jalo_deposit_expire");
      const b = await db.one(
        "businesses",
        "id=eq." + eq(url.searchParams.get("business")),
      );
      if (!b || (await blocked(b)))
        return json(res, 404, { error: "Negocio no disponible" });
      const date = url.searchParams.get("date");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || ""))
        throw new Error("Fecha inválida");
      const windows = availabilityWindows(b.body,b.booking_schedule || emptySchedule(),date);
      const exclude = url.searchParams.get("exclude");
      let excludeId = null;
      if (exclude && /^[0-9a-f-]{36}$/i.test(exclude) && a) {
        const appointment = await db.one("appointments","id=eq."+eq(exclude));
        if (appointment?.business_id===b.id && (appointment.customer_id===a.id||b.owner_id===a.id||a.role==="creador")) excludeId=appointment.id;
      }
      const busy = await db.list(
        "appointments",
        "business_id=eq." +
          eq(b.id) +
          "&status=neq.cancelada&ends_at=gt." +
          eq(date + "T00:00:00-07:00") +
          "&starts_at=lt." +
          eq(new Date(Date.parse(date + "T00:00:00-07:00") + 86400000).toISOString()),
      );
      return json(res, 200, {
        ...await availability(b.id,date,windows,excludeId),
        busy: busy.filter(x=>x.id!==excludeId).map((x) => ({
          business: b.id,
          staff: x.staff,
          date,
          time: new Date(Math.max(Date.parse(x.starts_at),Date.parse(date+"T00:00:00-07:00"))).toLocaleTimeString("en-GB",{timeZone:"America/Hermosillo",hour:"2-digit",minute:"2-digit"}),
          duration: (Math.min(Date.parse(x.ends_at),Date.parse(date+"T00:00:00-07:00")+86400000)-Math.max(Date.parse(x.starts_at),Date.parse(date+"T00:00:00-07:00")))/60000,
          status: x.status,
        })),
      });
    }
    if (action === "book") {
  required(a);

  const name = text(body.name, 80);
  const notes = text(body.notes, 500);

  if (!name) {
    throw new Error("Nombre obligatorio");
  }

  const multiple = body.serviceIndices !== undefined;

  if (
    multiple &&
    (
      !Array.isArray(body.serviceIndices) ||
      body.serviceIndices.length < 1 ||
      body.serviceIndices.length > 10 ||
      body.serviceIndices.some(
        index => !Number.isInteger(index) || index < 0
      ) ||
      new Set(body.serviceIndices).size !== body.serviceIndices.length
    )
  ) {
    throw new Error("Selecciona entre 1 y 10 servicios diferentes");
  }

  const params = {
    p_business: text(body.business, 140),
    p_staff: text(body.staff, 80),
    p_date: body.date,
    p_time: body.time,
    p_name: name,
    p_phone: phone(body.phone),
    p_notes: notes,
    p_customer: a.id,
    p_visitor: visitor,
    p_consent: body.whatsappConsent === true,
    p_gender: a.gender || "Sin especificar",
    p_colony: a.colony || "Sin especificar",
  };

  if (multiple) {
    params.p_services = body.serviceIndices;
  } else {
    const serviceIndex = Number(body.serviceIndex);

    if (!Number.isInteger(serviceIndex) || serviceIndex < 0) {
      throw new Error("Servicio inválido");
    }

    params.p_service = serviceIndex;
  }

  const result = await commit("book",bookingArgs(body,a,multiple?params.p_services:[params.p_service],visitor));
  if(result.status!=="confirmada")return json(res,201,result);

  const row = await db.one(
    "appointments",
    "id=eq." + result.id
  );

  if (process.env.GOOGLE_CLIENT_ID) {
    const { syncParticipants } = await import("../server/calendar.js");
    await syncParticipants(row);
  }

  return json(res, 201, result);
}
    if (action === "appointment-edit") {
      required(a);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date || "") || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.time || "")) throw new Error("Fecha u hora inválida");
      const changed=await commit("edit", {p_id:body.id,p_actor:a.id,p_date:body.date,p_time:body.time,p_staff:text(body.staff,80),p_notes:text(body.notes,500)});
      if (process.env.GOOGLE_CLIENT_ID) {
        try { const {syncParticipants}=await import("../server/calendar.js"); await syncParticipants(await db.one("appointments","id=eq."+eq(body.id))); } catch { console.error("Calendario: sincronización pendiente"); }
      }
      return json(res,200,{ok:true,...(changed?.tradeleReview?{tradeleReview:true}:{})});
    }
    if (action === "appointment-action" && ["confirmar-domicilio","rechazar-domicilio"].includes(body.action)) {
      required(a); await db.rpc("jalo_home_review",{p_id:body.id,p_actor:a.id,p_approve:body.action==="confirmar-domicilio"});await afterAction(body.id);return json(res,200,{ok:true});
    }
    if (action === "appointment-action") {
      await db.rpc("jalo_appointment_action", {
        p_id: body.id,
        p_action: body.action,
        p_actor: a?.id || null,
        p_visitor: visitor,
      });
      if(body.action==="cancelar")await afterAction(body.id);
      if (body.action === "cancelar" && process.env.GOOGLE_CLIENT_ID) {
        const row = await db.one("appointments", "id=eq." + body.id);
        const { syncParticipants } = await import("../server/calendar.js");
        await syncParticipants(row, true);
      }
      return json(res, 200, { ok: true });
    }
    if (action === "favorite") {
      const b = await db.one("businesses", "id=eq." + eq(body.id));
      if (!b || (await blocked(b))) throw new Error("Negocio no disponible");
      if (body.saved)
        await db.upsert(
          "favorites",
          { customer_key: key, business_id: b.id },
          "customer_key,business_id",
        );
      else
        await db.remove(
          "favorites",
          "customer_key=eq." + key + "&business_id=eq." + eq(b.id),
        );
      return json(res, 200, { ok: true });
    }
        if (action === "business-save") {
      required(a);

      let existing = null;

      if (body.id) {
        existing = await businessAccess(a, body.id);
      }

      // Un cliente o negocio no puede crear por su cuenta
      // un establecimiento nuevo.
      if (!existing && a.role !== "creador") {
        throw new Error(
          "Primero envía una solicitud de alta a administración",
        );
      }

      if (a.role !== "creador" && existing) {
        body = {
          ...body,
          vatRate: existing.body.vatRate,
        };
      }

      const clean = cleanBusiness(body, existing?.body || {});
      const completingSetup = existing?.body?.setupPending === true;
      if (completingSetup && (!clean.address || !clean.description || !clean.phone)) throw new Error("Completa dirección, descripción y teléfono para publicar el negocio");
      if (completingSetup) {
        const charge = await db.one("business_charges", "business_id=eq." + eq(existing.id) + "&kind=eq.apertura");
        if (!charge || charge.status !== "pagado") throw new Error("Primero valida el pago de apertura");
      }
      const settings = await db.one("settings", "id=eq.1");
      const id =
        existing?.id ||
        clean.name
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 70) +
          "-" +
          crypto.randomUUID().slice(0, 8);
      const issued = existing
        ? await db.one("invoices", "business_id=eq." + eq(id))
        : null;
      const row = {
        id,
        body: clean,
        owner_id: existing?.owner_id || a.id,
        approved:
          a.role === "creador"
            ? body.approved !== false
            : completingSetup || existing?.approved || false,
        manual_blocked:
          a.role === "creador"
            ? body.manualBlocked === true
            : existing?.manual_blocked || false,
        opened: existing?.opened || dateOnly(),
        monthly_cents:
  existing?.monthly_cents ?? businessPlan(clean.cat).total,
        penalty_cents: existing?.penalty_cents ?? settings.penalty_cents,
      };
      if (a.role === "creador") {
        // Si cambia la categoría y no se indicó una cuota manual,
        // aplica la tarifa correspondiente con IVA.
        if (
          existing?.annual_cents == null &&
          body.monthlyFee === undefined &&
          existing?.body.cat !== clean.cat
        ) {
          row.monthly_cents = businessPlan(clean.cat).total;
        }

        // No publicar una cuenta nueva sin pagar apertura.
        if (body.approved !== false) {
          const openingCharge = await db.one(
            "business_charges",
            "business_id=eq." + eq(id) + "&kind=eq.apertura",
          );

          if (openingCharge && openingCharge.status !== "pagado") {
            throw new Error(
              "Primero valida el pago de apertura del negocio",
            );
          }
        }
        if (!issued && body.opened) {
          if (
            !/^\d{4}-\d{2}-\d{2}$/.test(body.opened) ||
            body.opened > dateOnly()
          )
            throw new Error("Fecha de apertura inválida");
          row.opened = body.opened;
        }
        if (body.monthlyFee !== undefined && existing?.annual_cents == null)
          row.monthly_cents = cents(body.monthlyFee);
        if (body.penalty !== undefined) row.penalty_cents = cents(body.penalty);
        if (body.ownerId) {
          const p = await db.one("profiles", "id=eq." + eq(body.ownerId));
          if (!p || p.disabled) throw new Error("Titular de negocio inválido");
          row.owner_id = p.id;
          if (p.role !== "creador")
            await db.patch("profiles", "id=eq." + p.id, { role: "negocio" });
        }
      }
      await db.upsert("businesses", row);
      if (a.role === "cliente")
        await db.patch("profiles", "id=eq." + a.id, { role: "negocio" });
      await db.insert("audit", {
        actor_id: a.id,
        action: "negocio_guardado",
        entity_id: id,
      });
      return json(res, 200, { id, approved: row.approved });
    }
    if (action === "business-visibility") {
      if (!a || a.disabled || a.role !== "negocio" || typeof body.enabled !== "boolean") throw new Error("Acceso no autorizado");
      const b = await db.one("businesses", "id=eq." + eq(body.business));
      if (!b || b.owner_id !== a.id) throw new Error("Negocio no autorizado");
      await db.patch("businesses", "id=eq." + eq(b.id), {commission_enabled: body.enabled});
      return json(res, 200, {ok:true});
    }
    if (action === "settings") {
      owner(a);
      await db.patch("settings", "id=eq.1", {
        ...(body.annualFee !== undefined ? {annual_cents: cents(body.annualFee)} : {monthly_cents: cents(body.monthlyFee)}),
        penalty_cents: cents(body.penalty),
      });
      return json(res, 200, { ok: true });
    }
    if (action === "user-toggle") {
      owner(a);
      if (body.id === a.id)
        throw new Error("No puedes suspender tu propia cuenta");
      const p = await db.one("profiles", "id=eq." + eq(body.id));
      if (!p) throw new Error("Perfil no encontrado");
      await db.patch("profiles", "id=eq." + p.id, { disabled: !p.disabled });
      await db.insert("audit", {
        actor_id: a.id,
        action: p.disabled ? "usuario_reactivado" : "usuario_suspendido",
        entity_id: p.id,
      });
      return json(res, 200, { ok: true });
    }
    if (action === "invoice-report") {
      if(body.method==="transferencia") throw new Error("Adjunta la captura desde Pagar mi estado de cuenta para enviar la transferencia a revisión.");
      if(await db.one("transfer_reports","invoice_id=eq."+eq(body.id)+"&status=eq.pending"))throw new Error("Tu transferencia ya está en revisión; espera la respuesta de administración.");
      const i = await db.one("invoices", "id=eq." + eq(body.id));
      if (!i || i.status === "pagado")
        throw new Error("Estado de cuenta no disponible");
      await businessAccess(a, i.business_id);
      if (!["transferencia", "efectivo"].includes(body.method))
        throw new Error("Método inválido");
      if (body.method === "transferencia" && !text(body.reference))
        throw new Error("Referencia obligatoria");
      if (body.method === "efectivo" && !text(body.notes))
        throw new Error("Indica dirección y horario de recogida");
      if (body.receiptPath && !String(body.receiptPath).startsWith(a.id + "/"))
        throw new Error("Comprobante inválido");
      await db.patch("invoices", "id=eq." + eq(i.id), {
        reported: {
          method: body.method,
          reference: text(body.reference, 150),
          notes: text(body.notes, 500),
          receiptPath: body.receiptPath || null,
          at: new Date().toISOString(),
        },
      });
      await db.insert("audit", {
        actor_id: a.id,
        action: "pago_reportado",
        entity_id: i.id,
      });
      return json(res, 200, { ok: true });
    }
    if (action === "invoice-settle") {
      owner(a);
      if(await db.one("transfer_reports","invoice_id=eq."+eq(body.id)+"&status=eq.pending"))throw new Error("Revisa el comprobante desde Revisar transferencias para conservar la trazabilidad.");
      if (
        !["transferencia", "efectivo"].includes(body.method) ||
        !text(body.reference, 150)
      )
        throw new Error("Método y referencia obligatorios");
      await db.rpc("jalo_settle", {
        p_invoice: body.id,
        p_actor: a.id,
        p_method: body.method,
        p_reference: text(body.reference, 150),
      });
      return json(res, 200, { ok: true });
    }
    if (action === "redeem") {
      required(a);
      await db.rpc("jalo_redeem", {
        p_business: body.business,
        p_customer: body.customer,
        p_actor: a.id,
      });
      return json(res, 200, { ok: true });
    }
    if (action === "upload") {
      required(a);
      const bucket = body.invoice || body.charge ? "jalo-receipts" : "jalo-assets";
      if(body.charge){const c=await db.one("business_charges","id=eq."+eq(body.charge));if(!c)throw new Error("Cargo no encontrado");await businessAccess(a,c.business_id);}
      if (body.invoice) {
        const i = await db.one("invoices", "id=eq." + eq(body.invoice));
        if (!i) throw new Error("Estado de cuenta no encontrado");
        await businessAccess(a, i.business_id);
      }
      const file = Buffer.from(body.base64 || "", "base64");
      if (file.length > 1048576 || file.length < 12)
        throw new Error("Imagen de máximo 1 MB");
      const png = file
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
        jpg = file[0] === 255 && file[1] === 216,
        webp =
          file.subarray(0, 4).toString() === "RIFF" &&
          file.subarray(8, 12).toString() === "WEBP";
      if (!png && !jpg && !webp)
        throw new Error("Formato de imagen no admitido");
      const mime = png ? "image/png" : jpg ? "image/jpeg" : "image/webp",
        path =
          a.id +
          "/" +
          crypto.randomUUID() +
          "." +
          (png ? "png" : jpg ? "jpg" : "webp");
      const response = await fetch(
        process.env.SUPABASE_URL + "/storage/v1/object/" + bucket + "/" + path,
        {
          method: "POST",
          headers: {
            ...db.serviceHeaders(),
            "Content-Type": mime,
          },
          body: file,
          signal: AbortSignal.timeout(15000),
        },
      );
      if (!response.ok) throw new Error("No se pudo guardar la imagen");
      return json(
        res,
        200,
        bucket === "jalo-assets"
          ? {
              url:
                process.env.SUPABASE_URL +
                "/storage/v1/object/public/" +
                bucket +
                "/" +
                path,
            }
          : { path },
      );
    }
    if (action === "subscribe") {
      const s = body.subscription;
      try {
        const endpoint = new URL(s.endpoint);
        if (
          endpoint.protocol !== "https:" ||
          (![
            "fcm.googleapis.com",
            "updates.push.services.mozilla.com",
            "web.push.apple.com",
          ].includes(endpoint.hostname) &&
            !endpoint.hostname.endsWith(".notify.windows.com")) ||
          !s.keys?.p256dh ||
          !s.keys?.auth
        )
          throw 0;
      } catch {
        throw new Error("Suscripción inválida");
      }
      await db.upsert(
        "push_subscriptions",
        { customer_key: key, subscription: s },
        "customer_key,subscription",
      );
      return json(res, 200, { ok: true });
    }
    if (action === "track") {
      const id = text(body.session, 36);
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Sesión inválida");
      const old = await db.one("sessions", "id=eq." + id);
      if (old && old.visitor_id !== visitor)
        throw new Error("Sesión no autorizada");
      const seconds = Math.max(
        0,
        Math.min(86400, Math.round(Number(body.activeSeconds) || 0)),
      );
      await db.upsert("sessions", {
        id,
        visitor_id: visitor,
        user_id: a?.id || null,
        gender: a?.gender || "Sin especificar",
        colony: a?.colony || "Sin especificar",
        active_seconds: Math.max(old?.active_seconds || 0, seconds),
        updated_at: new Date().toISOString(),
      });
      if (body.business) {
        const b = await db.one("businesses", "id=eq." + eq(body.business));
        if (b && !(await blocked(b)))
          await db.insert("page_views", {
            business_id: b.id,
            visitor_id: visitor,
            session_id: id,
            gender: a?.gender || "Sin especificar",
            colony: a?.colony || "Sin especificar",
          });
      }
      return json(res, 200, { ok: true });
    }
    if (action === "nearby-invite") {
      if (!a?.invites) throw new Error("Invitaciones desactivadas");
      const b = await db.one("businesses", "id=eq." + eq(body.business));
      if (!b || (await blocked(b)))
        throw new Error("Negocio no disponible");
      const visit = await db.one(
        "appointments",
        "business_id=eq." +
          eq(b.id) +
          "&customer_id=eq." +
          a.id +
          "&status=neq.cancelada",
      );
      if (!visit) throw new Error("No hay visitas previas");
      const last = await db.one(
        "jobs",
        "dedupe_key=eq." + eq("invite-" + a.id + "-" + b.id + "-" + dateOnly()),
      );
      if (last) return json(res, 200, { ok: true, duplicate: true });
      if (
        !Number.isFinite(body.lat) ||
        !Number.isFinite(body.lng) ||
        b.body.lat === null ||
        b.body.lng === null
      )
        throw new Error("Ubicación inválida");
      const lat = (body.lat * Math.PI) / 180,
        bLat = (b.body.lat * Math.PI) / 180,
        delta = ((body.lng - b.body.lng) * Math.PI) / 180;
      const km =
        6371 *
        Math.acos(
          Math.min(
            1,
            Math.max(
              -1,
              Math.sin(lat) * Math.sin(bLat) +
                Math.cos(lat) * Math.cos(bLat) * Math.cos(delta),
            ),
          ),
        );
      if (km > 0.3) throw new Error("No estás cerca del negocio");
      const message = `¡Qué gusto tenerte cerca! En ${b.body.name} nos encantaría verte de nuevo. ¿Te regalas un momento para ti?`;
      await db.insert("notifications", {
        target_key: a.id,
        business_id: b.id,
        title: "Un gusto volver a verte",
        text: message,
      });
      await db.rpc("jalo_queue", {
        p_key: "invite-" + a.id + "-" + b.id + "-" + dateOnly(),
        p_target: a.id,
        p_business: b.id,
        p_phone: a.phone,
        p_payload: { kind: "invitation", name: a.name, text: message },
        p_due: new Date().toISOString(),
        p_whatsapp: false,
        p_appointment: null,
      });
      return json(res, 200, { ok: true });
    }
    if (action.startsWith("google-")) {
      const { calendarAction } = await import("../server/calendar.js");
      return await calendarAction(action, req, res, {
        a,
        key,
        visitor,
        url,
        body,
      });
    }
    return json(res, 404, { error: "Acción no encontrada" });
  } catch (e) {
    const code =
      e.code === "23P01"
        ? 409
        : e.status && [401, 403, 404, 413, 429, 503].includes(e.status)
          ? e.status
          : 400;
    return json(res, code, {
      error:
        e.code === "23P01"
          ? "Ese horario acaba de ocuparse. Elige otro."
          : text(e.message, 400),
    });
  }
}
async function readRaw(req) {
  let raw = "";
  for await (const x of req) {
    raw += x;
    if (raw.length > 1000000) throw new Error("Webhook demasiado grande");
  }
  return raw;
}
