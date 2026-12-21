import * as db from "./db.js";

export const TERMS_VERSION = "2026-10-09.1";

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

export async function experienceBootstrap(actor) {
  const [notificationInbox, preferences] = await Promise.all([
    db.rpc("jalo_notification_inbox", {
      p_user: actor.id,
      p_page: 1,
    }),
    db.one("user_preferences", "user_id=eq." + actor.id),
  ]);

  return {
    notificationInbox,
    preferences: preferences || {
      terms_status: "pending",
      whatsapp_reminders: false,
      marketing: false,
    },
  };
}

export async function experienceAction(action, body, actor) {
  if (![
    "notification-inbox",
    "notification-read",
    "preferences-save",
  ].includes(action)) return null;

  if (!actor) fail("Inicia sesión para continuar", 401);

  if (action === "notification-inbox") {
    const page = Math.max(
      1,
      Math.min(10000, Math.floor(Number(body.page) || 1))
    );

    return db.rpc("jalo_notification_inbox", {
      p_user: actor.id,
      p_page: page,
    });
  }

  if (action === "notification-read") {
    if (
      body.id &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
        .test(body.id)
    ) {
      fail("Notificación inválida");
    }

    const before = body.before
      ? new Date(body.before)
      : new Date();

    if (!Number.isFinite(before.getTime())) {
      fail("Fecha inválida");
    }

    await db.rpc("jalo_notification_read", {
      p_user: actor.id,
      p_id: body.id || null,
      p_before: before.toISOString(),
    });

    return { ok: true };
  }

  const old = await db.one(
    "user_preferences",
    "user_id=eq." + actor.id
  );

  if (
    old?.terms_status !== "test_exempt" &&
    (
      old?.terms_status !== "accepted" ||
      old?.terms_version !== TERMS_VERSION
    ) &&
    body.accept !== true
  ) {
    fail("Acepta los términos y el aviso de privacidad");
  }

  const accepting = body.accept === true;

  await db.upsert("user_preferences", {
    user_id: actor.id,
    terms_status: accepting ? "accepted" : old.terms_status,
    terms_version: accepting ? TERMS_VERSION : old.terms_version,
    accepted_at: accepting
      ? old?.terms_status === "accepted" &&
        old?.terms_version === TERMS_VERSION
        ? old.accepted_at
        : new Date().toISOString()
      : old.accepted_at,
    whatsapp_reminders:
      body.whatsapp === undefined
        ? old?.whatsapp_reminders === true
        : body.whatsapp === true,
    ...(body.whatsapp === undefined ? {} : {wa_explicit_optout: body.whatsapp !== true}),
    marketing: false,
    updated_at: new Date().toISOString(),
  }, "user_id");

  return { ok: true };
}