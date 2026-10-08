import test from "node:test";
import assert from "node:assert/strict";
import {
  billingState,
  total,
  cents,
  roundCommission,
  cleanBusiness,
  sign,
  constantEqual,
  guestIdentity,
  publicBusiness,
} from "../server/core.js";
test("corte, gracia, aviso al día 10, suspensión día 12 y liquidación", () => {
  const invoice = {
    cutoff: "2026-10-07",
    status: "pendiente",
    base_cents: 49900,
    commission_cents: 550,
    late_cents: 5000,
  };
  assert.equal(billingState(invoice, "2026-10-16"), "pendiente");
  assert.equal(billingState(invoice, "2026-10-17"), "vencido");
  assert.equal(billingState(invoice, "2026-10-19"), "suspendido");
  invoice.reported = { method: "transferencia" };
  assert.equal(billingState(invoice, "2026-10-19"), "suspendido");
  invoice.status = "pagado";
  assert.equal(billingState(invoice, "2026-10-19"), "pagado");
  assert.equal(total(invoice), 55450);
});
test("dinero en centavos y comisión 1% con redondeo", () => {
  assert.equal(cents(499.5), 49950);
  assert.equal(roundCommission(55000), 550);
  assert.equal(roundCommission(12345), 123);
  assert.throws(() => cents(-1));
  assert.throws(() => cents("invalid"));
});
test("cookie de invitado firmada conserva identidad y rechaza alteraciones", () => {
  process.env.COOKIE_SECRET = "x".repeat(64);
  const headers = {};
  const res = { setHeader: (k, v) => (headers[k] = v) };
  const id = guestIdentity({ headers: {} }, res);
  const cookie = headers["Set-Cookie"].split(";")[0];
  assert.equal(guestIdentity({ headers: { cookie } }, res), id);
  assert.notEqual(
    guestIdentity(
      { headers: { cookie: cookie.replace(id, "a".repeat(36)) } },
      res,
    ),
    id,
  );
  assert.equal(constantEqual(sign("a", "x"), sign("a", "x")), true);
  assert.equal(constantEqual("a", "b"), false);
});
test("negocio público excluye contrato, titular y banderas de administración", () => {
  const row = {
    id: "barber",
    owner_id: "private-user",
    monthly_cents: 49900,
    penalty_cents: 5000,
    body: { name: "Barber", staff: ["A"], services: [], hours: {} },
  };
  const p = publicBusiness(row);
  assert.equal(p.owner_id, undefined);
  assert.equal(p.monthlyFee, undefined);
  assert.equal(p.id, "barber");
});
test("validación rechaza importes, horarios e imágenes externas", () => {
  process.env.SUPABASE_URL = "https://project.supabase.co";
  const b = {
    name: "Barber",
    cat: "Barberías",
    tag: "B",
    bg: "#123c2b",
    fg: "#ffffff",
    staff: ["A"],
    services: [{ name: "Corte", price: 180, duration: 30 }],
    hours: { open: "09:00", close: "19:00", days: [1, 2] },
    goal: 6,
  };
  assert.equal(cleanBusiness(b).services[0].price, 180);
  assert.throws(() =>
    cleanBusiness({ ...b, logo: "https://evil.example/logo.svg" }),
  );
  assert.throws(() =>
    cleanBusiness({
      ...b,
      hours: { open: "19:00", close: "09:00", days: [1] },
    }),
  );
  assert.throws(() =>
    cleanBusiness({
      ...b,
      services: [{ name: "Corte", price: 180, duration: 0 }],
    }),
  );
});
