"use strict";

/* JALO · Alta y espacio de negocios */

const workflowState = {
  month: today().slice(0, 7),
  currentBusiness: null,
  sponsored: new Set(),
};
let workspaceGeneration=0;

async function wf(action, body = {}) {
  return cloudAPI("biz-" + action, body);
}

async function wfRun(task) {
  try {
    await task();
  } catch (error) {
    cloudError(error);
  }
}

function wfDate(value) {
  return new Date(value).toLocaleString("es-MX", {
    timeZone: "America/Hermosillo",
    dateStyle: "short",
    timeStyle: "short",
  });
}

function wfBusinessId() {
  return data.currentBusiness || data.businesses[0]?.id;
}

/* Solicitud: todavía NO crea cuenta */

function wfPasswordField(id, label, autocomplete = "new-password") {
  return `
    <label for="${id}">${label}</label>
    <div class="wf-password-field">
      <input
        id="${id}"
        type="password"
        required
        minlength="12"
        maxlength="128"
        autocomplete="${autocomplete}"
      >
      <button
        type="button"
        class="wf-password-eye"
        aria-label="Mostrar contraseña"
        aria-pressed="false"
        onclick="wfTogglePassword('${id}', this)"
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"
            stroke="currentColor"
            stroke-width="1.7"
          />
          <circle
            cx="12" cy="12" r="3"
            stroke="currentColor"
            stroke-width="1.7"
          />
        </svg>
      </button>
    </div>
  `;
}

function wfTogglePassword(id, button) {
  const input = document.getElementById(id);
  const visible = input.type === "password";

  input.type = visible ? "text" : "password";
  button.setAttribute("aria-pressed", String(visible));
  button.setAttribute(
    "aria-label",
    visible ? "Ocultar contraseña" : "Mostrar contraseña"
  );
}

function requestBusinessAccount() {
  if (cloudSession) {
    toast("Cierra sesión antes de registrar otra cuenta");
    return;
  }

  modal(`
    <div class="wf-register-heading">
      <span class="eyebrow">JALO · NEGOCIOS</span>
      <h2>Solicita tu cuenta</h2>
      <p class="subtitle">
        Revisaremos tu negocio y nos pondremos en contacto contigo.
        Tu teléfono será tu usuario.
      </p>
    </div>

    <form id="wf-business-register">
      <label for="wf-business-name">Nombre del negocio</label>
      <input
        id="wf-business-name"
        required
        minlength="2"
        maxlength="100"
        autocomplete="organization"
      >

      <label for="wf-business-phone">Teléfono</label>
      <input
        id="wf-business-phone"
        type="tel"
        inputmode="numeric"
        autocomplete="tel-national"
        required
        pattern="[0-9]{10}"
        maxlength="10"
        placeholder="6420000000"
      >

      <label for="wf-business-reference">Dirección de referencia</label>
      <textarea
        id="wf-business-reference"
        required
        minlength="8"
        maxlength="250"
        autocomplete="street-address"
        placeholder="Calle, número, colonia y una referencia"
      ></textarea>

      ${wfPasswordField("wf-business-password", "Contraseña")}
      ${wfPasswordField("wf-business-repeat", "Confirmar contraseña")}

      <p class="small">
        Usa al menos 12 caracteres. Tu cuenta permanecerá bloqueada
        hasta que recibas e introduzcas el código de activación.
      </p>

      <button class="primary full" type="submit">
        Crear cuenta y enviar solicitud
      </button>

      <button
        class="text-link"
        type="button"
        onclick="cloudLogin()"
      >
        Ya tengo cuenta
      </button>
    </form>
  `);

  const form = document.getElementById("wf-business-register");

  form.onsubmit = async (event) => {
    event.preventDefault();

    const password =
      document.getElementById("wf-business-password").value;
    const repeat =
      document.getElementById("wf-business-repeat").value;

    if (password !== repeat) {
      toast("Las contraseñas no coinciden");
      return;
    }

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;

    let registered = false;

    try {
      const result = await wf("apply", {
        name: document.getElementById("wf-business-name").value.trim(),
        phone: document.getElementById("wf-business-phone").value,
        reference:
          document.getElementById("wf-business-reference").value.trim(),
        password,
        repeat,
      });

      registered = true;

      setCloudSession(
        await authRequest("token?grant_type=password", {
          email: result.loginEmail,
          password,
        })
      );

      closeModal();
      await refreshCloud(false);
      location.hash = "/negocio-panel";
      route();
    } catch (error) {
      if (registered) {
        modal(`
          <h2>Solicitud registrada</h2>
          <p class="subtitle">
            Tu cuenta ya está creada. Inicia sesión con tu teléfono
            y contraseña para consultar el acceso pendiente.
          </p>
          <button class="primary full" onclick="cloudLogin()">
            Iniciar sesión
          </button>
        `);
      } else {
        cloudError(error);
        button.disabled = false;
      }
    }
  };
}

