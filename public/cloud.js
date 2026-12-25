"use strict";
// Modo conectado: nunca confía en el selector, importes o permisos del navegador.
let cloudConfig = null,
  cloudSession = null,
  cloudReady = false,
  cloudPublic = [],
  cloudBusy = [],
  cloudViews = 0,
  cloudSeconds = 0;
try {
  cloudSession = JSON.parse(localStorage.getItem("jalo-auth"));
} catch {}
function requireConnected() {
  if (cloudConfig?.mode !== "connected")
    throw new Error("El servicio aún no está disponible. Intenta de nuevo más tarde.");
}
async function authRequest(path, payload) {
  requireConnected();
  const redirect = payload.email_redirect_to || payload.redirect_to;
  const url =
    cloudConfig.supabaseUrl +
    "/auth/v1/" +
    path +
    (redirect
      ? (path.includes("?") ? "&" : "?") +
        "redirect_to=" +
        encodeURIComponent(redirect)
      : "");
  const r = await fetch(url, {
    method: "POST",
    headers: {
      apikey: cloudConfig.anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const result = await r.json();
  if (!r.ok)
    throw new Error(
      result.msg ||
        result.error_description ||
        result.message ||
        "No se pudo autenticar",
    );
  return result;
}
async function accessToken() {
  if (!cloudSession) return null;
  if (cloudSession.expires_at < Date.now() + 60000) {
    try {
      const r = await authRequest("token?grant_type=refresh_token", {
        refresh_token: cloudSession.refresh_token,
      });
      setCloudSession(r);
    } catch {
      cloudSession = null;
      localStorage.removeItem("jalo-auth");
      throw new Error("Tu sesión expiró. Entra nuevamente.");
    }
  }
  return cloudSession.access_token;
}
function setCloudSession(r) {
  cloudSession = {
    access_token: r.access_token,
    refresh_token: r.refresh_token,
    expires_at: Date.now() + (r.expires_in || 3600) * 1000,
  };
  localStorage.setItem("jalo-auth", JSON.stringify(cloudSession));
}
async function cloudAPI(action, body = null, params = {}) {
  requireConnected();
  const token = await accessToken();
  const r = await fetch(
    "/api/index?" + new URLSearchParams({ action, ...params }),
    {
      method: body ? "POST" : "GET",
      credentials: "same-origin",
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  const result = await r.json();
  if (!r.ok)
    throw new Error(result.error || "No se pudo completar la operación");
  return result;
}
function applyCloudResult(result, chosenBusiness = data.currentBusiness) {
  const me = result.me;
  cloudPublic = result.publicBusinesses;
  browserId = me.guest ? me.id : browserId;
  data = {
    ...result,
    role: me.role,
    currentUser: me.guest ? null : me.id,
    currentBusiness: result.businesses.some((b) => b.id === chosenBusiness)
      ? chosenBusiness
      : result.businesses[0]?.id || null,
    profile: me.guest
      ? readGuestProfile()
      : {
          name: me.name,
          phone: me.phone,
          firstName:me.firstName,lastName:me.lastName,avatar:me.avatar,avatarPath:me.avatarPath,
          gender: me.gender,
          colony: me.colony,
          invites: me.invites,
        },
    collectionLog: [],
    stamps: {},
    onboarded: true,
  };
  // La ficha pública está validada por su propia consulta y no depende de aparecer
  // en el catálogo (el negocio puede tener visibilidad desactivada).
  const direct=window.JALO_ENTRY_BUSINESS;
  if(me.role==="cliente" && direct && window.jaloHasDirectEntry?.()){
    const i=data.businesses.findIndex(b=>b.id===direct.id);
    if(i<0)data.businesses.push(direct);
    else if(me.guest)data.businesses[i]=direct;
  }
}
async function refreshCloud(render = true) {
  const chosenBusiness=data.currentBusiness;
  const directVisit=window.jaloHasDirectEntry?.();
  const result=await cloudAPI("bootstrap",null,directVisit?{direct:"1"}:{});
  applyCloudResult(result,chosenBusiness);
  if(render)route();
}
function directGuestResult(visitor,business) {
  return {me:{id:visitor,role:"cliente",guest:true},businesses:[business],publicBusinesses:[],
    businessPopularity:[],businessRatings:[],bookings:[],invoices:[],users:[],favorites:[],
    offers:[],receipts:[],reports:[],notices:[],reminders:[],loyaltyBalances:{},
    analytics:{sessions:[],views:[]},settings:{commission:1}};
}
function readGuestProfile() {
  try {
    return (
      JSON.parse(localStorage.getItem("jalo-guest-profile")) || {
        name: "",
        phone: "",
        gender: "Sin especificar",
        colony: "Sin especificar",
        invites: false,
      }
    );
  } catch {
    return {
      name: "",
      phone: "",
      gender: "Sin especificar",
      colony: "Sin especificar",
      invites: false,
    };
  }
}
async function cloudMutation(action, body, next) {
  try {
    await cloudAPI(action, body);
    closeModal();
    await refreshCloud(false);
    next ? next() : route();
    toast("Cambios guardados");
  } catch (e) {
    toast(e.message);
  }
}
function cloudError(e) {
  toast(e.message || "No pudimos completar la operación");
}
async function initCloud() {
  data.me = { id: browserId, guest: true, role: "cliente" };
  data.role = "cliente";
  data.currentUser = null;
  data.onboarded = true;
  cloudConfig = { mode: "setup", whatsapp: false, calendar: false };
  window.JALO_STARTING=true;
  // Las extensiones posteriores deben capturar las rutas ya protegidas.
  installCloudOverrides();
  const direct=!!window.jaloHasDirectEntry?.();
  const scriptsReady=document.readyState==="loading"
    ? new Promise(resolve=>document.addEventListener("DOMContentLoaded",resolve,{once:true}))
    : Promise.resolve();
  function failure(message){
    $("#app").innerHTML='<main class="jalo-entry-error"><img src="/logo-jalo.png" alt="JALO"><h1>'+
      (direct?'No pudimos abrir este negocio':'No se pudo conectar con JALO')+'</h1><p>'+esc(message)+
      '</p><button class="primary" onclick="location.reload()">Reintentar</button></main>';
  }
  try {
    const r = await fetch("/api/index?action=config", { cache: "no-store" });
    if (!r.ok) throw new Error("Servicio no disponible");
    cloudConfig = await r.json();
    if (cloudConfig.mode !== "connected") {
      await scriptsReady;window.JALO_STARTING=false;
      if(direct)failure("El servicio todavía no está disponible.");else route();
      return;
    }
    const hash = new URLSearchParams(location.hash.slice(1));
    const recovery = hash.get("type") === "recovery";
    if (hash.get("access_token")) {
      setCloudSession({ access_token: hash.get("access_token"),
        refresh_token: hash.get("refresh_token"), expires_in: Number(hash.get("expires_in")) });
      history.replaceState(null, "", location.pathname + "#/");
    }
    if(direct){
      // short-entry.js ya inició la petición pública al analizar el head.
      // La cuenta real se verifica antes de mostrar controles privados.
      if(cloudSession){
        const [business]=await Promise.all([window.jaloResolveEntry(),refreshCloud(false).catch(error=>{
          // Si accessToken detectó una sesión expirada, conserva el enlace público.
          if(cloudSession)throw error;
        })]);
        if(!cloudSession&&window.JALO_ENTRY_VISITOR)applyCloudResult(directGuestResult(window.JALO_ENTRY_VISITOR,business));
        if(data.role==="cliente"&&!data.businesses.some(b=>b.id===business.id))data.businesses.push(business);
      }else{
        const business=await window.jaloResolveEntry();
        if(window.JALO_ENTRY_VISITOR)applyCloudResult(directGuestResult(window.JALO_ENTRY_VISITOR,business));
        else await refreshCloud(false); // compatibilidad durante el despliegue
      }
    } else await refreshCloud(false);
    // No renderizar hasta que estén instaladas todas las extensiones de navegación.
    await scriptsReady;
    cloudReady = true;window.JALO_STARTING=false;
    route();
    if (recovery) changePassword();
    else if (!cloudSession && !direct && !sessionStorage.getItem("jalo-welcome")) {
      sessionStorage.setItem("jalo-welcome", "1");
      onboarding();
    }
    startCloudHeartbeat();
  } catch (e) {
    await scriptsReady;window.JALO_STARTING=false;
    cloudReady = false;
    cloudConfig = { mode: "setup", whatsapp: false, calendar: false };
    failure(e.message||"Revisa tu conexión e inténtalo nuevamente.");
  }
}
function installCloudOverrides() {
  reminderSummary = function (id) {
    const jobs = data.reminders.filter(
      (r) => r.booking === id && r.channel === "whatsapp",
    );
    return jobs.length
      ? jobs
          .map(
            (r) =>
              `<span class="reminder-pill">${esc(r.kind)} · ${esc(r.status)}</span>`,
          )
          .join("")
      : '<span class="reminder-pill">WhatsApp no activado para esta cita</span>';
  };

  save = () => true;
  runBilling = () => {};
  queueReminders = () => {};
  ensureSession = () => {};
  trackBusinessView = (b) => {
    if (data.role === "cliente")
      cloudAPI("track", {
        session: localSession.id,
        activeSeconds: cloudSeconds,
        business: b.id,
      }).catch(() => {});
  };
  isBlocked = (b) =>
    !b ||
    b.approved === false ||
    b.manualBlocked ||
    data.invoices.some(
      (i) => i.business === b.id && billingState(i) === "suspendido",
    );
  clientOwns = () => true;
  currentCustomer = () => data.currentUser || data.me.id;
  switchRole = () => toast("Tu vista depende de los permisos de tu cuenta.");
  const localShell = shell;
  shell = function (body, active = "") {
    localShell(body, active);
    $(".role-switch")?.remove();
    $(".demo-pill").textContent = "JALO";
    $(".sidebar-foot").innerHTML =
      `<span class="demo-pill">JALO · ${esc(data.role.toUpperCase())}</span><p>${esc(data.me.guest ? "Explorando como invitado" : data.me.email || data.profile.name)}</p><button class="text-link" onclick="${data.me.guest ? "onboarding()" : "logoutCloud()"}">${data.me.guest ? "Crear cuenta / entrar" : "Cerrar sesión"}</button>`;
    $(".prototype-strip").innerHTML =
      '<span>Hecho para Navojoa · JALO</span>';
    if (data.role === "negocio" && !data.businesses.length)
      $(".content").insertAdjacentHTML(
        "afterbegin",
        '<div class="box"><h2>Aún no tienes un negocio</h2><button class="primary" onclick="cloudBusinessEditor()">Registrar mi negocio</button></div>',
      );
  };
  const localResults = results;
  results = function () {
    localResults();
    if (!data.businesses.length && !onlyFav) {
      $("#results").innerHTML = `<div class="launch-empty"><div class="launch-icon">${icon("bag")}</div><span class="eyebrow">TU CIUDAD, EN UN SOLO LUGAR</span><h2>El próximo lugar empieza aquí.</h2><p>Los negocios publicados aparecerán en este espacio. Descubre sus servicios, elige tu horario y paga al llegar.</p><div class="launch-actions">
      <button class="secondary" onclick="cloudSignup('cliente')">Crear mi cuenta</button></div>${cloudConfig?.mode !== "connected" ? '<p class="service-note">Estamos preparando el servicio. Las cuentas y reservas estarán disponibles al completar la conexión.</p>' : ''}</div>`;
    }
  };
  const localAdmin = admin;
  admin = function (tab = "resumen") {
    localAdmin(tab);
    document.querySelectorAll(".notice,.mini-note").forEach((el) => {
      el.textContent = el.textContent
        .replace(
          "registros reales del prototipo en este navegador; no representan visitantes de toda la ciudad. El conteo de personas reales requiere analítica compartida y una definición de visitantes únicos.",
          "métricas agregadas de sesiones compartidas. Visitantes únicos significa navegadores con identificador propio, no personas identificadas.",
        )
        .replace("en este dispositivo", "en la plataforma")
        .replace("perfiles de prueba", "cuentas registradas")
        .replace("Perfiles de prueba", "Cuentas registradas");
    });
    const clock = $("#billingdate");
    if (clock) clock.closest(".box").remove();
    document
      .querySelectorAll(".metric-card p")
      .forEach(
        (el) =>
          (el.textContent = el.textContent
            .replace("en este dispositivo", "en la plataforma")
            .replace("Perfiles de prueba", "Cuentas registradas")
            .replace("Registros voluntarios de prueba", "Cuentas voluntarias")
            .replace("local de demostración", "de usuarios")
            .replace(
              "Vinculados a un negocio de ejemplo",
              "Cuentas vinculadas a negocios",
            )),
      );
  };
  const localBiz = businessDashboard;
  businessDashboard = function (tab = "resumen") {
    if (!data.businesses.length)
      return shell(
        '<div class="box"><h1>Registra tu negocio</h1><button class="primary" onclick="cloudBusinessEditor()">Crear mi espacio</button></div>',
      );
    localBiz(tab);
    document.querySelector(".business-selector>span").textContent =
      "Mi negocio";
    $(".content").insertAdjacentHTML(
      "afterbegin",
      find(data.currentBusiness)?.approved === false
        ? '<p class="notice">Tu negocio espera aprobación de JALO. Puedes personalizarlo; se publicará cuando la administración lo apruebe.</p>'
        : "",
    );
    document
      .querySelectorAll(".mini-note,.metric-card p")
      .forEach(
        (el) =>
          (el.textContent = el.textContent
            .replace("en este dispositivo", "en la plataforma")
            .replace("de prueba", "registrado")),
      );
  };
  const localBusiness = business;
  business = function (id) {
    const available = cloudPublic.find((b) => b.id === id) || (window.jaloScopedBusiness?.()===id ? find(id) : null);
    if (data.role === "cliente" && !available)
      return blockedBusiness({ name: "Este negocio" });
    localBusiness(id);
    document
      .querySelectorAll(".eyebrow")
      .forEach(
        (el) =>
          (el.textContent = el.textContent.replace(
            " · NEGOCIO DE EJEMPLO",
            "",
          )),
      );
    document.querySelectorAll(".notice").forEach((el) => {
      if (el.textContent.includes("ficticios"))
        el.textContent =
          "Confirma la dirección y los datos del negocio antes de tu visita.";
    });
  };
  const localBook = book;
  book = async function (id, i) {
    localBook(id, i);
    if (!$("#bookform")) return;
    $("#clientphone").placeholder = "52 + 10 dígitos";
    $("#bookform").querySelector(".notice").textContent =
      "La cita se confirma al reservar. Pagarás en efectivo al llegar al local.";
    let revision=0;
    const refresh = async () => {
      const seq=++revision,date=$("#date").value,staff=$("#staff").value;
      selectedTime = "";
      $("#slots").innerHTML = '<p class="muted">Consultando horarios…</p>';
      try {
        const result = await cloudAPI("availability", null, {business:id,date});
        if(seq!==revision||!$("#bookform"))return;
        cloudBusy = result.busy;
        const times=window.jaloAvailableTimes(result,staff,date,Number(find(id).services[Number(i)].duration));
        $("#slots").innerHTML=times.map(t=>`<button type="button" class="slot" data-time="${t}">${t}</button>`).join("")||'<p class="muted">Sin horarios disponibles</p>';
        document.querySelectorAll("[data-time]").forEach(
          (btn) =>
            (btn.onclick = () => {
              selectedTime = btn.dataset.time;
              document
                .querySelectorAll("[data-time]")
                .forEach((x) => x.classList.toggle("selected", x === btn));
            }),
        );
      } catch (e) {
        if(seq!==revision||!$("#bookform"))return;
        $("#slots").innerHTML = '<p class="muted">' + esc(e.message) + "</p>";
      }
    };
    $("#staff").onchange = refresh;
    $("#date").onchange = refresh;
    await refresh();
    $("#bookform").onsubmit = async (e) => {
      e.preventDefault();
      if (!selectedTime) return toast("Selecciona un horario");
      const button = e.submitter;
      button.disabled = true;
      try {
        const result = await cloudAPI("book", {
          business: id,
          serviceIndex: Number(i),
          staff: $("#staff").value,
          date: $("#date").value,
          time: selectedTime,
          name: $("#client").value,
          phone: $("#clientphone").value,
          notes: $("#notes").value,
          whatsappConsent: true,
        });
        if(result.status==='anticipo'){jaloDepositPayment(result);return;}
        await refreshCloud(false);
        location.hash = "/confirmacion/" + result.id;
        route();
      } catch (e) {
        cloudError(e);
        button.disabled = false;
        await refresh();
      }
    };
  };
  const localAvailable = timeAvailable;
  timeAvailable = (b, staff, date, time, duration) =>
    localAvailable(b, staff, date, time, duration) &&
    !cloudBusy.some(
      (a) =>
        a.business === b.id &&
        a.staff === staff &&
        a.date === date &&
        minutes(time) < minutes(a.time) + a.duration &&
        minutes(time) + duration > minutes(a.time),
    );
  whatsapp = function (id) {
    const a = data.bookings.find((x) => x.id === id),
      b = find(a?.business);
    if (!a || !b) return;
    openWhatsApp(
      b.phone,
      `Hola, soy ${a.name}. Comparto mi cita en ${b.name}: ${a.service}, ${prettyDate(a.date)} a las ${a.time}, con ${a.staff}. Pago en efectivo: ${money(a.price)}.${a.notes ? " Solicitud: " + a.notes : ""}`,
    );
  };
  contactClient = function (id) {
    const a = data.bookings.find((x) => x.id === id);
    if (a)
      openWhatsApp(
        a.phone,
        `Hola ${a.name}, te contactamos de ${a.businessName} por tu cita del ${a.date} a las ${a.time}.`,
      );
  };
  debtMessage = function (id) {
    const i = data.invoices.find((x) => x.id === id),
      b = find(i?.business);
    if (i && b)
      openWhatsApp(
        b.phone,
        `Hola ${b.name}, tu estado de cuenta JALO con corte ${i.cutoff} tiene un saldo pendiente de ${money(invoiceTotal(i) / 100)}. Revisa Mis pagos para reportar tu transferencia o solicitar recogida de efectivo.`,
      );
  };
  const localConfirm = confirm;
  confirm = function (id) {
    localConfirm(id);
    document.querySelectorAll(".notice").forEach((el) => {
      if (el.textContent.includes("demostración"))
        el.textContent =
          "Tu reserva se guardó en JALO. WhatsApp se enviará cuando exista consentimiento y el servicio esté configurado.";
    });
    document.querySelectorAll(".mini-note").forEach((el) => {
      if (el.textContent.includes("WhatsApp automático"))
        el.textContent =
          "Los avisos se procesan mediante el programador del servidor. Añade el evento a tu calendario o conecta tu cuenta Google.";
    });
    $(".content .box")?.insertAdjacentHTML(
      "beforeend",
      '<button class="text-link" onclick="connectGoogle()">Vincular mi Google Calendar</button>',
    );
  };
  const localAppointments = appointments;
  appointments = function () {
    localAppointments();
    const note = $(".content .notice");
    if (note)
      note.textContent =
        "Los recordatorios se procesan en el servidor. El archivo .ics propone alertas de 3 días, 1 día y 2 horas; revisa que tu calendario las conserve.";
    $(".content .box").insertAdjacentHTML(
      "afterbegin",
      '<div class="actions-inline"><button class="secondary" onclick="connectGoogle()">Conectar Google Calendar</button><button class="text-link" onclick="disconnectGoogle()">Desconectar</button></div>',
    );
  };
  const localProfile = profile;
  profile = function () {
    localProfile();
    const form = $("#profileform");
    form.onsubmit = (e) => {
      e.preventDefault();
      const p = {
        name: $("#pname").value,
        phone: $("#pphone").value,
        gender: $("#pgender").value,
        colony: $("#pcolony").value || "Sin especificar",
        invites: $("#invites").checked,
      };
      if (data.me.guest) {
        localStorage.setItem("jalo-guest-profile", JSON.stringify(p));
        data.profile = p;
        toast("Preferencias guardadas en este dispositivo");
      } else cloudMutation("profile", p, profile);
    };
    $(".content .notice").textContent = data.me.guest
      ? "Exploras como invitado. Crea una cuenta para conservar tu perfil entre dispositivos."
      : "Tu perfil se guarda en tu cuenta JALO.";
    if (data.me.guest)
      form.insertAdjacentHTML(
        "afterbegin",
        '<button class="secondary" type="button" onclick="onboarding()">Crear cuenta / entrar</button>',
      );
  };
  doCancel = (id) =>
    cloudMutation("appointment-action", { id, action: "cancelar" }, () =>
      data.role === "negocio" ? businessDashboard("agenda") : appointments(),
    );
  doComplete = (id) =>
    cloudMutation("appointment-action", { id, action: "completar" }, () =>
      data.role === "negocio" ? businessDashboard("agenda") : admin(),
    );
  complete = (id) =>
    modal(
      `<h2>Completar visita</h2><p class="subtitle">Confirma que se realizó el servicio y se recibió el pago en efectivo. Se añadirá un sello si el negocio tiene fidelidad.</p><button class="primary full" onclick="doComplete('${id}')">Confirmar visita y pago</button>`,
    );
  doRedeemCustomer = (id, key) =>
    cloudMutation("redeem", { business: id, customer: key }, () =>
      businessDashboard("fidelidad"),
    );
  favorite = (id) =>
    cloudMutation("favorite", { id, saved: !data.favorites.includes(id) }, () =>
      home(onlyFav),
    );
  toggleUser = (id) =>
    cloudMutation("user-toggle", { id }, () => admin("usuarios"));
  editBusiness = (id) => cloudBusinessEditor(id);
  reportPayment = (id) => cloudPaymentReport(id);
  validatePayment = (id) => cloudValidatePayment(id);
  billingConfig = cloudBillingConfig;
  onboarding = cloudOnboarding;
  registerProfile = (type) => cloudSignup(type);
  continueGuest = () => {
    closeModal();
    location.hash = "/";
    route();
  };
  useProfile = () => onboarding();
  requestNotifications = cloudPush;
  simulateInvite = () =>
    toast(
      "Activa invitaciones en tu perfil y usa Cerca de mí después de una visita. Solo funciona con la app visible.",
    );
  const nearbyBefore = enableNearby;
  enableNearby = function () {
    nearbyBefore();
    if (data.currentUser && data.profile.invites && navigator.geolocation)
      navigator.geolocation.getCurrentPosition(
        (p) => {
          for (const b of cloudPublic) {
            if (
              b.lat != null &&
              b.lng != null &&
              kmBetween(
                { lat: p.coords.latitude, lng: p.coords.longitude },
                b,
              ) < 0.3
            )
              cloudAPI("nearby-invite", {
                business: b.id,
                lat: p.coords.latitude,
                lng: p.coords.longitude,
              }).catch(() => {});
          }
        },
        () => {},
        { timeout: 12000 },
      );
  };
  const localICS = downloadCalendar;
  downloadCalendar = function (id) {
    const a = data.bookings.find((x) => x.id === id);
    if (!a) return;
    const dates = calendarDates(a),
      clean = (v) =>
        String(v)
          .replace(/\\/g, "\\\\")
          .replace(/\n/g, "\\n")
          .replace(/,/g, "\\,")
          .replace(/;/g, "\\;");
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//JALO//Navojoa//ES",
      "BEGIN:VEVENT",
      "UID:" + a.id + "@jalo",
      "DTSTAMP:" +
        new Date()
          .toISOString()
          .replace(/[-:]/g, "")
          .replace(/\.\d{3}/, ""),
      "DTSTART:" + dates[0],
      "DTEND:" + dates[1],
      "SUMMARY:" + clean("JALO · " + a.businessName),
      "DESCRIPTION:" +
        clean(
          a.service + " · " + a.staff + " · Pago en efectivo " + money(a.price),
        ),
      ...[4320, 1440, 120].flatMap((m) => [
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        "DESCRIPTION:Recordatorio de cita",
        "TRIGGER:-PT" + m + "M",
        "END:VALARM",
      ]),
      "END:VEVENT",
      "END:VCALENDAR",
    ];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([lines.join("\r\n") + "\r\n"], {
        type: "text/calendar;charset=utf-8",
      }),
    );
    link.download = "cita-jalo-" + a.date + ".ics";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  const localGoogle = googleCalendar;
  googleCalendar = async (id) => {
    if (!data.currentUser) return localGoogle(id);
    try {
      await cloudAPI("google-sync", { id });
      toast("Evento sincronizado con Google Calendar");
    } catch {
      modal(
        `<h2>Conecta tu calendario</h2><p class="subtitle">Vincula Google para sincronizar eventos o añade esta cita manualmente.</p><button class="primary full" onclick="connectGoogle()">Vincular Google Calendar</button><button class="secondary full" style="margin-top:12px" onclick="addGoogleManually('${id}')">Añadir sin vincular cuenta</button>`,
      );
      window.addGoogleManually = localGoogle;
    }
  };
  integrationStatus = () =>
    modal(
      `<h2 style="margin-top:20px">Conexiones de JALO</h2><div class="invoice-row"><span>Base de datos y autenticación</span><strong>${cloudConfig.mode === "connected" ? "Conectadas" : "Pendientes"}</strong></div><div class="invoice-row"><span>WhatsApp Business</span><strong>${cloudConfig.whatsapp ? "Configurado" : "Pendiente"}</strong></div><div class="invoice-row"><span>Notificaciones push</span><strong>${cloudConfig.pushKey ? "Configuradas" : "Pendientes"}</strong></div><div class="invoice-row"><span>Google OAuth</span><strong>${cloudConfig.calendar ? "Configurado" : "Pendiente"}</strong></div><p class="notice">Configurar las claves no verifica permisos o plantillas de proveedores. Revisa los resultados de envíos en Creador → Avisos y la tarea programada en Supabase.</p>`,
    );
  const oldLoyalty = loyalty;
  loyalty = function () {
    oldLoyalty();
    $(".content .notice").textContent =
      "Cada tarjeta pertenece a tu cuenta o sesión de invitado. El negocio valida las visitas y canjes.";
  };
  // Nunca ofrece elevar privilegios mediante una URL de administración.
  route = function () {
    closeModal();
    const [r, id, i] = location.hash.replace(/^#\/?/, "").split("/");
    if (r === "admin") {
      if (data.role !== "creador")
        return shell(
          '<div class="box"><h1>No tienes acceso a administración</h1><a class="primary" href="#/">Volver</a></div>',
        );
      admin(id || "resumen");
    } else if (r === "negocio-panel") {
      if (data.role === "cliente") {
        return shell(
          '<div class="box"><h1>Registra tu negocio en JALO</h1><button class="primary" onclick="cloudBusinessEditor()">Crear negocio</button></div>',
        );
      }
      businessDashboard(id || "resumen");
    } else if (r === "negocio") business(id);
    else if (r === "reservar") book(id, i);
    else if (r === "confirmacion") confirm(id);
    else if (r === "citas") appointments();
    else if (r === "fidelidad") loyalty();
    else if (r === "favoritos") home(true);
    else if (r === "perfil") profile();
    else home();
    window.scrollTo(0, 0);
  };
}
function cloudOnboarding() {
  modal(
    `<h2 style="margin-top:18px">Bienvenido a JALO</h2><p class="subtitle">Tu ciudad. Tus negocios. Tu próximo lugar.</p><div class="registration-choice"><button class="choice-button" onclick="cloudSignup('cliente')">${icon("user")}<strong>Soy cliente</strong><span>Crear mi cuenta.</span></button><button class="choice-button" onclick="cloudSignup('negocio')">${icon("bag")}<strong>Soy negocio</strong><span>Registrar mi cuenta y negocio.</span></button></div><button class="primary full" onclick="cloudLogin()">Ya tengo cuenta</button><button class="secondary full" style="margin-top:10px" onclick="continueGuest()">Continuar como invitado</button>`,
  );
}

function cloudLogin() {
  modal(`
    <div class="jalo-login-heading"><img src="./logo-jalo.png" alt="JALO"><h2>Bienvenido a JALO</h2><p>Inicia sesión para continuar.</p></div>

    <form id="cloudlogin">
      <div id="jalo-login-error" role="alert" tabindex="-1" hidden></div>
      <label for="email">Correo o teléfono del negocio</label>
      <input
        id="email"
        type="text"
        required
        autocomplete="username"
        placeholder="Correo o teléfono (10 dígitos)"
      >

      ${wfPasswordField(
        "password",
        "Contraseña",
        "current-password"
      )}

      <button
        class="primary full"
        type="submit"
        style="margin-top:22px"
      >
        Iniciar sesión
      </button>

      <button
        class="text-link"
        type="button"
        onclick="cloudSignup('cliente')"
      >
        Crear cuenta de cliente
      </button>

      <button
        class="text-link"
        type="button"
        onclick="requestBusinessAccount()"
      >
        Solicitar cuenta de negocio
      </button>

      <button
        class="text-link"
        type="button"
        onclick="resetPassword()"
      >
        Recuperar contraseña de cuenta con correo
      </button>

      <p class="small">
        Si tu cuenta de negocio usa teléfono y olvidaste la contraseña,
        contacta a soporte.
      </p>
    </form>
  `);

  const form = document.getElementById("cloudlogin");
  const errorBox = form.querySelector("#jalo-login-error");
  form.querySelector("#password").removeAttribute?.("minlength");
  form.addEventListener("input", () => { errorBox.hidden = true; });

  form.onsubmit = async (event) => {
    event.preventDefault();

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    errorBox.hidden = true;

    try {
      const username = document.getElementById("email").value.trim();
      const digits = username.replace(/\D/g, "");
      let email;

      if (username.includes("@")) {
        email = username.toLowerCase();
      } else {
        if (!/^\d{10}$/.test(digits)) {
          throw new Error("Escribe tu correo o teléfono de 10 dígitos");
        }

        email = `negocio.${digits}@business.jalo.invalid`;
      }

      setCloudSession(
        await authRequest("token?grant_type=password", {
          email,
          password: document.getElementById("password").value,
        })
      );

      await refreshCloud(false);
      closeModal();

      const agendaLink = /^#\/negocio-panel\/agenda\?cita=[0-9a-f-]{36}$/i.test(location.hash) ? location.hash : null;
      location.hash =
        data.role === "negocio" && agendaLink ? agendaLink :
        data.role === "creador"
          ? "/admin"
          : data.role === "negocio"
            ? "/negocio-panel"
            : "/";

      route();
    } catch (error) {
      const message = error.message || "No pudimos iniciar sesión. Intenta nuevamente.";
      errorBox.textContent = /invalid login credentials|invalid_grant/i.test(message) ? "Correo, teléfono o contraseña incorrectos. Revisa tus datos." : message;
      errorBox.hidden = false;
      errorBox.focus();
      button.disabled = false;
    }
  };
}

function cloudSignup(type) {
  modal(
    `<h2 style="margin-top:18px">Crear cuenta ${type === "negocio" ? "de negocio" : ""}</h2><form id="cloudsignup"><label for="signupname">Nombre</label><input id="signupname" required maxlength="80" autocomplete="name"><label for="signupemail">Correo</label><input id="signupemail" type="email" required autocomplete="email"><label for="signuppass">Contraseña</label><input id="signuppass" type="password" required minlength="12" autocomplete="new-password"><p class="mini-note">Mínimo 12 caracteres. Debes confirmar el correo antes de entrar.</p><button class="primary full">Crear cuenta</button></form>`,
  );
  $("#cloudsignup").onsubmit = async (e) => {
    e.preventDefault();
    e.submitter.disabled = true;
    try {
      await authRequest("signup", {
        email: $("#signupemail").value,
        password: $("#signuppass").value,
        data: { name: $("#signupname").value },
        email_redirect_to: window.JALO_ENTRY_USERNAME ? location.origin+location.pathname : location.origin,
      });
      if (type === "negocio") localStorage.setItem("jalo-business-intent", "1");
      modal(
        '<h2>Revisa tu correo</h2><p class="subtitle">Confirma tu cuenta y luego entra a JALO. Si no recibes el mensaje, revisa spam y la configuración de correo del proyecto Supabase.</p><button class="primary full" onclick="cloudLogin()">Entrar</button>',
      );
    } catch (error) {
      cloudError(error);
      e.submitter.disabled = false;
    }
  };
}
async function logoutCloud() {
  await window.jaloDetachPush?.();
  try {
    const token = await accessToken();
    await fetch(cloudConfig.supabaseUrl + "/auth/v1/logout", {
      method: "POST",
      headers: {
        apikey: cloudConfig.anonKey,
        Authorization: "Bearer " + token,
      },
    });
  } catch {}
  cloudSession = null;
  localStorage.removeItem("jalo-auth");
  location.hash = "/";
  await refreshCloud();
}
function resetPassword() {
  modal(
    '<h2>Recuperar contraseña</h2><form id="recoverform"><label for="recoveremail">Correo</label><input id="recoveremail" required type="email"><button class="primary full" style="margin-top:20px">Enviar enlace</button></form>',
  );
  $("#recoverform").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await authRequest("recover", {
        email: $("#recoveremail").value,
        redirect_to: location.origin,
      });
      closeModal();
      toast("Si existe la cuenta, recibirás un enlace de recuperación");
    } catch (e) {
      cloudError(e);
    }
  };
}
function changePassword() {
  modal(
    '<h2>Nueva contraseña</h2><form id="newpassform"><label for="newpass">Contraseña</label><input id="newpass" type="password" required minlength="12"><button class="primary full" style="margin-top:20px">Guardar contraseña</button></form>',
  );
  $("#newpassform").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const token = await accessToken(),
        r = await fetch(cloudConfig.supabaseUrl + "/auth/v1/user", {
          method: "PUT",
          headers: {
            apikey: cloudConfig.anonKey,
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ password: $("#newpass").value }),
        });
      if (!r.ok) throw new Error("No se pudo actualizar la contraseña");
      closeModal();
      toast("Contraseña actualizada");
    } catch (e) {
      cloudError(e);
    }
  };
}
function startCloudHeartbeat() {
  setInterval(() => {
    if (
      data.role !== "cliente" ||
      document.visibilityState !== "visible" ||
      Date.now() - lastActivity > 60000
    )
      return;
    cloudSeconds += 15;
    cloudAPI("track", {
      session: localSession.id,
      activeSeconds: cloudSeconds,
    }).catch(() => {});
  }, 15000);
}
async function cloudPush() {
  try {
    if (!cloudConfig.pushKey) throw new Error("Configura VAPID en Vercel");
    if (!("Notification" in window) || !("serviceWorker" in navigator))
      throw new Error(
        "Instala la PWA para activar notificaciones en este dispositivo",
      );
    const permission = await Notification.requestPermission();
    if (permission !== "granted")
      return toast("Puedes activar el permiso más adelante");
    const registration = await navigator.serviceWorker.ready;
    const raw = cloudConfig.pushKey.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(
      atob(raw.padEnd(Math.ceil(raw.length / 4) * 4, "=")),
      (c) => c.charCodeAt(0),
    );
    const subscription =
      (await registration.pushManager.getSubscription()) ||
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: bytes,
      }));
    await cloudAPI("subscribe", { subscription: subscription.toJSON() });
    toast("Notificaciones activadas");
  } catch (e) {
    cloudError(e);
  }
}
async function connectGoogle() {
  try {
    const r = await cloudAPI("google-start");
    location.href = r.url;
  } catch (e) {
    cloudError(e);
  }
}
async function disconnectGoogle() {
  await cloudMutation("google-disconnect", {}, () =>
    toast("Google Calendar desconectado"),
  );
}
initCloud();
async function uploadCloud(file, invoiceId = null) {
  if (!file) return null;
  const dataURL = await readImage(file);
  const r = await cloudAPI("upload", {
    base64: dataURL.split(",")[1],
    invoice: invoiceId,
  });
  return invoiceId ? r.path : r.url;
}
function cloudBusinessEditor(id) {
  if (data.me.guest) return onboarding();
  const b = find(id) || {
    name: "",
    cat: "Barberías",
    tag: "",
    bg: "#123c2b",
    fg: "#ffffff",
    address: "",
    description: "",
    staff: [data.profile.name || "Profesional"],
    services: [{ name: "", price: 0, duration: 30 }],
    hours: { open: "09:00", close: "19:00", days: [1, 2, 3, 4, 5, 6] },
    reward: null,
    goal: 6,
    phone: data.profile.phone || "",
    gallery: [],
    opened: today(),
    monthlyFee: data.settings.monthlyFee,
    penalty: data.settings.penalty,
    approved: data.role === "creador",
  };
  modal(
    `<h2 style="margin-top:20px">${id ? "Editar negocio" : "Registrar negocio"}</h2><form id="cloudbusiness"><label for="cname">Nombre</label><input id="cname" maxlength="80" required value="${esc(b.name)}"><div class="row"><div><label for="ccat">Categoría</label><input id="ccat" required value="${esc(b.cat)}"></div><div><label for="ctag">Iniciales</label><input id="ctag" required maxlength="6" value="${esc(b.tag)}"></div></div><div class="row"><div><label for="cbg">Color de fondo</label><input id="cbg" type="color" value="${esc(b.bg)}" style="height:45px"></div><div><label for="cfg">Color de texto</label><input id="cfg" type="color" value="${esc(b.fg)}" style="height:45px"></div></div><label for="clogo">Logo</label><input id="clogo" type="file" accept="image/png,image/jpeg,image/webp"><label for="cbanner">Banner</label><input id="cbanner" type="file" accept="image/png,image/jpeg,image/webp"><label for="cgallery">Fotos de referencia · máximo 6</label><input id="cgallery" type="file" multiple accept="image/png,image/jpeg,image/webp"><p class="mini-note">Cada archivo: PNG, JPG o WebP, máximo 1 MB. Si no subes archivo, se conserva el actual.</p>${data.role === "creador" ? `<div class="row"><label>Ciudad<input id="jalo-admin-city" required maxlength="80" value="${esc(b.city || "Navojoa")}"></label><label>Estado<input id="jalo-admin-state" required maxlength="80" value="${esc(b.state || "Sonora")}"></label></div>` : ""}<label for="caddress">Dirección y colonia</label><input id="caddress" required maxlength="180" value="${esc(b.address)}"><div class="row"><div><label for="clat">Latitud</label><input id="clat" type="number" step="any" min="-90" max="90" value="${b.lat ?? ""}"></div><div><label for="clng">Longitud</label><input id="clng" type="number" step="any" min="-180" max="180" value="${b.lng ?? ""}"></div></div><button class="text-link" type="button" onclick="captureCloudLocation()">Usar mi ubicación actual</button><label for="cdescription">Descripción</label><textarea id="cdescription" maxlength="500" required>${esc(b.description)}</textarea><label for="cphone">WhatsApp con código de país</label><input id="cphone" type="tel" value="${esc(b.phone)}"><label class="profile-check"><input id="cwhatsapp" type="checkbox" ${b.whatsappConsent ? "checked" : ""}>Acepto recibir confirmaciones y avisos de cobranza por WhatsApp.</label><label for="cstaff">Profesionales · uno por línea</label><textarea id="cstaff" required>${esc(b.staff.join("\n"))}</textarea><label for="cservices">Servicios · nombre | precio MXN | minutos</label><textarea id="cservices" required>${esc(b.services.map((s) => `${s.name} | ${s.price} | ${s.duration}`).join("\n"))}</textarea><div class="row"><div><label for="copen">Apertura</label><input id="copen" type="time" required value="${b.hours.open}"></div><div><label for="cclose">Cierre</label><input id="cclose" type="time" required value="${b.hours.close}"></div></div><label>Días de atención</label><div class="pill-list">${["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"].map((t, n) => `<label class="badge" style="margin:0"><input type="checkbox" name="cday" value="${n}" ${b.hours.days.includes(n) ? "checked" : ""}>${t}</label>`).join("")}</div><label for="creward">Recompensa · opcional</label><input id="creward" maxlength="150" value="${esc(b.reward || "")}"><label for="cgoal">Visitas para obtenerla</label><input id="cgoal" type="number" min="2" max="12" value="${b.goal}">${
      data.role === "creador"
        ? `<h3>Gestión de JALO</h3><label for="cowner">Titular del negocio</label><select id="cowner"><option value="">Administradora actual</option>${data.users
            .filter((u) => !u.disabled)
            .map(
              (u) =>
                `<option value="${u.id}" ${u.id === b.ownerId ? "selected" : ""}>${esc(u.name || u.id)} · ${esc(u.type)}</option>`,
            )
            .join(
              "",
            )}</select><label for="copened">Fecha de apertura / día de corte</label><input id="copened" type="date" required max="${today()}" value="${b.opened}"><div class="row"><div><label for="cfee">Mensualidad MXN</label><input id="cfee" type="number" min="0" step="0.01" required value="${b.monthlyFee}"></div><div><label for="cpenalty">Penalización MXN</label><input id="cpenalty" type="number" min="0" step="0.01" required value="${b.penalty}"></div></div><label class="profile-check"><input id="capproved" type="checkbox" ${b.approved || b.setupPending ? "checked" : ""}>Aprobado y publicable</label><label class="profile-check"><input id="cblocked" type="checkbox" ${b.manualBlocked ? "checked" : ""}>Suspensión manual</label>`
        : '<p class="notice">Tu negocio requerirá aprobación del administrador antes de aparecer en el catálogo.</p>'
    }<button class="primary full" style="margin-top:22px">Guardar negocio</button></form>`,
  );
  $("#cloudbusiness").onsubmit = async (e) => {
    e.preventDefault();
    e.submitter.disabled = true;
    try {
      const services = document.querySelector("#ja5-services") ? jaloReadCatalog(document.querySelector("#ja5-services")) : $("#cservices")
        .value.trim()
        .split("\n")
        .map((line) => {
          const f = line.split("|").map((s) => s.trim());
          if (f.length !== 3 || !f[0] || f[1] === "" || f[2] === "")
            throw new Error("Formato de servicio: nombre | precio | minutos");
          return { name: f[0], price: Number(f[1]), duration: Number(f[2]) };
        });
      const files = [...$("#cgallery").files];
      if (files.length > 6) throw new Error("Máximo 6 fotos");
      const logo = (await uploadCloud($("#clogo").files[0])) || b.logo || null,
        banner =
          (await uploadCloud($("#cbanner").files[0])) || b.banner || null,
        gallery = [];
      if (files.length)
        for (const file of files) gallery.push(await uploadCloud(file));
      else gallery.push(...b.gallery);
      const payload = {
        id: id || null,
        name: $("#cname").value,
        vatRate: $("#cvat")?.value === "" ? null : $("#cvat")?.value === "exento" ? "exento" : Number($("#cvat")?.value ?? b.vatRate ?? 16),
        cat: $("#ccat").value,
        tag: $("#ctag").value,
        bg: $("#cbg").value,
        fg: $("#cfg").value,
        address: $("#caddress").value,
        city: $("#jalo-admin-city")?.value || b.city,
        state: $("#jalo-admin-state")?.value || b.state,
        description: $("#cdescription").value,
        phone: $("#cphone").value,
        whatsappConsent: $("#cwhatsapp").checked,
        staff: $("#cstaff").value.split("\n"),
        services,
        hours: {
          open: $("#copen").value,
          close: $("#cclose").value,
          days: [...document.querySelectorAll("[name=cday]:checked")].map((x) =>
            Number(x.value),
          ),
        },
        lat: $("#clat").value === "" ? null : Number($("#clat").value),
        lng: $("#clng").value === "" ? null : Number($("#clng").value),
        reward: $("#creward").value,
        goal: Number($("#cgoal").value),
        logo,
        banner,
        gallery,
      };
      if (data.role === "creador")
        Object.assign(payload, {
          opened: $("#copened").value,
          monthlyFee: Number($("#cfee").value),
          penalty: Number($("#cpenalty").value),
          ownerId: $("#cowner").value || null,
          approved: $("#capproved").checked,
          manualBlocked: $("#cblocked").checked,
        });
      const result = await cloudAPI("business-save", payload);
      closeModal();
      await refreshCloud(false);
      data.currentBusiness = result.id;
      location.hash =
        data.role === "creador" ? "/admin/negocios" : "/negocio-panel/imagen";
      route();
      toast(
        result.approved
          ? "Negocio guardado"
          : "Negocio enviado para aprobación",
      );
    } catch (error) {
      cloudError(error);
      e.submitter.disabled = false;
    }
  };
}
function captureCloudLocation() {
  navigator.geolocation?.getCurrentPosition(
    (p) => {
      $("#clat").value = p.coords.latitude.toFixed(6);
      $("#clng").value = p.coords.longitude.toFixed(6);
      toast("Confirma que estás dentro del local");
    },
    () => toast("No se pudo obtener la ubicación"),
    { timeout: 12000, enableHighAccuracy: true },
  );
}
function cloudPaymentReport(id) {
  modal(
    `<h2 style="margin-top:20px">Reportar pago</h2><form id="cloudpayment"><label for="cmethod">Método</label><select id="cmethod"><option value="transferencia">Transferencia realizada</option><option value="efectivo">Solicitar recogida de efectivo</option></select><label for="creference">Referencia</label><input id="creference" maxlength="150"><label for="creceipt">Comprobante · opcional</label><input id="creceipt" type="file" accept="image/png,image/jpeg,image/webp"><label for="cpaynotes">Notas / dirección y horario de recogida</label><textarea id="cpaynotes" maxlength="500"></textarea><p class="notice">El negocio sigue pendiente hasta que JALO valide el cobro.</p><button class="primary full">Reportar pago</button></form>`,
  );
  $("#cloudpayment").onsubmit = async (e) => {
    e.preventDefault();
    e.submitter.disabled = true;
    try {
      const receiptPath = await uploadCloud($("#creceipt").files[0], id);
      await cloudAPI("invoice-report", {
        id,
        method: $("#cmethod").value,
        reference: $("#creference").value,
        notes: $("#cpaynotes").value,
        receiptPath,
      });
      closeModal();
      await refreshCloud(false);
      businessDashboard("pagos");
      toast("Reporte recibido; pendiente de validación");
    } catch (error) {
      cloudError(error);
      e.submitter.disabled = false;
    }
  };
}
function cloudValidatePayment(id) {
  const i = data.invoices.find((x) => x.id === id);
  modal(
    `<h2 style="margin-top:20px">Validar cobro</h2><p class="subtitle">${esc(i.businessName)} · ${money(invoiceTotal(i) / 100)}</p>${i.reported ? `<p class="notice">${esc(i.reported.method)} · ${esc(i.reported.reference)}<br>${esc(i.reported.notes)}</p>${i.reported.image ? `<img src="${esc(i.reported.image)}" style="width:100%;max-height:250px;object-fit:contain" alt="Comprobante de pago">` : ""}` : ""}<form id="cloudvalidate"><label for="cpaidmethod">Método confirmado</label><select id="cpaidmethod"><option value="transferencia">Transferencia verificada</option><option value="efectivo">Efectivo recogido</option></select><label for="cpaidreference">Referencia / nota de cobro completo</label><input id="cpaidreference" required maxlength="150"><p class="notice">Esta acción marca el estado de cuenta como pagado y conserva el registro de validación. Confirma únicamente después de recibir el dinero.</p><button class="primary full">Confirmar cobro completo</button></form>`,
  );
  $("#cloudvalidate").onsubmit = (e) => {
    e.preventDefault();
    cloudMutation(
      "invoice-settle",
      {
        id,
        method: $("#cpaidmethod").value,
        reference: $("#cpaidreference").value,
      },
      () => admin("cobranza"),
    );
  };
}
function cloudBillingConfig() {
  modal(
    `<h2 style="margin-top:20px">Valores para nuevos negocios</h2><form id="cloudfees"><label for="cloudfee">Membresía anual MXN (nuevos negocios)</label><input id="cloudfee" type="number" min="0" step="0.01" required value="${data.settings.annualFee ?? 199}"><label for="cloudpenalty">Penalización MXN</label><input id="cloudpenalty" type="number" min="0" step="0.01" required value="${data.settings.penalty}"><p class="notice">Tres meses sin comisión; después, 1% opcional. Los contratos anteriores conservan su tarifa.</p><button class="primary full">Guardar</button></form>`,
  );
  $("#cloudfees").onsubmit = (e) => {
    e.preventDefault();
    cloudMutation(
      "settings",
      {
        annualFee: Number($("#cloudfee").value),
        penalty: Number($("#cloudpenalty").value),
      },
      () => admin("cobranza"),
    );
  };
}

