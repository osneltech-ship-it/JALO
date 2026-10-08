import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
import crypto from "node:crypto";
test("las tres vistas y la activación conectada renderizan sin reasignar constantes", () => {
  const storage = new Map(),
    elements = new Map();
  function el(s) {
    if (!elements.has(s))
      elements.set(s, {
        innerHTML: "",
        textContent: "",
        value: "",
        checked: false,
        files: [],
        style: {},
        dataset: {},
        classList: { add() {}, remove() {}, toggle() {} },
        querySelector: (t) => el(s + " " + t),
        querySelectorAll: () => [],
        closest: () => ({ remove() {} }),
        insertAdjacentHTML(pos, html) {
          this.innerHTML += html;
        },
        remove() {},
        showModal() {},
        close() {},
        click() {},
        addEventListener() {},
      });
    return elements.get(s);
  }
  const ctx = {
    console,
    Intl,
    Date,
    TextEncoder,
    Blob,
    URL,
    URLSearchParams,
    crypto: crypto.webcrypto,
    localStorage: {
      getItem: (k) => storage.get(k) || null,
      setItem: (k, v) => storage.set(k, v),
      removeItem: (k) => storage.delete(k),
    },
    sessionStorage: { getItem: () => null, setItem() {} },
    document: {
      querySelector: el,
      querySelectorAll: () => [],
      createElement: () => el("new"),
      visibilityState: "visible",
    },
    navigator: {},
    location: { hash: "#/", pathname: "/", origin: "http://localhost:5173" },
    history: { replaceState() {} },
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval: () => 0,
    fetch: async () => ({ ok: true, json: async () => ({ mode: "demo" }) }),
  };
  ctx.window = { addEventListener() {}, scrollTo() {}, open() {} };
  vm.createContext(ctx);
  for (const file of ["app.js", "platform.js", "cloud.js"])
    vm.runInContext(
      fs.readFileSync("public/" + file, "utf8").replace("initCloud();", ""),
      ctx,
      { filename: file },
    );
  vm.runInContext(
    `data.me={id:'u1',guest:false,email:'owner@example.com'};cloudConfig={whatsapp:false,calendar:false};data.currentUser='u1';installCloudOverrides();for(const role of ['cliente','negocio','creador']){data.role=role;data.currentBusiness=data.businesses[0].id;if(role==='creador')for(const tab of ['resumen','cobranza','negocios','usuarios','avisos'])admin(tab);else if(role==='negocio')for(const tab of ['resumen','agenda','imagen','fidelidad','pagos'])businessDashboard(tab);else {home();appointments();loyalty();profile();}};cloudBusinessEditor(data.businesses[0].id);cloudOnboarding();cloudLogin();cloudSignup('cliente');`,
    ctx,
  );
  assert.ok(el("#app").innerHTML.includes("JALO"));
});