function activateBusinessAccount() {
  if (!data.businessPending) {
    cloudLogin();
    return;
  }

  modal(`
    <span class="eyebrow">ACTIVACIÓN DE NEGOCIO</span>
    <h2>Introduce tu código</h2>
    <p class="subtitle">
      Utiliza el código que te entregó la administración de JALO.
    </p>

    <form id="wf-business-activation">
      <label for="wf-activation-code">Código de activación</label>
      <input
        id="wf-activation-code"
        required
        maxlength="100"
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        placeholder="JALO-..."
      >
      <button class="primary full" type="submit">
        Activar mi negocio
      </button>
    </form>
  `);

  const form = document.getElementById("wf-business-activation");

  form.onsubmit = async (event) => {
    event.preventDefault();

    const button = form.querySelector("button");
    button.disabled = true;

    try {
      const result = await wf("activate", {
        code: document.getElementById("wf-activation-code").value.trim(),
      });

      closeModal();
      await refreshCloud(false);

      data.currentBusiness = result.businessId;
      location.hash = "/negocio-panel";
      route();

      // Abre la configuración con el diseño actual.
      cloudBusinessEditor(result.businessId);
      toast("Cuenta activada. Completa los datos de tu negocio.");
    } catch (error) {
      cloudError(error);
      button.disabled = false;
    }
  };
}

function wfPendingBusinessScreen() {
  closeModal();

  const pending = data.pendingApplication || {};
  const rejected = pending.status === "rechazada";

  document.getElementById("app").innerHTML = `
    <main class="wf-pending-page">
      <section class="wf-pending-card">
        <img
          class="wf-pending-logo"
          src="./logo-jalo.png"
          alt="JALO"
        >

        <span class="wf-pending-badge">
          ${rejected ? "Solicitud no aprobada" : "Acceso pendiente"}
        </span>

        <h1>${esc(pending.name || "Tu negocio")}</h1>

        <p>
          ${
            rejected
              ? "Tu solicitud no fue aprobada. Puedes contactar a la administración para una aclaración."
              : "Recibimos tu solicitud. La administración revisará tu negocio y se pondrá en contacto contigo."
          }
        </p>

        <div class="wf-pending-note">
          Las funciones del negocio se habilitan después de introducir
          el código de activación.
        </div>

        <button
          type="button"
          class="primary full"
          onclick="activateBusinessAccount()"
        >
          Introducir código de activación
        </button>

        <button
          type="button"
          class="text-link full"
          onclick="logoutCloud()"
        >
          Cerrar sesión
        </button>

        <div class="wf-pending-support">
          <p>Osnel Pérez · Creador de JALO</p><a href="https://wa.me/526421507130" target="_blank" rel="noopener noreferrer">Contactar por WhatsApp</a>
        </div>
      </section>
    </main>
  `;
}

/* Contrato presentado antes de la aprobación final */

async function showBusinessContract(contractToken) {
  const r = await wf("contract", { token: contractToken });

  shell(`
    <section class="wf-contract">
      <span class="eyebrow">INCORPORACIÓN A JALO</span>
      <h1>Acuerdo para ${esc(r.name)}</h1>

      <div class="wf-contract-prices">
        <div>
          <span>${r.annualCents == null ? "Apertura" : "Membresía anual"}</span>
          <strong>${money(r.opening / 100)}</strong>
        </div>

        <div>
          <span>${r.annualCents == null ? "Mensualidad con IVA" : "Comisión inicial"}</span>
          <strong>${r.annualCents == null ? money(r.monthlyTotal / 100) : "0% · 3 meses"}</strong>
        </div>
      </div>

      <pre class="wf-contract-text">${esc(r.contract)}</pre>

      ${
        r.signed
          ? `
            <p class="success">
              Aceptación registrada a nombre de
              ${esc(r.signatureName)}.
            </p>
          `
          : `
            <form id="wfsign">
              <label>
                Nombre completo de quien acepta
                <input id="wfsigner" required minlength="5">
              </label>

              <label class="inline-check">
                <input id="wfaccept" type="checkbox" required>
                He leído el contrato y acepto sus condiciones.
              </label>

              <button class="primary">
                Registrar aceptación
              </button>
            </form>
          `
      }
    </section>
  `);

  if ($("#wfsign")) {
    $("#wfsign").onsubmit = (event) => {
      event.preventDefault();

      wfRun(async () => {
        await wf("sign", {
          token: contractToken,
          name: $("#wfsigner").value,
          accept: $("#wfaccept").checked,
        });

        await showBusinessContract(contractToken);
      });
    };
  }
}

/* Reemplaza solamente el registro de NEGOCIO */

const workflowSignup = cloudSignup;

cloudSignup = function (type) {
  if (type === "negocio") {
    return requestBusinessAccount();
  }

  return workflowSignup(type);
};

/* Evita el alta directa desde otro botón */

