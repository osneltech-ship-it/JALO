import { processDeviceOutbox } from "./device-outbox.js";
import * as db from "./db.js";
export function whatsappConfigured() {
  return [
    "WHATSAPP_API_VERSION",
    "WHATSAPP_PHONE_NUMBER_ID",
    "WHATSAPP_ACCESS_TOKEN",
  ].every((k) => !!process.env[k]);
}
export async function processJobs() {
  const started=Date.now();
  await db.rpc("jalo_billing");
  const jobs = await db.rpc("jalo_claim_jobs", { p_limit: 5 });
  const results = [];
  for (const job of jobs) {
    try {
      if(Date.now()-started>20000){await db.patch("jobs","id=eq."+job.id,{status:"pending",lease_until:null});continue;}

      if (
          job.channel === "whatsapp" &&
          ["manual", "worker"].includes(process.env.WHATSAPP_DELIVERY_MODE)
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
        // Phone delivery uses a dedicated outbox. Adopt an existing in-app notice
        // when this job represents the same confirmation, avoiding duplicate pushes.
        const text=job.payload.text || "Tienes una notificación en JALO";
        const previous=await db.one("notifications","target_key=eq."+encodeURIComponent(job.target_key)+"&text=eq."+encodeURIComponent(text)+"&created_at=gte."+encodeURIComponent(new Date(Date.parse(job.due_at)-120000).toISOString())+"&job_id=is.null&order=created_at.desc");
        if(previous)await db.patch("notifications","id=eq."+previous.id,{job_id:job.id});
        else await db.upsert("notifications", {job_id:job.id,target_key:job.target_key,business_id:job.business_id,title:job.payload.kind === "billing" ? "Aviso de tu cuenta" : "Tu próxima visita",text},"job_id");
        await finish(job,"sent");
        results.push({id:job.id,status:"notice_prepared"});
        continue;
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
  const device=await processDeviceOutbox({deadline:started+50000});
  return {jobs:results,device};
}
async function finish(job, status, error = null) {
  return db.patch("jobs", "id=eq." + job.id, { status, last_error: error });
}
