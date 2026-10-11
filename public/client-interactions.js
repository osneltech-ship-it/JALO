"use strict";

/* =====================================================
   JALO · Fondo, catálogo y notificaciones superpuestas
   ===================================================== */

/* Fondo independiente del árbol visual de la aplicación */

const jaloFixedBackground = document.createElement("div");
jaloFixedBackground.id = "jalo-fixed-background";
jaloFixedBackground.hidden = true;
jaloFixedBackground.setAttribute("aria-hidden", "true");
document.body.prepend(jaloFixedBackground);

function jaloSyncBackground() {
  const visible = Boolean(document.querySelector(".client-layout"));

  if (jaloFixedBackground.hidden === visible) {
    jaloFixedBackground.hidden = !visible;
  }
}

new MutationObserver(jaloSyncBackground).observe(
  document.getElementById("app"),
  { childList: true, subtree: true }
);

jaloSyncBackground();

/* Catálogo: orden predeterminado por visualizaciones */

clientState.sort = "popular";

function jaloPopularityMap() {
  return new Map(
    (data.businessPopularity || []).map(row => [
      row.business_id,
      Number(row.views || 0),
    ])
  );
}

function jaloResetExploreState() {
  Object.assign(clientState, {
    search: "",
    category: "Todos",
    colony: "",
    min: "",
    max: "",
    open: false,
    sort: "popular",
    page: 1,
  });

  nearbyMode = false;
}

resetClientFilters = function () {
  jaloResetExploreState();
  clientHome();
};

clientResults = function () {
  const results = document.getElementById("clientresults");
  const count = document.getElementById("clientcount");

  if (!results || !count) return;

  let list = data.businesses.filter(b =>
    !isBlocked(b) &&
    (
      clientState.category === "Todos" ||
      b.cat === clientState.category
    ) &&
    normalized([
      b.name,
      b.cat,
      ...(b.services || []).map(service => service.name),
    ].join(" ")).includes(normalized(clientState.search)) &&
    normalized(b.address || "")
      .includes(normalized(clientState.colony))
  );

  if (!isGuest()) {
    list = list.filter(b =>
      (!clientState.open || businessIsOpen(b)) &&
      (
        !clientState.min ||
        (
          minPrice(b) !== null &&
          minPrice(b) >= Number(clientState.min)
        )
      ) &&
      (
        !clientState.max ||
        (
          minPrice(b) !== null &&
          minPrice(b) <= Number(clientState.max)
        )
      )
    );
  }

  if (nearbyMode && nearbyPosition) {
    list = list.filter(b =>
      b.lat != null &&
      b.lng != null &&
      kmBetween(nearbyPosition, b) <= radiusKm
    );
  }

  const popularity = jaloPopularityMap();

  const comparePopularity = (a, b) =>
    (popularity.get(b.id) || 0) -
    (popularity.get(a.id) || 0) ||
    String(a.id).localeCompare(String(b.id));

  list.sort((a, b) => {
    if (clientState.sort === "price") {
      return (
        (minPrice(a) ?? Infinity) -
        (minPrice(b) ?? Infinity)
      ) || comparePopularity(a, b);
    }

    if (clientState.sort === "distance" && nearbyPosition) {
      const distanceA = a.lat == null || a.lng == null
        ? Infinity
        : kmBetween(nearbyPosition, a);

      const distanceB = b.lat == null || b.lng == null
        ? Infinity
        : kmBetween(nearbyPosition, b);

      return (distanceA - distanceB) || comparePopularity(a, b);
    }

    return comparePopularity(a, b);
  });

  count.textContent = list.length + " resultados";

  if (!list.length) {
    results.innerHTML = `
      <div class="client-empty">
        ${icon("search")}
        <h3>No encontramos coincidencias</h3>
        <p>Prueba otra búsqueda o vuelve a explorar todos los negocios.</p>
        <button class="secondary" onclick="resetClientFilters()">
          Ver todos los negocios
        </button>
      </div>
    `;
    return;
  }

  results.innerHTML = list
    .slice(0, clientState.page * 12)
    .map(clientCard)
    .join("");

  if (list.length > clientState.page * 12) {
    results.insertAdjacentHTML("beforeend", `
      <button class="secondary load-more"
        onclick="clientState.page++;clientResults()">
        Ver más negocios
      </button>
    `);
  }

  // Conserva la identificación visual de publicidad pagada.
  const sponsored = typeof workflowState !== "undefined"
    ? workflowState.sponsored
    : null;

  if (sponsored) {
    results.querySelectorAll(".market-card").forEach(card => {
      const link = card.querySelector(".market-cover");
      const id = link?.getAttribute("href")?.split("/").pop();

      if (id && sponsored.has(id)) {
        card.classList.add("wf-sponsored");
      }
    });
  }
};

const jaloInteractiveHome = clientHome;

