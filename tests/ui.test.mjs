import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
import crypto from "node:crypto";
test("las cuentas reales renderizan y no existe un modo provisional", async () => {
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
        prepend() {},
        append() {},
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
      getElementById: id => el("#" + id),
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
    fetch: async () => ({ ok: true, json: async () => ({ mode: "setup" }) }),
  };
  ctx.window = { addEventListener() {}, scrollTo() {}, open() {} };
  vm.createContext(ctx);
  for (const file of ["app.js", "platform.js", "cloud.js"])
    vm.runInContext(
      fs.readFileSync("public/" + file, "utf8").replace("initCloud();", ""),
      ctx,
      { filename: file },
    );
  // El acceso usa el campo con ojo del módulo de negocios.
  const workflowSource = fs.readFileSync("public/business-workflow.js", "utf8");
  vm.runInContext(workflowSource.slice(workflowSource.indexOf("function wfPasswordField("), workflowSource.indexOf("function wfTogglePassword(")), ctx);
  // Los registros ficticios de una versión anterior nunca entran en esta versión.
  assert.equal(vm.runInContext("data.businesses.length", ctx), 0);
  await vm.runInContext("initCloud()", ctx);
  assert.match(el("#results").innerHTML, /El próximo lugar empieza aquí/);
  assert.doesNotMatch(el("#app").innerHTML, /role-switch|PROTOTIPO/);
  await assert.rejects(vm.runInContext("authRequest('signup', {email:'test@example.com'})", ctx), /servicio/);
  await assert.rejects(vm.runInContext("cloudAPI('book', {})", ctx), /servicio/);
  vm.runInContext(`data.businesses=[{id:'fixture-only',name:'Negocio de prueba técnica',cat:'Barberías',tag:'T',bg:'#123',fg:'#fff',address:'Centro',description:'Servicio',staff:['Profesional'],services:[{name:'Corte',price:180,duration:30}],goal:6,reward:'Recompensa',phone:'',opened:today(),monthlyFee:499,penalty:50,hours:{open:'09:00',close:'19:00',days:[1,2,3,4,5,6]},gallery:[],approved:true}];`,ctx);
  vm.runInContext(
    `data.me={id:'u1',guest:false,email:'owner@example.com'};cloudConfig={mode:'connected',whatsapp:false,calendar:false};data.currentUser='u1';for(const role of ['cliente','negocio','creador']){data.role=role;data.currentBusiness=data.businesses[0].id;if(role==='creador')for(const tab of ['resumen','cobranza','negocios','usuarios','avisos'])admin(tab);else if(role==='negocio')for(const tab of ['resumen','agenda','imagen','fidelidad','pagos'])businessDashboard(tab);else {home();appointments();loyalty();profile();}};cloudBusinessEditor(data.businesses[0].id);cloudOnboarding();cloudLogin();cloudSignup('cliente');`,
    ctx,
  );
  assert.ok(el("#app").innerHTML.includes("JALO"));
  // Carga el recorrido nuevo y comprueba que las rutas privadas de invitado se bloquean.
  vm.runInContext(fs.readFileSync("public/client.js","utf8"),ctx,{filename:"client.js"});
  vm.runInContext("data.role='cliente';data.me={id:'guest',guest:true};location.hash='#/negocio/fixture-only';route();",ctx);
  assert.match(el("#modal").innerHTML,/Inicia sesión/);
  vm.runInContext("data.me={id:'u1',guest:false,email:'client@example.com'};data.receipts=[];data.offers=[];data.reports=[];for(const hash of ['/ofertas','/comprobantes','/denuncias','/perfil','/fidelidad','/soporte']){location.hash='#'+hash;route();};",ctx);
  assert.match(el("#app").innerHTML,/wa\.me\/526421507130/);
  assert.doesNotMatch(el("#app").innerHTML,/mailto:osneltech@gmail.com/);
  assert.equal(vm.runInContext("typeof previewRole",ctx),"undefined");
  assert.doesNotMatch(el("#app").innerHTML,/Revisar las tres vistas|preview-toolbar|preview-link/);
  vm.runInContext("switchRole('creador')",ctx);
  assert.equal(vm.runInContext("data.role",ctx),"cliente");
  assert.match(fs.readFileSync("public/preview.html","utf8"),/location.replace\('\/'\)/);

});
