"use strict";

const adminState = { page: 1 };

async function adminCall(action, body = {}) {
  return cloudAPI("admin-" + action, body);
}

function adminDate(value) {
  if (!value) return "—";

  return new Date(value).toLocaleString("es-MX", {
    timeZone: "America/Hermosillo",
    dateStyle: "short",
    timeStyle: "short",
  });
}

const adminSections = [
  ["resumen", "Resumen"],
  ["usuarios", "Usuarios"],
  ["negocios", "Negocios"],
  ["citas", "Citas"],
  ["mensualidades", "Mensualidades"],
  ["cargos", "Apertura y publicidad"],
  ["sesiones", "Sesiones"],
  ["visitas", "Visitas en la app"],
  ["permanencia", "Tiempo en negocios"],
  ["presencial", "Visitas presenciales"],
  ["comentarios", "Comentarios"],
  ["mensajes", "Mensajes con administración"],
  ["denuncias", "Denuncias"],
  ["auditoria", "Auditoría"],
];

function adminLayout(content, tab) {
  shell(`
    <div class="ja-admin">
      <header class="ja-admin-header">
        <div>
          <span class="eyebrow">JALO · ADMINISTRACIÓN</span>
          <h1>Centro de control</h1>
          <p>Usuarios, negocios, actividad y cobranza.</p>
        </div>

        <button class="primary" onclick="adminCreateBusinessForm()">
          Crear negocio
        </button>
      </header>

      <div class="ja-admin-shortcuts">
        <a href="#/admin-negocios">Solicitudes, contratos y chat</a>
        <button onclick="admin('pagos')">Gestión de cobranza</button>
        <button onclick="admin('resumen')">Estadísticas generales</button>
      </div>

      <nav class="ja-admin-tabs">
        ${adminSections.map(([id, title]) => `
          <a
            href="#/admin-control/${id}"
            class="${tab === id ? "selected" : ""}"
          >${title}</a>
        `).join("")}
      </nav>

      <section class="ja-admin-content">${content}</section>
    </div>
  `, "admin");
}

