import {retireAccount,releasePreviouslyDeleted} from './account-removal.js';
import crypto from "node:crypto";
import * as db from "./db.js";
import { cleanBusiness } from "./core.js";
import { businessPlan } from "./business-workflow.js";

const enc = value => encodeURIComponent(String(value));

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

async function principal(actor) {
  if (!actor || actor.role !== "creador") {
    fail("Acceso exclusivo de administración", 403);
  }

  const control = await db.one("admin_control", "id=eq.1");

  if (control?.owner_id !== actor.id) {
    fail("No tienes autorización administrativa", 403);
  }

  return control;
}

async function audit(actor, action, entity, details = {}) {
  await db.insert("audit", {
    actor_id: actor.id,
    action,
    entity_id: entity,
    details,
  });
}

// Lista cerrada: nunca acepta nombres arbitrarios de tablas.
const collections = {
  usuarios: ["profiles", "created_at"],
  negocios: ["businesses", "created_at"],
  citas: ["appointments", "created_at"],
  mensualidades: ["invoices", "created_at"],
  cargos: ["business_charges", "created_at"],
  sesiones: ["sessions", "started_at"],
  visitas: ["page_views", "created_at"],
  permanencia: ["business_sessions", "created_at"],
  presencial: ["business_walkins", "created_at"],
  comentarios: ["business_reviews", "created_at"],
  mensajes: ["business_messages", "created_at"],
  denuncias: ["business_reports", "created_at"],
  auditoria: ["audit", "created_at"],
};

// Confirma el nombre real de la tabla de denuncias en tu instalación.
// Si se llama reports, cambia business_reports por reports.

