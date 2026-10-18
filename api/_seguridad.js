/*
 * Utilidades de seguridad compartidas por los endpoints de /api.
 * (Vercel no publica como ruta los archivos que empiezan por "_".)
 *
 *   usuarioDe(req)        quién llama, comprobado contra Supabase. null si no
 *                         hay sesión válida o si falta el segundo factor (2FA).
 *   consumirCupo(...)     límite de uso por cuenta (tabla api_cupos).
 *   leerCuerpo(req, max)  JSON del cuerpo, con tamaño máximo.
 *   cifrar / descifrar    AES-256-GCM para guardar tokens de terceros.
 *   esAdmin(usuario)      correos de ADMIN_EMAILS (variable de entorno).
 */
const crypto = require("crypto");

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "https://PENDIENTE.supabase.co";
const SB_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "sb_publishable_eWqDlbm7nRIryEEB9DhHiQ_NorwPmdG";

function responder(res, codigo, cuerpo) {
  res.statusCode = codigo;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(cuerpo));
}

function tokenDe(req) {
  const a = (req.headers && (req.headers.authorization || req.headers.Authorization)) || "";
  const m = /^Bearer\s+([A-Za-z0-9._~+\/=-]{20,4096})$/.exec(a);
  return m ? m[1] : null;
}

/* Lee el "payload" del JWT. Solo se usa DESPUÉS de que Supabase haya dado el
   token por bueno en /auth/v1/user, así que aquí no hace falta verificar firma. */
function claimsDe(token) {
  try {
    const p = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(Buffer.from(p, "base64").toString("utf8"));
  } catch (e) { return {}; }
}

/* Devuelve { id, email, token } o null. Con 2FA activado exige sesión aal2. */
async function usuarioDe(req) {
  const token = tokenDe(req);
  if (!token) return null;
  let r;
  try {
    r = await fetch(SB_URL + "/auth/v1/user", { headers: { apikey: SB_KEY, Authorization: "Bearer " + token } });
  } catch (e) { return null; }
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  if (!u || typeof u.id !== "string") return null;
  const claims = claimsDe(token);
  const con2fa = Array.isArray(u.factors) && u.factors.some((f) => f && f.status === "verified");
  if (con2fa && claims.aal !== "aal2") return null;
  return { id: u.id, email: String(u.email || "").toLowerCase(), token: token };
}

/* Límite de uso por cuenta y acción. Lo cuenta la base de datos (función
   consumir_cupo), así que vale aunque Vercel arranque muchas copias, y los
   topes están escritos allí (supabase/seguridad.sql); maximo y segundos se
   quedan aquí solo como referencia. Si la función aún no existe (falta
   ejecutar seguridad.sql) deja pasar, porque la sesión ya es obligatoria. */
async function consumirCupo(usuario, accion, maximo, segundos) {
  try {
    const r = await fetch(SB_URL + "/rest/v1/rpc/consumir_cupo", {
      method: "POST",
      headers: { apikey: SB_KEY, Authorization: "Bearer " + usuario.token, "Content-Type": "application/json" },
      body: JSON.stringify({ p_accion: accion })
    });
    if (r.status === 404) return true;
    if (!r.ok) return true;
    return (await r.json()) === true;
  } catch (e) { return true; }
}

function leerCuerpo(req, maxBytes) {
  const max = maxBytes || 65536;
  if (req.body && typeof req.body === "object") {
    return Promise.resolve(JSON.stringify(req.body).length > max ? null : req.body);
  }
  if (typeof req.body === "string") {
    if (req.body.length > max) return Promise.resolve(null);
    try { return Promise.resolve(JSON.parse(req.body)); } catch (e) { return Promise.resolve({}); }
  }
  return new Promise((ok) => {
    let bruto = "";
    let demasiado = false;
    req.on("data", (c) => {
      if (demasiado) return;
      bruto += c;
      if (bruto.length > max) { demasiado = true; ok(null); }
    });
    req.on("end", () => { if (demasiado) return; try { ok(JSON.parse(bruto || "{}")); } catch (e) { ok({}); } });
    req.on("error", () => ok({}));
  });
}

function claveCifrado() {
  const b = Buffer.from(String(process.env.CIFRADO_TOKENS || ""), "base64");
  return b.length === 32 ? b : null;
}
function cifrar(texto) {
  const clave = claveCifrado();
  if (!clave) throw new Error("Falta CIFRADO_TOKENS en Vercel.");
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", clave, iv);
  const dato = Buffer.concat([c.update(String(texto), "utf8"), c.final()]);
  return "v1." + iv.toString("base64") + "." + c.getAuthTag().toString("base64") + "." + dato.toString("base64");
}
function descifrar(sobre) {
  const clave = claveCifrado();
  if (!clave) throw new Error("Falta CIFRADO_TOKENS en Vercel.");
  const p = String(sobre || "").split(".");
  if (p.length !== 4 || p[0] !== "v1") throw new Error("token guardado no válido");
  const d = crypto.createDecipheriv("aes-256-gcm", clave, Buffer.from(p[1], "base64"));
  d.setAuthTag(Buffer.from(p[2], "base64"));
  return Buffer.concat([d.update(Buffer.from(p[3], "base64")), d.final()]).toString("utf8");
}

function esAdmin(usuario) {
  const lista = String(process.env.ADMIN_EMAILS || "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  return Boolean(usuario && usuario.email && lista.indexOf(usuario.email) >= 0);
}

/* Comparación de secretos sin filtrar por el tiempo de respuesta. */
function igualSeguro(a, b) {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/* Llamada a Supabase con la clave de servicio (salta RLS: solo en servidor). */
async function sbServicio(ruta, opciones) {
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!clave) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en Vercel.");
  const o = opciones || {};
  const r = await fetch(SB_URL + ruta, {
    method: o.method || "GET",
    headers: { apikey: clave, Authorization: "Bearer " + clave, "Content-Type": "application/json", ...(o.headers || {}) },
    body: o.body === undefined ? undefined : JSON.stringify(o.body)
  });
  const texto = await r.text();
  let datos = null;
  try { datos = texto ? JSON.parse(texto) : null; } catch (e) { datos = texto; }
  if (!r.ok) {
    const e = new Error("Supabase " + r.status);
    e.status = r.status;
    e.detalle = datos;
    throw e;
  }
  return datos;
}

module.exports = { SB_URL, SB_KEY, responder, usuarioDe, consumirCupo, leerCuerpo, cifrar, descifrar, esAdmin, igualSeguro, sbServicio };
