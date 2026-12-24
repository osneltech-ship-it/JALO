import {normalizeContacts} from "./whatsapp-contacts.js";
import crypto from "node:crypto";
import { normalizeWeeklyHours } from "./week-hours.js";
import { normalizeSocialLinks } from "./social-links.js";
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
  let p = String(v || "").replace(/\D/g, "");
  if (p.length === 10) p = "52" + p;
  if (!/^\d{11,15}$/.test(p))
    throw new Error("Escribe un número telefónico");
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
        "city",
        "state",
        "socialLinks",
        "description",
        "phone",
        "whatsapp2",
        "whatsappLabel",
        "whatsapp2Label",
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
        "vatRate",
      ].map((k) => [k, b[k] ?? null]),
    ),
    id: row.id,
    username: row.username || null,
    ...(row.booking_schedule?.blocks?.length ? {todayBlocks: row.booking_schedule.blocks.filter(x=>x.date===dateOnly())} : {}),
  };
}
export function privateBusiness(row) {
  return {
    ...publicBusiness(row),
    bookingSchedule: row.booking_schedule || {revision:0,blocks:[],staff:[]},
    opened: row.opened,
    monthlyFee: row.monthly_cents / 100,
    annualFee: row.annual_cents == null ? null : row.annual_cents / 100,
    trialStartedAt: row.trial_started_at,
    commissionEnabled: row.commission_enabled !== false,
    penalty: row.penalty_cents / 100,
    manualBlocked: row.manual_blocked,
    approved: row.approved,
    ownerId: row.owner_id,
    setupPending: row.body.setupPending === true,
    whatsappAlerts: row.body.whatsappAlerts || "primary",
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
  startsAt: row.starts_at,
});
export const invoice = (row) => ({
  id: row.id,
  business: row.business_id,
  businessName: row.businessName,
  from: row.period_start,
  cutoff: row.cutoff,
  baseCents: Number(row.base_cents),
  monthlyBaseCents: Number(
  row.monthly_base_cents ?? row.base_cents
  ),
  adsCents: Number(row.ads_cents || 0),
  cutoffInclusive: row.cutoff_inclusive === true,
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
export function cleanBusiness(input, old = {}, { allowEmptyServices = false } = {}) {
  const b = {};
  for (const [key, max] of Object.entries({
    name: 80,
    cat: 50,
    tag: 6,
    address: 180,
    description: 500,
  }))
    b[key] = text(input[key], max);
    b.city = text(input.city ?? old.city ?? "Navojoa", 80).trim();
    b.state = text(input.state ?? old.state ?? "Sonora", 80).trim();

    if (!b.city || !b.state) {
      throw new Error("Ciudad y estado son obligatorios");
    }
    if (!b.name || !b.cat || !b.tag)
    throw new Error("Nombre, categoría e iniciales obligatorios");
  for (const k of ["bg", "fg"]) {
    if (!/^#[0-9a-f]{6}$/i.test(input[k] || ""))
      throw new Error("Color inválido");
    b[k] = input[k];
  }
  Object.assign(b,normalizeContacts(input,input.phone ?? old.phone,old));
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
    const modality=s.modality??"local"; if(!["local","domicilio","ambos"].includes(modality))throw Error("Modalidad de servicio inválida");
    return { modality, name: text(s.name, 100), price: cents(s.price) / 100, duration, ...(s.category ? {category:text(s.category,80)} : {}), ...(s.serviceName ? {serviceName:text(s.serviceName,100)} : {}), ...(s.option ? {option:text(s.option,60)} : {}) };
  });
  if (!b.services.length && !allowEmptyServices) throw new Error("Agrega al menos un servicio");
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
  b.hours = normalizeWeeklyHours(
  input.hours,
  b.hours,
  old.hours
);
  if (!b.hours.days.length) throw new Error("Agrega días de atención");
  b.vatRate = input.vatRate === null || input.vatRate === "" || input.vatRate === undefined ? null : input.vatRate === "exento" ? "exento" : Number(input.vatRate);
  if (b.vatRate !== null && ![0, 16, "exento"].includes(b.vatRate)) throw new Error("IVA inválido");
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
  b.socialLinks = normalizeSocialLinks(
    input.socialLinks ?? old.socialLinks ?? {}
  );
  return b;
}

// Vista exterior: no expone servicios, profesionales, galería ni contacto.
export function businessExterior(row) {
  const b = publicBusiness(row);
  return { city:b.city,state:b.state,id:b.id,name:b.name,cat:b.cat,tag:b.tag,bg:b.bg,fg:b.fg,logo:b.logo,banner:b.banner,
    services:[],staff:[],gallery:[],hours:{open:"00:00",close:"00:00",days:[]},reward:null,goal:6 };
}
export function receiptAmounts(totalCents, rate) {
  const total = Number(totalCents);
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("Importe inválido");
  if (rate === null || rate === undefined) return { totalCents:total,subtotalCents:null,vatCents:null,vatRate:null };
  if (rate === "exento") return {totalCents:total,subtotalCents:total,vatCents:0,vatRate:"exento"};
  if (![0,16].includes(Number(rate))) throw new Error("IVA inválido");
  const subtotal = Math.round(total / (1 + Number(rate)/100));
  return { totalCents:total,subtotalCents:subtotal,vatCents:total-subtotal,vatRate:Number(rate) };
}