export async function adminAction(action, body, actor) {
  if (!action.startsWith("admin-")) return null;

  const control = await principal(actor);

  if (action === "admin-data") {
    const collection = collections[body.collection];

    if (!collection) fail("Apartado inválido");

    const page = Math.max(1, Math.min(10000, Number(body.page) || 1));
    const [table, dateField] = collection;

    const rows = await db.request(
      `/rest/v1/${table}?select=*&${["profiles","businesses"].includes(table)?"deleted_at=is.null&":""}order=${dateField}.desc` +
      `&limit=51&offset=${(page - 1) * 50}`
    );

    return {
      rows: rows.slice(0, 50),
      more: rows.length > 50,
      page,
      ownerId: control.owner_id,
    };
  }

  if (action === "admin-user-detail") {
    const profile = await db.one(
      "profiles", "id=eq." + enc(body.id)
    );

    if (!profile) fail("Usuario no encontrado", 404);

    const result = await db.request(
      "/auth/v1/admin/users/" + profile.id
    );

    const account = result.user || result;

    // No devuelve hashes de contraseñas ni tokens.
    return {
      profile,
      account: {
        email: account.email,
        createdAt: account.created_at,
        lastSignInAt: account.last_sign_in_at,
        emailConfirmedAt: account.email_confirmed_at,
      },
    };
  }

  if (action === "admin-user-state") {
    if (body.id === control.owner_id) {
      fail("No puedes bloquear ni eliminar tu cuenta principal");
    }

    const profile = await db.one(
      "profiles", "id=eq." + enc(body.id)
    );

    if (!profile) fail("Usuario no encontrado", 404);

    if (!["bloquear", "restaurar", "eliminar"].includes(body.state)) {
      fail("Operación inválida");
    }

    const deleted = body.state === "eliminar";
    const disabled = body.state !== "restaurar";

    if (deleted) await retireAccount(profile.id,actor);
    else if (profile.deleted_at) fail("La cuenta fue retirada definitivamente");
    else await db.patch("profiles", "id=eq." + profile.id, {
      disabled,
      deleted_at: deleted
        ? new Date().toISOString()
        : body.state === "restaurar"
          ? null
          : profile.deleted_at,
    });

    await audit(
      actor,
      "usuario_" + body.state,
      profile.id
    );

    return { ok: true };
  }

  if (action === "admin-business-state") {
    const business = await db.one(
      "businesses", "id=eq." + enc(body.id)
    );

    if (!business) fail("Negocio no encontrado", 404);

    if (!["bloquear", "restaurar", "eliminar"].includes(body.state)) {
      fail("Operación inválida");
    }

    const values = {
      manual_blocked: body.state !== "restaurar",
    };

    if (body.state === "eliminar") {
      values.deleted_at = new Date().toISOString();
      values.approved = false;
    }

    if (body.state === "restaurar") {
      values.deleted_at = null;
      // La publicación se valida desde el editor y cobranza.
    }

    await db.patch(
      "businesses", "id=eq." + enc(business.id), values
    );

    await audit(actor, "negocio_" + body.state, business.id);

    return { ok: true };
  }

  if (action === "admin-create-business") {
    if (body.paid !== true) fail("Confirma que recibiste el pago de apertura");
    const digits = String(body.phone || "").replace(/\D/g, "");
    const password = String(body.password || "");
    const reuse = body.quickSetup === true && body.reuseAccount === true;

    if (!/^\d{10}$/.test(digits)) {
      fail("El teléfono debe tener 10 dígitos");
    }

    if (!reuse && (
      password.length < 12 ||
      password.length > 128 ||
      password !== body.repeat
    )) {
      fail("Revisa la contraseña provisional y su confirmación");
    }

    const quick = body.quickSetup === true;
    const services = quick ? [] : Array.isArray(body.services)
      ? body.services
      : [];

    const clean = cleanBusiness({
      name: body.name,
      cat: body.category,
      tag: String(body.name || "").slice(0, 2),
      bg: "#123c2b",
      fg: "#ffffff",
      address: body.address,
      city: body.city, state: body.state,
      description: quick ? "" : body.name,
      phone: "52" + digits,
      staff: Array.isArray(body.staff) ? body.staff : ["Profesional"],
      services,
      hours: body.hours || {
        days: [1, 2, 3, 4, 5, 6],
        open: "09:00",
        close: "19:00",
      },
      gallery: [],
      reward: "",
      goal: 6,
      vatRate: null,
    }, {}, { allowEmptyServices: quick });
    if (quick) clean.setupPending = true;

    const email = String(body.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("Correo de acceso inválido");
    const businessId = "negocio-" + crypto.randomUUID();

    const opening = (await db.one("settings", "id=eq.1")).annual_cents;
    let account;
    let stage = "buscar cuenta";
    try {
    if (reuse) {
      const id = await db.rpc("jalo_admin_find_account", {p_actor: actor.id, p_email: email});
      if (!id) fail("No existe una cuenta con ese correo. Desmarca vincular cuenta existente.");
      account = {id};
    } else {
      stage = "liberar correo retirado";
      await releasePreviouslyDeleted(email,actor);
      stage = "buscar correo";
      const existingId = await db.rpc("jalo_admin_find_account", {p_actor: actor.id, p_email: email});
      if (existingId) fail("Ya existe una cuenta con ese correo. Si pertenece al propietario, usa Vincular cuenta existente.", 409);
      stage = "crear cuenta Auth";
      const created = await db.request("/auth/v1/admin/users", {
        method: "POST", body: {email, password, email_confirm: true, user_metadata: {name: clean.name}},
      });
      account = created.user || created;
    }
    } catch (error) {
      throw Object.assign(new Error("ALTA-DIAG: " + stage + ": " + error.message), {status: error.status || 500});
    }
    if (!account?.id) fail("No se confirmó la cuenta", 503);
    try {
      await db.rpc(quick ? "jalo_admin_create_business_quick_v2" : "jalo_admin_create_business", {
        p_actor: actor.id, p_user: account.id, p_business: businessId, p_body: clean,
        p_monthly: businessPlan(clean.cat).total, p_opening: opening,
        ...(quick ? {p_existing: reuse} : {}),
      });
    } catch (error) {
      // Nunca borrar Auth: puede tener perfil, alias y otras referencias.
      // Si el alta falló, la cuenta cliente puede recuperarse mediante vinculación explícita.
      let existing;
      try { existing = await db.one("businesses", "id=eq." + enc(businessId)); } catch { throw Object.assign(new Error("ALTA-DIAG: RPC " + (quick ? "quick_v2" : "original") + ": " + error.message), {status: error.status || 500}); }
      if (!existing) throw Object.assign(new Error("ALTA-DIAG: RPC " + (quick ? "quick_v2" : "original") + ": " + error.message), {status: error.status || 500});
    }

    return {
      ok: true,
      businessId,
      username: email,
      reusedAccount: reuse,
    };
  }

  fail("Operación administrativa desconocida", 404);
}