async function adminControl(tab = "resumen", page = 1) {
  if (data.role !== "creador") {
    toast("Acceso exclusivo de administración");
    return;
  }

  if (!adminSections.some(([id]) => id === tab)) {
    tab = "resumen";
  }

  if (tab === "resumen") {
    const sessions = data.analytics?.sessions || [];
    const seconds = sessions.reduce(
      (total, session) =>
        total + Number(session.seconds || session.active_seconds || 0),
      0
    );

    const metrics = [
      ["Cuentas registradas", data.users.length],
      ["Negocios", data.businesses.length],
      ["Citas registradas", data.bookings.length],
      ["Sesiones registradas", sessions.length],
      [
        "Tiempo activo promedio",
        sessions.length
          ? Math.round(seconds / sessions.length / 60) + " min"
          : "—",
      ],
      [
        "Usuarios bloqueados",
        data.users.filter(user => user.disabled).length,
      ],
    ];

    adminLayout(`
      <div class="ja-admin-metrics">
        ${metrics.map(([label, value]) => `
          <article>
            <span>${label}</span>
            <strong>${value}</strong>
          </article>
        `).join("")}
      </div>

      <div class="ja-admin-note">
        Las estadísticas corresponden a los eventos que JALO registra.
        Las visitas presenciales se basan en citas completadas y
        registros del negocio.
      </div>

      <section class="ja-admin-panel">
        <h2>Tu cuenta principal</h2>
        <p>osneltech@gmail.com</p>
        <p>Los administradores secundarios todavía no están habilitados.</p>
      </section>
    `, tab);

    return;
  }

  adminLayout("<p>Cargando registros…</p>", tab);

  const result = await adminCall("data", {
    collection: tab,
    page,
  });

  adminState.page = result.page;

  const rows = result.rows;

  const content = `
    <div class="ja-admin-list">
      ${rows.map((row, index) => {
        const title =
          row.body?.name ||
          row.name ||
          row.customer_name ||
          row.action ||
          row.business_id ||
          row.id;

        const when = row.created_at || row.started_at;
        const inactive =
          row.disabled || row.manual_blocked || row.deleted_at;

        return `
          <article class="ja-admin-record">
            <div class="ja-admin-record-head">
              <div>
                <strong>${esc(String(title || "Registro"))}</strong>
                <small>${esc(adminDate(when))}</small>
              </div>
              <span class="badge">
                ${row.deleted_at
                  ? "Baja"
                  : inactive
                    ? "Bloqueado"
                    : esc(row.status || "Registrado")}
              </span>
            </div>

            <details>
              <summary>Ver información completa</summary>
              <pre>${esc(JSON.stringify(row, null, 2))}</pre>
            </details>

            <div class="ja-admin-record-actions">
              ${tab === "usuarios" ? `
                <button data-detail="${index}">Datos de acceso</button>
                ${
                  row.id !== result.ownerId
                    ? `
                      <button data-user="${index}" data-state="${
                        inactive ? "restaurar" : "bloquear"
                      }">${inactive ? "Restaurar" : "Bloquear"}</button>
                      <button data-user="${index}" data-state="eliminar">
                        Dar de baja
                      </button>
                    `
                    : "<span>Cuenta principal protegida</span>"
                }
              ` : ""}

              ${tab === "negocios" ? `
                <button data-edit="${index}">Editar negocio</button>
                <button data-business="${index}" data-state="${
                  inactive ? "restaurar" : "bloquear"
                }">${inactive ? "Restaurar" : "Bloquear"}</button>
                <button data-business="${index}" data-state="eliminar">
                  Dar de baja
                </button>
              ` : ""}
            </div>
          </article>
        `;
      }).join("") || "<p>No hay registros.</p>"}
    </div>

    <div class="ja-admin-pagination">
      <button id="ja-previous" ${page <= 1 ? "disabled" : ""}>
        Anterior
      </button>
      <span>Página ${result.page}</span>
      <button id="ja-next" ${!result.more ? "disabled" : ""}>
        Siguiente
      </button>
    </div>
  `;

  adminLayout(content, tab);

  document.getElementById("ja-previous").onclick = () =>
    wfRun(() => adminControl(tab, page - 1));

  document.getElementById("ja-next").onclick = () =>
    wfRun(() => adminControl(tab, page + 1));

  document.querySelectorAll("[data-edit]").forEach(button => {
    button.onclick = () =>
      cloudBusinessEditor(rows[Number(button.dataset.edit)].id);
  });

  document.querySelectorAll("[data-detail]").forEach(button => {
    button.onclick = () => wfRun(async () => {
      const detail = await adminCall("user-detail", {
        id: rows[Number(button.dataset.detail)].id,
      });

      modal(`
        <h2>Información de cuenta</h2>
        <pre class="ja-admin-json">${esc(
          JSON.stringify(detail, null, 2)
        )}</pre>
      `);
    });
  });

  document.querySelectorAll("[data-user], [data-business]")
    .forEach(button => {
      button.onclick = () => wfRun(async () => {
        const user = button.dataset.user !== undefined;
        const index = Number(
          user ? button.dataset.user : button.dataset.business
        );

        const state = button.dataset.state;

        if (!confirm(
          `¿Confirmas ${state} este ${user ? "usuario" : "negocio"}?`
        )) return;

        await adminCall(
          user ? "user-state" : "business-state",
          { id: rows[index].id, state }
        );

        await refreshCloud(false);
        await adminControl(tab, page);
      });
    });
}

