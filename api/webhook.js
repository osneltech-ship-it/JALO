import crypto from "node:crypto";
import * as db from "../server/db.js";
import { constantEqual, text } from "../server/core.js";
// Web Handler: conserva el cuerpo exacto para validar la firma de Meta.
export async function GET(request) {
  const u = new URL(request.url);
  if (
    !process.env.WHATSAPP_VERIFY_TOKEN ||
    u.searchParams.get("hub.verify_token") !== process.env.WHATSAPP_VERIFY_TOKEN
  )
    return new Response("No autorizado", { status: 403 });
  return new Response(u.searchParams.get("hub.challenge") || "");
}
export async function POST(request) {
  const raw = await request.text();
  if (raw.length > 1000000)
    return new Response("Carga demasiado grande", { status: 413 });
  const expected =
    "sha256=" +
    crypto
      .createHmac("sha256", process.env.WHATSAPP_APP_SECRET || "")
      .update(raw)
      .digest("hex");
  if (
    !process.env.WHATSAPP_APP_SECRET ||
    !constantEqual(expected, request.headers.get("x-hub-signature-256"))
  )
    return new Response("Firma incorrecta", { status: 403 });
  try {
    const body = JSON.parse(raw);
    for (const entry of body.entry || [])
      for (const change of entry.changes || [])
        for (const status of change.value?.statuses || [])
          await db.patch(
            "jobs",
            "provider_id=eq." + encodeURIComponent(status.id),
            {
              last_error:
                status.status === "failed"
                  ? text(status.errors?.[0]?.message || "Fallo de entrega", 300)
                  : null,
            },
          );
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Webhook inválido" }, { status: 400 });
  }
}
