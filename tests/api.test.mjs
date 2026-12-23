import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/index.js";
import { Readable } from "node:stream";
function response() {
  return {
    headers: {},
    status: 0,
    body: null,
    setHeader(k, v) {
      this.headers[k] = v;
    },
    writeHead(s, h) {
      this.status = s;
      Object.assign(this.headers, h);
    },
    end(v) {
      this.body = JSON.parse(v);
    },
  };
}
const uid = "11111111-1111-4111-8111-111111111111";
function request(action, body, auth = true) {
  const r = Readable.from(body ? [JSON.stringify(body)] : []);
  r.url = "/api/index?action=" + action;
  r.method = body ? "POST" : "GET";
  r.headers = {
    "content-type": "application/json",
    origin: "http://localhost:5173",
    ...(auth ? { authorization: "Bearer user-token" } : {}),
  };
  return r;
}
function setup() {
  Object.assign(process.env, {
    SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_ANON_KEY: "public-test",
    SUPABASE_SERVICE_ROLE_KEY: "server-test",
    COOKIE_SECRET: "secret".repeat(12),
    APP_URL: "http://localhost:5173",
    ADMIN_EMAILS: "admin@example.com",
  });
  global.fetch = async (url, opts = {}) => {
    if (url.endsWith("/auth/v1/user"))
      return Response.json({
        id: uid,
        email: "client@example.com",
        email_confirmed_at: "2026-10-01",
      });
    if (url.includes("/rest/v1/profiles"))
      return Response.json([{ id: uid, role: "cliente", disabled: false }]);
    if (url.includes("/rest/v1/businesses"))
      return Response.json([
        {
          id: "other",
          owner_id: "22222222-2222-4222-8222-222222222222",
          approved: true,
          body: {},
        },
      ]);
    if (url.includes("/rest/v1/user_preferences"))
      return Response.json([{ user_id: uid, terms_status: "accepted", terms_version: "2026-10-09.1" }]);
    if (url.includes("/rest/v1/rpc/jalo_deposit_expire")) return Response.json(null);
    if (url.includes("/rest/v1/invoices") || url.includes("/rest/v1/appointments")) return Response.json([]);
    throw new Error("Unexpected backend request: " + url);
  };
}
test("el cliente no puede validar pagos, suspender usuarios ni ajustar tarifas", async () => {
  setup();
  for (const action of ["invoice-settle", "user-toggle", "settings"]) {
    const res = response();
    await handler(request(action, { id: "other", monthlyFee: 1 }), res);
    assert.equal(res.status, 403, action);
  }
});
test("un usuario no puede editar un negocio ajeno", async () => {
  setup();
  const res = response();
  await handler(request("business-save", { id: "other" }), res);
  assert.equal(res.status, 403);
});
test("operaciones de escritura no aceptan GET", async () => {
  setup();
  const res = response();
  await handler(request("profile", null), res);
  assert.equal(res.status, 405);
});
test("CSRF: una escritura desde un origen distinto es rechazada", async () => {
  setup();
  const r = request("profile", { name: "Cambio" });
  r.headers.origin = "https://evil.example";
  const res = response();
  await handler(r, res);
  assert.equal(res.status, 403);
});
test("la tarea programada requiere el secreto del servidor", async () => {
  setup();
  process.env.CRON_SECRET = "server-cron-secret";
  const res = response();
  await handler(request("jobs", {}), res);
  assert.equal(res.status, 401);
});
test("configuración pública no expone claves del servidor", async () => {
  setup();
  const res = response();
  await handler(request("config", null, false), res);
  assert.equal(res.status, 200);
  assert.equal(res.body.mode, "connected");
  assert.equal(JSON.stringify(res.body).includes("server-test"), false);
  assert.equal(JSON.stringify(res.body).includes("server-cron-secret"), false);
});
test('invitados consultan horarios; la reserva exige sesión autenticada',async()=>{
 setup();
 const booking=response();await handler(request('book',{business:'other',name:'Guest'},false),booking);assert.equal(booking.status,401);
 const req=request('availability',null,false);req.url+='&business=other&date=2026-12-01';
 const available=response();await handler(req,available);assert.equal(available.status,200);assert.deepEqual(available.body.busy,[]);
});
test('un cliente no puede resolver denuncias',async()=>{
 setup();const res=response();await handler(request('report-status',{id:uid,status:'resuelta'}),res);assert.equal(res.status,403);
});
test('escribir el correo administrador no concede rol creador',async()=>{
 setup();process.env.ADMIN_EMAILS='client@example.com';
 const {actor}=await import('../server/db.js');const a=await actor(request('profile',{}));assert.equal(a.role,'cliente');
});
test('una cuenta cliente autenticada no necesita confirmación de correo',async()=>{
 setup();const previous=global.fetch;
 global.fetch=async(url,opts)=>url.endsWith('/auth/v1/user')?Response.json({id:uid,email:'client@example.com',email_confirmed_at:null}):previous(url,opts);
 const {actor}=await import('../server/db.js');const a=await actor(request('profile',{}));assert.equal(a.id,uid);assert.equal(a.role,'cliente');
});
test("acepta el dominio exacto de Vercel, no un Host falsificado",async()=>{
 setup();const before=process.env.VERCEL_PROJECT_PRODUCTION_URL;process.env.VERCEL_PROJECT_PRODUCTION_URL='jalo-preview.vercel.app';
 try{
  const good=request('profile',{name:'Prueba'});good.headers.origin='https://jalo-preview.vercel.app';const x=response();await handler(good,x);assert.notEqual(x.status,403);
  const bad=request('profile',{name:'Prueba'});bad.headers.origin='https://otro.vercel.app';bad.headers.host='otro.vercel.app';const y=response();await handler(bad,y);assert.equal(y.status,403);
 }finally{if(before===undefined)delete process.env.VERCEL_PROJECT_PRODUCTION_URL;else process.env.VERCEL_PROJECT_PRODUCTION_URL=before;}
});
