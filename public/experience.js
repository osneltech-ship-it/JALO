"use strict";

const JALO_TERMS_VERSION = "2026-10-09.1";

const jaloInboxState = {
  page: 1,
  loadedAt: null,
  busy: false,
};

/*
 * Texto operativo inicial.
 * Antes del lanzamiento público, completa los datos formales
 * del responsable y revisa el aviso de privacidad.
 */
function jaloTermsHTML() {
  return `
    <div class="jx-legal">
      <h3>Términos de uso y privacidad de JALO</h3>
      <p>Versión ${JALO_TERMS_VERSION}</p>

      <h4>Uso de la plataforma</h4>
      <p>
        JALO permite consultar negocios, solicitar citas, consultar
        beneficios y comunicarse con la administración. Los servicios
        presenciales los presta cada negocio.
      </p>

      <h4>Datos de tu cuenta</h4>
      <p>
        Utilizamos nombre, apellidos, teléfono, correo y, si la añades,
        fotografía para gestionar tu cuenta y tus solicitudes.
        No solicitamos códigos de verificación de teléfono o correo.
      </p>

      <h4>Citas y comunicaciones</h4>
      <p>
        Guardamos las citas y los datos necesarios para gestionarlas.
        Los negocios reciben la información necesaria para atenderlas.
        Puedes elegir recordatorios por WhatsApp. Las notificaciones
        del dispositivo requieren tu permiso.
      </p>

      <h4>Ubicación</h4>
      <p>
        Con tu autorización, consultamos la ubicación para buscar
        negocios cercanos y ofrecer invitaciones mientras usas JALO.
        Aceptar estos términos no activa la ubicación del teléfono.
      </p>

      <h4>Llamadas y calendario</h4>
      <p>
        Los enlaces de llamada abren el marcador del teléfono.
        JALO no necesita leer contactos ni historial de llamadas.
        La conexión con Google Calendar requiere autorización de Google.
      </p>

      <h4>Actividad y administración</h4>
      <p>
        Registramos sesiones, visitas a perfiles, citas, comentarios,
        denuncias y conversaciones con administración para operar y
        gestionar la plataforma. No obtenemos conversaciones externas
        ni contraseñas en texto legible.
      </p>

      <h4>Control de tus datos</h4>
      <p>
        Puedes editar tu perfil y solicitar aclaraciones, correcciones
        o baja de tu cuenta a osneltech@gmail.com.
        Los registros de pagos y operaciones pueden conservarse
        cuando sea necesario para atender obligaciones o aclaraciones.
      </p>

      <h4>Soporte</h4>
      <p>
        Correo: osneltech@gmail.com.<br>
        Teléfono: 6421507130.
      </p>
    </div>
  `;
}

function jaloAcceptanceFields() {
  return `
    <details class="jx-legal-details">
      <summary>Leer términos y aviso de privacidad</summary>
      ${jaloTermsHTML()}
    </details>

    <label class="jx-check">
      <input id="jx-accept" type="checkbox" required>
      <span>Acepto los términos de uso y el aviso de privacidad.</span>
    </label>

    <label class="jx-check">
      <input id="jx-whatsapp" type="checkbox">
      <span>Quiero confirmaciones y recordatorios de citas por WhatsApp.</span>
    </label>
  `;
}

/* Registro de cliente. Conserva el flujo de negocios actual. */

const jaloPreviousSignup = cloudSignup;