const workflowEditor = cloudBusinessEditor;

cloudBusinessEditor = function (id) {
  if (!id && data.role !== "creador") {
    return requestBusinessAccount();
  }

  workflowEditor(id);

  if (data.role === "negocio") {
    const services = $("#cservices");
    const vat = $("#cvat");

    if (services) {
      services.readOnly = true;

      services.insertAdjacentHTML(
        "afterend",
        `<p class="mini-note">
          Los servicios y precios los establece administración.
          Solicita ajustes desde el chat de soporte.
        </p>`,
      );
    }

    if (vat) vat.disabled = true;
  }
};

/* Administración: solicitudes, cargos y chat */

async function workflowAdminPanel() {
  const [applications, charges] = await Promise.all([
    wf("applications"),
    wf("admin-charges"),
  ]);

  shell(`
    <div class="wf-heading">
      <span class="eyebrow">ADMINISTRACIÓN JALO</span>
      <h1>Incorporación de negocios</h1>
      <p>Revisión, acuerdos, activación y cobros.</p>
    </div>

    <section class="wf-panel">
      <h2>Solicitudes</h2>

      <div class="wf-application-list">
        ${
          applications.items.map((r) => `
            <article class="wf-application">
              <div>
                <span class="status">${esc(r.status)}</span>
                <h3>${esc(r.name)}</h3>
                <p>${esc(r.reference)}</p>
                <a href="tel:${esc(r.phone)}">${esc(r.phone)}</a>

                ${
                  r.signedAt
                    ? `<p class="success">
                        Contrato aceptado por
                        ${esc(r.signatureName)}.
                      </p>`
                    : ""
                }
              </div>

              <div class="wf-actions">
                ${
                  ["pendiente", "contrato"].includes(r.status)
                    ? `
                      <button
                        class="secondary"
                        onclick="prepareBusinessContract('${r.id}')"
                      >
                        Preparar contrato
                      </button>

                      <button
                        class="text-link"
                        onclick="rejectBusinessApplication('${r.id}')"
                      >
                        Rechazar
                      </button>
                    `
                    : ""
                }

                ${
                  r.status === "contrato" && r.signedAt
                    ? `
                      <button
                        class="primary"
                        onclick="approveBusinessApplication('${r.id}')"
                      >
                        Aprobar y generar código
                      </button>
                    `
                    : ""
                }

                ${
                  r.status === "aprobada"
                    ? `
                      <button
                        class="secondary"
                        onclick="renewBusinessCode('${r.id}')"
                      >
                        Generar otro código
                      </button>
                    `
                    : ""
                }
              </div>
            </article>
          `).join("") ||
          "<p class='muted'>No hay solicitudes.</p>"
        }
      </div>
    </section>

    <section class="wf-panel">
      <h2>Aperturas y publicidad</h2>

      ${
        charges.items.map((c) => `
          <div class="wf-charge">
            <div>
              <strong>
                ${esc(find(c.business_id)?.name || c.business_id)}
              </strong>
              <p>
                ${esc(c.kind)} · ${money(c.amount_cents / 100)}
                · ${esc(c.status)}
              </p>
              <span class="small">
                ${esc(c.payment_method || "")}
                ${esc(c.payment_reference || "")}
              </span>
            </div>

            ${
              c.status !== "pagado"
                ? `
                  <button
                    class="secondary"
                    onclick="validateBusinessCharge('${c.id}')"
                  >
                    Validar pago recibido
                  </button>
                `
                : ""
            }
          </div>
        `).join("") ||
        "<p class='muted'>No hay cargos.</p>"
      }
    </section>

    <section class="wf-panel">
      <h2>Mensajería con negocios</h2>

      <select id="wfadminbusiness">
        ${
          data.businesses.map((b) => `
            <option value="${esc(b.id)}">${esc(b.name)}</option>
          `).join("")
        }
      </select>

      <button class="primary" onclick="openAdminBusinessChat()">
        Abrir conversación
      </button>
    </section>

    <a class="text-link" href="#/admin">Volver al panel general</a>
  `);
}

