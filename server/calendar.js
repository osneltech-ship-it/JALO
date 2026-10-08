import crypto from "node:crypto";
import * as db from "./db.js";
import { sign, constantEqual } from "./core.js";
const redirect = () =>
  process.env.APP_URL + "/api/index?action=google-callback";
const secret = () =>
  crypto.createHash("sha256").update(process.env.COOKIE_SECRET).digest();
function encrypt(obj) {
  const iv = crypto.randomBytes(12),
    c = crypto.createCipheriv("aes-256-gcm", secret(), iv);
  const bytes = Buffer.concat([
    c.update(JSON.stringify(obj), "utf8"),
    c.final(),
  ]);
  return {
    iv: iv.toString("base64"),
    data: bytes.toString("base64"),
    tag: c.getAuthTag().toString("base64"),
  };
}
function decrypt(value) {
  const c = crypto.createDecipheriv(
    "aes-256-gcm",
    secret(),
    Buffer.from(value.iv, "base64"),
  );
  c.setAuthTag(Buffer.from(value.tag, "base64"));
  return JSON.parse(
    Buffer.concat([
      c.update(Buffer.from(value.data, "base64")),
      c.final(),
    ]).toString(),
  );
}
async function token(user) {
  const row = await db.one("calendar_tokens", "user_id=eq." + user);
  if (!row) return null;
  let t = decrypt(row.tokens);
  if (t.expires_at < Date.now() + 60000) {
    if (!t.refresh_token) throw new Error("Vuelve a conectar Google Calendar");
    const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        grant_type: "refresh_token",
        refresh_token: t.refresh_token,
      }),
      signal: AbortSignal.timeout(12000),
    });
    const result = await r.json();
    if (!r.ok) throw new Error("No pudimos renovar Google Calendar");
    t = {
      ...t,
      access_token: result.access_token,
      expires_at: Date.now() + result.expires_in * 1000,
    };
    await db.patch("calendar_tokens", "user_id=eq." + user, {
      tokens: encrypt(t),
    });
  }
  return t.access_token;
}
export async function syncAppointment(row, user, cancel = false) {
  const access = await token(user);
  if (!access) return false;
  const link = await db.one(
    "calendar_links",
    "appointment_id=eq." + row.id + "&user_id=eq." + user,
  );
  if (cancel && !link) return false;
  const path =
    "https://www.googleapis.com/calendar/v3/calendars/primary/events" +
    (link ? "/" + link.event_id : "");
  const r = await fetch(path, {
    method: cancel ? "DELETE" : link ? "PATCH" : "POST",
    headers: {
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    body: cancel
      ? undefined
      : JSON.stringify({
          summary: "JALO · " + row.body.businessName,
          description:
            row.body.service +
            " · " +
            row.body.staff +
            "\nPago en efectivo: $" +
            row.body.price +
            " MXN.",
          start: { dateTime: row.starts_at, timeZone: "America/Hermosillo" },
          end: { dateTime: row.ends_at, timeZone: "America/Hermosillo" },
          reminders: {
            useDefault: false,
            overrides: [4320, 1440, 120].map((minutes) => ({
              method: "popup",
              minutes,
            })),
          },
        }),
    signal: AbortSignal.timeout(12000),
  });
  if (cancel && r.status === 410) return true;
  if (!r.ok) throw new Error("Google Calendar rechazó la actualización");
  if (cancel)
    await db.remove(
      "calendar_links",
      "appointment_id=eq." + row.id + "&user_id=eq." + user,
    );
  else {
    const event = await r.json();
    await db.upsert(
      "calendar_links",
      { appointment_id: row.id, user_id: user, event_id: event.id },
      "appointment_id,user_id",
    );
  }
  return true;
}
export async function syncParticipants(row, cancel = false) {
  const b = await db.one(
    "businesses",
    "id=eq." + encodeURIComponent(row.business_id),
  );
  const users = [...new Set([row.customer_id, b.owner_id].filter(Boolean))];
  for (const u of users) {
    try {
      await syncAppointment(row, u, cancel);
    } catch (e) {
      await db.insert("audit", {
        actor_id: u,
        action: "calendar_sync_failed",
        entity_id: row.id,
        details: { message: String(e.message) },
      });
    }
  }
}
export async function calendarAction(action, req, res, { a, url, body }) {
  const send = (status, value) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(value));
  };
  if (action === "google-callback") {
    const state = url.searchParams.get("state") || "";
    const [value, sig] = state.split(".");
    const cookie = (req.headers.cookie || "")
      .split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith("jalo_google_state="))
      ?.slice(18);
    if (
      !constantEqual(sig, sign(value, process.env.COOKIE_SECRET)) ||
      !constantEqual(state, cookie)
    )
      throw new Error("Estado de Google no válido");
    const p = JSON.parse(Buffer.from(value, "base64url").toString());
    if (p.exp < Date.now()) throw new Error("La autorización expiró");
    const profile = await db.one("profiles", "id=eq." + p.user);
    if (!profile || profile.disabled) throw new Error("Cuenta no disponible");
    const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        code: url.searchParams.get("code") || "",
        grant_type: "authorization_code",
        redirect_uri: redirect(),
      }),
      signal: AbortSignal.timeout(12000),
    });
    const t = await r.json();
    if (!r.ok) throw new Error("Google no autorizó Calendar");
    await db.upsert(
      "calendar_tokens",
      {
        user_id: p.user,
        tokens: encrypt({ ...t, expires_at: Date.now() + t.expires_in * 1000 }),
      },
      "user_id",
    );
    res.setHeader(
      "Set-Cookie",
      "jalo_google_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
    );
    res.writeHead(302, { Location: process.env.APP_URL + "/#/citas" });
    return res.end();
  }
  if (!a) throw new Error("Inicia sesión para conectar tu calendario");
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET)
    throw new Error("Configura Google OAuth en Vercel");
  if (action === "google-start") {
    const value = Buffer.from(
        JSON.stringify({
          user: a.id,
          exp: Date.now() + 600000,
          nonce: crypto.randomBytes(16).toString("hex"),
        }),
      ).toString("base64url"),
      state = value + "." + sign(value, process.env.COOKIE_SECRET);
    res.setHeader(
      "Set-Cookie",
      `jalo_google_state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${process.env.APP_URL.startsWith("https:") ? "; Secure" : ""}`,
    );
    return send(200, {
      url:
        "https://accounts.google.com/o/oauth2/v2/auth?" +
        new URLSearchParams({
          client_id: process.env.GOOGLE_CLIENT_ID,
          redirect_uri: redirect(),
          response_type: "code",
          scope: "https://www.googleapis.com/auth/calendar.events",
          access_type: "offline",
          prompt: "consent",
          state,
        }),
    });
  }
  if (action === "google-disconnect") {
    await db.remove("calendar_tokens", "user_id=eq." + a.id);
    return send(200, { ok: true });
  }
  if (action === "google-sync") {
    const row = await db.one("appointments", "id=eq." + body.id);
    const b =
      row &&
      (await db.one(
        "businesses",
        "id=eq." + encodeURIComponent(row.business_id),
      ));
    if (!row || (row.customer_id !== a.id && b.owner_id !== a.id))
      throw new Error("Cita no autorizada");
    if (!(await syncAppointment(row, a.id, row.status === "cancelada")))
      throw new Error("Conecta primero tu cuenta de Google Calendar");
    return send(200, { ok: true });
  }
  return send(404, { error: "Acción de calendario desconocida" });
}