cloudSignup = function (type = "cliente") {
  if (type !== "cliente") return jaloPreviousSignup(type);

  modal(`
    <h2>Crea tu cuenta JALO</h2>
    <p class="subtitle">Tu correo será tu usuario para iniciar sesión.</p>

    <form id="jx-signup">
      <div class="form-row">
        <label>Nombre
          <input id="jx-first" required maxlength="80"
            autocomplete="given-name">
        </label>
        <label>Apellidos
          <input id="jx-last" required maxlength="100"
            autocomplete="family-name">
        </label>
      </div>

      <label>Teléfono
        <input id="jx-phone" type="tel" inputmode="numeric"
          required pattern="[0-9]{10}" maxlength="10"
          placeholder="6420000000" autocomplete="tel-national">
      </label>

      <label>Correo
        <input id="jx-email" type="email" required
          autocomplete="email">
      </label>

      ${wfPasswordField("jx-password", "Contraseña")}
      ${wfPasswordField("jx-repeat", "Confirmar contraseña")}

      ${jaloAcceptanceFields()}

      <button class="primary full" type="submit">Crear cuenta</button>
      <button class="text-link" type="button" onclick="cloudLogin()">
        Ya tengo cuenta
      </button>
    </form>
  `);

  const form = document.getElementById("jx-signup");

  form.onsubmit = async event => {
    event.preventDefault();

    const password = document.getElementById("jx-password").value;

    if (password !== document.getElementById("jx-repeat").value) {
      return toast("Las contraseñas no coinciden");
    }

    if (!document.getElementById("jx-accept").checked) {
      return toast("Acepta los términos y el aviso de privacidad");
    }

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;

    try {
      const first = document.getElementById("jx-first").value.trim();
      const last = document.getElementById("jx-last").value.trim();

      await authRequest("signup", {
        email: document.getElementById("jx-email").value.trim(),
        password,
        data: {
          name: first + " " + last,
          first_name: first,
          last_name: last,
          phone: document.getElementById("jx-phone").value,
          terms_version: JALO_TERMS_VERSION,
          terms_accepted: true,
          whatsapp_reminders:
            document.getElementById("jx-whatsapp").checked,
        },
      });

      cloudSession = null;
      localStorage.removeItem("jalo-auth");

      modal(`
        <h2>Cuenta creada</h2>
        <p>Inicia sesión con tu correo y contraseña.</p>
        <button class="primary full" onclick="cloudLogin()">
          Iniciar sesión
        </button>
      `);
    } catch (error) {
      cloudError(error);
      button.disabled = false;
    }
  };
};

/* Contador de notificaciones */

function jaloUpdateNotificationBadge() {
  const button = document.querySelector(
    '.client-top-actions button[aria-label="Notificaciones"]'
  );

  if (!button) return;

  button.querySelectorAll(".notification-dot, .jx-badge")
    .forEach(element => element.remove());

  const unread = Number(data.notificationInbox?.unread || 0);

  button.setAttribute(
    "aria-label",
    unread
      ? `Notificaciones: ${unread} sin leer`
      : "Notificaciones"
  );

  // Selector estable para futuras actualizaciones.
  button.dataset.jaloNotifications = "true";

  if (unread) {
    const badge = document.createElement("span");
    badge.className = "jx-badge";
    badge.textContent = unread > 99 ? "99+" : String(unread);
    button.appendChild(badge);
  }
}

// También encuentra la campana después de actualizar su aria-label.
function jaloRefreshBadge() {
  const button = document.querySelector(
    '[data-jalo-notifications="true"]'
  );

  if (button) button.setAttribute("aria-label", "Notificaciones");
  jaloUpdateNotificationBadge();
}

const jaloExperienceShell = shell;

shell = function (...args) {
  const result = jaloExperienceShell.apply(this, args);
  jaloRefreshBadge();
  jaloRemoveRepeatedWhatsapp();
  return result;
};

function jaloRemoveRepeatedWhatsapp() {
  const checkbox = document.getElementById("whatsappconsent");
  if (!checkbox) return;

  checkbox.checked = data.preferences?.whatsapp_reminders === true;
  const label = checkbox.closest("label");
  if (label) label.hidden = true;
}

/* Bandeja de notificaciones */

notifications = function () {
  if (isGuest()) return needAccount();

  if (data.role !== "cliente") {
    return clientBaseNotifications();
  }

  location.hash = "/notificaciones";
  return wfRun(() => jaloNotificationScreen(1));
};