function prepareBusinessContract(id) {
  modal(`
    <h2>Presentar propuesta y contrato</h2>

    <form id="wfproposal">
      <label>
        Categoría
        <select id="wfcategory">
          <option>Barberías</option>
          <option>Spa</option>
          <option>Consultorios</option>
          <option>Otros negocios</option>
        </select>
      </label>

      <label>
        Servicios establecidos por administración
        <textarea
          id="wfservices"
          required
          placeholder="Corte de cabello | 150 | 30"
        ></textarea>
      </label>

      <p class="mini-note">
        Un servicio por línea: nombre | precio MXN | minutos.
      </p>

      <label>
        Texto del contrato y acuerdos
        <textarea
          id="wfterms"
          required
          minlength="100"
          rows="10"
        ></textarea>
      </label>

      <p class="mini-note">
        JALO añadirá automáticamente apertura,
        mensualidad, IVA, comisión y publicidad.
        Revisa los términos antes de entregarlos.
      </p>

      <button class="primary full">
        Generar enlace del contrato
      </button>
    </form>
  `);

  $("#wfproposal").onsubmit = (event) => {
    event.preventDefault();

    wfRun(async () => {
      const services = $("#wfservices").value
        .split("\n")
        .filter((line) => line.trim())
        .map((line) => {
          const [name, price, duration] = line.split("|");

          return {
            name: name?.trim(),
            price: Number(price),
            duration: Number(duration),
          };
        });

      const r = await wf("proposal", {
        id,
        category: $("#wfcategory").value,
        terms: $("#wfterms").value,
        services,
      });

      modal(`
        <h2>Contrato preparado</h2>
        <p>Entrega este enlace al responsable del negocio.</p>
        <textarea readonly rows="4">${esc(r.url)}</textarea>
        <a
          class="primary full"
          href="${esc(r.url)}"
          target="_blank"
          rel="noopener"
        >
          Revisar contrato
        </a>
      `);
    });
  };
}

function showActivationCode(code) {
  modal(`
    <h2>Código de activación</h2>
    <p>
      Entrégalo solamente al responsable del negocio.
      Caduca en siete días y funciona una sola vez.
    </p>

    <textarea readonly rows="3">${esc(code)}</textarea>

    <p class="mini-note">
      El responsable debe abrir JALO, seleccionar
      “Soy negocio” y “Ya tengo un código”.
    </p>
  `);
}

function approveBusinessApplication(id) {
  wfRun(async () => {
    const r = await wf("approve", { id });
    showActivationCode(r.code);
  });
}

function renewBusinessCode(id) {
  wfRun(async () => {
    const r = await wf("new-code", { id });
    showActivationCode(r.code);
  });
}

function rejectBusinessApplication(id) {
  modal(`
    <h2>Rechazar solicitud</h2>
    <p>El negocio no recibirá una cuenta de acceso.</p>
    <button
      class="primary full"
      onclick="confirmRejectBusiness('${id}')"
    >
      Confirmar rechazo
    </button>
  `);
}

function confirmRejectBusiness(id) {
  wfRun(async () => {
    await wf("reject", { id });
    closeModal();
    await workflowAdminPanel();
  });
}

function validateBusinessCharge(id) {
  modal(`
    <h2>Validar dinero recibido</h2><button type="button" class="secondary" onclick="viewChargeReceipt('${id}')">Ver comprobante privado</button>

    <p class="subtitle">
      Confirma solamente después de revisar la
      transferencia o recibir el efectivo.
    </p>

    <select id="wfpaidmethod">
      <option value="transferencia">Transferencia recibida</option>
      <option value="efectivo">Efectivo recibido</option>
    </select>

    <button
      class="primary full"
      onclick="confirmBusinessCharge('${id}')"
    >
      Confirmar pago
    </button>
  `);
}

function confirmBusinessCharge(id) {
  wfRun(async () => {
    await wf("charge-paid", {
      id,
      method: $("#wfpaidmethod").value,
    });

    closeModal();
    await refreshCloud(false);
    await workflowAdminPanel();
  });
}

/* Espacio productivo del negocio */

