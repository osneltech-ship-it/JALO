// Claves actuales; compatibilidad con proyectos que aún usan claves JWT antiguas.
export const publicKey = () => process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
export const secretKey = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
export function serviceHeaders() {
  const key = secretKey();
  return { apikey: key, ...(key?.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }) };
}
export function configured() {
  return !!(
    process.env.SUPABASE_URL &&
    publicKey() &&
    secretKey()
  );
}
export async function request(
  path,
  { method = "GET", body, headers = {}, auth = false } = {},
) {
  const r = await fetch(process.env.SUPABASE_URL + path, {
    method,
    headers: {
      ...serviceHeaders(),
      "Content-Type": "application/json",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const raw = await r.text();
  let result;
  try {
    result = raw ? JSON.parse(raw) : null;
  } catch {
    result = { message: "Respuesta inválida del servicio" };
  }
  if (!r.ok) {
    const e = new Error(
      result?.message || result?.msg || "Error de base de datos",
    );
    e.status = r.status;
    e.code = result?.code;
    throw e;
  }
  return result;
}
export const rpc = (name, args = {}) =>
  request("/rest/v1/rpc/" + name, { method: "POST", body: args });
export async function list(table, query = "") {
  const rows = [];
  for (let offset = 0; offset < 100000; offset += 1000) {
    const batch = await request("/rest/v1/" + table + "?select=*&" + query, {
      headers: { Range: `${offset}-${offset + 999}`, "Range-Unit": "items" },
    });
    rows.push(...batch);
    if (batch.length < 1000) return rows;
  }
  throw new Error("Demasiados resultados; requiere paginación adicional");
}
export const one = async (table, query) =>
  (await list(table, query + "&limit=1"))[0] || null;
export const insert = (table, body) =>
  request("/rest/v1/" + table, {
    method: "POST",
    body,
    headers: { Prefer: "return=representation" },
  });
export const upsert = (table, body, conflict = "id") =>
  request("/rest/v1/" + table + "?on_conflict=" + conflict, {
    method: "POST",
    body,
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
  });
export const patch = (table, query, body) =>
  request("/rest/v1/" + table + "?" + query, {
    method: "PATCH",
    body,
    headers: { Prefer: "return=representation" },
  });
export const remove = (table, query) =>
  request("/rest/v1/" + table + "?" + query, { method: "DELETE" });
export async function actor(req) {
  const bearer = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!bearer) return null;
  const user = await request("/auth/v1/user", {
    headers: { Authorization: "Bearer " + bearer },
  });
  if (!user?.id) throw new Error("Inicia sesión para continuar");
  let profile = await one("profiles", "id=eq." + user.id);
  if (!profile) {
    [profile] = await insert("profiles", {
      id: user.id,
      name: String(user.user_metadata?.name || "").slice(0, 80),
      first_name: String(user.user_metadata?.first_name || "").slice(0, 80),
      last_name: String(user.user_metadata?.last_name || "").slice(0, 100),
      phone: String(user.user_metadata?.phone || "").slice(0, 30),
    });
  }
  // Con registro sin verificar correo, un correo NO demuestra identidad del administrador.
  // Solo el propietario de la base asigna el rol por UUID desde SQL.
  if (profile.disabled) {
    const e = new Error("Cuenta suspendida");
    e.status = 403;
    throw e;
  }
  if (profile.deleted_at) {
  const error = new Error("Esta cuenta fue dada de baja");
  error.status = 403;
  throw error;
}

if (profile.role === "creador") {
  const control = await one("admin_control", "id=eq.1");

  if (!control || control.owner_id !== profile.id) {
    const error = new Error(
      "Esta cuenta no tiene autorización administrativa"
    );
    error.status = 403;
    throw error;
  }
}
  return { ...profile, email: user.email };
}