async function jaloNotificationScreen(page = 1) {
  const inbox = await cloudAPI("notification-inbox", { page });

  data.notificationInbox = inbox;
  jaloInboxState.page = inbox.page;
  jaloInboxState.loadedAt = new Date().toISOString();

  shell(`
    <div class="client-page-heading">
      <span class="eyebrow">TU ACTIVIDAD EN JALO</span>
      <h1>Notificaciones</h1>
      <p>${inbox.unread} sin leer</p>
    </div>

    <section class="jx-inbox">
      <div class="jx-inbox-tools">
        <strong>Actividad reciente</strong>
        <button id="jx-read-all" class="text-link"
          ${!inbox.unread ? "disabled" : ""}>
          Marcar todas como leídas
        </button>
      </div>

      <div id="jx-notice-list"></div>

      <div class="jx-pagination">
        <button id="jx-prev" ${page <= 1 ? "disabled" : ""}>
          Anterior
        </button>
        <span>Página ${inbox.page}</span>
        <button id="jx-next"
          ${page * 30 >= inbox.total ? "disabled" : ""}>
          Siguiente
        </button>
      </div>
    </section>
  `);

  const list = document.getElementById("jx-notice-list");

  if (!inbox.items.length) {
    list.innerHTML = `
      <div class="client-empty">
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

    const date = new Date(notice.created_at).toLocaleString("es-MX", {
      timeZone: "America/Hermosillo",
      dateStyle: "short",
      timeStyle: "short",
    });

    button.innerHTML = `
      <span class="jx-notice-icon">${icon("bell")}</span>
      <span class="jx-notice-copy">
        <strong>${esc(notice.title)}</strong>
        <span>${esc(notice.text)}</span>
        <small>${esc(date)}</small>
      </span>
      ${notice.read_at ? "" : '<span class="jx-unread-dot"></span>'}
    `;

    button.onclick = () => wfRun(async () => {
      button.disabled = true;

      try {
        await cloudAPI("notification-read", { id: notice.id });

        await jaloNotificationScreen(page);

        // Las invitaciones pueden abrir el negocio relacionado.
        if (
          notice.business_id &&
          /invit|visitar/i.test(notice.title || "") &&
          find(notice.business_id)
        ) {
          location.hash = "/negocio/" + notice.business_id;
        }
      } catch (error) {
        button.disabled = false;
        throw error;
      }
    });

    list.appendChild(button);
  }

  document.getElementById("jx-read-all").onclick = () =>
    wfRun(async () => {
      await cloudAPI("notification-read", {
        before: jaloInboxState.loadedAt,
      });
      await jaloNotificationScreen(page);
    });

  document.getElementById("jx-prev").onclick = () =>
    wfRun(() => jaloNotificationScreen(page - 1));

  document.getElementById("jx-next").onclick = () =>
    wfRun(() => jaloNotificationScreen(page + 1));
}

/* Preferencias: un solo lugar para administrar WhatsApp */

function jaloCommunicationPreferences() {
  modal(`
    <h2>Comunicaciones de JALO</h2>
    <form id="jx-preferences">
      <label class="jx-check">
        <input id="jx-preference-whatsapp" type="checkbox"
          ${data.preferences?.whatsapp_reminders ? "checked" : ""}>
        <span>Confirmaciones y recordatorios de citas por WhatsApp.</span>
      </label>
      <button class="primary full" type="submit">Guardar</button>
    </form>
  `);

  document.getElementById("jx-preferences").onsubmit = event => {
    event.preventDefault();

    wfRun(async () => {
      await cloudAPI("preferences-save", {
        whatsapp:
          document.getElementById("jx-preference-whatsapp").checked,
      });

      closeModal();
      await refreshCloud(false);
      clientProfile();
    });
  };
}

const jaloExperienceProfile = clientProfile;

clientProfile = function () {
  jaloExperienceProfile();

  const shortcuts = document.querySelector(".account-shortcuts");
  if (!shortcuts) return;

  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Comunicaciones y recordatorios →";
  button.onclick = jaloCommunicationPreferences;
  shortcuts.appendChild(button);
};

/* Aceptación pendiente, cuando sea necesaria */

function jaloNeedsTerms() {
  if (isGuest() || data.role !== "cliente") return false;

  const preferences = data.preferences;

  return !(
    preferences?.terms_status === "test_exempt" ||
    (
      preferences?.terms_status === "accepted" &&
      preferences?.terms_version === JALO_TERMS_VERSION
    )
  );
}

function jaloTermsScreen() {
  shell(`
    <section class="account-card">
      <h2>Antes de continuar</h2>
      <p>Revisa las condiciones y elige tus comunicaciones.</p>
      <form id="jx-accept-existing">
        ${jaloAcceptanceFields()}
        <button class="primary full" type="submit">Continuar</button>
      </form>
    </section>
  `);

  document.getElementById("jx-accept-existing").onsubmit = event => {
    event.preventDefault();

    wfRun(async () => {
      await cloudAPI("preferences-save", {
        accept: document.getElementById("jx-accept").checked,
        whatsapp: document.getElementById("jx-whatsapp").checked,
      });

      await refreshCloud(false);
      route();
    });
  };
}

const jaloExperienceRoute = route;

route = function () {
  if (
    cloudReady &&
    !isPreview() &&
    jaloNeedsTerms()
  ) {
    return jaloTermsScreen();
  }

  if (
    location.hash === "#/notificaciones" &&
    data.role === "cliente"
  ) {
    if (isGuest()) return needAccount();
    return wfRun(() => jaloNotificationScreen(1));
  }

  return jaloExperienceRoute();
};

/* Bienvenida de permisos: se muestra una vez en este navegador */

function jaloPermissionWelcome() {
  modal(`
    <div class="jx-permission-heading">
      ${icon("bell")}
      <h2>JALO, a tu ritmo</h2>
      <p>Activa las funciones que quieras utilizar en este dispositivo.</p>
    </div>

    <div class="jx-permission-options">
      <button class="secondary full" id="jx-enable-push">
        Activar notificaciones
      </button>

      <button class="secondary full" id="jx-enable-location">
        Permitir ubicación
      </button>

      <p class="small">
        La ubicación ayuda a encontrar negocios cercanos.
        Los enlaces de llamada abren el marcador sin acceder
        a tus contactos.
      </p>

      <button class="primary full" id="jx-permissions-done">
        Continuar
      </button>
    </div>
  `);

  document.getElementById("jx-enable-push").onclick = () => {
    if (isGuest()) {
      toast("Inicia sesión para vincular notificaciones a tu cuenta");
      return;
    }

    cloudPush();
  };

  document.getElementById("jx-enable-location").onclick = () => {
    if (!navigator.geolocation) {
      toast("La ubicación no está disponible");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      () => {},
      () => toast("Puedes continuar sin ubicación"),
      { timeout: 10000, maximumAge: 60000 }
    );
  };

  document.getElementById("jx-permissions-done").onclick = () => {
    localStorage.setItem("jalo-permissions-welcome-v1", "done");
    closeModal();
  };
}

const jaloWelcomeTimer = setInterval(() => {
  // Un enlace directo no debe quedar cubierto por la bienvenida de permisos.
  if (window.JALO_DIRECT_VISIT) return;
  if (
    !cloudReady ||
    isPreview() ||
    document.getElementById("modal")?.open ||
    jaloNeedsTerms() ||
    data.businessPending ||
    data.me?.mustChangePassword
  ) return;

  if (localStorage.getItem("jalo-permissions-welcome-v1")) {
    clearInterval(jaloWelcomeTimer);
    return;
  }

  if (data.role !== "cliente") return;

  clearInterval(jaloWelcomeTimer);
  jaloPermissionWelcome();
}, 1500);

/* Actualiza el contador sin reconstruir el buscador o formularios */

setInterval(async () => {
  if (
    !cloudReady ||
    isPreview() ||
    isGuest() ||
    data.role !== "cliente" ||
    jaloNeedsTerms() ||
    document.visibilityState !== "visible" ||
    jaloInboxState.busy
  ) return;

  jaloInboxState.busy = true;

  try {
    const inbox = await cloudAPI("notification-inbox", { page: 1 });
    data.notificationInbox = inbox;
    jaloRefreshBadge();
  } catch {
    // Conserva la última bandeja si hay una falla temporal.
  } finally {
    jaloInboxState.busy = false;
  }
}, 30000);