async function businessWorkspace(tab = "resumen", forcedId = null) {
  const generation=++workspaceGeneration;
  const businessId = forcedId || wfBusinessId();

  if (!businessId) {
    return shell(`
      <div class="wf-panel">
        <h2>Tu cuenta no tiene un negocio vinculado</h2>
        <p>Contacta a administración para revisar tu activación.</p>
      </div>
    `);
  }

  workflowState.currentBusiness = businessId;

  const b = find(businessId);

  const routeAtRequest = location.hash;
  const monthAtRequest = workflowState.month;
  const needsWorkspace = tab === "resumen" || tab === "pagos";
  if (needsWorkspace && data.role === 'negocio') {
    // La navegación responde en el mismo turno; nunca deja el botón sin feedback.
    const page = {resumen:'Mi negocio',pagos:'Estado de cuenta'}[tab];
    shell(`<section class="wf-panel jalo-screen-loading" aria-busy="true"><h2>${page}</h2><div class="jalo-inline-progress"></div><p role="status">Actualizando información…</p></section>`);
  }
  let r=null;
  const stale=()=>data.role==='negocio'&&(generation!==workspaceGeneration||location.hash!==routeAtRequest||workflowState.currentBusiness!==businessId||workflowState.month!==monthAtRequest);
  try{
    if(needsWorkspace)r=await wf("workspace",{business:businessId,month:monthAtRequest});
  }catch(error){
    if(stale())return;
    if(data.role==='negocio'){
      shell('<section class="wf-panel"><h2>No pudimos actualizar la información</h2><p>Revisa tu conexión y vuelve a intentarlo.</p><button type="button" class="secondary" id="jalo-retry-workspace">Reintentar</button></section>');
      document.getElementById('jalo-retry-workspace').onclick=()=>wfRun(()=>businessWorkspace(tab,businessId));
    }
    throw error;
  }
  if(stale())return;

  const nav = [
    ["resumen", "Resumen"],
    ["agenda", "Agenda"],
    ["imagen", "Mi negocio"],
    ["comentarios", "Comentarios"],
    ["publicidad", "Publicidad"],
    ["pagos", "Pagos"],
    ["chat", "Soporte"],
  ];

  let content = "";

  if (tab === "resumen") {
    const s = r.stats;

    content = `
      <div class="wf-month">
        <label>
          Período
          <input
            type="month"
            value="${workflowState.month}"
            onchange="
              workflowState.month=this.value;
              businessWorkspace('resumen');
            "
          >
        </label>
      </div>

      <div class="wf-stats">
        ${wfMetric("Visitas al perfil", s.profileViews, "Histórico")}
        ${wfMetric("Visitantes únicos", s.uniqueVisitors, "Navegadores")}
        ${wfMetric("Citas del mes", s.monthAppointments, "Fecha de atención")}
        ${wfMetric("Visitas presenciales", s.physicalVisits, "Completadas + sin cita")}
        ${wfMetric("Tiempo virtual", s.averageSeconds + " s", "Promedio activo del mes")}
        ${wfMetric("Cancelaciones", s.cancelled, "En el período")}
      </div>

      <section class="wf-panel">
        <h2>Tu mensualidad</h2>

        <div class="wf-price-lines">
          <span>Base</span>
          <strong>${money(r.plan.net / 100)}</strong>
          <span>IVA 16 %</span>
          <strong>${money(r.plan.vat / 100)}</strong>
          <span>Total</span>
          <strong>${money(r.plan.total / 100)}</strong>
        </div>

        <p class="mini-note">
          Además se conserva la comisión del 1 % por cita.
          Consulta el estado de cuenta emitido en Mis pagos.
        </p>
      </section>

      <section class="wf-panel">
        <h2>Visitas sin cita</h2>
        <p>
          Registra solamente visitas que no hayas contado
          como citas completadas.
        </p>

        <div class="wf-actions">
          <input id="wfwalkins" type="number" min="1" max="100" value="1">
          <input id="wfwalkindate" type="date" value="${today()}">
          <button class="primary" onclick="recordBusinessWalkins()">
            Registrar visitas
          </button>
        </div>
      </section>
    `;
  }

  if (tab === "comentarios") {
    content = `<section class="wf-panel" id="wfreviews">
      Cargando comentarios…
    </section>`;
  }

  if (tab === "publicidad") {
    content = `
      <section class="wf-panel wf-ad-panel">
        <span class="eyebrow">HAZ VISIBLE TU NEGOCIO</span>
        <h2>Un lugar destacado en JALO</h2>
        <p>
          Solicita publicidad. La promoción se activa
          después de que administración valide el pago.
        </p>

        <strong class="wf-ad-price">$93 / 48 horas</strong>

        <label>
          Duración
          <select id="wfadblocks">
            ${
              [1, 2, 3, 5, 7, 15, 30].map((n) => `
                <option value="${n}">
                  ${n * 2} días · ${money(n * 93)}
                </option>
              `).join("")
            }
          </select>
        </label>

        <button class="primary" onclick="requestBusinessAd()">
          Solicitar publicidad
        </button>
      </section>
    `;
  }

  if (tab === "pagos") {
    content = `
      <section class="wf-panel">
        <h2>Apertura y promociones</h2>

        ${
          r.charges.map((c) => `
            <div class="wf-charge">
              <div>
                <strong>${esc(c.kind)}</strong>
                <p>
                  ${money(c.amount_cents / 100)}
                  · ${esc(c.status)}
                </p>
              </div>

              ${
                c.status !== "pagado"
                  ? `<button
                      class="secondary"
                      onclick="reportBusinessCharge('${c.id}')"
                    >
                      Reportar pago
                    </button>`
                  : `<span class="status">Pagado</span>`
              }
            </div>
          `).join("") ||
          "<p>No tienes cargos adicionales.</p>"
        }

        <button
          class="text-link"
          onclick="businessDashboard('pagos')"
        >
          Ver mensualidades y estados de cuenta
        </button>
      </section>
    `;
  }

  if (tab === "chat") {
    content = `<section class="wf-panel"><h2>Soporte JALO</h2><p>Osnel Pérez · Creador de JALO</p><a class="primary" href="https://wa.me/526421507130" target="_blank" rel="noopener noreferrer">Contactar por WhatsApp</a></section>`;
  }

  if (tab === "agenda" || tab === "imagen") {
    // Reutiliza la agenda y el editor que ya funcionan.
    businessDashboard(tab);

    $(".content")?.insertAdjacentHTML(
      "afterbegin",
      `<div class="wf-actions">
        <a class="secondary" href="#/negocio-panel/resumen">
          Volver a mi espacio
        </a>
      </div>`,
    );

    return;
  }

  shell(`
    <div class="wf-heading">
      <span class="eyebrow">MI ESPACIO JALO</span>
      <h1>${esc(b?.name || "Mi negocio")}</h1>
      <p>Gestiona tu atención y mantente cerca de tus clientes.</p>
    </div>

    <nav class="wf-tabs">
      ${
        nav.map(([id, label]) => `
          <a
            href="#/negocio-panel/${id}"
            class="${id === tab ? "active" : ""}"
          >
            ${label}
          </a>
        `).join("")
      }
    </nav>

    ${content}
  `);

  if (tab === "comentarios") {
    await loadBusinessReviews(businessId, "#wfreviews", true);
  }

  // Soporte externo: no iniciar chat interno.
}