clientHome = function (...args) {
  const result = jaloInteractiveHome.apply(this, args);

  const sort = document.getElementById("clientsort");

  if (sort) {
    const alphabetical = sort.querySelector('option[value="name"]');
    alphabetical?.remove();

    if (!sort.querySelector('option[value="popular"]')) {
      const option = document.createElement("option");
      option.value = "popular";
      option.textContent = "Más visitados";
      sort.prepend(option);
    }

    if (clientState.sort === "name") clientState.sort = "popular";
    sort.value = clientState.sort;
  }

  /*
   * Se ejecuta antes del controlador actual de la categoría.
   * “Todos” sale del modo cercano y del orden por distancia.
   */
  document.querySelectorAll('[data-client-category="Todos"]')
    .forEach(button => {
      button.addEventListener("click", () => {
        nearbyMode = false;
        clientState.sort = "popular";
        clientState.page = 1;
      }, { capture: true });
    });

  clientResults();
  return result;
};

/* Explorar siempre vuelve al catálogo completo */

document.addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;

  const link = event.target.closest(
    '.client-bottom a[href="#/"], ' +
    '.client-sidebar nav a[href="#/"], ' +
    '.client-top .client-brand[href="#/"]'
  );

  if (!link || data.role !== "cliente") return;

  event.preventDefault();
  jaloResetExploreState();

  if (location.hash !== "#/") {
    location.hash = "/";
  } else {
    route();
  }

  window.scrollTo(0, 0);
}, true);

/* Notificaciones: diálogo superpuesto */

let jaloNoticeDialog = null;
let jaloNoticeClosing = false;
let jaloNoticeOrigin = null;
let jaloNoticePage = 1;

function jaloNoticeDuration() {
  return matchMedia("(prefers-reduced-motion: reduce)").matches
    ? 0
    : 240;
}

function jaloNoticeTransform(panel) {
  if (!jaloNoticeOrigin?.isConnected) {
    return "translateY(-20px) scale(.92)";
  }

  const origin = jaloNoticeOrigin.getBoundingClientRect();
  const target = panel.getBoundingClientRect();

  const x = origin.left + origin.width / 2 -
    (target.left + target.width / 2);

  const y = origin.top + origin.height / 2 -
    (target.top + target.height / 2);

  return `translate(${x}px, ${y}px) scale(.06)`;
}

async function jaloHideNoticeDialog() {
  if (!jaloNoticeDialog || jaloNoticeClosing) return;

  jaloNoticeClosing = true;

  const dialog = jaloNoticeDialog;
  const panel = dialog.querySelector(".jalo-notice-panel");

  try {
    await panel.animate([
      { transform: "translate(0, 0) scale(1)", opacity: 1 },
      { transform: jaloNoticeTransform(panel), opacity: 0 },
    ], {
      duration: jaloNoticeDuration(),
      easing: "cubic-bezier(.4,0,1,1)",
      fill: "forwards",
    }).finished;
  } catch {}

  dialog.close();
  dialog.remove();

  jaloNoticeDialog = null;
  jaloNoticeClosing = false;

  if (jaloNoticeOrigin?.isConnected) {
    jaloNoticeOrigin.focus();
  }
}

function jaloCloseNotices() {
  if (!jaloNoticeDialog || jaloNoticeClosing) return;

  if (history.state?.jaloNoticeOverlay) {
    history.back();
  } else {
    jaloHideNoticeDialog();
  }
}

window.addEventListener("popstate", () => {
  if (
    jaloNoticeDialog &&
    !history.state?.jaloNoticeOverlay
  ) {
    jaloHideNoticeDialog();
  }
});