function jaloEditAppointment(id) {
  const a=data.bookings.find(x=>x.id===id), b=a&&find(a.business);
  if(!a||!b||a.status!=="confirmada") return toast("Cita no disponible");
  modal(`<form id="jalo-edit-appointment"><h2>Editar cita</h2><p>${esc(a.service)} · ${Number(a.duration)} min. Se conserva el servicio y el precio.</p><label>Profesional<select name="staff">${[...new Set([a.staff,...(b.staff||[])])].map(s=>`<option ${s===a.staff?'selected':''}>${esc(s)}</option>`).join('')}</select></label><label>Fecha<input type="date" name="date" min="${today()}" value="${esc(a.date)}" required></label><label>Hora<select name="time" required><option value="">Consultando…</option></select></label><label>Indicaciones<textarea name="notes" maxlength="500">${esc(a.notes||'')}</textarea></label><p>El servidor comprobará la disponibilidad antes de guardar.</p><button class="primary full" type="submit">Guardar cambios</button></form>`);
  const f=document.getElementById('jalo-edit-appointment');
  let seq=0;
  const load=async(refresh=false)=>{
    const turn=++seq,{date,staff,time}=f.elements;
    const params={business:a.business,date:date.value,exclude:id};
    const previous=staff.value===a.staff&&date.value===a.date?String(a.time).slice(0,5):'';
    if(!refresh)time.innerHTML='<option value="">Consultando…</option>';
    if(!params.date)return;
    try{
      const r=await cloudAPI('availability',null,params);
      if(turn!==seq||!f.isConnected)return;
      window.jaloWatchSlots?.(r,time,()=>load(true));
      const times=window.jaloAvailableTimes(r,staff.value,params.date,Number(a.duration),previous);
      const chosen=refresh?time.value:previous;
      if(!window.jaloUpdateOptions(time,times,chosen)&&chosen&&refresh)toast('La hora seleccionada ya no está disponible.');
    }catch(e){if(!refresh&&turn===seq&&f.isConnected){time.innerHTML='<option value="">No se pudieron consultar horarios</option>';cloudError(e);}}
  };
  f.elements.date.onchange=f.elements.staff.onchange=()=>load();
  load();
  f.onsubmit=async e=>{e.preventDefault();const button=f.querySelector('button');button.disabled=true;try{const result=await cloudAPI('appointment-edit',{id,date:f.elements.date.value,time:f.elements.time.value,staff:f.elements.staff.value,notes:f.elements.notes.value});closeModal();await refreshCloud(false);if(data.role==='negocio')await window.jaloRefreshBusinessVisible?.();else route();toast(result?.tradeleReview?'Cita actualizada en JALO. Revisa el Excel.':'Cita actualizada');}catch(err){cloudError(err);}finally{button.disabled=false;}};
}