function adminCreateBusinessForm() {
  modal(`
    <span class="eyebrow">ALTA DIRECTA · ADMINISTRACIÓN</span>
    <h2>Crear negocio y cuenta</h2>

    <p class="small">Alta directa: confirma que recibiste la transferencia de apertura. El negocio quedará activo inmediatamente.</p>
    <form id="ja-create-business">
      <label>Nombre del negocio
        <input name="name" required maxlength="80">
      </label>

      <label>Correo de acceso<input name="email" type="email" required maxlength="180" autocomplete="email"></label>
      <label>Teléfono / usuario
        <input
          name="phone"
          type="tel"
          required
          pattern="[0-9]{10}"
          maxlength="10"
          placeholder="6420000000"
        >
      </label>

      <label>Dirección
        <input name="address" required maxlength="180">
      </label>

      <div class="form-row"><label>Ciudad<input name="city" required value="Navojoa" maxlength="80"></label><label>Estado<input name="state" required value="Sonora" maxlength="80"></label></div>
      <label>Profesionales (separados por coma)<input name="staff" required value="Profesional"></label>
      <div class="form-row"><label>Abre<input name="open" type="time" required value="09:00"></label><label>Cierra<input name="close" type="time" required value="19:00"></label></div>
      <label>Días de atención<select name="days"><option value="1,2,3,4,5,6">Lunes a sábado</option><option value="1,2,3,4,5">Lunes a viernes</option><option value="0,1,2,3,4,5,6">Todos los días</option></select></label>
      <label>Categoría
        <select name="category">
          <option>Barberías</option>
          <option>SPA</option>
          <option>Consultorios</option>
          <option>Otros</option>
        </select>
      </label>

      <label>Servicios iniciales: nombre | precio MXN | minutos
        <textarea
          name="services"
          required
          placeholder="Corte de cabello | 150 | 30"
        ></textarea>
      </label>

      ${wfPasswordField("ja-password", "Contraseña provisional")}
      ${wfPasswordField("ja-repeat", "Confirmar contraseña provisional")}

      <p class="small">
        El propietario deberá cambiarla al iniciar sesión.
        La cuenta no requiere código de activación.
      </p>

      <label class="inline-check"><input type="checkbox" name="paid" required> Confirmo que recibí el pago de apertura por transferencia.</label>
      <p id="ja-create-error" role="alert"></p>
      <button class="primary full" type="submit">
        Crear negocio y activar
      </button>
    </form>
  `);

  const form = document.getElementById("ja-create-business");
  const legacy=form.querySelector("[name=services]"); legacy.required=false; legacy.closest("label").hidden=true; const catalog=document.createElement("section");catalog.id="ja-create-catalog";legacy.closest("label").after(catalog);jaloCatalogEditor(catalog,[]);

  form.onsubmit = async event => {
    event.preventDefault();

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;

    try {
      const fields = new FormData(form);

      const services = form.querySelector("#ja-create-catalog") ? jaloReadCatalog(form.querySelector("#ja-create-catalog")) : String(fields.get("services"))
        .split("\n")
        .filter(line => line.trim())
        .map(line => {
          const [name, price, duration] = line.split("|");

          return {
            name: (name || "").trim(),
            price: Number(price),
            duration: Number(duration),
          };
        });

      const result = await adminCall("create-business", {
        paid: fields.get("paid") === "on",
        name: fields.get("name"),
        phone: fields.get("phone"),
        email: fields.get("email"),
        address: fields.get("address"),
        category: fields.get("category"),
        city: fields.get("city"), state: fields.get("state"),
        staff: String(fields.get("staff")).split(",").map(x=>x.trim()),
        hours: {open:fields.get("open"),close:fields.get("close"),days:String(fields.get("days")).split(",").map(Number)},
        services,
        password: document.getElementById("ja-password").value,
        repeat: document.getElementById("ja-repeat").value,
      });

      closeModal();
      await refreshCloud(false);
      if (location.hash !== "#/admin/negocios") history.replaceState(null, "", "#/admin/negocios");
      admin("negocios");

      modal(`
        <h2>Negocio creado</h2>
        <p>Usuario: <strong>${esc(result.username)}</strong></p>
        <p>
          Entrega al propietario la contraseña provisional que elegiste.
          Deberá cambiarla al ingresar.
        </p>
        <p>
          La apertura quedó registrada como pagada y el negocio está activo.
        </p>
      `);
    } catch (error) {
      document.getElementById("ja-create-error").textContent = error.message || "No se pudo crear el negocio";
      button.disabled = false;
    }
  };
}

function businessFirstPasswordScreen() {
  closeModal();

  document.getElementById("app").innerHTML = `
    <main class="wf-pending-page">
      <section class="wf-pending-card">
        <img class="wf-pending-logo" src="./logo-jalo.png" alt="JALO">
        <h1>Protege tu cuenta</h1>
        <p>Cambia la contraseña provisional para comenzar.</p>

        <form id="ja-first-password">
          ${wfPasswordField(
            "ja-current",
            "Contraseña provisional",
            "current-password"
          )}
          ${wfPasswordField("ja-new", "Nueva contraseña")}
          ${wfPasswordField("ja-confirm", "Confirmar nueva contraseña")}

          <button class="primary full" type="submit">
            Guardar contraseña
          </button>
        </form>

        <button class="text-link" onclick="logoutCloud()">
          Cerrar sesión
        </button>
      </section>
    </main>
  `;

  const form = document.getElementById("ja-first-password");

  form.onsubmit = async event => {
    event.preventDefault();

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;

    try {
      await cloudAPI("business-first-password", {
        current: document.getElementById("ja-current").value,
        password: document.getElementById("ja-new").value,
        repeat: document.getElementById("ja-confirm").value,
      });

      // Obliga a entrar con la contraseña nueva.
      logoutCloud();
      cloudLogin();
      toast("Contraseña actualizada. Inicia sesión nuevamente.");
    } catch (error) {
      cloudError(error);
      button.disabled = false;
    }
  };
}

const adminPreviousRoute = route;

route = function () {
  if (data.me?.mustChangePassword) {
    return businessFirstPasswordScreen();
  }

  const [page, tab] =
    location.hash.replace(/^#\/?/, "").split("/");

  if (data.role === "creador" && (
    page === "admin-control" || (page === "admin" && !tab)
  )) {
    return wfRun(() => adminControl(tab || "resumen"));
  }

  return adminPreviousRoute();
};