function wfMetric(title, value, description) {
  return `
    <article class="wf-stat">
      <span>${title}</span>
      <strong>${value}</strong>
      <small>${description}</small>
    </article>
  `;
}

function recordBusinessWalkins() {
  wfRun(async () => {
    await wf("walkin", {
      business: workflowState.currentBusiness,
      quantity: Number($("#wfwalkins").value),
      date: $("#wfwalkindate").value,
    });

    await businessWorkspace("resumen");
    toast("Visitas registradas");
  });
}

function requestBusinessAd() {
  wfRun(async () => {
    await wf("ad-request", {
      business: workflowState.currentBusiness,
      blocks: Number($("#wfadblocks").value),
    });

    await businessWorkspace("pagos");
    toast("Publicidad solicitada");
  });
}

function reportBusinessCharge(id) {
  modal(`
    <h2>Reportar pago</h2><p>Nu México · CLABE 638180010182957638</p><label>Comprobante de transferencia (obligatorio para apertura)<input id="wfchargereceipt" type="file" accept="image/png,image/jpeg,image/webp"></label>

    <label>
      Método
      <select id="wfchargemethod">
        <option value="transferencia">Ya transferí</option>
        <option value="efectivo">Solicito recogida de efectivo</option>
      </select>
    </label>

    <label>
      Referencia o indicaciones
      <textarea id="wfchargeref" maxlength="250"></textarea>
    </label>

    <p class="mini-note">
      El reporte queda pendiente de validación.
      No activa automáticamente la publicidad.
    </p>

    <button
      class="primary full"
      onclick="sendBusinessChargeReport('${id}')"
    >
      Enviar reporte
    </button>
  `);
}

function sendBusinessChargeReport(id) {
  wfRun(async () => {
    const file=$('#wfchargereceipt')?.files[0];let receiptPath=null;
    if(file){const dataURL=await readImage(file);const r=await cloudAPI('upload',{base64:dataURL.split(',')[1],charge:id});receiptPath=r.path;}
    await wf("charge-report", {
      receiptPath,
      id,
      method: $("#wfchargemethod").value,
      reference: $("#wfchargeref").value,
    });

    closeModal();
    await businessWorkspace("pagos");
  });
}

/* Comentarios */

async function loadBusinessReviews(businessId, selector, ownerView) {
  const result = await wf("reviews", {
    business: businessId,
  });

  const target = $(selector);
  if (!target) return;

  target.innerHTML = `
    <h2>Comentarios de clientes</h2>

    ${
      result.items.map((r) => {
        const editable =
          r.customer_id === data.me.id &&
          Date.now() < Date.parse(r.created_at) + 3600000;

        const responseEditable =
          ownerView &&
          (
            !r.response_created_at ||
            Date.now() <
              Date.parse(r.response_created_at) + 3600000
          );

        return `
          <article class="wf-review">
            <div class="wf-review-head">
              <strong>${esc(r.customer_name)}</strong>
              <small>${wfDate(r.created_at)}</small>
            </div>

            ${r.rating ? `
              <div class="jalo-comment-stars"
                aria-label="${Number(r.rating)} de 5 estrellas">
                <span>${"★".repeat(Number(r.rating))}</span><span class="empty">
                  ${"★".repeat(5 - Number(r.rating))}
                </span>
              </div>
            ` : ""}

            <p>${esc(r.comment)}</p>

            ${
              editable
                ? `
                  <button
                    class="text-link"
                    onclick="writeBusinessReview('${r.appointment_id}')"
                  >
                    Editar
                  </button>

                  <button
                    class="text-link"
                    onclick="deleteBusinessReview('${r.appointment_id}')"
                  >
                    Eliminar
                  </button>
                `
                : ""
            }

            ${
              r.response
                ? `
                  <div class="wf-review-response">
                    <strong>Respuesta del negocio</strong>
                    <p>${esc(r.response)}</p>
                  </div>
                `
                : ""
            }

            ${
              responseEditable
                ? `
                  <button
                    class="secondary"
                    onclick="replyBusinessReview('${r.appointment_id}')"
                  >
                    ${r.response ? "Editar respuesta" : "Responder"}
                  </button>
                `
                : ""
            }
          </article>
        `;
      }).join("") ||
      "<p class='muted'>Todavía no hay comentarios.</p>"
    }
  `;
}

