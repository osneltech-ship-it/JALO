import crypto from "node:crypto";
import * as db from "./db.js";
import {
  text,
  phone,
  dateOnly,
  cleanBusiness,
  billingState,
} from "./core.js";

const enc = (v) => encodeURIComponent(String(v));

const hash = (v) =>
  crypto.createHash("sha256").update(String(v)).digest("hex");

const token = () => crypto.randomBytes(24).toString("hex");

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function user(a) {
  if (!a) fail("Inicia sesión para continuar", 401);
}

function admin(a) {
  user(a);
  if (a.role !== "creador") fail("No autorizado", 403);
}

async function access(a, businessId) {
  user(a);

  const b = await db.one(
    "businesses",
    "id=eq." + enc(businessId),
  );

  if (
    !b ||
    (a.role !== "creador" && b.owner_id !== a.id)
  ) {
    fail("No tienes acceso a este negocio", 403);
  }

  return b;
}

async function live(businessId) {
  const b = await db.one(
    "businesses",
    "id=eq." + enc(businessId),
  );

  if (!b?.approved || b.manual_blocked) return false;

  const invoices = await db.list(
    "invoices",
    "business_id=eq." + enc(businessId),
  );

  return !invoices.some(
    (i) => billingState(i) === "suspendido",
  );
}

