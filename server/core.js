import crypto from "node:crypto";
export const zone = "America/Hermosillo";
export const dateOnly = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
export const cents = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 10000000)
    throw new Error("Importe inválido");
  return Math.round(n * 100);
};
export const roundCommission = (amount) => Math.round(amount / 100);
export function billingState(i, date = dateOnly()) {
  if (i.status === "pagado") return "pagado";
  const n = Math.floor(
    (Date.parse(date + "T12:00:00Z") - Date.parse(i.cutoff + "T12:00:00Z")) /
      86400000,
  );
  return n >= 12
    ? "suspendido"
    : n >= 10
      ? "vencido"
      : n > 0
        ? "pendiente"
        : "por pagar";
}
export const total = (i) =>
  Number(i.base_cents) + Number(i.commission_cents) + Number(i.late_cents || 0);
export const text = (v, max = 500) =>
  String(v ?? "")
    .trim()
    .slice(0, max);
export function phone(v) {
  const p = String(v || "").replace(/\D/g, "");
  if (!/^\d{11,15}$/.test(p))
    throw new Error("Teléfono: agrega código de país y número");
  return p;
}
export function publicBusiness(row) {
  const b = row.body;
  return {
    ...Object.fromEntries(
      [
        "name",
        "cat",
        "tag",
        "bg",
        "fg",
        "address",
        "description",
        "phone",
        "staff",
        "services",
        "reward",
        "goal",
        "hours",
        "lat",
        "lng",
        "logo",
        "banner",
        "gallery",
      ].map((k) => [k, b[k] ?? null]),
    ),
    id: row.id,
  };
}
export function privateBusiness(row) {
  return {
    ...publicBusiness(row),
    opened: row.opened,
    monthlyFee: row.monthly_cents / 100,
    penalty: row.penalty_cents / 100,
    manualBlocked: row.manual_blocked,
    approved: row.approved,
    ownerId: row.owner_id,
    whatsappConsent: row.body.whatsappConsent || false,
  };
}
export const appointment = (row) => ({
  ...row.body,
  id: row.id,
  status: row.status,
  userId: row.customer_id,
  customerKey: row.customer_id || row.visitor_id,
  createdAt: row.created_at,
});
export const invoice = (row) => ({
  id: row.id,
  business: row.business_id,
  businessName: row.businessName,
  from: row.period_start,
  cutoff: row.cutoff,
  baseCents: Number(row.base_cents),
  commissionCents: Number(row.commission_cents),
  bookedCents: Number(row.booked_cents),
  count: row.count,
  bookingIds: row.booking_ids,
  penaltyCents: Number(row.penalty_cents),
  lateCents: Number(row.late_cents),
  status: row.status,
  reported: row.reported,
  paidAt: row.paid_at,
  paymentMethod: row.payment_method,
  paymentReference: row.payment_reference,
});
export function sign(value, secret) {
  return crypto.createHmac("sha256", secret).update(value).digest("base64url");
}
export function constantEqual(a, b) {
  const x = Buffer.from(a || ""),
    y = Buffer.from(b || "");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
export function guestIdentity(req, res) {
  const secret = process.env.COOKIE_SECRET;
  if (!secret || secret.length < 32 || secret.startsWith("REEMPLAZAR"))
    throw new Error("Configura COOKIE_SECRET con al menos 32 caracteres");
  const cookie = (req.headers.cookie || "")
    .split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith("jalo_visitor="))
    ?.slice(13);
  const [value, sig] = String(cookie || "").split(".");
  const valid =
    /^[0-9a-f-]{36}$/.test(value || "") &&
    constantEqual(sig, sign(value, secret));
  const id = valid ? value : crypto.randomUUID();
  if (!valid)
    res.setHeader(
      "Set-Cookie",
      `jalo_visitor=${id}.${sign(id, secret)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${process.env.APP_URL?.startsWith("https:") ? "; Secure" : ""}`,
    );
  return id;
}
export function cleanBusiness(input, old = {}) {
  const b = {};
  for (const [key, max] of Object.entries({
    name: 80,
    cat: 50,
    tag: 6,
    address: 180,
    description: 500,
  }))
    b[key] = text(input[key], max);
  if (!b.name || !b.cat || !b.tag)
    throw new Error("Nombre, categoría e iniciales obligatorios");
  for (const k of ["bg", "fg"]) {
    if (!/^#[0-9a-f]{6}$/i.test(input[k] || ""))
      throw new Error("Color inválido");
    b[k] = input[k];
  }
  b.phone = input.phone ? phone(input.phone) : "";
  b.whatsappConsent = input.whatsappConsent === true;
  b.staff = [
    ...new Set((input.staff || []).map((s) => text(s, 80)).filter(Boolean)),
  ].slice(0, 30);
  if (!b.staff.length) throw new Error("Agrega al menos un profesional");
  b.services = (input.services || []).slice(0, 100).map((s) => {
    const duration = Number(s.duration);
    if (
      !Number.isInteger(duration) ||
      duration < 15 ||
      duration > 600 ||
      !text(s.name, 100)
    )
      throw new Error("Servicio inválido");
    return { name: text(s.name, 100), price: cents(s.price) / 100, duration };
  });
  if (!b.services.length) throw new Error("Agrega al menos un servicio");
  const h = input.hours;
  if (
    !h ||
    !/^\d{2}:\d{2}$/.test(h.open) ||
    !/^\d{2}:\d{2}$/.test(h.close) ||
    h.open >= h.close ||
    h.close > "23:59" ||
    h.open > "23:59"
  )
    throw new Error("Horario inválido");
  b.hours = {
    open: h.open,
    close: h.close,
    days: [...new Set(h.days)].filter(
      (d) => Number.isInteger(d) && d >= 0 && d <= 6,
    ),
  };
  if (!b.hours.days.length) throw new Error("Agrega días de atención");
  b.reward = text(input.reward, 150) || null;
  b.goal = Number(input.goal || 6);
  if (!Number.isInteger(b.goal) || b.goal < 2 || b.goal > 12)
    throw new Error("Meta inválida");
  for (const k of ["lat", "lng"]) {
    b[k] =
      input[k] === null || input[k] === undefined || input[k] === ""
        ? null
        : Number(input[k]);
    if (
      b[k] !== null &&
      (!Number.isFinite(b[k]) || Math.abs(b[k]) > (k === "lat" ? 90 : 180))
    )
      throw new Error("Coordenadas inválidas");
  }
  if ((b.lat === null) !== (b.lng === null))
    throw new Error("Ingresa ambas coordenadas");
  const prefix =
    process.env.SUPABASE_URL + "/storage/v1/object/public/jalo-assets/";
  const validURL = (v) =>
    !v
      ? null
      : typeof v === "string" && v.startsWith(prefix) && !v.includes("..")
        ? v
        : (() => {
            throw new Error("Imagen no válida: usa Subir imagen");
          })();
  b.logo = validURL(input.logo);
  b.banner = validURL(input.banner);
  b.gallery = (input.gallery || []).slice(0, 6).map(validURL).filter(Boolean);
  return b;
}
