"use strict";
const $ = (s) => document.querySelector(s);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const paths = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  home: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-12 5h3"/>',
  gift: '<rect x="3" y="9" width="18" height="4" rx="1"/><path d="M5 13v8h14v-8M12 9v12"/><path d="M12 9C3 9 5 1 9 4l3 5c9 0 7-8 3-5l-3 5"/>',
  heart:
    '<path d="M20 5c-3-3-6-1-8 1-2-2-5-4-8-1-4 4 1 9 8 15 7-6 12-11 8-15Z"/>',
  bell: '<path d="M5 16h14l-2-3V9a5 5 0 0 0-10 0v4l-2 3Zm5 4h4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  scissors:
    '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="m8 8 12 12M8 16 20 4M12 12l2-2"/>',
  spark:
    '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/>',
  medical: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z"/>',
  settings:
    '<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  share: '<path d="M12 16V3m-5 5 5-5 5 5M5 12v8h14v-8"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  phone: '<path d="M7 3H3c-1 8 10 19 18 18v-4l-5-2-2 2-7-7 2-2-2-5Z"/>',
  bag: '<path d="M4 7h16v14H4ZM8 7V5a4 4 0 0 1 8 0v2"/>',
};
const icon = (n) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[n] || paths.spark}</svg>`;
const categories = [
  "Todos",
  "Barberías",
  "Belleza y uñas",
  "Spa",
  "Consultorios",
];
const categoryIcon = (c) =>
  c === "Barberías"
    ? "scissors"
    : c === "Consultorios"
      ? "medical"
      : c === "Todos"
        ? "home"
        : "spark";
const seed = [
  {
    id: "distrito-barber",
    name: "Distrito Barber",
    cat: "Barberías",
    tag: "DB",
    bg: "#172823",
    fg: "#ddc7a0",
    address: "Zona Centro · Navojoa",
    description:
      "Cortes con carácter. Un espacio para cuidar tu estilo y tomarte un momento para ti.",
    staff: ["Álex", "Diego"],
    services: [
      { name: "Corte de cabello", price: 180, duration: 30 },
      { name: "Corte + diseño de barba", price: 280, duration: 60 },
      { name: "Afeitado clásico", price: 150, duration: 30 },
    ],
    reward: "Un corte de cortesía",
    goal: 6,
    phone: "",
  },
  {
    id: "aura-nail-studio",
    name: "Aura Nail Studio",
    cat: "Belleza y uñas",
    tag: "aura",
    bg: "#eadfdc",
    fg: "#6c4646",
    address: "Zona Norte · Navojoa",
    description:
      "Uñas, color y detalles que hablan de ti. Elige tu servicio y reserva un espacio para consentirte.",
    staff: ["Valeria", "Mariana"],
    services: [
      { name: "Manicure con gel", price: 300, duration: 60 },
      { name: "Uñas acrílicas", price: 480, duration: 90 },
      { name: "Pedicure", price: 350, duration: 60 },
    ],
    reward: "20% en tu próximo manicure",
    goal: 5,
    phone: "",
  },
  {
    id: "equilibrio-spa",
    name: "Equilibrio Spa",
    cat: "Spa",
    tag: "eq.",
    bg: "#dbe8de",
    fg: "#365a43",
    address: "Zona Sur · Navojoa",
    description:
      "Haz una pausa. Tratamientos pensados para relajarte y recuperar tu bienestar.",
    staff: ["Sofía"],
    services: [
      { name: "Masaje relajante", price: 550, duration: 60 },
      { name: "Limpieza facial", price: 450, duration: 60 },
      { name: "Ritual de relajación", price: 850, duration: 90 },
    ],
    reward: "15% en un masaje relajante",
    goal: 5,
    phone: "",
  },
  {
    id: "norte-barbershop",
    name: "Norte Barbershop",
    cat: "Barberías",
    tag: "N.",
    bg: "#15191a",
    fg: "#f2f1ea",
    address: "Zona Norte · Navojoa",
    description:
      "Tu próximo look empieza aquí. Atención personalizada y cortes para cada estilo.",
    staff: ["Luis", "Marco"],
    services: [
      { name: "Corte de cabello", price: 160, duration: 30 },
      { name: "Corte + barba", price: 250, duration: 60 },
    ],
    reward: "Un diseño de barba de cortesía",
    goal: 6,
    phone: "",
  },
  {
    id: "lumina-beauty",
    name: "Lúmina Beauty",
    cat: "Belleza y uñas",
    tag: "Lú",
    bg: "#30323f",
    fg: "#e7d8f8",
    address: "Zona Centro · Navojoa",
    description:
      "Dale a tu cabello ese cambio que estás buscando. Reserva tiempo para tu mejor versión.",
    staff: ["Daniela"],
    services: [
      { name: "Corte y peinado", price: 280, duration: 60 },
      { name: "Tratamiento capilar", price: 500, duration: 90 },
    ],
    reward: "Un tratamiento con 25% de descuento",
    goal: 5,
    phone: "",
  },
  {
    id: "consulta-integral",
    name: "Consulta Integral",
    cat: "Consultorios",
    tag: "ci+",
    bg: "#dfecea",
    fg: "#245754",
    address: "Zona Centro · Navojoa",
    description:
      "Agenda tu consulta de forma sencilla. Para una urgencia, acude a los servicios de emergencia.",
    staff: ["Profesional de ejemplo"],
    services: [
      { name: "Consulta general", price: 400, duration: 30 },
      { name: "Consulta de seguimiento", price: 300, duration: 30 },
    ],
    reward: null,
    goal: 0,
    phone: "",
  },
];
let data;
try {
  data = JSON.parse(localStorage.getItem("jalo-demo-v1"));
} catch {}
if (!data || !Array.isArray(data.businesses))
  data = {
    businesses: seed,
    bookings: [],
    favorites: [],
    profile: { name: "", phone: "", invites: false },
    stamps: {},
    notices: [],
  };
let save = () => {
  try {
    localStorage.setItem("jalo-demo-v1", JSON.stringify(data));
    return true;
  } catch {
    toast("No se pudo guardar. Revisa el espacio disponible de tu navegador.");
    return false;
  }
};
let activeCategory = "Todos",
  query = "",
  onlyFav = false,
  sort = "name",
  selectedTime = "",
  installEvent;
const money = (v) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(v);
const find = (id) => data.businesses.find((b) => b.id === id);
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Hermosillo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const prettyDate = (d) =>
  new Date(d + "T12:00:00").toLocaleDateString("es-MX", {
    weekday: "short",
    day: "numeric",
    month: "long",
  });
const minutes = (t) => Number(t.split(":")[0]) * 60 + Number(t.split(":")[1]);
function toast(t) {
  $("#toast").textContent = t;
  $("#toast").classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $("#toast").classList.remove("show"), 4200);
}
function modal(html) {
  $("#modal").innerHTML =
    `<div class="modal-head"><span class="eyebrow">JALO</span><button class="icon-button" onclick="closeModal()" aria-label="Cerrar">${icon("close")}</button></div>${html}`;
  $("#modal").showModal();
}
function closeModal() {
  $("#modal").close();
}
const nav = [
  ["", "home", "Explorar"],
  ["citas", "calendar", "Mis citas"],
  ["fidelidad", "gift", "Mis tarjetas"],
  ["favoritos", "heart", "Favoritos"],
  ["admin", "settings", "Administrar"],
];
function shell(body, active = "") {
  const navHTML = nav
    .map(
      ([r, i, n]) =>
        `<a class="nav-link ${r === active ? "active" : ""}" href="#/${r}">${icon(i)}${n}</a>`,
    )
    .join("");
  $("#app").innerHTML =
    `<div class="layout"><aside class="sidebar"><a class="brand" href="#/"><img class="brand-logo" src="logo-jalo.png" alt="JALO"></a><div class="city">Navojoa, Sonora</div><nav aria-label="Principal">${navHTML}</nav><div class="sidebar-foot"><span class="demo-pill">PROTOTIPO INTERACTIVO</span><div>Tu ciudad.<br>Tu próximo lugar favorito.</div><p class="small">Negocios y precios ficticios.<br>Datos guardados en este dispositivo.</p></div></aside><main class="main"><header class="topbar"><span class="crumb">Navojoa <span style="margin:0 10px">/</span> ${nav.find((n) => n[0] === active)?.[2] || "Tu próximo lugar"}</span><a class="brand mobile-brand" href="#/"><img class="brand-logo" src="logo-jalo.png" alt="JALO"></a><div class="top-actions"><span class="demo-top">Demostración · datos locales</span><button class="icon-button" onclick="notifications()" aria-label="Notificaciones">${icon("bell")}</button><a class="icon-button avatar" href="#/perfil" aria-label="Mi perfil">${data.profile.name ? esc(data.profile.name.slice(0, 1).toUpperCase()) : icon("user")}</a></div></header><div class="content">${body}</div></main><nav class="bottomnav" aria-label="Navegación móvil">${nav.map(([r, i, n]) => `<a href="#/${r}" class="${active === r ? "active" : ""}">${icon(i)}<span>${n.replace("Mis ", "")}</span></a>`).join("")}</nav></div>`;
}
function brandContent(b) {
  return b.logo
    ? `<img src="${esc(b.logo)}" alt="Logo de ${esc(b.name)}" class="business-logo">`
    : `<span class="monogram">${esc(b.tag)}</span>`;
}
function brandStyle(b) {
  return `--b:${esc(b.bg)};--t:${esc(b.fg)}`;
}
function card(b) {
  return `<article class="card"><div class="brand-panel" style="${brandStyle(b)}">${brandContent(b)}<span class="panel-label">${esc(b.cat)}</span><button class="favorite ${data.favorites.includes(b.id) ? "selected" : ""}" onclick="favorite('${b.id}')" aria-label="${data.favorites.includes(b.id) ? "Quitar de" : "Añadir a"} favoritos" aria-pressed="${data.favorites.includes(b.id)}">${icon("heart")}</button></div><div class="card-body"><span class="card-type">${esc(b.cat.toUpperCase())}</span><h3><a href="#/negocio/${b.id}">${esc(b.name)}</a></h3><div class="card-meta">${icon("pin")}${esc(b.address)}</div><div class="card-footer"><span class="price">Desde <strong>${money(Math.min(...b.services.map((s) => s.price)))}</strong></span><a class="text-link" href="#/negocio/${b.id}">Ver y reservar</a></div></div></article>`;
}
function home(favs = false) {
  onlyFav = favs;
  shell(
    `<div class="heading"><div><span class="eyebrow">DESCUBRE NAVOJOA</span><h1>${favs ? "Tus lugares favoritos." : "Encuentra tu próximo lugar."}</h1></div><span class="badge">${icon("pin")} Navojoa, Sonora</span></div><p class="subtitle">Explora, elige y reserva. Tu próxima visita empieza aquí.</p><form class="searchbar" id="searchform">${icon("search")}<input type="search" id="search" placeholder="Busca un negocio, servicio o especialidad" value="${esc(query)}" aria-label="Buscar negocios"><button class="primary"><span>Buscar</span>${icon("search")}</button></form><div class="categories">${[...new Set([...categories, ...data.businesses.map((b) => b.cat)])].map((c) => `<button class="chip ${c === activeCategory ? "active" : ""}" data-category="${esc(c)}">${icon(categoryIcon(c))}${esc(c)}</button>`).join("")}</div><div class="section-head"><h2>${favs ? "Guardados para tu próxima visita" : "Lugares para ti"} <span id="count" class="muted"></span></h2><select id="sort" aria-label="Ordenar resultados" style="width:auto;font-size:14px;padding:8px"><option value="name">Nombre A–Z</option><option value="price">Menor precio</option></select></div><div class="grid" id="results"></div><div class="promo"><div class="promo-left"><div class="stamp-icon">${icon("gift")}</div><div><h3>Volver también tiene recompensa.</h3><p>Guarda tus tarjetas y descubre los beneficios de tus lugares favoritos.</p></div></div><a class="secondary" href="#/fidelidad">Mis tarjetas</a></div>`,
    favs ? "favoritos" : "",
  );
  $("#sort").value = sort;
  $("#search").addEventListener("input", (e) => {
    query = e.target.value;
    results();
  });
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
  $("#sort").onchange = (e) => {
    sort = e.target.value;
    results();
  };
  results();
}
const normalized = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
function results() {
  let list = data.businesses.filter(
    (b) =>
      (!onlyFav || data.favorites.includes(b.id)) &&
      (activeCategory === "Todos" || b.cat === activeCategory) &&
      normalized(
        [b.name, b.cat, ...b.services.map((s) => s.name)].join(" "),
      ).includes(normalized(query)),
  );
  list.sort(
    sort === "price"
      ? (a, b) =>
          Math.min(...a.services.map((s) => s.price)) -
          Math.min(...b.services.map((s) => s.price))
      : (a, b) => a.name.localeCompare(b.name, "es"),
  );
  $("#count").textContent = `· ${list.length} negocios`;
  $("#results").innerHTML = list.length
    ? list.map(card).join("")
    : '<div class="empty">No hay negocios con estos filtros.<br><button class="text-link" onclick="clearFilters()">Ver todos los negocios</button></div>';
}
function clearFilters() {
  query = "";
  activeCategory = "Todos";
  home(onlyFav);
}
function favorite(id) {
  data.favorites = data.favorites.includes(id)
    ? data.favorites.filter((x) => x !== id)
    : [...data.favorites, id];
  save();
  results();
  toast(
    data.favorites.includes(id)
      ? "Guardado en tus favoritos"
      : "Eliminado de favoritos",
  );
}
function business(id) {
  const b = find(id);
  if (!b) return notFound();
  if (isBlocked(b)) return blockedBusiness(b);
  trackBusinessView(b);
  shell(
    `<a class="text-link" href="#/">Volver a explorar</a><div class="detail-banner" style="${brandStyle(b)}">${brandContent(b)}<div><span class="eyebrow" style="color:inherit">${esc(b.cat)} · NEGOCIO DE EJEMPLO</span><h1>${esc(b.name)}</h1><p>${esc(b.description)}</p></div></div><div class="detail-layout"><div class="box"><div class="section-head"><h2>Elige tu servicio</h2><button class="secondary small" onclick="shareBusiness('${id}')">${icon("share")} Compartir</button></div><p class="muted">Selecciona un servicio para ver los horarios disponibles.</p>${b.services.map((s, i) => `<div class="service"><div><h3>${esc(s.name)}</h3><p>${s.duration} min · ${money(s.price)}</p></div><a class="primary" style="background:${esc(b.cat === "Barberías" ? "#183e30" : "#007f5c")}" href="#/reservar/${id}/${i}">Reservar</a></div>`).join("")}</div><div><div class="box"><h2>Planea tu visita</h2><div class="info-line">${icon("pin")} ${esc(b.address)}</div><div class="info-line">${icon("clock")} Lunes a sábado · 9:00–19:00<br>Horario de demostración</div><div class="info-line">${icon("bag")} Pago en efectivo al llegar</div><div class="info-line">${icon("user")} ${esc(b.staff.join(" · "))}</div><p class="notice">Los nombres, ubicaciones y servicios de esta demostración son ficticios. Las citas no llegan a un negocio real.</p></div>${b.reward ? `<div class="loyalty"><span class="eyebrow" style="color:#7ce4b5">TU VISITA CUENTA</span><h3>${esc(b.reward)}</h3><p>Después de ${b.goal} visitas completadas. Cada negocio tiene su propia tarjeta.</p><a href="#/fidelidad" class="text-link" style="color:#7ce4b5">Ver mi tarjeta</a></div>` : ""}</div></div>`,
  );
}
async function shareBusiness(id) {
  const url = location.origin + location.pathname + "#/negocio/" + id;
  try {
    await navigator.clipboard.writeText(url);
    toast("Enlace directo copiado");
  } catch {
    modal(
      `<h2>Enlace directo</h2><p>Compártelo para entrar directamente al negocio.</p><input readonly value="${esc(url)}" onclick="this.select()">`,
    );
  }
}
function timeAvailable(b, staff, date, time, duration) {
  const start = minutes(time);
  if (start + duration > 19 * 60) return false;
  if (new Date(date + "T12:00:00").getDay() === 0) return false;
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
}
function book(id, i) {
  const b = find(id),
    s = b?.services[Number(i)];
  if (!s) return notFound();
  if (isBlocked(b)) return blockedBusiness(b);
  selectedTime = "";
  shell(
    `<a class="text-link" href="#/negocio/${id}">Volver a ${esc(b.name)}</a><div class="heading"><div><span class="eyebrow">TU PRÓXIMA VISITA</span><h1>Reserva un momento para ti.</h1></div></div><p class="subtitle">${esc(b.name)} · ${esc(s.name)}</p><div class="detail-layout"><form class="box" id="bookform"><div class="steps"><span>1. Servicio</span><span>2. Horario</span><span>3. Confirmar</span></div><div class="row"><div><label for="staff">Profesional</label><select id="staff">${b.staff.map((x) => `<option>${esc(x)}</option>`).join("")}</select></div><div><label for="date">Fecha</label><input id="date" type="date" required min="${today()}" value="${today()}"></div></div><label>Horarios disponibles</label><div id="slots" class="slots"></div><div class="row"><div><label for="client">Tu nombre</label><input id="client" autocomplete="name" required maxlength="80" placeholder="Nombre y apellido" value="${esc(data.profile.name)}"></div><div><label for="clientphone">Teléfono</label><input id="clientphone" type="tel" autocomplete="tel" required pattern="[0-9 +()\-]{10,20}" title="Ingresa entre 10 y 20 caracteres de tu número telefónico" placeholder="10 dígitos" value="${esc(data.profile.phone)}"></div></div><label for="notes">¿Algo que quieras pedir? <span class="muted">Opcional</span></label><textarea id="notes" maxlength="500" placeholder="Por ejemplo: me gustaría un corte con degradado."></textarea><p class="notice">Se confirma al reservar. El pago queda pendiente para realizarlo en efectivo en el local. Esta reserva es de prueba y solo se guarda en este dispositivo.</p><label class="profile-check"><input type="checkbox" id="whatsappconsent"><span>Quiero recibir confirmación y recordatorios de esta cita por WhatsApp.</span></label><button class="primary full" type="submit">Confirmar cita · ${money(s.price)}</button></form><div><div class="box"><h2>Tu reserva</h2><div class="brand-panel" style="height:130px;border-radius:12px;${brandStyle(b)}">${brandContent(b)}</div><h3>${esc(b.name)}</h3><div class="info-line">${icon("scissors")} ${esc(s.name)}</div><div class="info-line">${icon("clock")} ${s.duration} minutos</div><div class="service"><span>Total a pagar en el local</span><strong>${money(s.price)}</strong></div><p class="muted">Sin cobro en línea.</p></div></div></div>`,
  );
  const refresh = () => {
    selectedTime = "";
    const date = $("#date").value,
      staff = $("#staff").value;
    if (!date || date < today()) {
      $("#slots").innerHTML = '<p class="muted">Elige una fecha válida.</p>';
      return;
    }
    const ts = [];
    for (let m = 540; m < 1140; m += 30)
      ts.push(
        `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`,
      );
    $("#slots").innerHTML = ts
      .map(
        (t) =>
          `<button type="button" class="slot" data-time="${t}" ${timeAvailable(b, staff, date, t, s.duration) ? "" : "disabled"}>${t}</button>`,
      )
      .join("");
    if (!ts.some((t) => timeAvailable(b, staff, date, t, s.duration)))
      $("#slots").innerHTML =
        '<p class="muted" style="grid-column:1/-1">No hay horarios disponibles. Elige otra fecha o profesional.</p>';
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
  $("#bookform").onsubmit = (e) => {
    e.preventDefault();
    const date = $("#date").value,
      staff = $("#staff").value;
    if (!selectedTime) return toast("Selecciona un horario disponible");
    if (
      date < today() ||
      !timeAvailable(b, staff, date, selectedTime, s.duration)
    )
      return toast("Ese horario ya no está disponible. Elige otro.");
    const name = $("#client").value.trim(),
      phone = $("#clientphone").value.trim();
    if (!name || phone.replace(/\D/g, "").length < 10)
      return toast("Revisa tu nombre y teléfono");
    if (isBlocked(b))
      return toast("Este negocio no está disponible para nuevas reservas");
    const appointment = {
      id: crypto.randomUUID(),
      business: id,
      businessName: b.name,
      service: s.name,
      price: s.price,
      duration: s.duration,
      date,
      time: selectedTime,
      staff,
      name,
      phone,
      notes: $("#notes").value.trim(),
      status: "confirmada",
    };
    data.bookings.unshift(appointment);
    data.notices.unshift({
      title: "Cita confirmada",
      customerKey: data.currentUser || browserId,
      text: `${b.name} · ${prettyDate(date)} · ${selectedTime}`,
    });
    appointment.createdAt = new Date().toISOString();
    appointment.gender = data.profile.gender || "Sin especificar";
    appointment.colony = data.profile.colony || "Sin especificar";
    appointment.userId = data.currentUser || null;
    appointment.customerKey = data.currentUser || browserId;
    appointment.whatsappConsent = $("#whatsappconsent")?.checked || false;
    queueReminders(appointment);
    if (save()) location.hash = "/confirmacion/" + appointment.id;
  };
}
function confirm(id) {
  const a = data.bookings.find((x) => x.id === id);
  if (!a) return notFound();
  const b = find(a.business);
  shell(
    `<div style="max-width:700px;margin:25px auto"><div class="box"><div class="stamp-icon">${icon("check")}</div><h1>Tu cita está confirmada.</h1><p class="subtitle">Ya tienes un espacio en ${esc(a.businessName)}.</p><div class="success"><strong>${esc(a.service)}</strong><br>${prettyDate(a.date)} · ${a.time}<br>Con ${esc(a.staff)}</div><div class="info-line">${icon("user")} ${esc(a.name)}</div><div class="service"><span>Pago pendiente · efectivo en el local</span><strong>${money(a.price)}</strong></div>${a.notes ? `<p class="notice">Tu solicitud: ${esc(a.notes)}</p>` : ""}<p class="notice">Cita de demostración. Abrir WhatsApp prepara el mensaje; debes pulsar enviar. ${b?.phone ? "Se usará el número configurado para este negocio." : "Configura el WhatsApp del negocio en Administrar para probar el envío."}</p><button class="primary full" onclick="whatsapp('${id}')">${icon("phone")} Compartir cita por WhatsApp</button><a class="secondary full" href="#/citas" style="margin-top:12px">Ver mis citas</a></div></div>`,
    "citas",
  );
}
function whatsapp(id) {
  const a = data.bookings.find((x) => x.id === id),
    b = find(a?.business);
  if (!a || !b) return;
  const phone = b.phone.replace(/\D/g, "");
  if (!phone)
    return modal(
      '<h2>Configura el WhatsApp del negocio</h2><p class="subtitle">Añade un número con código de país en el panel de administración. El prototipo no utiliza números ficticios para enviar mensajes.</p><a class="primary full" href="#/admin" onclick="closeModal()">Configurar negocio</a>',
    );
  const text = `Hola, soy ${a.name}. Comparto mi cita DE PRUEBA en ${b.name}:\n${a.service}\n${prettyDate(a.date)} a las ${a.time}, con ${a.staff}.\nPago pendiente en efectivo: ${money(a.price)}.${a.notes ? "\nSolicitud: " + a.notes : ""}\nEsta cita fue creada en el prototipo JALO.`;
  window.open(
    `https://wa.me/${phone}?text=${encodeURIComponent(text)}`,
    "_blank",
    "noopener,noreferrer",
  );
}
function appointments() {
  shell(
    `<span class="eyebrow">TU AGENDA</span><h1>Mis citas</h1><p class="subtitle">Tus próximas visitas, en un solo lugar.</p><div class="box">${data.bookings.length ? data.bookings.map((a) => `<div class="list-item"><div class="stamp-icon">${icon("calendar")}</div><div style="flex:1"><h3>${esc(a.businessName)}</h3><p>${esc(a.service)} · ${prettyDate(a.date)} · ${a.time}</p><p>${esc(a.staff)} · ${money(a.price)} · ${a.status === "completada" ? "Pagado en el local" : "Pago pendiente en efectivo"}</p><span class="status ${a.status === "cancelada" ? "cancelled" : ""}">${esc(a.status)}</span><div style="margin-top:8px">${a.status === "confirmada" ? `<button class="text-link" onclick="whatsapp('${a.id}')">WhatsApp</button> <button class="text-link danger" style="margin-left:14px" onclick="cancelBooking('${a.id}')">Cancelar</button>` : ""}</div></div></div>`).join("") : '<div class="empty">Aún no tienes citas.<br><a class="text-link" href="#/">Encuentra tu próximo lugar</a></div>'}</div>`,
    "citas",
  );
}
function cancelBooking(id) {
  modal(
    `<h2>¿Cancelar esta cita?</h2><p class="subtitle">El horario volverá a estar disponible en la demostración.</p><button class="primary full" onclick="doCancel('${id}')">Sí, cancelar cita</button><button class="secondary full" style="margin-top:10px" onclick="closeModal()">Conservar mi cita</button>`,
  );
}
function doCancel(id) {
  const a = data.bookings.find((x) => x.id === id);
  if (a?.status === "confirmada") {
    a.status = "cancelada";
    save();
  }
  closeModal();
  appointments();
  toast("Cita cancelada");
}
function loyalty() {
  const businesses = data.businesses.filter((b) => b.reward);
  shell(
    `<span class="eyebrow">CADA VISITA CUENTA</span><h1>Mis tarjetas</h1><p class="subtitle">Una tarjeta por negocio. Los sellos se suman al completar tus visitas.</p><div class="grid">${businesses
      .map((b) => {
        const n = data.stamps[b.id] || 0;
        return `<div class="loyalty" style="background:${esc(b.bg)};color:${esc(b.fg)}"><span class="eyebrow" style="color:inherit">${esc(b.cat)}</span><h3>${esc(b.name)}</h3><div class="stamps">${Array.from({ length: b.goal }, (_, i) => `<span class="stamp ${i < n ? "filled" : ""}">${i < n ? icon("check") : i + 1}</span>`).join("")}</div><p style="color:inherit;opacity:.8">${Math.min(n, b.goal)} de ${b.goal} visitas · ${esc(b.reward)}</p>${n >= b.goal ? '<span class="badge" style="color:#075b41">Recompensa disponible</span>' : `<a class="secondary" href="#/negocio/${b.id}">Reservar una visita</a>`}</div>`;
      })
      .join(
        "",
      )}</div><p class="notice" style="margin-top:25px">Para probar los sellos, crea una cita y márcala como completada desde Administrar. Canjear una recompensa requiere la validación del negocio.</p>`,
    "fidelidad",
  );
}
function profile() {
  shell(
    `<div style="max-width:660px"><span class="eyebrow">A TU MANERA</span><h1>Mi perfil</h1><p class="subtitle">Explorar es libre. Guardar tus datos facilita tu próxima reserva.</p><form id="profileform" class="box"><label for="pname">Nombre</label><input id="pname" maxlength="80" autocomplete="name" value="${esc(data.profile.name)}"><label for="pphone">Teléfono</label><input type="tel" id="pphone" autocomplete="tel" value="${esc(data.profile.phone)}"><label class="profile-check"><input type="checkbox" id="invites" ${data.profile.invites ? "checked" : ""}><span>Quiero recibir invitaciones de negocios que he visitado. Puedo desactivar esta opción cuando quiera.</span></label><p class="notice">El perfil se guarda en este navegador. Esta versión no tiene inicio de sesión ni sincronización entre dispositivos.</p><button class="primary full">Guardar perfil</button></form><div class="box"><h2>Lleva JALO contigo</h2><p class="muted">Instálala desde el menú de tu navegador o desde Compartir → Agregar a inicio en iPhone.</p><button class="secondary" onclick="install()">Instalar aplicación</button></div></div>`,
  );
  $("#profileform").onsubmit = (e) => {
    e.preventDefault();
    data.profile = {
      name: $("#pname").value.trim(),
      phone: $("#pphone").value.trim(),
      invites: $("#invites").checked,
    };
    if (save()) toast("Perfil actualizado");
  };
}
function notifications() {
  modal(
    `<h2>Tus notificaciones</h2><p class="subtitle">Confirmaciones e invitaciones.</p>${
      data.notices.length
        ? data.notices
            .slice(0, 12)
            .map(
              (n) =>
                `<div class="list-item"><div>${icon("bell")}</div><div><h3>${esc(n.title)}</h3><p>${esc(n.text)}</p></div></div>`,
            )
            .join("")
        : '<p class="notice">Cuando reserves una cita, verás aquí tu confirmación.</p>'
    }<div class="box" style="margin-top:20px;padding:16px"><h3 style="margin-top:0">Una invitación para volver</h3><p class="muted">Prueba cómo se vería un mensaje por cercanía. Es una simulación; no rastrea tu ubicación ni activa avisos en segundo plano.</p><button class="secondary full" onclick="simulateInvite()">Probar invitación</button></div>`,
  );
}
function simulateInvite() {
  if (!data.profile.invites) {
    closeModal();
    location.hash = "/perfil";
    return toast("Activa las invitaciones en tu perfil para probarlas");
  }
  const visited = data.bookings.find(
    (a) =>
      a.status === "completada" &&
      clientOwns(a) &&
      find(a.business)?.cat !== "Consultorios",
  );
  if (!visited)
    return toast("Completa primero una visita de prueba en Administrar");
  const text = `¡Qué gusto tenerte cerca! En ${visited.businessName} nos encantaría verte de nuevo. ¿Te regalamos un momento para ti?`;
  data.notices.unshift({ title: "Invitación de ejemplo", text });
  save();
  closeModal();
  modal(
    `<span class="eyebrow">SIMULACIÓN DE JALONÍA</span><h2 style="margin-top:12px">Un gusto volver a verte.</h2><p class="subtitle">${esc(text)}</p><a class="primary full" href="#/negocio/${visited.business}" onclick="closeModal()">Ver horarios</a>`,
  );
}
function admin() {
  shell(
    `<div class="heading"><div><span class="eyebrow">PANEL DEL CREADOR</span><h1>Todos tus negocios. Un solo lugar.</h1></div><button class="primary" onclick="editBusiness()">${icon("plus")} Añadir negocio</button></div><p class="subtitle">Personaliza cada espacio, administra citas y prueba las tarjetas de fidelidad.</p><div class="notice" style="margin-bottom:25px">Panel de demostración sin control de acceso. Las modificaciones solo se guardan en tu dispositivo. En la versión real, cada negocio accederá únicamente a su información.</div><div class="stats"><div class="stat"><span class="muted">Negocios</span><strong>${data.businesses.length}</strong></div><div class="stat"><span class="muted">Citas confirmadas</span><strong>${data.bookings.filter((x) => x.status === "confirmada").length}</strong></div><div class="stat"><span class="muted">Visitas completadas</span><strong>${data.bookings.filter((x) => x.status === "completada").length}</strong></div></div><div class="box"><h2>Negocios</h2><div class="table-wrap"><table><thead><tr><th>Negocio</th><th>Categoría</th><th>WhatsApp</th><th>Acciones</th></tr></thead><tbody>${data.businesses.map((b) => `<tr><td><strong>${esc(b.name)}</strong></td><td>${esc(b.cat)}</td><td>${b.phone ? esc(b.phone) : "Sin configurar"}</td><td><button class="text-link" onclick="editBusiness('${b.id}')">Editar</button> <button class="text-link" style="margin-left:14px" onclick="shareBusiness('${b.id}')">Enlace</button></td></tr>`).join("")}</tbody></table></div></div><div class="box"><h2>Agenda de los negocios</h2>${data.bookings.length ? `<div class="table-wrap"><table><thead><tr><th>Cliente / negocio</th><th>Servicio</th><th>Fecha</th><th>Estado</th><th>Acción</th></tr></thead><tbody>${data.bookings.map((a) => `<tr><td><strong>${esc(a.name)}</strong><br><span class="muted">${esc(a.businessName)}</span></td><td>${esc(a.service)}<br><span class="muted">${esc(a.staff)}</span></td><td>${esc(a.date)}<br>${a.time}</td><td><span class="status ${a.status === "cancelada" ? "cancelled" : ""}">${esc(a.status)}</span></td><td>${a.status === "confirmada" ? `<button class="text-link" onclick="complete('${a.id}')">Completar visita</button>` : "—"}</td></tr>`).join("")}</tbody></table></div>` : '<p class="muted">Crea una cita para probar la agenda y completar una visita.</p>'}</div><div class="box"><h2>Recompensas disponibles</h2>${
      data.businesses
        .filter((b) => b.reward && (data.stamps[b.id] || 0) >= b.goal)
        .map(
          (b) =>
            `<div class="list-item"><div><h3>${esc(b.name)}</h3><p>${esc(b.reward)}</p></div><button class="secondary" onclick="redeem('${b.id}')">Canjear</button></div>`,
        )
        .join("") ||
      '<p class="muted">Aparecerán cuando una tarjeta alcance su meta.</p>'
    }</div>`,
    "admin",
  );
}
function complete(id) {
  const a = data.bookings.find((x) => x.id === id);
  if (!a || a.status !== "confirmada") return;
  modal(
    `<h2>Completar visita de prueba</h2><p class="subtitle">Al confirmar, el pago se marcará como realizado en el local y se añadirá un sello si el negocio tiene tarjeta.</p><button class="primary full" onclick="doComplete('${id}')">Marcar como completada y pagada</button>`,
  );
}
function doComplete(id) {
  const a = data.bookings.find((x) => x.id === id);
  if (a?.status === "confirmada") {
    a.status = "completada";
    const b = find(a.business);
    if (b?.reward) data.stamps[b.id] = (data.stamps[b.id] || 0) + 1;
    save();
  }
  closeModal();
  admin();
  toast("Visita completada");
}
function redeem(id) {
  const b = find(id);
  if (!b?.reward || (data.stamps[id] || 0) < b.goal) return;
  modal(
    `<h2>Canjear recompensa</h2><p class="subtitle">${esc(b.reward)} · ${esc(b.name)}. Se descontarán ${b.goal} sellos de la tarjeta de prueba.</p><button class="primary full" onclick="doRedeem('${id}')">Confirmar canje</button>`,
  );
}
function doRedeem(id) {
  const b = find(id);
  if (b && (data.stamps[id] || 0) >= b.goal) {
    data.stamps[id] -= b.goal;
    save();
  }
  closeModal();
  admin();
  toast("Recompensa canjeada");
}
function editBusiness(id) {
  const b = find(id) || {
    name: "",
    cat: "Barberías",
    tag: "",
    bg: "#143b2e",
    fg: "#ffffff",
    address: "",
    description: "",
    phone: "",
    staff: [""],
    services: [{ name: "", price: 0, duration: 30 }],
    reward: "",
    goal: 6,
  };
  modal(
    `<h2 style="margin-top:12px">${id ? "Personalizar negocio" : "Nuevo negocio"}</h2><form id="businessform"><label for="bname">Nombre del negocio</label><input id="bname" required maxlength="80" value="${esc(b.name)}"><label for="bcat">Categoría</label><input id="bcat" list="cats" required maxlength="50" value="${esc(b.cat)}"><datalist id="cats">${categories
      .slice(1)
      .map((c) => `<option value="${esc(c)}">`)
      .join(
        "",
      )}</datalist><div class="row"><div><label for="btag">Firma o iniciales</label><input id="btag" required maxlength="6" value="${esc(b.tag)}" placeholder="DB"></div><div><label for="bcolor">Color de marca</label><input id="bcolor" type="color" value="${esc(b.bg)}" style="height:48px;padding:4px"></div></div><label for="blogo">Logotipo · opcional</label><input id="blogo" type="file" accept="image/png,image/jpeg,image/webp"><p class="muted">PNG, JPG o WebP. Máximo 1 MB. Sin archivo nuevo, se conserva el logo actual.</p><label for="baddress">Zona o dirección</label><input id="baddress" required maxlength="150" value="${esc(b.address)}"><label for="bdesc">Descripción</label><textarea id="bdesc" required maxlength="400">${esc(b.description)}</textarea><label for="bphone">WhatsApp del negocio · opcional</label><input type="tel" id="bphone" value="${esc(b.phone)}" placeholder="52 + número de 10 dígitos"><label for="bstaff">Profesionales · uno por línea</label><textarea id="bstaff" required>${esc(b.staff.join("\n"))}</textarea><label for="bservices">Servicios · uno por línea</label><p class="muted">Formato: Nombre | precio en MXN | duración en minutos</p><textarea id="bservices" required>${esc(b.services.map((s) => `${s.name} | ${s.price} | ${s.duration}`).join("\n"))}</textarea><label for="breward">Recompensa · opcional</label><input id="breward" maxlength="150" value="${esc(b.reward || "")}" placeholder="Un corte de cortesía"><label for="bgoal">Visitas para obtenerla</label><input id="bgoal" type="number" min="2" max="12" value="${b.goal || 6}"><p class="notice">Puedes crear nuevas categorías escribiendo su nombre. El horario del prototipo es lunes a sábado de 9:00 a 19:00. Puedes usar tu logotipo o las iniciales de tu marca.</p><button class="primary full">Guardar negocio</button></form>`,
  );
  $("#businessform").onsubmit = async (e) => {
    e.preventDefault();
    const services = $("#bservices")
      .value.trim()
      .split("\n")
      .map((line) => {
        const [name, price, duration, ...rest] = line
          .split("|")
          .map((x) => x.trim());
        return {
          name,
          price: Number(price),
          duration: Number(duration),
          bad: price === "" || duration === "" || rest.length > 0,
        };
      });
    if (
      !services.length ||
      services.some(
        (s) =>
          s.bad ||
          !s.name ||
          !Number.isFinite(s.price) ||
          s.price < 0 ||
          !Number.isFinite(s.duration) ||
          s.duration < 15 ||
          s.duration > 600,
      )
    )
      return toast(
        "Revisa los servicios: nombre | precio | minutos (15 a 600)",
      );
    const staff = [
      ...new Set(
        $("#bstaff")
          .value.split("\n")
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    ];
    if (!staff.length) return toast("Añade al menos un profesional");
    const phone = $("#bphone").value.replace(/\D/g, "");
    if (phone && (phone.length < 11 || phone.length > 15))
      return toast("Añade el código de país y un número válido");
    const bg = $("#bcolor").value;
    const rgb = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16));
    const fg =
      rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 150
        ? "#15392c"
        : "#ffffff";
    const name = $("#bname").value.trim();
    if (!name || !$("#bcat").value.trim() || !$("#btag").value.trim())
      return toast("Revisa los datos del negocio");
    const newId =
      id ||
      normalized(name)
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") +
        "-" +
        crypto.randomUUID().slice(0, 6);
    let logo = b.logo || "";
    const file = $("#blogo").files[0];
    if (file) {
      if (
        file.size > 1048576 ||
        !["image/png", "image/jpeg", "image/webp"].includes(file.type)
      )
        return toast("El logo debe ser PNG, JPG o WebP de máximo 1 MB");
      try {
        logo = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      } catch {
        return toast("No se pudo leer el logo");
      }
    }
    const updated = {
      logo,
      id: newId,
      name,
      cat: $("#bcat").value.trim(),
      tag: $("#btag").value.trim(),
      bg,
      fg,
      address: $("#baddress").value.trim(),
      description: $("#bdesc").value.trim(),
      staff,
      services: services.map(({ bad, ...s }) => s),
      phone,
      reward: $("#breward").value.trim() || null,
      goal: Number($("#bgoal").value),
    };
    if (id)
      data.businesses = data.businesses.map((x) => (x.id === id ? updated : x));
    else data.businesses.push(updated);
    if (save()) {
      closeModal();
      admin();
      toast(
        id
          ? "Negocio actualizado"
          : "Negocio creado: ya tiene su enlace propio",
      );
    }
  };
}
function notFound() {
  shell(
    '<div class="empty"><h1>No encontramos esta página</h1><a class="primary" href="#/">Volver a explorar</a></div>',
  );
}
function route() {
  closeModal();
  const [r, id, i] = location.hash.replace(/^#\/?/, "").split("/");
  if (r === "negocio") business(id);
  else if (r === "reservar") book(id, i);
  else if (r === "confirmacion") confirm(id);
  else if (r === "citas") appointments();
  else if (r === "fidelidad") loyalty();
  else if (r === "favoritos") home(true);
  else if (r === "perfil") profile();
  else if (r === "admin") admin();
  else if (!r) home();
  else notFound();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", () => route());
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvent = e;
});
async function install() {
  if (installEvent) {
    await installEvent.prompt();
    installEvent = null;
  } else
    toast("Usa el menú del navegador: Instalar aplicación o Agregar a inicio");
}
window.addEventListener("storage", (e) => {
  if (e.key === "jalo-demo-v1") {
    try {
      const incoming = JSON.parse(e.newValue);
      if (incoming?.businesses) data = incoming;
    } catch {}
    route();
  }
});
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("./sw.js").catch(() => {});