export function businessPlan(category) {
  const c = String(category || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  const net =
    c.includes("barber") ? 3400 :
    c.includes("spa") ? 4300 :
    c.includes("consult") ? 6500 :
    5300;

  return {
    net,
    vat: Math.round(net * 0.16),
    total: Math.round(net * 1.16),
  };
}

function openingPrice() {
  const d = dateOnly();

  return d >= "2026-12-01" && d <= "2027-05-31"
    ? 20930
    : 29900;
}

async function notify(keys, business, title, message) {
  for (const key of [...new Set(keys)].filter(Boolean)) {
    await db.insert("notifications", {
      target_key: key,
      business_id: business || null,
      title,
      text: message,
    });
  }
}

async function notifyAdmins(title, message, business = null) {
  const creators = await db.list(
    "profiles",
    "role=eq.creador&disabled=eq.false",
  );

  await notify(
    creators.map((p) => p.id),
    business,
    title,
    message,
  );
}

async function application(id) {
  const r = await db.one(
    "business_applications",
    "id=eq." + enc(id),
  );

  if (!r) fail("Solicitud no encontrada");
  return r;
}

async function publicLimit(visitor) {
  const rows = await db.list(
    "business_applications",
    "visitor_id=eq." + enc(visitor) +
    "&created_at=gte." +
    enc(new Date(Date.now() - 86400000).toISOString()),
  );

  if (rows.length >= 3) {
    fail("Ya enviaste varias solicitudes. Intenta mañana.", 429);
  }
}

export async function businessWorkflow(
  action,
  body,
  a,
  visitor,
) {
  if (!action.startsWith("biz-")) return null;

  /* Solicitud pública: todavía no crea una cuenta */

  if (action === "biz-apply") {
    await publicLimit(visitor);

    const name = text(body.name, 100);
    const reference = text(body.reference, 250);
    const contactPhone = phone(body.phone);

    if (name.length < 2 || reference.length < 8) {
      fail("Completa el nombre y la dirección de referencia");
    }

    const [r] = await db.insert("business_applications", {
      visitor_id: visitor,
      business_name: name,
      phone: contactPhone,
      reference_address: reference,
    });

    await notifyAdmins(
      "Nuevo negocio por considerar",
      `${name}. Teléfono: ${contactPhone}. Referencia: ${reference}`,
    );

    return { ok: true, id: r.id };
  }

  /* Consulta de contrato mediante enlace privado */

  if (action === "biz-contract") {
    const r = await db.one(
      "business_applications",
      "contract_token_hash=eq." + hash(body.token),
    );

    if (
      !r ||
      r.status !== "contrato" ||
      new Date(r.contract_expires_at) <= new Date()
    ) {
      fail("El enlace de contrato no está disponible");
    }

    return {
      id: r.id,
      name: r.business_name,
      contract: r.contract_text,
      signed: Boolean(r.signed_at),
      signatureName: r.signature_name,
      opening: r.opening_cents,
      monthlyNet: r.monthly_net_cents,
      monthlyTotal: r.monthly_total_cents,
    };
  }

  if (action === "biz-sign") {
    const r = await db.one(
      "business_applications",
      "contract_token_hash=eq." + hash(body.token),
    );

    const name = text(body.name, 150);

    if (
      !r ||
      r.status !== "contrato" ||
      r.signed_at ||
      new Date(r.contract_expires_at) <= new Date() ||
      body.accept !== true ||
      name.length < 5
    ) {
      fail("No se puede registrar esta aceptación");
    }

    const signedAt = new Date().toISOString();

    const rows = await db.patch(
      "business_applications",
      "id=eq." + r.id + "&signed_at=is.null",
      {
        signature_name: name,
        signed_at: signedAt,
        signature_digest: hash(
          r.contract_text + "\n" + name + "\n" + signedAt,
        ),
      },
    );

    if (!rows.length) fail("El contrato ya fue aceptado");

    await notifyAdmins(
      "Contrato aceptado",
      `${r.business_name} aceptó el contrato. Revisa la solicitud antes de aprobar.`,
    );

    return { ok: true };
  }

  /* Activación: código + correo + contraseña */

  if (action === "biz-activate") {
    const code = text(body.code, 100).toUpperCase();
    const email = text(body.email, 200).toLowerCase();
    const password = String(body.password || "");

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      password.length < 12 ||
      password !== body.repeat
    ) {
      fail("Revisa el correo y las contraseñas");
    }

    const lock = crypto.randomUUID();

    const rows = await db.patch(
      "business_applications",
      "activation_hash=eq." + hash(code) +
      "&status=eq.aprobada" +
      "&activated_user=is.null" +
      "&activation_lock=is.null" +
      "&activation_expires_at=gt." +
      enc(new Date().toISOString()),
      {
        activation_lock: lock,
        activation_locked_at: new Date().toISOString(),
      },
    );

    const r = rows[0];

    if (!r) {
      fail("Código inválido, vencido o ya utilizado");
    }

    let authUser = null;

    try {
      authUser = await db.request("/auth/v1/admin/users", {
        method: "POST",
        body: {
          email,
          password,
          email_confirm: true,
          user_metadata: {
            name: r.business_name,
          },
        },
      });

      await db.rpc("jalo_activate_business", {
        p_application: r.id,
        p_lock: lock,
        p_user: authUser.id,
        p_email: email,
      });

      await notifyAdmins(
        "Cuenta de negocio activada",
        `${r.business_name} activó su acceso.`,
        r.business_id,
      );

      return { ok: true };
    } catch (error) {
      if (!authUser) {
        await db.patch(
          "business_applications",
          "id=eq." + r.id + "&activation_lock=eq." + lock,
          {
            activation_lock: null,
            activation_locked_at: null,
          },
        );
      } else {
        // No borramos una cuenta si hubo incertidumbre
        // después de crearla. El administrador puede
        // terminar la vinculación por UUID.
        await db.insert("audit", {
          action: "activacion_requiere_revision",
          entity_id: r.id,
          details: {
            user: authUser.id,
            business: r.business_id,
            lock,
          },
        }).catch(() => {});
      }

      fail(
        authUser
          ? "La cuenta requiere revisión del administrador antes de entrar."
          : "No se pudo crear la cuenta. Usa un correo que no tenga otra cuenta JALO.",
      );
    }
  }

  /* Panel del administrador */

  if (action === "biz-applications") {
    admin(a);

    const rows = await db.list(
      "business_applications",
      "order=created_at.desc&limit=100",
    );

    return {
      items: rows.map((r) => ({
        id: r.id,
        name: r.business_name,
        phone: r.phone,
        reference: r.reference_address,
        status: r.status,
        signedAt: r.signed_at,
        signatureName: r.signature_name,
        category: r.category,
        business: r.business_id,
      })),
    };
  }

  if (action === "biz-proposal") {
    admin(a);

    const r = await application(body.id);

    if (!["pendiente", "contrato"].includes(r.status)) {
      fail("Esta solicitud ya fue procesada");
    }

    const category = text(body.category, 50);
    const terms = text(body.terms, 15000);
    const services = body.services;

    if (
      !category ||
      terms.length < 100 ||
      !Array.isArray(services) ||
      !services.length
    ) {
      fail("Completa categoría, servicios y texto del contrato");
    }

    // Valida servicios y precios con las reglas existentes.
    const validated = cleanBusiness({
      name: r.business_name,
      cat: category,
      tag: r.business_name.slice(0, 2),
      bg: "#123c2b",
      fg: "#ffffff",
      address: r.reference_address,
      description: r.business_name,
      phone: r.phone,
      staff: ["Profesional"],
      services,
      hours: {
        open: "09:00",
        close: "19:00",
        days: [1, 2, 3, 4, 5, 6],
      },
      reward: "",
      goal: 6,
      vatRate: null,
      gallery: [],
    });

    const plan = businessPlan(category);
    const opening = openingPrice();
    const contractToken = token();

    let expires = new Date(Date.now() + 7 * 86400000);

    if (
      opening === 20930 &&
      expires > new Date("2027-06-01T00:00:00-07:00")
    ) {
      expires = new Date("2027-06-01T00:00:00-07:00");
    }

    const summary = [
      `Negocio: ${r.business_name}`,
      `Apertura: $${(opening / 100).toFixed(2)} MXN.`,
      `Mensualidad: $${(plan.net / 100).toFixed(2)} + IVA 16%.`,
      `Total mensual: $${(plan.total / 100).toFixed(2)} MXN.`,
      "Comisión: 1% por cita agendada, conforme a los acuerdos de JALO.",
      "Publicidad opcional: $93 MXN por cada bloque de 48 horas.",
      "",
      terms,
    ].join("\n");

    await db.patch(
      "business_applications",
      "id=eq." + r.id,
      {
        status: "contrato",
        category,
        services: validated.services,
        contract_text: summary,
        contract_token_hash: hash(contractToken),
        contract_expires_at: expires.toISOString(),
        opening_cents: opening,
        monthly_net_cents: plan.net,
        monthly_total_cents: plan.total,
        signature_name: null,
        signed_at: null,
        signature_digest: null,
      },
    );

    return {
      ok: true,
      url:
        process.env.APP_URL +
        "/#/contrato-negocio/" +
        contractToken,
    };
  }

  if (action === "biz-reject") {
    admin(a);

    const r = await application(body.id);

    if (!["pendiente", "contrato"].includes(r.status)) {
      fail("No se puede rechazar una cuenta ya aprobada");
    }

    await db.patch(
      "business_applications",
      "id=eq." + r.id,
      {
        status: "rechazada",
        contract_token_hash: null,
      },
    );

    return { ok: true };
  }

  if (action === "biz-approve") {
    admin(a);

    const r = await application(body.id);

    if (
      r.status !== "contrato" ||
      !r.signed_at ||
      new Date(r.contract_expires_at) <= new Date()
    ) {
      fail("Se necesita un contrato aceptado y vigente");
    }

    const businessId =
      r.business_id ||
      "negocio-" + r.id;

    const b = cleanBusiness({
      name: r.business_name,
      cat: r.category,
      tag: r.business_name.slice(0, 2),
      bg: "#123c2b",
      fg: "#ffffff",
      address: r.reference_address,
      description: r.business_name,
      phone: r.phone,
      staff: ["Profesional"],
      services: r.services,
      hours: {
        open: "09:00",
        close: "19:00",
        days: [1, 2, 3, 4, 5, 6],
      },
      reward: "",
      goal: 6,
      vatRate: null,
      gallery: [],
    });

    await db.upsert("businesses", {
      id: businessId,
      body: b,
      owner_id: null,
      approved: false,
      opened: dateOnly(),
      monthly_cents: r.monthly_total_cents,
      penalty_cents: 5000,
    });

    const opening = await db.one(
      "business_charges",
      "business_id=eq." + enc(businessId) +
      "&kind=eq.apertura",
    );

    if (!opening) {
      await db.insert("business_charges", {
        business_id: businessId,
        kind: "apertura",
        amount_cents: r.opening_cents,
      });
    }

    const code =
      "JALO-" +
      crypto.randomBytes(16).toString("hex").toUpperCase();

    const approved = await db.patch(
      "business_applications",
      "id=eq." + r.id + "&status=eq.contrato",
      {
        status: "aprobada",
        business_id: businessId,
        activation_hash: hash(code),
        activation_expires_at:
          new Date(Date.now() + 7 * 86400000).toISOString(),
      },
    );

    if (!approved.length) {
      fail("Otro administrador ya procesó la solicitud");
    }

    return { ok: true, code };
  }

  if (action === "biz-new-code") {
    admin(a);

    const r = await application(body.id);

    if (
      r.status !== "aprobada" ||
      r.activated_user ||
      r.activation_lock
    ) {
      fail("La activación necesita revisión o ya se completó");
    }

    const code =
      "JALO-" +
      crypto.randomBytes(16).toString("hex").toUpperCase();

    await db.patch(
      "business_applications",
      "id=eq." + r.id,
      {
        activation_hash: hash(code),
        activation_expires_at:
          new Date(Date.now() + 7 * 86400000).toISOString(),
      },
    );

    return { ok: true, code };
  }

  /* Comentarios públicos para clientes con cuenta */

  if (action === "biz-reviews") {
    user(a);

    const b = await db.one(
      "businesses",
      "id=eq." + enc(body.business),
    );

    if (
      !b ||
      (
        a.role !== "creador" &&
        b.owner_id !== a.id &&
        !(await live(b.id))
      )
    ) {
      fail("Negocio no disponible", 403);
    }

    return {
      items: await db.list(
        "business_reviews",
        "business_id=eq." + enc(b.id) +
        "&deleted=eq.false&order=created_at.desc&limit=100",
      ),
    };
  }

  if (action === "biz-review-save") {
    user(a);

    await db.rpc("jalo_business_review", {
      p_actor: a.id,
      p_appointment: body.appointment,
      p_action: body.action,
      p_text: text(body.text, 1500),
    });

    return { ok: true };
  }

  /* Medición del tiempo dentro del negocio virtual */

  if (action === "biz-visit") {
    user(a);

    if (a.role !== "cliente" || !(await live(body.business))) {
      fail("Visita no disponible");
    }

    if (
      !/^[0-9a-f-]{36}$/i.test(body.session || "")
    ) {
      fail("Sesión inválida");
    }

    const old = await db.one(
      "business_sessions",
      "id=eq." + enc(body.session),
    );

    if (
      old &&
      (
        old.customer_id !== a.id ||
        old.business_id !== body.business
      )
    ) {
      fail("Sesión no autorizada", 403);
    }

    const seconds = Math.min(
      86400,
      Math.max(
        old?.active_seconds || 0,
        Math.round(Number(body.seconds) || 0),
      ),
    );

    await db.upsert("business_sessions", {
      id: body.session,
      business_id: body.business,
      customer_id: a.id,
      active_seconds: seconds,
      updated_at: new Date().toISOString(),
    });

    return { ok: true };
  }

  if (action === "biz-walkin") {
    await access(a, body.business);

    const quantity = Number(body.quantity);
    const day = text(body.date, 10);

    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 100 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      day > dateOnly()
    ) {
      fail("Revisa la cantidad y la fecha");
    }

    await db.insert("business_walkins", {
      business_id: body.business,
      recorded_by: a.id,
      quantity,
      visit_date: day,
    });

    return { ok: true };
  }

  /* Cobros y publicidad */

  if (action === "biz-ad-request") {
    await access(a, body.business);

    const blocks = Number(body.blocks);

    if (
      !Number.isInteger(blocks) ||
      blocks < 1 ||
      blocks > 30
    ) {
      fail("Elige entre 1 y 30 bloques");
    }

    const [charge] = await db.insert("business_charges", {
      business_id: body.business,
      kind: "publicidad",
      amount_cents: blocks * 9300,
    });

    await db.insert("business_promotions", {
      business_id: body.business,
      charge_id: charge.id,
      blocks,
    });

    await notifyAdmins(
      "Publicidad solicitada",
      `${blocks * 2} días de promoción. Total: $${blocks * 93} MXN.`,
      body.business,
    );

    return { ok: true };
  }

  if (action === "biz-charge-report") {
    const charge = await db.one(
      "business_charges",
      "id=eq." + enc(body.id),
    );

    if (!charge) fail("Cargo no encontrado");

    await access(a, charge.business_id);

    if (
      charge.status === "pagado" ||
      !["transferencia", "efectivo"].includes(body.method)
    ) {
      fail("Reporte no válido");
    }

    await db.patch(
      "business_charges",
      "id=eq." + charge.id + "&status=neq.pagado",
      {
        status: "reportado",
        payment_method: body.method,
        payment_reference: text(body.reference, 250),
      },
    );

    await notifyAdmins(
      "Pago por revisar",
      body.method === "efectivo"
        ? "El negocio solicita recogida de efectivo."
        : "El negocio reportó una transferencia.",
      charge.business_id,
    );

    return { ok: true };
  }

  if (action === "biz-charge-paid") {
    admin(a);

    const charge = await db.one(
      "business_charges",
      "id=eq." + enc(body.id),
    );

    if (!charge) fail("Cargo no encontrado");

    const method = text(body.method, 30);

    if (!["transferencia", "efectivo"].includes(method)) {
      fail("Indica el método recibido");
    }

    await db.patch(
      "business_charges",
      "id=eq." + charge.id,
      {
        status: "pagado",
        paid_at: charge.paid_at || new Date().toISOString(),
        payment_method: method,
      },
    );

    // Publicación después de validar apertura.
    if (charge.kind === "apertura") {
      const b = await db.one(
        "businesses",
        "id=eq." + enc(charge.business_id),
      );

      if (b?.owner_id && b.body.services?.length) {
        await db.patch(
          "businesses",
          "id=eq." + enc(b.id),
          { approved: true },
        );
      }
    }

    // Publicidad solamente después de validar pago.
    if (charge.kind === "publicidad") {
      const promo = await db.one(
        "business_promotions",
        "charge_id=eq." + charge.id,
      );

      if (promo && !promo.starts_at) {
        await db.patch(
          "business_promotions",
          "id=eq." + promo.id + "&starts_at=is.null",
          {
            status: "activa",
            starts_at: new Date().toISOString(),
            ends_at:
              new Date(
                Date.now() + promo.blocks * 48 * 3600000,
              ).toISOString(),
          },
        );
      }
    }

    await db.insert("audit", {
      actor_id: a.id,
      action: "cargo_validado",
      entity_id: charge.id,
    });

    return { ok: true };
  }

  if (action === "biz-promotions") {
    const now = enc(new Date().toISOString());

    const rows = await db.list(
      "business_promotions",
      "status=eq.activa&starts_at=lte." + now +
      "&ends_at=gt." + now,
    );

    const visible = [];

    for (const p of rows) {
      const charge = await db.one(
        "business_charges",
        "id=eq." + p.charge_id,
      );

      if (
        charge?.status === "pagado" &&
        await live(p.business_id)
      ) {
        visible.push({
          business: p.business_id,
          endsAt: p.ends_at,
        });
      }
    }

    return { items: visible };
  }

  /* Chat privado negocio ↔ administración */

  if (action === "biz-chat-send") {
    const b = await access(a, body.business);
    const message = text(body.message, 2000);

    if (!message) fail("Escribe un mensaje");

    await db.insert("business_messages", {
      business_id: b.id,
      sender_id: a.id,
      sender_role: a.role,
      message,
    });

    if (a.role === "creador") {
      await notify(
        [b.owner_id],
        b.id,
        "Mensaje de administración",
        message.slice(0, 200),
      );
    } else {
      await notifyAdmins(
        "Mensaje de un negocio",
        message.slice(0, 200),
        b.id,
      );
    }

    return { ok: true };
  }

  if (action === "biz-admin-charges") {
    admin(a);

    return {
      items: await db.list(
        "business_charges",
        "order=created_at.desc&limit=100",
      ),
    };
  }

  if (action === "biz-workspace") {
    const b = await access(a, body.business);

    const [visits, sessions, appointments, walkins, charges, messages] =
      await Promise.all([
        db.list(
          "page_views",
          "business_id=eq." + enc(b.id),
        ),
        db.list(
          "business_sessions",
          "business_id=eq." + enc(b.id),
        ),
        db.list(
          "appointments",
          "business_id=eq." + enc(b.id),
        ),
        db.list(
          "business_walkins",
          "business_id=eq." + enc(b.id),
        ),
        db.list(
          "business_charges",
          "business_id=eq." + enc(b.id) +
          "&order=created_at.desc",
        ),
        db.list(
          "business_messages",
          "business_id=eq." + enc(b.id) +
          "&order=created_at.desc&limit=100",
        ),
      ]);

    const month = /^\d{4}-\d{2}$/.test(body.month || "")
      ? body.month
      : dateOnly().slice(0, 7);

    const monthAppointments = appointments.filter(
      (x) =>
        String(x.body.date || "").startsWith(month),
    );

    const completed = monthAppointments.filter(
      (x) => x.status === "completada",
    ).length;

    const walkinCount = walkins
      .filter((x) => x.visit_date.startsWith(month))
      .reduce((n, x) => n + x.quantity, 0);

    const monthSessions = sessions.filter(
      (x) =>
        dateOnly(new Date(x.created_at)).startsWith(month),
    );

    const totalSeconds = monthSessions.reduce(
      (n, x) => n + x.active_seconds,
      0,
    );

    return {
      plan: businessPlan(b.body.cat),
      stats: {
        profileViews: visits.length,
        uniqueVisitors: new Set(
          visits.map((x) => x.visitor_id),
        ).size,
        monthAppointments: monthAppointments.length,
        completed,
        cancelled: monthAppointments.filter(
          (x) => x.status === "cancelada",
        ).length,
        walkins: walkinCount,
        physicalVisits: completed + walkinCount,
        averageSeconds: monthSessions.length
          ? Math.round(totalSeconds / monthSessions.length)
          : 0,
      },
      charges,
      messages: messages.reverse(),
    };
  }

  fail("Acción de negocio no disponible", 404);
}