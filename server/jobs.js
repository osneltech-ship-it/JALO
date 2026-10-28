import * as db from "./db.js";
export function whatsappConfigured() {
  return [
    "WHATSAPP_API_VERSION",
    "WHATSAPP_PHONE_NUMBER_ID",
    "WHATSAPP_ACCESS_TOKEN",
  ].every((k) => !!process.env[k]);
}
export async function processJobs() {
  await db.rpc("jalo_billing");
  const jobs = await db.rpc("jalo_claim_jobs", { p_limit: 5 });
  const results = [];
  for (const job of jobs) {
    try {

      if (
          job.channel === "whatsapp" &&
          process.env.WHATSAPP_DELIVERY_MODE === "manual"
        ) {
          await finish(job, "skipped", "WhatsApp en modalidad manual");
          continue;
        }
      if (job.appointment_id) {
        const a = await db.one("appointments", "id=eq." + job.appointment_id);
        if (!a || a.status !== "confirmada") {
          await finish(job, "cancelled");
          continue;
        }
      }
      if (job.channel === "push") {
        await db.upsert("notifications", { job_id:job.id,target_key:job.target_key,business_id:job.business_id,
          title:job.payload.kind === "billing" ? "Aviso de tu cuenta" : "Tu próxima visita",
          text:job.payload.text || "Tienes una notificación en JALO" },"job_id");
      }
      if (job.channel === "whatsapp") {
        if (!whatsappConfigured()) {
          await db.patch("jobs", "id=eq." + job.id, {
            status: "pending",
            due_at: new Date(Date.now() + 3600000).toISOString(),
            last_error: "WhatsApp no configurado",
            attempts: job.attempts - 1,
          });
          continue;
        }
        const template =
          job.payload.kind === "billing"
            ? process.env.WHATSAPP_TEMPLATE_BILLING
            : job.payload.kind === "invitation"
              ? process.env.WHATSAPP_TEMPLATE_INVITATION
              : process.env.WHATSAPP_TEMPLATE_APPOINTMENT;
        if (!template)
          throw new Error("Falta el nombre de la plantilla aprobada");
        let response;
        try {
          response = await fetch(
            `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
            {
              method: "POST",
              headers: {
                Authorization: "Bearer " + process.env.WHATSAPP_ACCESS_TOKEN,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                messaging_product: "whatsapp",
                to: job.phone,
                type: "template",
                template: {
                  name: template,
                  language: { code: process.env.WHATSAPP_LANGUAGE || "es_MX" },
                  components: [
                    {
                      type: "body",
                      parameters: [
                        job.payload.name,
                        job.payload.text,
                        process.env.APP_URL,
                      ].map((t) => ({
                        type: "text",
                        text: String(t || "JALO"),
                      })),
                    },
                  ],
                },
              }),
              signal: AbortSignal.timeout(10000),
            },
          );
        } catch {
          await finish(
            job,
            "uncertain",
            "No se confirmó respuesta del proveedor; revisar antes de reenviar",
          );
          continue;
        }
        const result = await response.json();
        if (!response.ok) {
          const err = new Error(
            result.error?.message || "WhatsApp rechazó el mensaje",
          );
          err.retry = response.status === 429;
          throw err;
        }
        await db.patch("jobs", "id=eq." + job.id, {
          status: "sent",
          provider_id: result.messages?.[0]?.id || null,
          last_error: null,
        });
      } else {
        const subscriptions = await db.list(
          "push_subscriptions",
          "customer_key=eq." + job.target_key,
        );
        if (!subscriptions.length) {
          await finish(job, "skipped", "Sin suscripción push");
          continue;
        }
        if (!process.env.VAPID_PRIVATE_KEY) {
          await finish(job, "failed", "Push no configurado");
          continue;
        }
        const { default: webpush } = await import("web-push");
        webpush.setVapidDetails(
          process.env.VAPID_SUBJECT,
          process.env.VAPID_PUBLIC_KEY,
          process.env.VAPID_PRIVATE_KEY,
        );
        let sent = 0;
        for (const s of subscriptions) {
          try {
            await webpush.sendNotification(
              s.subscription,
              JSON.stringify({
                title: "JALO",
                body: job.payload.text || "Tienes una novedad en JALO",
                tag: "jalo-job-" + job.id,
                url: new URL("/#/notificaciones", process.env.APP_URL).href,
              }),
            );
            sent++;
          } catch (e) {
            if ([404, 410].includes(e.statusCode))
              await db.remove("push_subscriptions", "id=eq." + s.id);
            else throw e;
          }
        }
        await finish(job, sent ? "sent" : "skipped");
      }
      results.push({ id: job.id, status: "processed" });
    } catch (e) {
      const retry = e.retry && job.attempts < 5;
      await db.patch("jobs", "id=eq." + job.id, {
        status: retry ? "pending" : "failed",
        last_error: String(e.message).slice(0, 300),
        ...(retry
          ? {
              due_at: new Date(
                Date.now() + Math.pow(2, job.attempts) * 60000,
              ).toISOString(),
            }
          : {}),
      });
      results.push({ id: job.id, error: String(e.message).slice(0, 150) });
    }
  }
  return results;
}
async function finish(job, status, error = null) {
  return db.patch("jobs", "id=eq." + job.id, { status, last_error: error });
}