function writeBusinessReview(appointmentId) {
  modal(`
    <h2>Comenta tu experiencia</h2>
    <p class="subtitle">
      Podrás editar o eliminar el comentario durante una hora.
    </p>

    <textarea
      id="wfreviewtext"
      minlength="3"
      maxlength="1500"
      rows="5"
    ></textarea>

    <button
      class="primary full"
      onclick="saveWorkflowReview('${appointmentId}', 'comentar')"
    >
      Guardar comentario
    </button>
  `);
}

function replyBusinessReview(appointmentId) {
  modal(`
    <h2>Responder al cliente</h2>
    <p class="subtitle">
      Procura una respuesta clara, respetuosa y útil.
    </p>

    <textarea
      id="wfreviewtext"
      minlength="3"
      maxlength="1500"
      rows="5"
    ></textarea>

    <button
      class="primary full"
      onclick="saveWorkflowReview('${appointmentId}', 'responder')"
    >
      Guardar respuesta
    </button>
  `);
}

function saveWorkflowReview(id, action) {
  wfRun(async () => {
    await wf("review-save", {
      appointment: id,
      action,
      text: $("#wfreviewtext").value,
    });

    closeModal();
    toast("Comentario guardado");

    if (data.role === "negocio") {
      await businessWorkspace("comentarios");
    } else {
      route();
    }
  });
}

function deleteBusinessReview(id) {
  modal(`
    <h2>Eliminar comentario</h2>
    <button
      class="primary full"
      onclick="confirmDeleteBusinessReview('${id}')"
    >
      Confirmar eliminación
    </button>
  `);
}

function confirmDeleteBusinessReview(id) {
  wfRun(async () => {
    await wf("review-save", {
      appointment: id,
      action: "eliminar",
      text: "",
    });

    closeModal();
    route();
  });
}

/* Botón de comentar en citas ya pasadas */

const workflowAppointments = appointments;

appointments = function () {
  workflowAppointments();

  if (data.role !== "cliente" || isGuest()) return;

  const eligible = data.bookings.filter(
    (a) =>
      a.status !== "cancelada" &&
      new Date(a.date + "T" + a.time + ":00-07:00") <= new Date(),
  );

  if (!eligible.length) return;

  $(".content")?.insertAdjacentHTML(
    "beforeend",
    `
      <section class="wf-panel">
        <h2>Comparte tu experiencia</h2>
        ${
          eligible.map((a) => `
            <div class="wf-charge">
              <div>
                <strong>${esc(a.businessName)}</strong>
                <p>${esc(a.service)} · ${esc(a.date)}</p>
              </div>

              <button
                class="secondary"
                onclick="writeBusinessReview('${a.id}')"
              >
                Comentar
              </button>
            </div>
          `).join("")
        }
      </section>
    `,
  );
};

/* Chat */

function wfChatHTML(messages) {
  return `
    <section class="wf-panel">
      <h2>Conversación con administración</h2>
      <p class="mini-note">
        Este chat es privado entre el negocio y JALO.
      </p>

      <div class="wf-chat" id="wfchatmessages">
        ${
          messages.map((m) => `
            <article class="wf-message ${
              m.sender_id === data.me.id ? "mine" : ""
            }">
              <span>
                ${m.sender_role === "creador" ? "Administración" : "Negocio"}
              </span>
              <p>${esc(m.message)}</p>
              <small>${wfDate(m.created_at)}</small>
            </article>
          `).join("") ||
          "<p class='muted'>Inicia una conversación.</p>"
        }
      </div>

      <form id="wfchatform" class="wf-chat-form">
        <textarea
          id="wfchattext"
          required
          maxlength="2000"
          placeholder="Escribe tu mensaje…"
        ></textarea>
        <button class="primary">Enviar</button>
      </form>
    </section>
  `;
}

function bindWorkflowChat(businessId) {
  const form = $("#wfchatform");
  if (!form) return;

  form.onsubmit = (event) => {
    event.preventDefault();

    wfRun(async () => {
      await wf("chat-send", {
        business: businessId,
        message: $("#wfchattext").value,
      });

      if (data.role === "creador") {
        await openAdminBusinessChat(businessId);
      } else {
        await businessWorkspace("chat");
      }
    });
  };

  const chat = $("#wfchatmessages");
  if (chat) chat.scrollTop = chat.scrollHeight;
}