async function jaloLoadNoticePage(page = 1) {
  const dialog = jaloNoticeDialog;
  if (!dialog) return;

  const list = dialog.querySelector(".jalo-notice-list");
  list.innerHTML = '<p class="jalo-notice-status">Cargando avisos…</p>';

  try {
    let inbox = await cloudAPI("notification-inbox", { page });

    // Marca lo que existía al consultar la bandeja; los avisos nuevos
    // que lleguen después conservan su estado sin leer.
    const boundary = (inbox.items || []).reduce((latest, notice) => {
      const date = Date.parse(notice.created_at);
      return Number.isFinite(date) && date > latest ? date : latest;
    }, 0);

    if (inbox.unread && boundary && jaloNoticeDialog === dialog) {
      await cloudAPI("notification-read", {
        before: new Date(boundary + 1).toISOString(),
      });
      inbox = await cloudAPI("notification-inbox", { page });
    }


    if (jaloNoticeDialog !== dialog) return;

    jaloNoticePage = inbox.page;
    data.notificationInbox = inbox;

    if (typeof jaloRefreshBadge === "function") {
      jaloRefreshBadge();
    }

    dialog.querySelector(".jalo-notice-count").textContent =
      inbox.unread ? `${inbox.unread} sin leer` : "Todo al día";

    list.replaceChildren();

    if (!inbox.items.length) {
      list.innerHTML = `
        <div class="jalo-notice-status">
          ${icon("bell")}
          <h3>Todo al día</h3>
          <p>Aquí aparecerán tus avisos y recordatorios.</p>
        </div>
      `;
    }

    for (const notice of inbox.items) {
      const button = document.createElement("button");
      button.type = "button";
      button.className =
        "jx-notice" + (notice.read_at ? "" : " is-unread");

      const when = new Date(notice.created_at).toLocaleString("es-MX", {
        timeZone: "America/Hermosillo",
        dateStyle: "short",
        timeStyle: "short",
      });

      button.innerHTML = `
        <span class="jx-notice-icon">${icon("bell")}</span>
        <span class="jx-notice-copy">
          <strong>${esc(notice.title)}</strong>
          <span>${esc(notice.text)}</span>
          <small>${esc(when)}</small>
        </span>
        ${notice.read_at ? "" : '<span class="jx-unread-dot"></span>'}
      `;

      button.onclick = async () => {
        button.disabled = true;

        try {
          await cloudAPI("notification-read", { id: notice.id });
          await jaloLoadNoticePage(jaloNoticePage);
        } catch (error) {
          button.disabled = false;
          cloudError(error);
        }
      };

      list.appendChild(button);
    }

    const loadedAt = new Date().toISOString();
    const readAll = dialog.querySelector(".jalo-read-all");

    readAll.disabled = !inbox.unread;
    readAll.onclick = async () => {
      readAll.disabled = true;

      try {
        await cloudAPI("notification-read", { before: loadedAt });
        await jaloLoadNoticePage(jaloNoticePage);
      } catch (error) {
        readAll.disabled = false;
        cloudError(error);
      }
    };

    dialog.querySelector(".jalo-notice-page").textContent =
      `Página ${inbox.page}`;

    const previous = dialog.querySelector(".jalo-notice-previous");
    const next = dialog.querySelector(".jalo-notice-next");

    previous.disabled = inbox.page <= 1;
    next.disabled = inbox.page * 30 >= inbox.total;

    previous.onclick = () => jaloLoadNoticePage(inbox.page - 1);
    next.onclick = () => jaloLoadNoticePage(inbox.page + 1);
  } catch {
    if (jaloNoticeDialog !== dialog) return;

    list.innerHTML = `
      <div class="jalo-notice-status">
        <p>No pudimos cargar los avisos.</p>
        <button class="secondary jalo-notice-retry">Reintentar</button>
      </div>
    `;

    list.querySelector(".jalo-notice-retry").onclick =
      () => jaloLoadNoticePage(page);
  }
};

const jaloPreviousNotifications = notifications;

notifications = async function () {
  if (data.role !== "cliente") return jaloPreviousNotifications();
  if (isGuest()) return needAccount();
  if (jaloNoticeDialog) return;

  closeModal();

  jaloNoticeOrigin = document.querySelector(
    '[data-jalo-notifications="true"], ' +
    '.client-top-actions button[aria-label^="Notificaciones"]'
  );

  const dialog = document.createElement("dialog");
  dialog.className = "jalo-notice-overlay";
  dialog.setAttribute("aria-labelledby", "jalo-notice-title");

  dialog.innerHTML = `
    <section class="jalo-notice-panel">
      <header class="jalo-notice-header">
        <div>
          <span class="eyebrow">JALO</span>
          <h2 id="jalo-notice-title">Notificaciones</h2>
          <p class="jalo-notice-count">Tu actividad reciente</p>
        </div>
        <button class="jalo-notice-close" aria-label="Cerrar">
          ×
        </button>
      </header>

      <div class="jalo-notice-toolbar">
        <span>Actividad reciente</span>
        <button class="jalo-read-all" hidden>Marcar todas como leídas</button>
      </div>

      <div class="jalo-notice-list"></div>

      <footer class="jalo-notice-pagination">
        <button class="jalo-notice-previous">Anterior</button>
        <span class="jalo-notice-page"></span>
        <button class="jalo-notice-next">Siguiente</button>
      </footer>
    </section>
  `;

  document.body.appendChild(dialog);
  jaloNoticeDialog = dialog;

  dialog.showModal();

  history.pushState(
    { ...history.state, jaloNoticeOverlay: true },
    "",
    location.href
  );

  dialog.querySelector(".jalo-notice-close").onclick = jaloCloseNotices;

  dialog.addEventListener("click", event => {
    if (event.target === dialog) jaloCloseNotices();
  });

  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    jaloCloseNotices();
  });

  const panel = dialog.querySelector(".jalo-notice-panel");

  panel.animate([
    { transform: jaloNoticeTransform(panel), opacity: 0 },
    { transform: "translate(0, 0) scale(1)", opacity: 1 },
  ], {
    duration: jaloNoticeDuration(),
    easing: "cubic-bezier(.2,.8,.2,1)",
  });

  dialog.querySelector(".jalo-notice-close").focus();
  await jaloLoadNoticePage(1);
};