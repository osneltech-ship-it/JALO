/* JALO: anuncios, reservas y valoraciones.
   Cargar después de los demás scripts de la aplicación. */

(() => {
  "use strict";

  const baseHome = clientHome;
  const baseProfile = clientProfile;
  const baseAppointments = appointments;
  const baseCard = clientCard;
  const baseRoute = route;

  let bannerTimer;
  let appointmentTimer;

  const ads = [
    {
      image: "/anuncios/jalo-anuncio-1.png",
      alt: "Descubre negocios de Navojoa en JALO",
    },
    {
      image: "/anuncios/jalo-anuncio-2.png",
      alt: "Elige tu servicio y reserva tu próxima cita en JALO",
    },
    {
      image: "/anuncios/jalo-anuncio-3.png",
      alt: "Descubre los beneficios de fidelidad en JALO",
    },
  ];

  function startTime(a) {
    if (a.startsAt) return Date.parse(a.startsAt);

    // Navojoa utiliza UTC-7.
    const time = String(a.time || "").slice(0, 5);
    return Date.parse(`${a.date}T${time}:00-07:00`);
  }

  function myAppointments() {
    return (data.bookings || []).filter(a =>
      (a.userId === data.me?.id || a.customerKey === data.me?.id) && (!window.jaloScopedBusiness?.() || a.business===window.jaloScopedBusiness())
    );
  }

  function upcoming() {
    const now = Date.now();

    return myAppointments()
      .filter(a =>
        a.status !== "cancelada" &&
        a.status !== "completada" &&
        Number.isFinite(startTime(a)) &&
        startTime(a) > now
      )
      .sort((a, b) => startTime(a) - startTime(b));
  }

  function previous() {
    const now = Date.now();

    return myAppointments()
      .filter(a =>
        Number.isFinite(startTime(a)) &&
        (
          startTime(a) <= now ||
          a.status === "completada"
        )
      )
      .sort((a, b) => startTime(b) - startTime(a));
  }

  function ratingFor(id) {
    return (data.businessRatings || [])
      .find(r => r.business_id === id);
  }

  function ratingHTML(id) {
    const r = ratingFor(id);

    if (!r || !Number(r.total)) {
      return `<span class="jalo-rating jalo-rating-empty">
        Nuevo · sin valoraciones
      </span>`;
    }

    return `<span class="jalo-rating"
      aria-label="${Number(r.average).toFixed(1)} de 5 estrellas,
      ${Number(r.total)} valoraciones">
      <span aria-hidden="true">★</span>
      <strong>${Number(r.average).toFixed(1)}</strong>
      <small>(${Number(r.total)})</small>
    </span>`;
  }

  clientCard = function (b) {
    const template = document.createElement("template");
    template.innerHTML = baseCard(b);

    template.content
      .querySelector(".market-cover")
      ?.insertAdjacentHTML("beforeend", ratingHTML(b.id));

    return template.innerHTML;
  };

  clientHome = function () {
    baseHome();
    clearInterval(bannerTimer);

    const host = document.querySelector(".market-welcome");
    if (!host) return;

    host.classList.add("jalo-ad-carousel");
    host.setAttribute("aria-label", "Anuncios de JALO");
    host.setAttribute("aria-roledescription", "carrusel");

    host.innerHTML = `
      <div class="jalo-ad-slides">
        ${ads.map((ad, i) => `
          <img
            src="${ad.image}"
            alt="${ad.alt}"
            class="jalo-ad-slide ${i === 0 ? "is-active" : ""}"
            ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'}
            aria-hidden="${i !== 0}"
          >
        `).join("")}
      </div>

      <div class="jalo-ad-controls">
        <div class="jalo-ad-dots">
          ${ads.map((_, i) => `
            <button type="button"
              aria-label="Ver anuncio ${i + 1}"
              aria-pressed="${i === 0}"
              data-ad="${i}"
              class="${i === 0 ? "is-active" : ""}">
            </button>
          `).join("")}
        </div>

        <button type="button" class="jalo-ad-pause"
          aria-label="Pausar anuncios">Ⅱ</button>
      </div>
    `;

    let index = 0;
    let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const pauseButton = host.querySelector(".jalo-ad-pause");

    function show(next) {
      index = next;

      host.querySelectorAll(".jalo-ad-slide").forEach((el, i) => {
        el.classList.toggle("is-active", i === index);
        el.setAttribute("aria-hidden", String(i !== index));
      });

      host.querySelectorAll("[data-ad]").forEach((el, i) => {
        el.classList.toggle("is-active", i === index);
        el.setAttribute("aria-pressed", String(i === index));
      });
    }

    function updatePause() {
      pauseButton.textContent = paused ? "▶" : "Ⅱ";
      pauseButton.setAttribute(
        "aria-label",
        paused ? "Reanudar anuncios" : "Pausar anuncios"
      );
    }

    host.querySelectorAll("[data-ad]").forEach(button => {
      button.onclick = () => show(Number(button.dataset.ad));
    });

    pauseButton.onclick = () => {
      paused = !paused;
      updatePause();
    };

    updatePause();

    bannerTimer = setInterval(() => {
      if (!host.isConnected) {
        clearInterval(bannerTimer);
        return;
      }

      if (
        paused ||
        document.hidden ||
        host.matches(":hover") ||
        host.contains(document.activeElement)
      ) return;

      show((index + 1) % ads.length);
    }, 6000);
  };

  function reservationCard(a, past) {
    const b = find(a.business);
    const cancelled = a.status === "cancelada";

    return `
      <article class="jalo-reservation">
        <div class="jalo-reservation-logo">
          ${b?.logo
            ? `<img src="${esc(b.logo)}" alt="">`
            : `<span>${esc((a.businessName || b?.name || "J").slice(0, 2))}</span>`
          }
        </div>

        <div class="jalo-reservation-body">
          <div class="jalo-reservation-top">
            <h2>${esc(a.businessName || b?.name || "Negocio")}</h2>
            ${a.status==='revision'?(a.mode==='domicilio'&&!a.depositCents?'<span class="badge">Domicilio pendiente de confirmación</span>':'<span class="badge">Pendiente de verificación</span>'):a.status==='anticipo'?'<span class="badge">Esperando anticipo</span>':''}
            ${cancelled
              ? '<span class="jalo-cancelled">Cancelada</span>'
              : ""}
          </div>

          <p class="jalo-reservation-service">${esc(a.service || "Servicio")}${a.mode==='domicilio'?' · A domicilio':''}</p>${a.mode==='domicilio'&&a.homeAddress?`<p class="mini-note">Dirección: ${esc(a.homeAddress)}</p>`:''}

          <div class="jalo-reservation-meta">
            <span>${esc(prettyDate(a.date))}</span>
            <strong>${esc(String(a.time || "").slice(0, 5))}</strong>
            <span>${money(Number(a.price || 0))}</span>
          </div>

          ${a.staff
            ? `<p class="jalo-reservation-staff">${esc(a.staff)}</p>`
            : ""}

          <div class="jalo-reservation-actions">
            <a href="#/negocio/${encodeURIComponent(a.business)}">
              ${past && !cancelled ? "Ver negocio y compartir experiencia" : "Ver negocio"}
            </a>

            ${a.status==='anticipo'?`<button onclick="jaloDepositResume('${esc(a.id)}')">Adjuntar comprobante</button>`:''}
            ${!past && a.status==='confirmada'
              ? `<button type="button" onclick="jaloEditAppointment('${esc(a.id)}')">Editar cita</button><button type="button" data-cancel-appointment="${esc(a.id)}">
                  Cancelar
                </button>`
              : ""}
          </div>
        </div>
      </article>
    `;
  }

  function renderReservations(past = false) {
    clearTimeout(appointmentTimer);

    if (isGuest()) {
      clientHome();
      needAccount();
      return;
    }

    const items = past ? previous() : upcoming();

    shell(`
      <section class="jalo-reservations-page">
        <h1>${past ? "Citas anteriores" : "Tus reservas en un solo lugar"}</h1>

        <div class="jalo-reservations-list">
          ${items.map(a => reservationCard(a, past)).join("") ||
            `<div class="jalo-reservations-empty">
              <span aria-hidden="true">◇</span>
              <p>${past
                ? "Aquí aparecerán tus citas anteriores."
                : "Todavía no tienes próximas reservas."}</p>
              <a href="#/">Explorar negocios</a>
            </div>`
          }
        </div>
      </section>
    `, past ? "perfil" : "citas");

    document.querySelectorAll("[data-cancel-appointment]").forEach(button => {
      button.onclick = () => cancelBooking(button.dataset.cancelAppointment);
    });

    if (past || !items.length) return;

    // Actualiza al llegar la hora de la siguiente cita.
    // El límite evita desbordar el temporizador del navegador.
    const delay = Math.min(
      Math.max(startTime(items[0]) - Date.now() + 50, 50),
      2147483647
    );

    appointmentTimer = setTimeout(() => {
      if (location.hash.replace(/\/$/, "") !== "#/citas") return;

      if (document.querySelector("#modal[open]")) {
        appointmentTimer = setTimeout(() => {
          if (location.hash === "#/citas") renderReservations(false);
        }, 1000);
        return;
      }

      const y = window.scrollY;
      renderReservations(false);
      window.scrollTo(0, y);
    }, delay);
  }

  appointments = function () {
    if (data.role !== "cliente") return baseAppointments();
    renderReservations(false);
  };

  clientProfile = function () {
    baseProfile();

    const shortcuts = document.querySelector(".account-shortcuts");
    if (!shortcuts || document.querySelector(".jalo-history-link")) return;

    shortcuts.insertAdjacentHTML("afterbegin", `
      <a class="jalo-history-link" href="#/citas-anteriores">
        ${icon("bag")} Citas anteriores →
      </a>
    `);
  };

  async function addBusinessExperience(id) {
    if (isGuest() || data.role !== "cliente") return;

    const target = document.querySelector("#wfpublicreviews");
    if (!target || document.querySelector("#jalo-experience")) return;

    const eligible = previous().filter(a =>
      a.business === id &&
      a.status !== "cancelada" &&
      startTime(a) <= Date.now()
    );

    if (!eligible.length) return;

    const panel = document.createElement("section");
    panel.id = "jalo-experience";
    panel.className = "jalo-experience";

    panel.innerHTML = `
      <h2>Tu experiencia cuenta</h2>
      <p>Valora el negocio después de tu cita.</p>
      ${eligible.map(a => `
        <button type="button" data-review-appointment="${esc(a.id)}">
          <span>${esc(a.service)} · ${esc(prettyDate(a.date))}</span>
          <strong>Valorar →</strong>
        </button>
      `).join("")}
    `;

    target.before(panel);

    panel.querySelectorAll("[data-review-appointment]").forEach(button => {
      button.onclick = () => writeBusinessReview(button.dataset.reviewAppointment);
    });
  }

  writeBusinessReview = async function (appointmentId) {
    try {
      const appointment = myAppointments().find(a => a.id === appointmentId);

      if (
        !appointment ||
        appointment.status === "cancelada" ||
        !(startTime(appointment) <= Date.now())
      ) {
        return toast("Podrás valorar el negocio después de la hora de tu cita.");
      }

      const result = await wf("reviews", { business: appointment.business });
      const existing = (result.items || []).find(r =>
        r.appointment_id === appointmentId &&
        r.customer_id === data.me.id
      );

      if (
        existing &&
        Date.now() >= Date.parse(existing.created_at) + 3600000
      ) {
        return toast("La primera hora de edición ya terminó.");
      }

      modal(`
        <form id="jalo-review-form" class="jalo-review-form">
          <h2>${existing ? "Editar experiencia" : "¿Cómo fue tu experiencia?"}</h2>
          <p>${esc(appointment.businessName || find(appointment.business)?.name || "")}</p>

          <fieldset class="jalo-stars">
            <legend>Selecciona tu calificación</legend>
            ${[1, 2, 3, 4, 5].map(n => `
              <label>
                <input type="radio" name="rating" value="${n}" required
                  ${Number(existing?.rating) === n ? "checked" : ""}>
                <span aria-hidden="true">★</span>
                <small>${n}</small>
                <span class="jalo-sr-only">${n} estrellas</span>
              </label>
            `).join("")}
          </fieldset>

          <label>
            Comparte tu experiencia
            <textarea name="comment" required minlength="3"
              maxlength="1500" rows="4"
              placeholder="¿Qué te gustó de tu visita?">${esc(existing?.comment || "")}</textarea>
          </label>

          <p class="jalo-review-help">
            Puedes editar o eliminar tu comentario durante la primera hora.
          </p>

          <button class="primary full" type="submit">Guardar valoración</button>
        </form>
      `);

      document.querySelector("#jalo-review-form").onsubmit = async event => {
        event.preventDefault();

        const form = event.currentTarget;
        const values = new FormData(form);
        const button = form.querySelector('[type="submit"]');
        button.disabled = true;

        try {
          await wf("review-save", {
            appointment: appointmentId,
            action: "comentar",
            text: String(values.get("comment") || "").trim(),
            rating: Number(values.get("rating")),
          });

          await refreshCloud(false);
          closeModal();
          route();
          toast("Gracias. Tu valoración fue guardada.");
        } catch (error) {
          cloudError(error);
          button.disabled = false;
        }
      };
    } catch (error) {
      cloudError(error);
    }
  };

  route = function () {
    clearTimeout(appointmentTimer);

    const [page, encodedId] = location.hash.replace(/^#\/?/, "").split("/");

    if (data.role === "cliente" && page === "citas-anteriores") {
      closeModal();
      renderReservations(true);
      window.scrollTo(0, 0);
      return;
    }

    const result = baseRoute();

    if (data.role === "cliente" && page === "negocio" && !isGuest()) {
      const id = decodeURIComponent(encodedId || "");

      const heading = document.querySelector(".client-content h1");

      if (heading && !document.querySelector(".jalo-detail-rating")) {
        heading.insertAdjacentHTML(
          "afterend",
          `<div class="jalo-detail-rating">${ratingHTML(id)}</div>`
        );
      }

      addBusinessExperience(id);
    }

    return result;
  };

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && data.role === "cliente") {
      if (location.hash === "#/citas") renderReservations(false);
      if (location.hash === "#/citas-anteriores") renderReservations(true);
    }
  });

  // Aplica los cambios si la pantalla inicial ya fue dibujada.
  if (document.querySelector(".client-content")) route();
})();