async function openAdminBusinessChat(forcedId = null) {
  const id = forcedId || $("#wfadminbusiness")?.value;
  if (!id) return;

  const r = await wf("workspace", { business: id });

  workflowState.currentBusiness = id;

  shell(`
    <div class="wf-heading">
      <h1>${esc(find(id)?.name || "Chat con negocio")}</h1>
    </div>

    ${wfChatHTML(r.messages)}

    <a class="text-link" href="#/admin-negocios">
      Volver a incorporación
    </a>
  `);

  bindWorkflowChat(id);
}

/* Navegación */

const workflowRoute = route;

route = function () {

  if (data.businessPending) {
  return wfPendingBusinessScreen();
}
  const [page, id, third] =
    location.hash.replace(/^#\/?/, "").split("/");

  if (page === "contrato-negocio") {
    return wfRun(() => showBusinessContract(id));
  }

  if (page === "activar-negocio") {
    workflowRoute();
    activateBusinessAccount();
    return;
  }

  if (page === "admin-negocios") {
    if (data.role !== "creador") return workflowRoute();
    return wfRun(workflowAdminPanel);
  }

  if (
    page === "negocio-panel" &&
    data.role === "negocio"
  ) {
    return wfRun(() => businessWorkspace(id || "resumen"));
  }

  workflowRoute();

  if (data.role === "creador") {
    $(".content")?.insertAdjacentHTML(
      "afterbegin",
      `
        <div class="wf-admin-access">
          <a class="primary" href="#/admin-negocios">
            Solicitudes, contratos, publicidad y chat
          </a>
        </div>
      `,
    );
  }

  if (
    page === "negocio" &&
    data.role === "cliente" &&
    !isGuest() &&
    find(id)
  ) {
    $(".content")?.insertAdjacentHTML(
      "beforeend",
      `<section class="wf-panel" id="wfpublicreviews">
        Cargando comentarios…
      </section>`,
    );

    wfRun(() =>
      loadBusinessReviews(id, "#wfpublicreviews", false),
    );
  }
};

/* Tiempo activo en la tienda virtual */

let workflowVisit = null;

setInterval(() => {
  const [page, businessId] =
    location.hash.replace(/^#\/?/, "").split("/");

  if (
    page !== "negocio" ||
    isGuest() ||
    data.role !== "cliente"
  ) {
    workflowVisit = null;
    return;
  }

  if (
    !workflowVisit ||
    workflowVisit.business !== businessId
  ) {
    workflowVisit = {
      id: crypto.randomUUID(),
      business: businessId,
      seconds: 0,
    };
  }

  if (
    document.visibilityState !== "visible" ||
    Date.now() - lastActivity > 60000
  ) {
    return;
  }

  workflowVisit.seconds += 15;

  wf("visit", {
    business: businessId,
    session: workflowVisit.id,
    seconds: workflowVisit.seconds,
  }).catch(() => {});
}, 15000);

/* Publicidad real: marca y destaca tarjetas pagadas */

const workflowResults = clientResults;

clientResults = function () {
  workflowResults();

  const grid = $("#clientresults");
  if (!grid) return;

  const promoted = [];

  for (const card of grid.querySelectorAll(".market-card")) {
    const link = card.querySelector(".market-cover");
    const businessId = link?.getAttribute("href")?.split("/").pop();

    if (workflowState.sponsored.has(businessId)) {
      card.classList.add("wf-sponsored");
      promoted.push(card);
    }
  }

  for (const card of promoted.reverse()) {
    grid.prepend(card);
  }
};

setInterval(() => {
  if (!cloudReady || !document.querySelector("#clientresults")) return;

  wf("promotions")
    .then((r) => {
      workflowState.sponsored = new Set(
        r.items.map((p) => p.business),
      );

      if ($("#clientresults")) clientResults();
    })
    .catch(() => {});
}, 30000);

/* Actualiza chat sin perder el mensaje que estás escribiendo */

setInterval(async () => {
  if (
    !cloudReady ||
    !$("#wfchatmessages") ||
    document.visibilityState !== "visible"
  ) {
    return;
  }

  try {
    const r = await wf("workspace", {
      business: workflowState.currentBusiness,
    });

    const box = $("#wfchatmessages");
    if (!box) return;

    const nearBottom =
      box.scrollHeight - box.scrollTop - box.clientHeight < 80;

    const temp = document.createElement("div");
    temp.innerHTML = wfChatHTML(r.messages);

    const newMessages = temp.querySelector("#wfchatmessages");

    if (newMessages && box.innerHTML !== newMessages.innerHTML) {
      box.innerHTML = newMessages.innerHTML;

      if (nearBottom) box.scrollTop = box.scrollHeight;
    }
  } catch {}
}, 10000);


async function viewChargeReceipt(id){try{const r=await wf("charge-receipt",{id});modal(`<h2>Comprobante de pago</h2><img style="max-width:100%" src="${esc(r.url)}" alt="Comprobante"><button onclick="validateBusinessCharge('${id}')">Volver a validar</button>`);}catch(e){cloudError(e);}}
