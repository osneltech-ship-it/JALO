"use strict";
// Interactive prototype. All records remain on this device; role switching is for demonstration.
const oldBusiness = business,
  oldConfirm = confirm,
  oldProfile = profile,
  oldEditBusiness = editBusiness,
  oldBook = book,
  oldRoute = route;
const dateOnly = (d) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Hermosillo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
const shiftDate = (d, n) => {
  const x = new Date(d + "T12:00:00Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const monthDate = (d, n) => {
  const [y, m, day] = d.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return target.toISOString().slice(0, 10);
};
const diffDays = (a, b) =>
  Math.floor(
    (Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 86400000,
  );
const colonies = [
  "Centro",
  "Reforma",
  "Juárez",
  "Rosales",
  "Deportiva",
  "Tierra Blanca",
  "Sonora",
  "Otra colonia",
  "Sin especificar",
];
const billingToday = () => data.billingClock || today();
Object.assign(data, {
  users: data.users || [],
  invoices: data.invoices || [],
  reminders: data.reminders || [],
  analytics: data.analytics || { sessions: [], views: [] },
  role: data.role || "cliente",
  currentBusiness: data.currentBusiness || data.businesses[0].id,
  collectionLog: data.collectionLog || [],
});
data.settings = data.settings || {
  monthlyFee: 499,
  penalty: 50,
  commission: 1,
};
data.profile.gender = data.profile.gender || "Sin especificar";
data.profile.colony = data.profile.colony || "Sin especificar";
for (const b of data.businesses) {
  b.opened = b.opened || monthDate(today(), -1);
  b.monthlyFee = b.monthlyFee ?? data.settings.monthlyFee;
  b.penalty = b.penalty ?? data.settings.penalty;
  b.hours = b.hours || {
    open: "09:00",
    close: "19:00",
    days: [1, 2, 3, 4, 5, 6],
  };
  b.gallery = b.gallery || [];
  b.phone = b.phone || "";
  b.manualBlocked = b.manualBlocked || false;
}
for (const a of data.bookings) {
  a.createdAt = a.createdAt || null;
  a.customerKey =
    a.customerKey ||
    a.userId ||
    localStorage.getItem("jalo-browser-id") ||
    "legacy";
}
let selectedBusinessDate = today(),
  nearbyMode = false,
  nearbyPosition = null,
  radiusKm = 5,
  openOnly = false,
  filterBusiness = "all";
let browserId = localStorage.getItem("jalo-browser-id");
if (!browserId) {
  browserId = crypto.randomUUID();
  localStorage.setItem("jalo-browser-id", browserId);
}
const localSession = {
  id: crypto.randomUUID(),
  browserId,
  startedAt: new Date().toISOString(),
  activeSeconds: 0,
  colony: data.profile.colony,
  gender: data.profile.gender,
};
let sessionRegistered = false,
  lastActivity = Date.now(),
  lastTick = Date.now();
function ensureSession() {
  localSession.userId = data.currentUser || null;
  if (data.role !== "cliente") return;
  if (!sessionRegistered) {
    data.analytics.sessions.push(localSession);
    sessionRegistered = true;
    save();
  }
}
function trackBusinessView(b) {
  if (data.role !== "cliente") return;
  ensureSession();
  data.analytics.views.push({
    business: b.id,
    session: localSession.id,
    browserId,
    createdAt: new Date().toISOString(),
    gender: data.profile.gender,
    colony: data.profile.colony,
  });
  save();
}
for (const event of ["pointerdown", "keydown", "scroll"])
  window.addEventListener(event, () => (lastActivity = Date.now()), {
    passive: true,
  });
setInterval(() => {
  const now = Date.now();
  if (
    sessionRegistered &&
    data.role === "cliente" &&
    document.visibilityState === "visible" &&
    now - lastActivity < 60000
  ) {
    const session = data.analytics.sessions.find(
      (x) => x.id === localSession.id,
    );
    if (session) {
      session.activeSeconds += Math.min((now - lastTick) / 1000, 15);
      save();
    }
  }
  lastTick = now;
}, 10000);
function billingState(invoice, date = billingToday()) {
  if (invoice.status === "pagado") return "pagado";
  const days = diffDays(date, invoice.cutoff);
  return days >= 12
    ? "suspendido"
    : days >= 10
      ? "vencido"
      : days > 0
        ? "pendiente"
        : "por pagar";
}
function invoiceTotal(i) {
  return i.baseCents + i.commissionCents + (i.lateCents || 0);
}
function runBilling() {
  let changed = false;
  const now = billingToday();
  for (const b of data.businesses) {
    if (!b.opened) continue;
    for (let n = 1; n <= 120; n++) {
      const cutoff = monthDate(b.opened, n);
      if (cutoff > now) break;
      const id = b.id + "-" + cutoff;
      if (data.invoices.some((i) => i.id === id)) continue;
      const from = monthDate(b.opened, n - 1);
      const bookings = data.bookings.filter(
        (a) =>
          a.business === b.id &&
          a.createdAt &&
          dateOnly(new Date(a.createdAt)) >= from &&
          dateOnly(new Date(a.createdAt)) < cutoff,
      );
      const totalCents = bookings.reduce(
        (sum, a) => sum + Math.round(a.price * 100),
        0,
      );
      data.invoices.push({
        id,
        business: b.id,
        businessName: b.name,
        from,
        cutoff,
        baseCents: Math.round(b.monthlyFee * 100),
        commissionCents: Math.round(totalCents * 0.01),
        bookedCents: totalCents,
        bookingIds: bookings.map((a) => a.id),
        count: bookings.length,
        status: "pendiente",
        lateCents: 0,
        reported: null,
        createdAt: new Date().toISOString(),
        penaltyCents: Math.round(b.penalty * 100),
      });
      changed = true;
    }
  }
  for (const i of data.invoices) {
    if (i.status === "pagado") continue;
    const days = diffDays(now, i.cutoff);
    if (days >= 10 && !i.warnedAt) {
      i.warnedAt = now;
      data.notices.unshift({
        title: "Pago pendiente · " + i.businessName,
        text: `Tu estado de cuenta ${i.cutoff} tiene un saldo de ${money(invoiceTotal(i) / 100)}. Suspensión a partir del ${shiftDate(i.cutoff, 12)}.`,
        business: i.business,
        audience: "negocio",
      });
      data.reminders.push({
        id: crypto.randomUUID(),
        invoice: i.id,
        audience: "negocio",
        business: i.business,
        kind: "Aviso de deuda",
        at: now + "T09:00:00-07:00",
        status: "Requiere conexión WhatsApp",
      });
      changed = true;
    }
    if (days >= 12 && !i.penaltyApplied) {
      i.lateCents = i.penaltyCents;
      i.penaltyApplied = true;
      changed = true;
    }
  }
  if (changed) save();
}
function isBlocked(b) {
  return (
    !!b.manualBlocked ||
    data.invoices.some(
      (i) => i.business === b.id && billingState(i) === "suspendido",
    )
  );
}
function businessState(b) {
  if (isBlocked(b)) return "suspendido";
  return data.invoices.some(
    (i) => i.business === b.id && billingState(i) === "vencido",
  )
    ? "vencido"
    : "activo";
}
function debt(b) {
  return (
    data.invoices
      .filter((i) => i.business === b.id && i.status !== "pagado")
      .reduce((s, i) => s + invoiceTotal(i), 0) / 100
  );
}
function blockedBusiness(b) {
  shell(
    `<div class="box locked-panel"><div class="stamp-icon">${icon("clock")}</div><h1>Este negocio no está disponible.</h1><p class="subtitle">${esc(b.name)} está temporalmente suspendido. Puedes encontrar otras opciones en Navojoa.</p><a class="primary" href="#/">Explorar negocios</a><p class="mini-note" style="margin-top:22px">Las citas existentes se conservan. El negocio puede revisar y regularizar su cuenta desde su panel.</p></div>`,
  );
}
function switchRole(r) {
  data.role = r;
  if (r === "negocio" && !find(data.currentBusiness))
    data.currentBusiness = data.businesses[0].id;
  save();
  location.hash =
    r === "creador" ? "/admin" : r === "negocio" ? "/negocio-panel" : "/";
  route();
}
const roleNav = () =>
  data.role === "creador"
    ? [
        ["admin", "home", "Resumen"],
        ["admin/cobranza", "bag", "Cobranza"],
        ["admin/negocios", "settings", "Negocios"],
        ["admin/usuarios", "user", "Usuarios"],
        ["admin/avisos", "bell", "Avisos"],
      ]
    : data.role === "negocio"
      ? [
          ["negocio-panel", "home", "Mi negocio"],
          ["negocio-panel/agenda", "calendar", "Agenda"],
          ["negocio-panel/imagen", "spark", "Mi imagen"],
          ["negocio-panel/fidelidad", "gift", "Fidelidad"],
          ["negocio-panel/pagos", "bag", "Mis pagos"],
        ]
      : [
          ["", "home", "Explorar"],
          ["citas", "calendar", "Mis citas"],
          ["fidelidad", "gift", "Mis tarjetas"],
          ["favoritos", "heart", "Favoritos"],
          ["perfil", "user", "Mi perfil"],
        ];
shell = function (body, active = "") {
  const n = roleNav(),
    hash = location.hash.replace(/^#\/?/, "");
  const current = n.find((x) => x[0] === hash)?.[0] ?? active;
  const navHTML = n
    .map(
      ([r, i, name]) =>
        `<a href="#/${r}" class="nav-link ${r === current ? "active" : ""}">${icon(i)}${name}</a>`,
    )
    .join("");
  $("#app").innerHTML =
    `<div class="layout"><aside class="sidebar"><a class="brand" href="#/${data.role === "cliente" ? "" : data.role === "creador" ? "admin" : "negocio-panel"}"><img class="brand-logo" src="logo-jalo.png" alt="JALO"></a><div class="city">Navojoa, Sonora</div><span class="view-label">${data.role === "creador" ? "Administración general" : data.role === "negocio" ? "Espacio del negocio" : "Descubre tu ciudad"}</span><nav>${navHTML}</nav><div class="sidebar-foot"><span class="demo-pill">PROTOTIPO · DATOS LOCALES</span><p>Tres perspectivas.<br>Una ciudad conectada.</p><button class="text-link" onclick="onboarding()">${data.currentUser ? "Cambiar perfil" : "Crear perfil / entrar"}</button><p class="small">El selector de vista es una demostración, no un inicio de sesión.</p></div></aside><main class="main"><header class="topbar"><span class="crumb">${data.role === "creador" ? "Centro de administración" : data.role === "negocio" ? "Tu negocio en JALO" : "Navojoa, Sonora"}</span><a class="brand mobile-brand" href="#/"><img class="brand-logo" src="logo-jalo.png" alt="JALO"></a><div class="role-switch" aria-label="Cambiar vista del prototipo">${[
      ["cliente", "Cliente"],
      ["negocio", "Negocio"],
      ["creador", "Creador"],
    ]
      .map(
        ([r, t]) =>
          `<button class="${data.role === r ? "active" : ""}" onclick="switchRole('${r}')">${t}</button>`,
      )
      .join(
        "",
      )}</div><div class="top-actions"><button class="icon-button" onclick="notifications()" aria-label="Notificaciones">${icon("bell")}</button><button class="icon-button avatar" onclick="onboarding()" aria-label="Mi perfil">${icon("user")}</button></div></header><div class="content">${body}<div class="prototype-strip"><span>Prototipo privado · registros guardados en este navegador.</span><button class="text-link" onclick="integrationStatus()">Estado de conexiones</button></div></div></main><nav class="bottomnav">${n.map(([r, i, name]) => `<a href="#/${r}" class="${r === current ? "active" : ""}">${icon(i)}<span>${name}</span></a>`).join("")}</nav></div>`;
};
function businessIsOpen(b, date = new Date()) {
  const x = new Date(
    date.toLocaleString("en-US", { timeZone: "America/Hermosillo" }),
  );
  const m = x.getHours() * 60 + x.getMinutes();
  return (
    b.hours.days.includes(x.getDay()) &&
    m >= minutes(b.hours.open) &&
    m < minutes(b.hours.close)
  );
}
const kmBetween = (a, b) => {
  const rad = (x) => (x * Math.PI) / 180;
  const p = rad(b.lat - a.lat),
    q = rad(b.lng - a.lng);
  const h =
    Math.sin(p / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(q / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};
card = function (b) {
  const opened = businessIsOpen(b),
    distance =
      nearbyPosition && b.lat != null && b.lng != null
        ? kmBetween(nearbyPosition, b)
        : null;
  return `<article class="card"><div class="banner-wrap"><div class="brand-panel" style="${brandStyle(b)}">${b.banner ? `<img class="banner-photo" src="${esc(b.banner)}" alt="Banner de ${esc(b.name)}">` : ""}<span class="monogram">${esc(b.tag)}</span><span class="open-tag ${opened ? "" : "closed-tag"}">${opened ? "Abierto ahora" : "Cerrado ahora"}</span><button class="favorite ${data.favorites.includes(b.id) ? "selected" : ""}" onclick="favorite('${b.id}')" aria-label="Guardar ${esc(b.name)}" aria-pressed="${data.favorites.includes(b.id)}">${icon("heart")}</button></div><div class="brand-logo-disc">${b.logo ? `<img src="${esc(b.logo)}" alt="Logo de ${esc(b.name)}">` : `<span>${esc(b.tag)}</span>`}</div></div><div class="card-body"><span class="card-kicker">${esc(b.cat.toUpperCase())}</span><h3><a href="#/negocio/${b.id}">${esc(b.name)}</a></h3><div class="card-meta">${icon("pin")}${esc(b.address)}${distance != null ? " · " + distance.toFixed(1) + " km" : ""}</div><div class="card-footer"><span class="price">Desde <strong>${money(Math.min(...b.services.map((s) => s.price)))}</strong></span><a class="text-link" href="#/negocio/${b.id}">Ver y reservar</a></div></div></article>`;
};
home = function (favs = false) {
  ensureSession();
  onlyFav = favs;
  const cats = [
    ...new Set([...categories, ...data.businesses.map((b) => b.cat)]),
  ];
  shell(
    `<div class="hero-explore"><div class="location-action"><span class="eyebrow">${icon("pin")} NAVOJOA, SONORA</span></div><h1>${favs ? "Tus lugares favoritos." : "Tu ciudad tiene mucho<br>para ti."}</h1><p>Encuentra tu lugar. Elige tu momento. Reserva sin complicaciones.</p><form class="searchbar" id="searchform">${icon("search")}<input id="search" type="search" aria-label="Buscar negocios y servicios" placeholder="Barberías, uñas, masajes, consultas…" value="${esc(query)}"><button class="primary"><span>Buscar</span>${icon("search")}</button></form></div><div class="categories">${cats.map((c) => `<button class="chip ${c === activeCategory ? "active" : ""}" data-category="${esc(c)}">${icon(categoryIcon(c))}${esc(c)}</button>`).join("")}</div><div class="filterbar"><button class="chip ${nearbyMode ? "active" : ""}" onclick="enableNearby()">${icon("pin")} Cerca de mí</button><label class="chip ${openOnly ? "active" : ""}" style="margin:0;font-weight:400"><input id="openonly" type="checkbox" ${openOnly ? "checked" : ""}> Abiertos ahora</label>${nearbyMode ? `<select id="radius" style="width:auto;padding:9px;font-size:13px" aria-label="Distancia"><option value="2">Hasta 2 km</option><option value="5">Hasta 5 km</option><option value="10">Hasta 10 km</option></select><button class="text-link" onclick="nearbyMode=false;home(onlyFav)">Quitar cercanía</button>` : ""}</div><div class="section-head"><h2>${favs ? "Guardados para volver" : "Descubre tu próximo favorito"} <span id="count" class="muted"></span></h2><select id="sort" style="width:auto;padding:8px;font-size:13px" aria-label="Ordenar"><option value="name">Nombre A–Z</option><option value="price">Menor precio</option>${nearbyMode ? '<option value="distance">Más cercanos</option>' : ""}</select></div>${nearbyMode ? '<p class="mini-note">Solo aparecen negocios con coordenadas configuradas. Los negocios de ejemplo no tienen ubicaciones reales.</p>' : ""}<div class="grid" id="results"></div><div class="promo"><div class="promo-left"><div class="stamp-icon">${icon("gift")}</div><div><h3>Vuelve por lo que te gusta.</h3><p>Cada visita puede acercarte a tu próxima recompensa.</p></div></div><a class="secondary" href="#/fidelidad">Mis tarjetas</a></div>`,
    favs ? "favoritos" : "",
  );
  $("#sort").value = sort;
  $("#sort").onchange = (e) => {
    sort = e.target.value;
    results();
  };
  $("#search").oninput = (e) => {
    query = e.target.value;
    results();
  };
  $("#searchform").onsubmit = (e) => {
    e.preventDefault();
    results();
  };
  document.querySelectorAll("[data-category]").forEach(
    (el) =>
      (el.onclick = () => {
        activeCategory = el.dataset.category;
        home(favs);
      }),
  );
  $("#openonly").onchange = (e) => {
    openOnly = e.target.checked;
    results();
  };
  if ($("#radius")) {
    $("#radius").value = radiusKm;
    $("#radius").onchange = (e) => {
      radiusKm = Number(e.target.value);
      results();
    };
  }
  results();
};
results = function () {
  let list = data.businesses.filter(
    (b) =>
      !isBlocked(b) &&
      (!onlyFav || data.favorites.includes(b.id)) &&
      (activeCategory === "Todos" || b.cat === activeCategory) &&
      (!openOnly || businessIsOpen(b)) &&
      normalized(
        [b.name, b.cat, ...b.services.map((s) => s.name)].join(" "),
      ).includes(normalized(query)) &&
      (!nearbyMode ||
        (nearbyPosition &&
          b.lat != null &&
          b.lng != null &&
          kmBetween(nearbyPosition, b) <= radiusKm)),
  );
  list.sort(
    sort === "price"
      ? (a, b) =>
          Math.min(...a.services.map((s) => s.price)) -
          Math.min(...b.services.map((s) => s.price))
      : sort === "distance"
        ? (a, b) => kmBetween(nearbyPosition, a) - kmBetween(nearbyPosition, b)
        : (a, b) => a.name.localeCompare(b.name, "es"),
  );
  $("#count").textContent = `· ${list.length}`;
  $("#results").innerHTML = list.length
    ? list.map(card).join("")
    : `<div class="empty">${nearbyMode ? "No encontramos negocios con ubicación configurada en este radio." : "No hay negocios con estos filtros."}<br><button class="text-link" onclick="query='';activeCategory='Todos';openOnly=false;nearbyMode=false;home(onlyFav)">Ver todos los negocios</button></div>`;
};
function enableNearby() {
  if (!navigator.geolocation)
    return toast("Este navegador no permite consultar la ubicación");
  toast("Solicitando tu ubicación…");
  navigator.geolocation.getCurrentPosition(
    (p) => {
      nearbyPosition = { lat: p.coords.latitude, lng: p.coords.longitude };
      nearbyMode = true;
      sort = "distance";
      home(onlyFav);
    },
    (e) =>
      toast(
        e.code === 1
          ? "Puedes activar la ubicación desde los permisos del navegador"
          : "No pudimos obtener tu ubicación. Intenta de nuevo.",
      ),
    { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 },
  );
}
business = function (id) {
  oldBusiness(id);
  const b = find(id);
  if (!b || isBlocked(b)) return;
  const banner = $(".detail-banner");
  if (b.banner)
    banner.insertAdjacentHTML(
      "afterbegin",
      `<img class="banner-photo" src="${esc(b.banner)}" alt="Banner de ${esc(b.name)}">`,
    );
  const boxes = document.querySelectorAll(".detail-layout>.box");
  const left = boxes[0];
  if (left) {
    left.insertAdjacentHTML(
      "beforeend",
      `${b.gallery.length ? `<h2 style="margin-top:30px">Conoce el lugar</h2><div class="gallery">${b.gallery.map((img, i) => `<img src="${esc(img)}" alt="Imagen de referencia ${i + 1} de ${esc(b.name)}" loading="lazy">`).join("")}</div>` : ""}<a class="map-action" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.lat != null && b.lng != null ? b.lat + "," + b.lng : b.address + " Navojoa Sonora")}" target="_blank" rel="noopener"><strong>${icon("pin")} Cómo llegar</strong><span>${esc(b.address)} · Abrir mapa</span></a>`,
    );
  }
  const info = document.querySelector(".detail-layout>div>.box");
  if (info) {
    info.querySelectorAll(".info-line").forEach((x) => {
      if (x.innerHTML.includes("Lunes a sábado"))
        x.innerHTML = `${icon("clock")} ${b.hours.days.map((d) => ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"][d]).join(", ")} · ${b.hours.open}–${b.hours.close}`;
    });
  }
};
const legacyTimeAvailable = timeAvailable;
timeAvailable = function (b, staff, date, time, duration) {
  if (
    isBlocked(b) ||
    !b.hours.days.includes(new Date(date + "T12:00:00").getDay())
  )
    return false;
  const start = minutes(time);
  if (
    start < minutes(b.hours.open) ||
    start + duration > minutes(b.hours.close)
  )
    return false;
  if (new Date(date + "T" + time + ":00-07:00") <= new Date()) return false;
  return !data.bookings.some(
    (a) =>
      a.business === b.id &&
      a.staff === staff &&
      a.date === date &&
      a.status !== "cancelada" &&
      start < minutes(a.time) + a.duration &&
      start + duration > minutes(a.time),
  );
};
book = function (id, i) {
  oldBook(id, i);
  const b = find(id);
  if (!b || isBlocked(b) || !$("#slots")) return;
  const s = b.services[Number(i)];
  const refresh = () => {
    selectedTime = "";
    const date = $("#date").value,
      staff = $("#staff").value;
    if (!date || date < today()) {
      $("#slots").innerHTML =
        '<p class="muted">Choisis una fecha válida.</p>'.replace(
          "Choisis",
          "Elige",
        );
      return;
    }
    const ts = [];
    for (let m = minutes(b.hours.open); m < minutes(b.hours.close); m += 30)
      ts.push(
        `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`,
      );
    const available = ts.filter((t) =>
      timeAvailable(b, staff, date, t, s.duration),
    );
    $("#slots").innerHTML = available.length
      ? ts
          .map(
            (t) =>
              `<button class="slot" type="button" data-time="${t}" ${available.includes(t) ? "" : "disabled"}>${t}</button>`,
          )
          .join("")
      : '<p class="muted" style="grid-column:1/-1">No hay horarios. Elige otra fecha o profesional.</p>';
    document.querySelectorAll("[data-time]").forEach(
      (btn) =>
        (btn.onclick = () => {
          selectedTime = btn.dataset.time;
          document
            .querySelectorAll("[data-time]")
            .forEach((x) => x.classList.toggle("selected", x === btn));
        }),
    );
  };
  $("#date").onchange = refresh;
  $("#staff").onchange = refresh;
  refresh();
};
function queueReminders(a) {
  const appointment = Date.parse(a.date + "T" + a.time + ":00-07:00"),
    created = Date.parse(a.createdAt);
  const entries = [
    ["Confirmación al reservar", created],
    ["3 días antes", appointment - 72 * 3600000],
    ["1 día antes", appointment - 24 * 3600000],
    ["2 horas antes", appointment - 2 * 3600000],
  ];
  for (const [kind, at] of entries) {
    data.reminders.push({
      id: crypto.randomUUID(),
      booking: a.id,
      business: a.business,
      audience: "cliente",
      kind,
      at: new Date(at).toISOString(),
      status:
        at < created
          ? "Omitido: plazo anterior a la reserva"
          : a.whatsappConsent
            ? "Requiere conexión WhatsApp"
            : "Sin consentimiento",
    });
  }
  data.reminders.push({
    id: crypto.randomUUID(),
    booking: a.id,
    business: a.business,
    audience: "negocio",
    kind: "Nueva cita",
    at: a.createdAt,
    status: "Requiere conexión WhatsApp",
  });
}
function reminderSummary(id) {
  return data.reminders
    .filter((r) => r.booking === id && r.audience === "cliente")
    .map(
      (r) =>
        `<span class="reminder-pill">${esc(r.kind)} · ${r.status.startsWith("Omitido") ? "omitido" : r.status === "Sin consentimiento" ? "desactivado" : "sin enviar"}</span>`,
    )
    .join("");
}
confirm = function (id) {
  const own = data.bookings.find((x) => x.id === id);
  if (data.role === "cliente" && own && !clientOwns(own)) return notFound();
  oldConfirm(id);
  const a = data.bookings.find((x) => x.id === id);
  if (!a) return;
  const box = $(".content .box");
  box.insertAdjacentHTML(
    "beforeend",
    `<div class="actions-inline"><button class="secondary" onclick="googleCalendar('${id}')">${icon("calendar")} Google Calendar</button><button class="secondary" onclick="downloadCalendar('${id}')">${icon("calendar")} iPhone / archivo .ics</button></div><h3 style="font-size:16px;margin-top:25px">Tus recordatorios</h3><div class="pill-list">${reminderSummary(id)}</div><p class="mini-note">WhatsApp automático todavía no está conectado. En el calendario, guarda el evento y revisa sus alertas. La importación no sincroniza futuras cancelaciones.</p>`,
  );
};
function calendarDates(a) {
  const start = new Date(a.date + "T" + a.time + ":00-07:00");
  const end = new Date(start.getTime() + a.duration * 60000);
  const format = (d) =>
    d
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
  return [format(start), format(end)];
}
function googleCalendar(id) {
  const a = data.bookings.find((x) => x.id === id);
  if (!a) return;
  const ds = calendarDates(a),
    b = find(a.business);
  const url =
    "https://calendar.google.com/calendar/render?" +
    new URLSearchParams({
      action: "TEMPLATE",
      text: "Cita de prueba · " + a.businessName,
      dates: ds.join("/"),
      details:
        a.service +
        " · " +
        a.staff +
        "\nPago en efectivo: " +
        money(a.price) +
        "\nReserva de demostración en JALO.",
      location: b?.address || "",
      ctz: "America/Hermosillo",
    });
  window.open(url, "_blank", "noopener,noreferrer");
}
function downloadCalendar(id) {
  const a = data.bookings.find((x) => x.id === id);
  if (!a) return;
  const ds = calendarDates(a),
    clean = (v) =>
      String(v)
        .replace(/\\/g, "\\\\")
        .replace(/\n/g, "\\n")
        .replace(/,/g, "\\,")
        .replace(/;/g, "\\;");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//JALO//Navojoa Demo//ES",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:" + a.id + "@jalo-demo",
    "DTSTAMP:" +
      new Date()
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}/, ""),
    "DTSTART:" + ds[0],
    "DTEND:" + ds[1],
    "SUMMARY:" + clean("Cita de prueba · " + a.businessName),
    "DESCRIPTION:" +
      clean(
        a.service + " · " + a.staff + " · Pago en efectivo " + money(a.price),
      ),
    "LOCATION:" + clean(find(a.business)?.address || ""),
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
  const folded = lines.map((line) => {
    const chunks = [];
    let current = "";
    for (const ch of line) {
      if (new TextEncoder().encode(current + ch).length > 73) {
        chunks.push(current);
        current = " " + ch;
      } else current += ch;
    }
    chunks.push(current);
    return chunks.join("\r\n");
  });
  const blob = new Blob([folded.join("\r\n") + "\r\n"], {
    type: "text/calendar;charset=utf-8",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "cita-jalo-" + a.date + ".ics";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  toast("Abre el archivo en tu calendario y revisa las alertas");
}
function metric(label, value, note, ic = "home") {
  return `<div class="metric-card"><div class="metric-icon">${icon(ic)}</div><span class="muted">${label}</span><strong>${value}</strong><p>${note}</p></div>`;
}
function ownerTabs(tab = "resumen") {
  return `<div class="subnav">${[
    ["resumen", "Resumen", "admin"],
    ["cobranza", "Cobranza", "admin/cobranza"],
    ["negocios", "Negocios", "admin/negocios"],
    ["usuarios", "Usuarios", "admin/usuarios"],
    ["avisos", "Avisos", "admin/avisos"],
  ]
    .map(
      ([k, t, r]) =>
        `<a href="#/${r}" class="${k === tab ? "active" : ""}">${t}</a>`,
    )
    .join("")}</div>`;
}
function bars(records, key) {
  const counts = {};
  for (const r of records) {
    const value = r[key] || "Sin especificar";
    counts[value] = (counts[value] || 0) + 1;
  }
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map((x) => x[1]));
  return entries.length
    ? `<div class="analytics-bars">${entries.map(([label, n]) => `<div class="bar-item"><span>${esc(label)}</span><div class="bar-track"><div class="bar-fill" style="width:${(n / max) * 100}%"></div></div><strong>${n}</strong></div>`).join("")}</div>`
    : '<p class="muted">Todavía no hay datos de visitas.</p>';
}
function ownerHeader(tab) {
  return `<div class="dashboard-greeting"><span class="eyebrow">CENTRO DE ADMINISTRACIÓN</span><h1>${{ resumen: "Tu ciudad, en perspectiva.", cobranza: "Cada pago, bajo control.", negocios: "Una plataforma. Muchas marcas.", usuarios: "Tu comunidad está creciendo.", avisos: "Cada aviso, en su momento." }[tab]}</h1><p class="subtitle">Gestiona JALO desde un solo lugar.</p></div>${ownerTabs(tab)}`;
}
admin = function (tab = "resumen") {
  runBilling();
  const records = data.analytics.sessions;
  const activeUsers = new Set(records.map((s) => s.browserId)).size;
  const average = records.length
    ? records.reduce((s, r) => s + r.activeSeconds, 0) / records.length
    : 0;
  const paid =
    data.invoices
      .filter((i) => i.status === "pagado")
      .reduce((s, i) => s + invoiceTotal(i), 0) / 100;
  const due =
    data.invoices
      .filter((i) => i.status !== "pagado")
      .reduce((s, i) => s + invoiceTotal(i), 0) / 100;
  let body = ownerHeader(tab);
  if (tab === "resumen") {
    body += `<div class="summary-row">${metric("Visitantes únicos", activeUsers, "Navegadores en este dispositivo", "user")}${metric("Tiempo activo promedio", average < 60 ? Math.round(average) + " s" : Math.round(average / 60) + " min", "Tiempo visible, sin inactividad prolongada", "clock")}${metric("Perfiles creados", data.users.length, "Perfiles de prueba · acceso no obligatorio", "user")}${metric("Negocios activos", data.businesses.filter((b) => !isBlocked(b)).length, "De " + data.businesses.length + " negocios registrados", "bag")}</div><div class="dashboard-grid"><div class="box"><div class="section-head"><h2>¿Desde qué colonias nos visitan?</h2><span class="badge">Sesiones</span></div>${bars(records, "colony")}<p class="mini-note">Colonia declarada voluntariamente. No inferimos la colonia a partir de la ubicación.</p></div><div class="box"><h2>Salud de la plataforma</h2><div class="invoice-row"><span>Citas agendadas</span><strong>${data.bookings.length}</strong></div><div class="invoice-row"><span>Negocios suspendidos</span><strong>${data.businesses.filter(isBlocked).length}</strong></div><div class="invoice-row"><span>Pagos por validar</span><strong>${data.invoices.filter((i) => i.status !== "pagado" && i.reported).length}</strong></div><div class="invoice-row"><span>Saldo por cobrar</span><strong>${money(due)}</strong></div><a class="text-link" href="#/admin/cobranza">Revisar cobranza</a></div></div><p class="notice">Estas métricas son registros reales del prototipo en este navegador; no representan visitantes de toda la ciudad. El conteo de personas reales requiere analítica compartida y una definición de visitantes únicos.</p>`;
  } else if (tab === "cobranza") {
    body += `<div class="summary-row">${metric("Saldo por cobrar", money(due), "Mensualidades + comisión + mora", "bag")}${metric("Cobrado", money(paid), "Pagos validados en el prototipo", "check")}${metric("Para recoger en efectivo", data.invoices.filter((i) => i.status !== "pagado" && i.reported?.method === "efectivo").length, "Solicitudes pendientes de recogida", "pin")}${metric("Negocios suspendidos", data.businesses.filter(isBlocked).length, "Catálogo y enlaces bloqueados", "clock")}</div><div class="box"><div class="section-head"><h2>Estados de cuenta</h2><button class="secondary small" onclick="billingConfig()">${icon("settings")} Configurar reglas</button></div><div class="billing-rule"><div><strong>1% por cita</strong>Sobre el precio registrado al agendar.</div><div><strong>Día +10</strong>Aviso de deuda pendiente.</div><div><strong>Día +12</strong>Suspensión y penalización.</div></div>${invoiceTable(data.invoices, true)}<p class="mini-note">La comisión cuenta cada cita agendada en el período, incluso si se cancela después. El estado de cuenta no es un CFDI ni acredita un pago hasta que se valida.</p></div><div class="box"><h2>Probar vencimientos</h2><p class="muted">El reloj simulado solo afecta la cobranza. No modifica la fecha de tus citas. El estado se conserva hasta restablecer el reloj.</p><div class="inline-fields"><div><label for="billingdate">Fecha de cobranza</label><input id="billingdate" type="date" value="${billingToday()}"></div><button class="secondary" onclick="setBillingClock()">Aplicar fecha de prueba</button><button class="text-link" onclick="data.billingClock=null;save();admin('cobranza')">Usar fecha actual</button></div><p class="mini-note">${data.billingClock ? "Reloj de prueba activo: " + esc(data.billingClock) : "Fecha actual de Navojoa: " + today()}. Los estados de cuenta generados y las penalizaciones de prueba permanecen guardados.</p></div>`;
  } else if (tab === "negocios") {
    body += `<div class="section-head"><span class="muted">${data.businesses.length} negocios · ${new Set(data.businesses.map((b) => b.cat)).size} categorías</span><button class="primary" onclick="editBusiness()">${icon("plus")} Añadir negocio</button></div><div class="box"><div class="table-wrap"><table><thead><tr><th>Negocio</th><th>Categoría</th><th>Estado</th><th>Corte</th><th>Saldo</th><th>Gestión</th></tr></thead><tbody>${data.businesses.map((b) => `<tr><td><strong>${esc(b.name)}</strong><br><span class="muted">${b.phone ? esc(b.phone) : "WhatsApp sin configurar"}</span></td><td>${esc(b.cat)}</td><td><span class="status ${isBlocked(b) ? "blocked" : businessState(b) === "vencido" ? "warning" : ""}">${businessState(b)}</span></td><td>Día ${Number(b.opened.split("-")[2])}<br><span class="muted">${money(b.monthlyFee)}/mes</span></td><td>${money(debt(b))}</td><td><button class="text-link" onclick="editBusiness('${b.id}')">Editar</button><br><button class="text-link" onclick="viewBusinessPanel('${b.id}')">Abrir panel</button><br><button class="text-link" onclick="shareBusiness('${b.id}')">Copiar enlace</button></td></tr>`).join("")}</tbody></table></div></div>`;
  } else if (tab === "usuarios") {
    body += `<div class="summary-row">${metric("Perfiles de cliente", data.users.filter((u) => u.type === "cliente").length, "Registros voluntarios de prueba", "user")}${metric("Perfiles de negocio", data.users.filter((u) => u.type === "negocio").length, "Vinculados a un negocio de ejemplo", "bag")}${metric("Sesiones de invitado", records.filter((s) => !s.userId).length, "Explorar sin crear un perfil", "home")}${metric("Perfiles suspendidos", data.users.filter((u) => u.disabled).length, "Gestión local de demostración", "clock")}</div><div class="box"><h2>Gestión de perfiles</h2>${data.users.length ? `<div class="table-wrap"><table><thead><tr><th>Nombre</th><th>Tipo</th><th>Colonia</th><th>Estado</th><th>Acción</th></tr></thead><tbody>${data.users.map((u) => `<tr><td><strong>${esc(u.name)}</strong><br><span class="muted">${esc(u.phone)}</span></td><td>${u.type}</td><td>${esc(u.colony || "Sin especificar")}</td><td><span class="status ${u.disabled ? "blocked" : ""}">${u.disabled ? "Suspendido" : "Activo"}</span></td><td><button class="text-link" onclick="toggleUser('${u.id}')">${u.disabled ? "Reactivar" : "Suspender"}</button></td></tr>`).join("")}</tbody></table></div>` : '<p class="muted">Usa Crear perfil para probar el registro de clientes y negocios.</p>'}</div>`;
  } else if (tab === "avisos") {
    body += `<div class="box"><div class="section-head"><h2>Centro de mensajes</h2><span class="status warning">WhatsApp sin conectar</span></div><p class="muted">Confirmaciones, recordatorios de citas y avisos de cobranza. Ningún mensaje se ha enviado automáticamente.</p>${
      data.reminders.length
        ? data.reminders
            .slice()
            .reverse()
            .map((r) => queueRow(r))
            .join("")
        : '<p class="notice">Al agendar una cita o simular un vencimiento se crearán los registros aquí.</p>'
    }</div><div class="box"><h2>Conexiones necesarias</h2>${integrationCards()}</div>`;
  }
  shell(body, "admin");
};
function setBillingClock() {
  const d = $("#billingdate").value;
  if (!d) return;
  data.billingClock = d;
  runBilling();
  save();
  admin("cobranza");
  toast("Fecha de prueba aplicada");
}
function invoiceTable(invoices, owner = false) {
  return invoices.length
    ? `<div class="table-wrap"><table><thead><tr>${owner ? "<th>Negocio</th>" : ""}<th>Período / corte</th><th>Mensualidad</th><th>1% citas</th><th>Mora</th><th>Total</th><th>Estado</th><th>Acción</th></tr></thead><tbody>${invoices
        .slice()
        .sort((a, b) => b.cutoff.localeCompare(a.cutoff))
        .map((i) => {
          const st = billingState(i);
          return `<tr>${owner ? `<td><strong>${esc(i.businessName)}</strong></td>` : ""}<td>${i.from}<br><strong>${i.cutoff}</strong></td><td>${money(i.baseCents / 100)}</td><td>${money(i.commissionCents / 100)}<br><span class="muted">${i.count} citas</span></td><td>${money((i.lateCents || 0) / 100)}</td><td><strong>${money(invoiceTotal(i) / 100)}</strong></td><td><span class="status ${st === "suspendido" ? "blocked" : st === "vencido" ? "warning" : ""}">${st}</span>${i.reported && i.status !== "pagado" ? `<br><span class="mini-note">${i.reported.method === "efectivo" ? "Recogida solicitada" : "Pago por validar"}</span>` : ""}</td><td><button class="text-link" onclick="showInvoice('${i.id}')">Ver comprobante</button>${i.status !== "pagado" ? (owner ? `<br><button class="text-link" onclick="validatePayment('${i.id}')">Validar cobro</button><br><button class="text-link" onclick="debtMessage('${i.id}')">Aviso WhatsApp</button>` : `<br><button class="text-link" onclick="reportPayment('${i.id}')">Reportar pago</button>`) : ""}</td></tr>`;
        })
        .join("")}</tbody></table></div>`
    : '<div class="empty">No hay estados de cuenta emitidos.<small>Se generan al alcanzar la fecha de corte.</small></div>';
}
function billingConfig() {
  modal(
    `<h2 style="margin-top:18px">Reglas de cobranza</h2><p class="subtitle">Valores iniciales de ejemplo. Cada negocio puede tener su propia mensualidad y penalización.</p><form id="billingconfig"><label for="fee">Mensualidad para nuevos negocios · MXN</label><input type="number" id="fee" required min="0" step="0.01" value="${data.settings.monthlyFee}"><label for="penalty">Penalización fija por estado de cuenta · MXN</label><input type="number" id="penalty" required min="0" step="0.01" value="${data.settings.penalty}"><p class="notice">Comisión: 1% del precio de cada cita agendada. El corte sigue el día de apertura; en meses cortos se usa el último día. La penalización se aplica una sola vez al llegar a 12 días de atraso.</p><button class="primary full">Guardar valores iniciales</button></form>`,
  );
  $("#billingconfig").onsubmit = (e) => {
    e.preventDefault();
    data.settings = {
      monthlyFee: Number($("#fee").value),
      penalty: Number($("#penalty").value),
      commission: 1,
    };
    save();
    closeModal();
    admin("cobranza");
    toast("Reglas actualizadas para nuevos negocios");
  };
}
function showInvoice(id) {
  const i = data.invoices.find((x) => x.id === id);
  if (!i) return;
  const st = billingState(i);
  modal(
    `<div class="print-invoice"><div class="section-head" style="margin-top:22px"><span class="brand"><img class="brand-logo" src="logo-jalo.png" alt="JALO"></span><span class="status ${st === "suspendido" ? "blocked" : ""}">${st}</span></div><h1>Estado de cuenta</h1><p class="receipt-meta">Comprobante de demostración · no es un CFDI<br>Folio ${esc(i.id)}<br>${esc(i.businessName)} · Navojoa, Sonora</p><div class="invoice-row"><span>Período</span><strong>${i.from} al ${shiftDate(i.cutoff, -1)}</strong></div><div class="invoice-row"><span>Fecha de corte / vencimiento</span><strong>${i.cutoff}</strong></div><div class="invoice-row"><span>Mensualidad</span><strong>${money(i.baseCents / 100)}</strong></div><div class="invoice-row"><span>1% de ${i.count} citas · base ${money(i.bookedCents / 100)}</span><strong>${money(i.commissionCents / 100)}</strong></div><div class="invoice-row"><span>Penalización por demora</span><strong>${money((i.lateCents || 0) / 100)}</strong></div><div class="invoice-row total"><span>Total ${st === "pagado" ? "pagado" : "pendiente"}</span><strong>${money(invoiceTotal(i) / 100)}</strong></div>${i.status === "pagado" ? `<p class="success">Pago validado el ${esc(i.paidAt.slice(0, 10))}. Método: ${esc(i.paymentMethod)}.<br>Referencia: ${esc(i.paymentReference || "Confirmación de cobro en efectivo")}.</p>` : i.reported ? `<p class="notice">${i.reported.method === "efectivo" ? "El negocio solicita recogida de efectivo." : "El negocio reportó un pago."} Pendiente de confirmación del administrador.<br>${esc(i.reported.reference || "")}<br>${esc(i.reported.notes || "")}</p>` : '<p class="notice">Aviso de deuda a los 10 días de atraso. Suspensión a los 12 días. La validación del pago restablece el negocio si no quedan otras deudas suspendidas.</p>'}<h3 style="font-size:15px">Detalle de citas del período</h3>${
      i.bookingIds.length
        ? i.bookingIds
            .map((id) => {
              const a = data.bookings.find((x) => x.id === id);
              return a
                ? `<div class="invoice-row"><span>${esc(a.service)} · ${a.date}</span><strong>${money(a.price)}</strong></div>`
                : "";
            })
            .join("")
        : '<p class="mini-note">No hay citas agendadas con fecha de creación dentro de este período.</p>'
    }<button class="primary full no-print" style="margin-top:20px" onclick="window.print()">Imprimir / guardar PDF</button></div>`,
  );
}
function reportPayment(id) {
  if (data.role !== "negocio") return;
  const i = data.invoices.find((x) => x.id === id);
  if (!i || i.business !== data.currentBusiness || i.status === "pagado")
    return;
  modal(
    `<h2 style="margin-top:18px">Reportar pago</h2><p class="subtitle">${esc(i.businessName)} · saldo ${money(invoiceTotal(i) / 100)}</p><form id="paymentreport"><label for="method">¿Cómo pagarás?</label><select id="method"><option value="transferencia">Ya realicé una transferencia</option><option value="efectivo">Solicito recogida de efectivo</option></select><label for="reference">Referencia o comprobante</label><input id="reference" maxlength="150" placeholder="Folio / referencia de transferencia"><label for="paymentfile">Adjuntar comprobante · opcional</label><input id="paymentfile" type="file" accept="image/png,image/jpeg,image/webp"><label for="paynotes">Indicaciones para la recogida / notas</label><textarea id="paynotes" maxlength="500" placeholder="Dirección, horario para pasar y persona que entregará el efectivo."></textarea><p class="notice">Tu reporte no marca el saldo como pagado. JALO debe validar la transferencia o confirmar la recogida del efectivo.</p><button class="primary full">Enviar reporte de prueba</button></form>`,
  );
  $("#paymentreport").onsubmit = async (e) => {
    e.preventDefault();
    const method = $("#method").value,
      reference = $("#reference").value.trim(),
      notes = $("#paynotes").value.trim();
    if (method === "transferencia" && !reference)
      return toast("Añade una referencia de transferencia");
    if (method === "efectivo" && !notes)
      return toast("Añade dirección y horario para recoger");
    let image = null;
    try {
      image = await readImage($("#paymentfile").files[0]);
    } catch (e) {
      return toast(e.message);
    }
    i.reported = {
      method,
      reference,
      notes,
      image,
      at: new Date().toISOString(),
    };
    data.collectionLog.push({
      invoice: i.id,
      action: "Reporte de " + method,
      at: new Date().toISOString(),
    });
    save();
    closeModal();
    businessDashboard("pagos");
    toast(
      method === "efectivo"
        ? "Recogida de efectivo solicitada"
        : "Reporte pendiente de validación",
    );
  };
}
function validatePayment(id) {
  if (data.role !== "creador") return;
  const i = data.invoices.find((x) => x.id === id);
  if (!i || i.status === "pagado") return;
  modal(
    `<h2 style="margin-top:18px">Validar cobro</h2><p class="subtitle">${esc(i.businessName)} · ${money(invoiceTotal(i) / 100)}</p>${i.reported ? `<p class="notice">Reporte: ${esc(i.reported.method)}<br>${esc(i.reported.reference)}<br>${esc(i.reported.notes)}</p>${i.reported.image ? `<img src="${esc(i.reported.image)}" style="max-width:100%;max-height:250px;object-fit:contain" alt="Comprobante adjunto por el negocio">` : ""}` : ""}<form id="validateform"><label for="confirmmethod">Método confirmado</label><select id="confirmmethod"><option value="transferencia">Transferencia verificada</option><option value="efectivo">Efectivo recogido</option></select><label for="confirmedref">Referencia / nota de validación</label><input id="confirmedref" required maxlength="150" value="${esc(i.reported?.reference || "")}" placeholder="Confirmación del cobro completo"><p class="notice">Confirma solo después de verificar el cobro completo. Se conservará el comprobante y el negocio se reactivará si ya no tiene otra deuda vencida por 12 días.</p><button class="primary full">Confirmar ${money(invoiceTotal(i) / 100)} como pagado</button></form>`,
  );
  $("#confirmmethod").value = i.reported?.method || "transferencia";
  $("#validateform").onsubmit = (e) => {
    e.preventDefault();
    i.status = "pagado";
    i.paidAt = new Date().toISOString();
    i.paymentMethod = $("#confirmmethod").value;
    i.paymentReference = $("#confirmedref").value.trim();
    data.collectionLog.push({
      invoice: i.id,
      action: "Pago validado",
      at: i.paidAt,
    });
    data.notices.unshift({
      title: "Pago validado",
      text: `${i.businessName}: ${money(invoiceTotal(i) / 100)} recibido. ${isBlocked(find(i.business)) ? "Revisa otros saldos pendientes." : "Tu negocio vuelve a estar visible."}`,
      business: i.business,
      audience: "negocio",
    });
    save();
    closeModal();
    admin("cobranza");
    toast("Cobro validado y estado del negocio actualizado");
  };
}
function debtMessage(id) {
  const i = data.invoices.find((x) => x.id === id),
    b = find(i?.business);
  if (!i || !b) return;
  openWhatsApp(
    b.phone,
    `Hola, ${b.name}. Tu estado de cuenta JALO con corte ${i.cutoff} tiene un saldo pendiente de ${money(invoiceTotal(i) / 100)}. Tu perfil ${isBlocked(b) ? "está suspendido temporalmente" : "se suspenderá a partir del " + shiftDate(i.cutoff, 12)}. La penalización configurada es ${money(i.penaltyCents / 100)}. Puedes reportar tu pago o solicitar recogida de efectivo desde tu panel. Mensaje de prueba.`,
  );
}
function openWhatsApp(phone, message) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10) digits = "52" + digits;
  if (digits.length < 11)
    return toast("Configura el WhatsApp con código de país");
  window.open(
    "https://wa.me/" + digits + "?text=" + encodeURIComponent(message),
    "_blank",
    "noopener,noreferrer",
  );
}
function queueRow(r) {
  const a = data.bookings.find((x) => x.id === r.booking),
    b = find(r.business);
  return `<div class="queue-row"><div><strong>${esc(r.kind)} · ${r.audience === "cliente" ? "Cliente" : "Negocio"}</strong><p>${esc(b?.name || "")} ${a ? "· " + esc(a.name) : ""}<br>${new Date(r.at).toLocaleString("es-MX", { timeZone: "America/Hermosillo" })}</p><span class="status ${r.status.startsWith("Omitido") ? "" : "warning"}">${esc(r.status)}</span></div>${a && r.status === "Requiere conexión WhatsApp" ? `<button class="text-link" onclick="manualReminder('${r.id}')">Abrir WhatsApp</button>` : ""}</div>`;
}
function manualReminder(id) {
  const r = data.reminders.find((x) => x.id === id),
    a = data.bookings.find((x) => x.id === r?.booking),
    b = find(a?.business);
  if (!a || !b) return;
  openWhatsApp(
    r.audience === "cliente" ? a.phone : b.phone,
    `Hola ${r.audience === "cliente" ? a.name : b.name}, ${r.kind.toLowerCase()}: ${a.service} en ${b.name}, ${prettyDate(a.date)} a las ${a.time}. Pago en efectivo: ${money(a.price)}. Mensaje de prueba de JALO.`,
  );
}
function toggleUser(id) {
  if (data.role !== "creador") return;
  const u = data.users.find((x) => x.id === id);
  if (!u) return;
  u.disabled = !u.disabled;
  if (u.disabled && data.currentUser === id) {
    data.currentUser = null;
    data.profile = {
      name: "",
      phone: "",
      gender: "Sin especificar",
      colony: "Sin especificar",
      invites: false,
    };
  }
  save();
  admin("usuarios");
  toast(
    u.disabled ? "Perfil suspendido en la demostración" : "Perfil reactivado",
  );
}
function viewBusinessPanel(id) {
  data.currentBusiness = id;
  switchRole("negocio");
}
function businessTabs(tab) {
  return `<div class="subnav">${[
    ["resumen", "Resumen", "negocio-panel"],
    ["agenda", "Agenda", "negocio-panel/agenda"],
    ["imagen", "Mi imagen", "negocio-panel/imagen"],
    ["fidelidad", "Fidelidad", "negocio-panel/fidelidad"],
    ["pagos", "Mis pagos", "negocio-panel/pagos"],
  ]
    .map(
      ([k, t, r]) =>
        `<a href="#/${r}" class="${k === tab ? "active" : ""}">${t}</a>`,
    )
    .join("")}</div>`;
}
function businessDashboard(tab = "resumen") {
  runBilling();
  const b = find(data.currentBusiness) || data.businesses[0];
  const bookings = data.bookings.filter((a) => a.business === b.id),
    views = data.analytics.views.filter((v) => v.business === b.id);
  const unique = new Map(views.map((v) => [v.browserId, v]));
  let body = `<div class="business-selector"><span class="muted">Negocio de prueba</span><select id="selectbusiness" aria-label="Seleccionar negocio de demostración">${data.businesses.map((x) => `<option value="${x.id}" ${x.id === b.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div><div class="dashboard-greeting"><span class="eyebrow">TU ESPACIO EN JALO</span><h1>${esc(b.name)}</h1><p class="subtitle">${esc(b.cat)} · <span class="status ${isBlocked(b) ? "blocked" : ""}">${businessState(b)}</span></p></div>${businessTabs(tab)}`;
  if (isBlocked(b))
    body += `<p class="notice admin-notice">Tu negocio no está visible para clientes. Saldo pendiente: ${money(debt(b))}. Revisa Mis pagos para regularizar tu cuenta; las citas existentes siguen disponibles.</p>`;
  if (tab === "resumen") {
    const clients = [...unique.values()];
    body += `<div class="summary-row">${metric("Visitas al perfil", views.length, "Vistas registradas en modo cliente", "user")}${metric("Visitantes únicos", unique.size, "Navegadores distintos en este dispositivo", "user")}${metric("Próximas citas", bookings.filter((a) => a.status === "confirmada" && new Date(a.date + "T" + a.time + ":00-07:00") > new Date()).length, "Confirmadas y pendientes de atención", "calendar")}${metric("Saldo con JALO", money(debt(b)), "Mensualidad + comisión + penalización", "bag")}</div><div class="dashboard-grid"><div class="box"><h2>Quién visita tu negocio</h2>${bars(clients, "gender")}<p class="mini-note">Género declarado voluntariamente. Los invitados y perfiles sin dato aparecen como “Sin especificar”. No inferimos el género.</p></div><div class="box"><h2>Tu próxima atención</h2>${
      bookings
        .filter(
          (a) =>
            a.status === "confirmada" &&
            new Date(a.date + "T" + a.time + ":00-07:00") > new Date(),
        )
        .sort((a, c) => (a.date + a.time).localeCompare(c.date + c.time))
        .slice(0, 2)
        .map((a) => appointmentCard(a, true))
        .join("") || '<p class="muted">Aún no tienes próximas citas.</p>'
    }<a class="text-link" href="#/negocio-panel/agenda">Ver agenda completa</a></div></div><div class="promo"><div class="promo-left"><div class="stamp-icon">${icon("share")}</div><div><h3>Tu negocio tiene su propio acceso.</h3><p>Comparte tu enlace directo en redes, tarjetas y WhatsApp.</p></div></div><button class="secondary" onclick="shareBusiness('${b.id}')">Copiar enlace</button></div>`;
  } else if (tab === "agenda") {
    body += `<div class="box"><div class="section-head"><h2>Agenda de citas</h2><input type="date" id="agenda-date" class="month-picker" value="${selectedBusinessDate}" aria-label="Fecha de agenda"></div><div class="calendar-strip">${Array.from(
      { length: 7 },
      (_, i) => {
        const d = shiftDate(selectedBusinessDate, i - 3);
        return `<button class="day-button ${d === selectedBusinessDate ? "active" : ""}" onclick="selectedBusinessDate='${d}';businessDashboard('agenda')"><span>${new Date(d + "T12:00:00").toLocaleDateString("es-MX", { weekday: "short" })}</span><strong>${Number(d.slice(-2))}</strong></button>`;
      },
    ).join("")}</div>${
      bookings
        .filter((a) => a.date === selectedBusinessDate)
        .sort((a, c) => a.time.localeCompare(c.time))
        .map((a) => appointmentCard(a, true))
        .join("") || '<div class="empty">No hay citas para este día.</div>'
    }</div><div class="box"><h2>Todas las citas</h2>${
      bookings
        .slice()
        .sort((a, c) => (c.date + c.time).localeCompare(a.date + a.time))
        .map((a) => appointmentCard(a, true))
        .join("") ||
      '<p class="muted">Las reservas aparecerán aquí cuando un cliente agende.</p>'
    }</div>`;
  } else if (tab === "imagen") {
    body += `<div class="section-head"><h2>Así te ven tus clientes</h2><button class="primary" onclick="editBusiness('${b.id}')">${icon("settings")} Editar mi negocio</button></div><div style="max-width:450px">${card(b)}</div><div class="box" style="margin-top:24px"><h2>Identidad, contenido y ubicación</h2><div class="invoice-row"><span>Banner</span><strong>${b.banner ? "Personalizado" : "Diseño de marca"}</strong></div><div class="invoice-row"><span>Logotipo</span><strong>${b.logo ? "Personalizado" : "Iniciales de marca"}</strong></div><div class="invoice-row"><span>Imágenes de referencia</span><strong>${b.gallery.length}</strong></div><div class="invoice-row"><span>Ubicación para “Cerca de mí”</span><strong>${b.lat != null && b.lng != null ? "Configurada" : "Pendiente"}</strong></div><p class="mini-note">Sube un banner, un logo y hasta 6 fotos. Configura tus coordenadas para aparecer en las búsquedas por cercanía.</p></div>`;
  } else if (tab === "fidelidad") {
    body += `<div class="box"><h2>Programa de fidelidad</h2>${b.reward ? `<p class="subtitle">${esc(b.reward)} · ${b.goal} visitas</p><div class="invoice-row"><span>Sellos de este cliente de prueba</span><strong>${balanceFor(currentCustomer(), b.id)}</strong></div><div class="invoice-row"><span>Visitas completadas</span><strong>${bookings.filter((a) => a.status === "completada").length}</strong></div>${balanceFor(currentCustomer(), b.id) >= b.goal ? `<button class="primary" style="margin-top:20px" onclick="redeem('${b.id}')">Canjear recompensa</button>` : '<p class="notice">Completa una visita desde Agenda para añadir un sello. El cliente no puede añadir sellos desde su vista.</p>'}` : '<p class="muted">Este negocio no tiene un programa de fidelidad. Puedes configurarlo en Editar mi negocio.</p>'}<button class="text-link" style="display:block;margin-top:20px" onclick="editBusiness('${b.id}')">Configurar recompensa</button></div>`;
  } else if (tab === "pagos") {
    const next = nextCutoff(b);
    body += `<div class="finance-hero"><div><h2>Saldo pendiente con JALO</h2><strong>${money(debt(b))}</strong><p>${money(b.monthlyFee)} al mes + 1% de cada cita agendada.<br>Próximo corte: ${next} · Penalización por demora: ${money(b.penalty)}.</p></div><span class="status">${businessState(b)}</span></div><div class="box"><h2>Tus estados de cuenta</h2>${invoiceTable(
      data.invoices.filter((i) => i.business === b.id),
      false,
    )}<p class="mini-note">Reporta una transferencia o solicita recogida de efectivo. Un reporte queda pendiente hasta que el administrador confirme el cobro.</p></div><div class="box"><h2>Cómo funciona tu ciclo de pago</h2><div class="timeline"><div class="timeline-item"><span class="timeline-dot"></span><div><h4>Fecha de corte</h4><p>Se emite tu mensualidad y la comisión de las citas agendadas durante el período cerrado.</p></div></div><div class="timeline-item"><span class="timeline-dot"></span><div><h4>10 días después</h4><p>Recibes un aviso de deuda. WhatsApp está pendiente de conexión en esta demostración.</p></div></div><div class="timeline-item"><span class="timeline-dot"></span><div><h4>12 días después</h4><p>Tu negocio y enlace dejan de estar disponibles para clientes; se aplica la penalización configurada.</p></div></div><div class="timeline-item"><span class="timeline-dot"></span><div><h4>Al validar tu pago</h4><p>Se conserva el comprobante y tu negocio se reactiva si no hay otros saldos suspendidos.</p></div></div></div></div>`;
  }
  shell(body, "negocio-panel");
  $("#selectbusiness").onchange = (e) => {
    data.currentBusiness = e.target.value;
    save();
    businessDashboard(tab);
  };
  if ($("#agenda-date"))
    $("#agenda-date").onchange = (e) => {
      selectedBusinessDate = e.target.value || today();
      businessDashboard("agenda");
    };
}
function nextCutoff(b) {
  for (let n = 1; n < 121; n++) {
    const d = monthDate(b.opened, n);
    if (d > billingToday()) return d;
  }
  return "Revisar fecha de apertura";
}
function appointmentCard(a, manage = false) {
  return `<div class="appointment-card"><div class="appt-time">${a.time}</div><div class="appt-details"><h3>${esc(manage ? a.name : a.businessName)}</h3><p>${esc(a.service)} · ${esc(a.staff)}</p><p>${prettyDate(a.date)} · ${money(a.price)} · ${a.status === "completada" ? "Pago realizado" : "Pago en efectivo pendiente"}</p>${a.notes ? `<p>Solicitud: ${esc(a.notes)}</p>` : ""}<span class="status ${a.status === "cancelada" ? "cancelled" : ""}">${a.status}</span><div class="actions-inline">${manage ? `<button class="secondary" onclick="contactClient('${a.id}')">WhatsApp cliente</button>${a.status === "confirmada" ? `<button class="primary" onclick="complete('${a.id}')">Completar</button><button class="secondary danger" onclick="cancelBooking('${a.id}')">Cancelar</button>` : ""}` : `<button class="secondary" onclick="googleCalendar('${a.id}')">Google Calendar</button><button class="secondary" onclick="downloadCalendar('${a.id}')">iPhone / .ics</button>${a.status === "confirmada" ? `<button class="secondary danger" onclick="cancelBooking('${a.id}')">Cancelar</button>` : ""}`}</div>${!manage ? `<div class="pill-list">${reminderSummary(a.id)}</div>` : ""}</div></div>`;
}
appointments = function () {
  shell(
    `<span class="eyebrow">TU AGENDA PERSONAL</span><h1>Un espacio para tus próximas visitas.</h1><p class="subtitle">Tus reservas y recordatorios, en un solo lugar.</p><div class="box">${
      data.bookings.filter(clientOwns).length
        ? data.bookings
            .filter(clientOwns)
            .map((a) => appointmentCard(a))
            .join("")
        : '<div class="empty">Aún no tienes citas.<br><a class="text-link" href="#/">Encuentra tu próximo lugar</a></div>'
    }</div><p class="notice">Los recordatorios automáticos por WhatsApp necesitan la conexión del servicio. El archivo de calendario propone alertas de 3 días, 1 día y 2 horas; confirma que tu calendario las conserve al importarlo.</p>`,
    "citas",
  );
};
const unusedOriginalComplete = doComplete;
doComplete = function (id) {
  const a = data.bookings.find((x) => x.id === id);
  if (
    !a ||
    a.status !== "confirmada" ||
    data.role === "cliente" ||
    (data.role === "negocio" && a.business !== data.currentBusiness)
  )
    return;
  a.status = "completada";
  const b = find(a.business);
  if (b?.reward) {
    const key = a.customerKey || browserId;
    data.loyaltyBalances[key] = data.loyaltyBalances[key] || {};
    data.loyaltyBalances[key][b.id] =
      (data.loyaltyBalances[key][b.id] || 0) + 1;
  }
  save();
  closeModal();
  data.role === "negocio" ? businessDashboard("agenda") : admin();
  toast("Visita completada y pago registrado");
};
const originalCancel = doCancel;
doCancel = function (id) {
  const a = data.bookings.find((x) => x.id === id);
  if (
    !a ||
    a.status !== "confirmada" ||
    (data.role === "negocio" && a.business !== data.currentBusiness) ||
    (data.role === "cliente" && !clientOwns(a))
  )
    return;
  a.status = "cancelada";
  for (const r of data.reminders.filter((r) => r.booking === id))
    r.status = "Cancelado por anulación de cita";
  save();
  closeModal();
  data.role === "negocio" ? businessDashboard("agenda") : appointments();
  toast("Cita cancelada y recordatorios anulados");
};
const originalRedeem = doRedeem;
doRedeem = function (id) {
  if (
    data.role === "cliente" ||
    (data.role === "negocio" && id !== data.currentBusiness)
  )
    return;
  originalRedeem(id);
  if (data.role === "negocio") businessDashboard("fidelidad");
};
function readImage(file) {
  if (!file) return Promise.resolve(null);
  if (
    file.size > 1048576 ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type)
  )
    return Promise.reject(
      new Error("Cada imagen debe ser PNG, JPG o WebP de máximo 1 MB"),
    );
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
    reader.readAsDataURL(file);
  });
}
editBusiness = function (id) {
  if (data.role === "cliente")
    return toast("Cambia a la vista Negocio o Creador para editar");
  if (data.role === "negocio" && id !== data.currentBusiness)
    return toast("Solo puedes editar el negocio seleccionado");
  const b = find(id) || {
    id: null,
    name: "",
    cat: "Barberías",
    tag: "",
    bg: "#183e30",
    fg: "#ffffff",
    address: "",
    description: "",
    phone: "",
    staff: [""],
    services: [{ name: "", price: 0, duration: 30 }],
    reward: "",
    goal: 6,
    opened: today(),
    monthlyFee: data.settings.monthlyFee,
    penalty: data.settings.penalty,
    hours: { open: "09:00", close: "19:00", days: [1, 2, 3, 4, 5, 6] },
    gallery: [],
  };
  modal(
    `<h2 style="margin-top:18px">${id ? "Personaliza tu negocio" : "Añadir un negocio"}</h2><form id="businessform2"><label for="bname2">Nombre</label><input id="bname2" required maxlength="80" value="${esc(b.name)}"><div class="row"><div><label for="bcat2">Categoría</label><input id="bcat2" list="cats2" required value="${esc(b.cat)}"><datalist id="cats2">${categories
      .slice(1)
      .map((c) => `<option value="${esc(c)}">`)
      .join(
        "",
      )}</datalist></div><div><label for="btag2">Iniciales / firma</label><input id="btag2" maxlength="6" required value="${esc(b.tag)}"></div></div><label for="bcolor2">Color de marca</label><input id="bcolor2" type="color" value="${esc(b.bg)}" style="height:45px;padding:4px"><label for="bannerfile">Banner</label><input id="bannerfile" type="file" accept="image/png,image/jpeg,image/webp">${b.banner ? `<div class="file-preview"><img src="${esc(b.banner)}" alt="Banner actual"><span class="muted">Banner actual</span></div>` : ""}<label for="logofile">Logotipo circular</label><input id="logofile" type="file" accept="image/png,image/jpeg,image/webp"><label for="galleryfiles">Imágenes de referencia · máximo 6</label><input id="galleryfiles" type="file" multiple accept="image/png,image/jpeg,image/webp"><p class="mini-note">Máximo 1 MB por imagen. Los archivos nuevos reemplazan las imágenes actuales. Sin archivo nuevo, se conservan.</p><label for="baddress2">Dirección y colonia</label><input id="baddress2" required maxlength="180" value="${esc(b.address)}"><div class="row"><div><label for="blat">Latitud · opcional</label><input id="blat" type="number" step="any" min="-90" max="90" value="${b.lat ?? ""}" placeholder="27.07…"></div><div><label for="blng">Longitud · opcional</label><input id="blng" type="number" step="any" min="-180" max="180" value="${b.lng ?? ""}" placeholder="-109.44…"></div></div><button class="text-link" type="button" onclick="captureBusinessLocation()">${icon("pin")} Usar la ubicación donde estoy</button><label for="bdesc2">Descripción</label><textarea id="bdesc2" required maxlength="500">${esc(b.description)}</textarea><label for="bphone2">WhatsApp · código de país + número</label><input id="bphone2" type="tel" value="${esc(b.phone)}" placeholder="52 + 10 dígitos"><label for="bstaff2">Profesionales · uno por línea</label><textarea id="bstaff2" required>${esc(b.staff.join("\n"))}</textarea><label for="bservices2">Servicios · uno por línea</label><p class="mini-note">Nombre | precio MXN | duración en minutos</p><textarea id="bservices2" required>${esc(b.services.map((s) => `${s.name} | ${s.price} | ${s.duration}`).join("\n"))}</textarea><div class="row"><div><label for="bopen">Abre</label><input id="bopen" type="time" required value="${b.hours.open}"></div><div><label for="bclose">Cierra</label><input id="bclose" type="time" required value="${b.hours.close}"></div></div><label>Días de atención</label><div class="pill-list">${["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"].map((day, i) => `<label class="badge" style="margin:0;font-weight:400"><input type="checkbox" name="day" value="${i}" ${b.hours.days.includes(i) ? "checked" : ""}>${day}</label>`).join("")}</div><label for="breward2">Recompensa de fidelidad · opcional</label><input id="breward2" maxlength="150" value="${esc(b.reward || "")}"><label for="bgoal2">Visitas para obtenerla</label><input id="bgoal2" type="number" min="2" max="12" value="${b.goal || 6}">${data.role === "creador" ? `<h3 style="margin-top:28px">Contrato con JALO</h3><label for="bopened">Fecha de apertura · define el día de corte</label><input id="bopened" type="date" required max="${billingToday()}" value="${b.opened}" ${id && data.invoices.some((i) => i.business === id) ? "readonly" : ""}><div class="row"><div><label for="bfee">Mensualidad MXN</label><input id="bfee" type="number" min="0" step="0.01" required value="${b.monthlyFee}"></div><div><label for="bpenalty">Penalización fija MXN</label><input id="bpenalty" type="number" min="0" step="0.01" required value="${b.penalty}"></div></div><label class="profile-check"><input type="checkbox" id="manualblock" ${b.manualBlocked ? "checked" : ""}> Suspensión manual del negocio</label><p class="mini-note">Si ya hay estados de cuenta, la fecha de apertura se conserva para evitar períodos duplicados. Los cambios de tarifa aplican a estados de cuenta futuros. Los ya emitidos conservan sus importes. El corte se genera al cerrar cada ciclo mensual desde la apertura.</p>` : ""}<button class="primary full" style="margin-top:22px">Guardar cambios</button></form>`,
  );
  $("#businessform2").onsubmit = async (e) => {
    e.preventDefault();
    const name = $("#bname2").value.trim(),
      cat = $("#bcat2").value.trim(),
      tag = $("#btag2").value.trim();
    if (!name || !cat || !tag)
      return toast("Completa nombre, categoría e iniciales");
    const staff = [
      ...new Set(
        $("#bstaff2")
          .value.split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ];
    const services = $("#bservices2")
      .value.trim()
      .split("\n")
      .map((line) => {
        const fields = line.split("|").map((s) => s.trim());
        return {
          name: fields[0],
          price: Number(fields[1]),
          duration: Number(fields[2]),
          valid: fields.length === 3 && fields[1] !== "" && fields[2] !== "",
        };
      });
    if (
      !staff.length ||
      services.some(
        (s) =>
          !s.valid ||
          !s.name ||
          !Number.isFinite(s.price) ||
          s.price < 0 ||
          !Number.isFinite(s.duration) ||
          s.duration < 15 ||
          s.duration > 600,
      )
    )
      return toast(
        "Revisa profesionales y servicios: nombre | precio | minutos",
      );
    const open = $("#bopen").value,
      close = $("#bclose").value,
      days = [...document.querySelectorAll("[name=day]:checked")].map((x) =>
        Number(x.value),
      );
    if (minutes(close) <= minutes(open) || !days.length)
      return toast("Configura un horario válido y al menos un día");
    const lat = $("#blat").value,
      lng = $("#blng").value;
    if ((lat === "") !== (lng === ""))
      return toast("Ingresa ambas coordenadas o deja ambas vacías");
    const phone = $("#bphone2").value.replace(/\D/g, "");
    if (phone && (phone.length < 11 || phone.length > 15))
      return toast("Revisa WhatsApp con código de país");
    const files = [...$("#galleryfiles").files];
    if (files.length > 6) return toast("Selecciona un máximo de 6 imágenes");
    let banner, logo, gallery;
    try {
      banner = (await readImage($("#bannerfile").files[0])) || b.banner;
      logo = (await readImage($("#logofile").files[0])) || b.logo;
      gallery = files.length
        ? await Promise.all(files.map(readImage))
        : b.gallery;
    } catch (e) {
      return toast(e.message);
    }
    const bg = $("#bcolor2").value,
      rgb = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16));
    const updated = {
      ...b,
      id:
        id ||
        normalized(name).replace(/[^a-z0-9]+/g, "-") +
          "-" +
          crypto.randomUUID().slice(0, 6),
      name,
      cat,
      tag,
      bg,
      fg:
        rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 150
          ? "#17392b"
          : "#ffffff",
      banner,
      logo,
      gallery,
      address: $("#baddress2").value.trim(),
      description: $("#bdesc2").value.trim(),
      phone,
      lat: lat === "" ? null : Number(lat),
      lng: lng === "" ? null : Number(lng),
      staff,
      services: services.map(({ valid, ...s }) => s),
      hours: { open, close, days },
      reward: $("#breward2").value.trim() || null,
      goal: Number($("#bgoal2").value),
    };
    if (data.role === "creador") {
      updated.opened =
        id && data.invoices.some((i) => i.business === id)
          ? b.opened
          : $("#bopened").value;
      updated.monthlyFee = Number($("#bfee").value);
      updated.penalty = Number($("#bpenalty").value);
      updated.manualBlocked = $("#manualblock").checked;
    }
    if (id)
      data.businesses = data.businesses.map((x) => (x.id === id ? updated : x));
    else data.businesses.push(updated);
    if (save()) {
      closeModal();
      runBilling();
      data.role === "creador" ? admin("negocios") : businessDashboard("imagen");
      toast("Negocio actualizado");
    }
  };
};
function captureBusinessLocation() {
  if (!navigator.geolocation) return toast("Ubicación no disponible");
  navigator.geolocation.getCurrentPosition(
    (p) => {
      $("#blat").value = p.coords.latitude.toFixed(6);
      $("#blng").value = p.coords.longitude.toFixed(6);
      toast("Ubicación capturada. Confirma que estás en el local.");
    },
    () => toast("No se pudo obtener la ubicación"),
    { timeout: 12000, enableHighAccuracy: true },
  );
}
function onboarding() {
  modal(
    `<div class="onboarding"><span class="eyebrow">BIENVENIDO A TU CIUDAD</span><h2>Tu próximo lugar<br>empieza aquí.</h2><p class="subtitle">Reserva fácil, guarda tus favoritos y disfruta los beneficios de volver.</p><div class="registration-choice"><button class="choice-button" onclick="registerProfile('cliente')">${icon("user")}<strong>Soy cliente</strong><span>Quiero descubrir y reservar.</span></button><button class="choice-button" onclick="registerProfile('negocio')">${icon("bag")}<strong>Soy negocio</strong><span>Quiero gestionar mi espacio.</span></button></div><button class="secondary full" onclick="continueGuest()">Explorar como invitado</button>${
      data.users.filter((u) => !u.disabled).length
        ? `<h3 style="font-size:15px;margin-top:24px">Perfiles de prueba guardados</h3>${data.users
            .filter((u) => !u.disabled)
            .map(
              (u) =>
                `<button class="text-link" style="display:block" onclick="useProfile('${u.id}')">${esc(u.name)} · ${u.type}</button>`,
            )
            .join("")}`
        : ""
    }<p class="notice">Registro de demostración sin contraseña. Para operar con usuarios reales se necesita autenticación y separación segura de permisos.</p></div>`,
  );
}
function continueGuest() {
  data.currentUser = null;
  data.profile = {
    name: "",
    phone: "",
    gender: "Sin especificar",
    colony: "Sin especificar",
    invites: false,
  };
  data.onboarded = true;
  save();
  closeModal();
  switchRole("cliente");
}
function registerProfile(type) {
  modal(
    `<h2 style="margin-top:18px">${type === "cliente" ? "Tu perfil de cliente" : "Tu perfil de negocio"}</h2><form id="registerform"><label for="rname">Tu nombre</label><input id="rname" required maxlength="80" autocomplete="name"><label for="rphone">WhatsApp con código de país</label><input id="rphone" type="tel" required placeholder="52 + 10 dígitos" autocomplete="tel">${
      type === "cliente"
        ? `<div class="row"><div><label for="rgender">Género · opcional</label><select id="rgender"><option>Sin especificar</option><option>Mujer</option><option>Hombre</option><option>Otra identidad</option></select></div><div><label for="rcolony">Colonia · opcional</label><input id="rcolony" list="colonylist" maxlength="80" placeholder="Sin especificar"><datalist id="colonylist">${colonies.map((c) => `<option value="${esc(c)}">`).join("")}</datalist></div></div>`
        : `<label for="rbusiness">Negocio de demostración</label><select id="rbusiness" onchange="toggleNewBusinessFields()"><option value="new">Registrar un nuevo negocio</option>${data.businesses.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join("")}</select><div id="newbusinessfields"><label for="newbusinessname">Nombre de tu negocio</label><input id="newbusinessname" maxlength="80" required><label for="newbusinesscat">Tipo de negocio</label><select id="newbusinesscat">${categories
            .slice(1)
            .map((c) => `<option>${esc(c)}</option>`)
            .join(
              "",
            )}</select><label for="newbusinessservice">Primer servicio</label><input id="newbusinessservice" maxlength="80" required placeholder="Ejemplo: Corte de cabello"><div class="row"><div><label for="newbusinessprice">Precio MXN</label><input id="newbusinessprice" type="number" min="0" step="0.01" required></div><div><label for="newbusinessduration">Duración en minutos</label><input id="newbusinessduration" type="number" min="15" max="600" value="30" required></div></div></div><p class="mini-note">Puedes registrar tu negocio o probar un negocio de ejemplo. La vinculación del propietario de un negocio real requerirá verificación. La mensualidad inicial de ejemplo es ${money(data.settings.monthlyFee)} + 1% de citas, editable por el creador.</p>`
    }<label class="profile-check"><input id="rconsent" type="checkbox"><span>Quiero recibir invitaciones de negocios que he visitado. Puedo desactivarlas cuando quiera.</span></label><p class="notice">Los datos se guardan solo en este dispositivo. El género y la colonia son voluntarios.</p><button class="primary full">Crear perfil de prueba</button></form>`,
  );
  $("#registerform").onsubmit = (e) => {
    e.preventDefault();
    const name = $("#rname").value.trim(),
      phone = $("#rphone").value.replace(/\D/g, "");
    if (!name || phone.length < 11 || phone.length > 15)
      return toast("Revisa tu nombre y WhatsApp con código de país");
    if (data.users.some((u) => u.phone === phone && u.type === type))
      return toast(
        "Ya existe un perfil de este tipo con ese número. Selecciónalo en la pantalla de entrada.",
      );
    let registeredBusiness = $("#rbusiness")?.value || null;
    if (registeredBusiness === "new") {
      const bn = $("#newbusinessname").value.trim(),
        service = $("#newbusinessservice").value.trim();
      if (!bn || !service)
        return toast("Completa el nombre y primer servicio de tu negocio");
      registeredBusiness =
        normalized(bn).replace(/[^a-z0-9]+/g, "-") +
        "-" +
        crypto.randomUUID().slice(0, 6);
      data.businesses.push({
        id: registeredBusiness,
        name: bn,
        cat: $("#newbusinesscat").value,
        tag: bn
          .split(" ")
          .map((x) => x[0])
          .join("")
          .slice(0, 3)
          .toUpperCase(),
        bg: "#123c2b",
        fg: "#ffffff",
        address: "Ubicación por configurar · Navojoa",
        description:
          "Bienvenido a " +
          bn +
          ". Consulta nuestros servicios y agenda tu próxima visita.",
        phone,
        staff: [name],
        services: [
          {
            name: service,
            price: Number($("#newbusinessprice").value),
            duration: Number($("#newbusinessduration").value),
          },
        ],
        reward: null,
        goal: 6,
        opened: today(),
        monthlyFee: data.settings.monthlyFee,
        penalty: data.settings.penalty,
        hours: { open: "09:00", close: "19:00", days: [1, 2, 3, 4, 5, 6] },
        gallery: [],
        manualBlocked: false,
      });
    }
    const u = {
      id: crypto.randomUUID(),
      name,
      phone,
      type,
      gender: $("#rgender")?.value || "Sin especificar",
      colony: $("#rcolony")?.value.trim() || "Sin especificar",
      business: registeredBusiness,
      invites: $("#rconsent").checked,
      createdAt: new Date().toISOString(),
      disabled: false,
    };
    data.users.push(u);
    data.onboarded = true;
    save();
    closeModal();
    useProfile(u.id);
    permissionPanel();
  };
}
function useProfile(id) {
  const u = data.users.find((x) => x.id === id);
  if (!u || u.disabled) return toast("Este perfil no está disponible");
  data.currentUser = u.id;
  data.profile = {
    name: u.name,
    phone: u.phone,
    gender: u.gender,
    colony: u.colony,
    invites: u.invites,
  };
  data.currentBusiness = u.business || data.currentBusiness;
  data.onboarded = true;
  save();
  closeModal();
  switchRole(u.type);
}
function permissionPanel() {
  modal(
    `<h2 style="margin-top:18px">Personaliza tu experiencia</h2><p class="subtitle">Tú eliges los permisos. Puedes continuar sin activarlos.</p><div class="list-item"><div>${icon("bell")}</div><div><h3>Notificaciones</h3><p>Solicita el permiso del navegador. Los avisos push reales necesitan conexión.</p></div><button class="secondary" onclick="requestNotifications()">Activar</button></div><div class="list-item"><div>${icon("pin")}</div><div><h3>Ubicación</h3><p>Para encontrar negocios cercanos mientras usas JALO.</p></div><button class="secondary" onclick="closeModal();switchRole('cliente');enableNearby()">Activar</button></div><button class="primary full" style="margin-top:20px" onclick="closeModal()">Continuar</button>`,
  );
}
async function requestNotifications() {
  if (!("Notification" in window))
    return toast(
      "Este navegador no admite notificaciones. En iPhone, instala primero la PWA.",
    );
  try {
    const result = await Notification.requestPermission();
    toast(
      result === "granted"
        ? "Permiso activado. El servicio de avisos aún debe conectarse."
        : "Puedes activar las notificaciones más adelante.",
    );
  } catch {
    toast("Usa la aplicación instalada para solicitar el permiso");
  }
}
profile = function () {
  oldProfile();
  const form = $("#profileform");
  form
    .querySelector("button[type=submit],button.primary")
    .insertAdjacentHTML(
      "beforebegin",
      `<div class="row"><div><label for="pgender">Género · opcional</label><select id="pgender">${["Sin especificar", "Mujer", "Hombre", "Otra identidad"].map((v) => `<option ${data.profile.gender === v ? "selected" : ""}>${v}</option>`).join("")}</select></div><div><label for="pcolony">Colonia · opcional</label><input id="pcolony" value="${esc(data.profile.colony === "Sin especificar" ? "" : data.profile.colony)}" maxlength="80"></div></div><button type="button" class="text-link" style="display:block;margin:18px 0" onclick="permissionPanel()">Gestionar permisos</button>`,
    );
  form.onsubmit = (e) => {
    e.preventDefault();
    data.profile = {
      name: $("#pname").value.trim(),
      phone: $("#pphone").value.trim(),
      invites: $("#invites").checked,
      gender: $("#pgender").value,
      colony: $("#pcolony").value.trim() || "Sin especificar",
    };
    const u = data.users.find((x) => x.id === data.currentUser);
    if (u) Object.assign(u, data.profile);
    const session = data.analytics.sessions.find(
      (x) => x.id === localSession.id,
    );
    if (session) {
      session.colony = data.profile.colony;
      session.gender = data.profile.gender;
      session.userId = data.currentUser || null;
    }
    save();
    toast("Perfil actualizado");
  };
};
notifications = function () {
  const list = data.notices.filter((n) =>
    data.role === "creador"
      ? true
      : data.role === "negocio"
        ? n.audience === "negocio" && n.business === data.currentBusiness
        : (!n.audience || n.audience === "cliente") &&
          (!n.customerKey || n.customerKey === currentCustomer()),
  );
  modal(
    `<h2 style="margin-top:18px">Tus notificaciones</h2><p class="subtitle">${data.role === "negocio" ? "Citas, pagos y avisos de tu negocio." : "Confirmaciones e invitaciones para ti."}</p>${
      list.length
        ? list
            .slice(0, 15)
            .map(
              (n) =>
                `<div class="list-item"><div>${icon("bell")}</div><div><h3>${esc(n.title)}</h3><p>${esc(n.text)}</p></div></div>`,
            )
            .join("")
        : '<p class="notice">No hay avisos por ahora.</p>'
    }<button class="text-link" onclick="requestNotifications()">Activar permiso de notificaciones</button>${data.role === "cliente" ? '<div class="box" style="margin-top:16px"><h3>Invitación por cercanía</h3><p class="mini-note">Simulación. No rastrea tu ubicación con la PWA cerrada.</p><button class="secondary" onclick="simulateInvite()">Probar invitación</button></div>' : ""}`,
  );
};
function integrationCards() {
  return `<div class="plan-grid"><div class="plan-step"><strong>WhatsApp Business</strong><p>Pendiente de conectar un número y las plantillas del servicio. La cola está preparada; ningún recordatorio ni aviso de deuda se envía por sí solo.</p></div><div class="plan-step"><strong>Calendarios</strong><p>Disponible: enlace para guardar en Google Calendar y archivo .ics para iPhone. La sincronización automática necesita autorización de la cuenta.</p></div><div class="plan-step"><strong>Usuarios y analítica</strong><p>Perfiles y métricas locales disponibles. Pendiente: autenticación, permisos seguros y base de datos compartida.</p></div><div class="plan-step"><strong>Cobranza automática</strong><p>Reglas de corte, atraso y suspensión verificables con reloj de prueba. Pendiente: ejecución programada en servidor cuando nadie tenga la aplicación abierta.</p></div></div>`;
}
function integrationStatus() {
  modal(
    `<h2 style="margin:18px 0 24px">Estado de conexiones</h2>${integrationCards()}<p class="notice">Esta versión sigue siendo un prototipo. El selector permite revisar las tres vistas y no protege datos ni operaciones como un sistema con cuentas reales.</p>`,
  );
}
route = function () {
  closeModal();
  runBilling();
  const [r, id, i] = location.hash.replace(/^#\/?/, "").split("/");
  if (r === "admin") {
    if (data.role !== "creador") {
      switchRole("creador");
      return;
    }
    admin(id || "resumen");
  } else if (r === "negocio-panel") {
    if (data.role !== "negocio") {
      switchRole("negocio");
      return;
    }
    businessDashboard(id || "resumen");
  } else oldRoute();
  window.scrollTo(0, 0);
};

data.loyaltyBalances = data.loyaltyBalances || {};
if (
  !Object.keys(data.loyaltyBalances).length &&
  Object.keys(data.stamps).length
)
  data.loyaltyBalances[browserId] = { ...data.stamps };
for (const a of data.bookings)
  if (a.customerKey === "legacy") a.customerKey = browserId;
function currentCustomer() {
  return data.currentUser || browserId;
}
function clientOwns(a) {
  return (a.customerKey || a.userId || browserId) === currentCustomer();
}
function balanceFor(key, id) {
  return data.loyaltyBalances[key]?.[id] || 0;
}
function contactClient(id) {
  const a = data.bookings.find((x) => x.id === id);
  if (a)
    openWhatsApp(
      a.phone,
      `Hola ${a.name}, te contactamos de ${a.businessName} por tu cita del ${a.date} a las ${a.time}. Mensaje de prueba.`,
    );
}
loyalty = function () {
  const businesses = data.businesses.filter((b) => b.reward);
  shell(
    `<span class="eyebrow">CADA VISITA CUENTA</span><h1>Tus lugares. Tus recompensas.</h1><p class="subtitle">Una tarjeta por negocio. Los sellos se añaden cuando el negocio confirma tu visita.</p><div class="grid">${businesses
      .map((b) => {
        const n = balanceFor(currentCustomer(), b.id);
        return `<div class="loyalty" style="background:${esc(b.bg)};color:${esc(b.fg)}"><span class="eyebrow" style="color:inherit">${esc(b.cat)}</span><h3>${esc(b.name)}</h3><div class="stamps">${Array.from({ length: b.goal }, (_, i) => `<span class="stamp ${i < n ? "filled" : ""}">${i < n ? icon("check") : i + 1}</span>`).join("")}</div><p style="color:inherit;opacity:.8">${n} de ${b.goal} visitas · ${esc(b.reward)}</p>${n >= b.goal ? '<span class="badge" style="color:#075b41">Recompensa disponible</span>' : `<a class="secondary" href="#/negocio/${b.id}">${isBlocked(b) ? "Ver disponibilidad" : "Reservar una visita"}</a>`}</div>`;
      })
      .join(
        "",
      )}</div><p class="notice" style="margin-top:25px">Los sellos pertenecen a tu perfil de prueba. Si navegas como invitado, pertenecen a este dispositivo. Solo el negocio puede confirmar una visita o canjear una recompensa.</p>`,
    "fidelidad",
  );
};
function redeemCustomer(id, key) {
  const b = find(id);
  if (
    !b ||
    data.role === "cliente" ||
    (data.role === "negocio" && id !== data.currentBusiness) ||
    balanceFor(key, id) < b.goal
  )
    return;
  modal(
    `<h2 style="margin-top:18px">Canjear recompensa</h2><p class="subtitle">${esc(b.reward)} · ${esc(b.name)}. Se descontarán ${b.goal} sellos.</p><button class="primary full" onclick="doRedeemCustomer('${id}','${key}')">Confirmar canje</button>`,
  );
}
function doRedeemCustomer(id, key) {
  const b = find(id);
  if (
    !b ||
    data.role === "cliente" ||
    (data.role === "negocio" && id !== data.currentBusiness) ||
    balanceFor(key, id) < b.goal
  )
    return;
  data.loyaltyBalances[key][id] -= b.goal;
  save();
  closeModal();
  data.role === "negocio" ? businessDashboard("fidelidad") : admin();
  toast("Recompensa canjeada");
}
const dashboardBeforeLoyalty = businessDashboard;
businessDashboard = function (tab = "resumen") {
  dashboardBeforeLoyalty(tab);
  if (tab !== "fidelidad") return;
  const b = find(data.currentBusiness),
    box = $(".content .box");
  if (!b.reward) return;
  const clients = new Map();
  for (const a of data.bookings.filter((a) => a.business === b.id)) {
    const key = a.customerKey || browserId;
    clients.set(key, a.name);
  }
  box.innerHTML = `<h2>Tarjetas de tus clientes</h2><p class="subtitle">${esc(b.reward)} · ${b.goal} visitas</p>${[...clients].map(([key, name]) => `<div class="list-item"><div style="flex:1"><h3>${esc(name)}</h3><p>${balanceFor(key, b.id)} sellos acumulados</p></div>${balanceFor(key, b.id) >= b.goal ? `<button class="secondary" onclick="redeemCustomer('${b.id}','${key}')">Canjear</button>` : '<span class="status">En progreso</span>'}</div>`).join("") || '<p class="muted">Completa una cita para iniciar una tarjeta.</p>'}<button class="text-link" style="margin-top:22px" onclick="editBusiness('${b.id}')">Configurar recompensa</button>`;
};

function toggleNewBusinessFields() {
  const fresh = $("#rbusiness").value === "new";
  $("#newbusinessfields").style.display = fresh ? "block" : "none";
  for (const id of [
    "newbusinessname",
    "newbusinessservice",
    "newbusinessprice",
    "newbusinessduration",
  ])
    $("#" + id).required = fresh;
}
favorite = function (id) {
  data.favorites = data.favorites.includes(id)
    ? data.favorites.filter((x) => x !== id)
    : [...data.favorites, id];
  save();
  if ($("#results")) results();
  else if (data.role === "negocio") businessDashboard("imagen");
  toast(
    data.favorites.includes(id)
      ? "Guardado en favoritos"
      : "Eliminado de favoritos",
  );
};
runBilling();
save();
route();
if (!data.onboarded) setTimeout(onboarding, 350);
