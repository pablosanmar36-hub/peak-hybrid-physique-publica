/*
 * Conexión con Strava, como la hacen las apps en producción:
 *   - El navegador nunca ve el client secret ni los tokens de Strava.
 *   - Los tokens se guardan CIFRADOS (AES-256-GCM) en la tabla strava_conexion,
 *     que solo puede leer el servidor (RLS sin políticas para el navegador).
 *   - Solo responde a cuentas con sesión iniciada (y 2FA si lo tienen).
 *
 * Variables de entorno en Vercel (nunca en el código):
 *   STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET   de strava.com/settings/api
 *   SUPABASE_SERVICE_ROLE_KEY                clave secret NUEVA de Supabase
 *   CIFRADO_TOKENS                           32 bytes en base64 (ver README)
 *
 *   GET  /api/strava                         -> { clientId, conectado, atleta }
 *   POST /api/strava { accion: "token", code }
 *   POST /api/strava { accion: "actividades" }
 *   POST /api/strava { accion: "desconectar" }
 */
const { responder, usuarioDe, consumirCupo, leerCuerpo, cifrar, descifrar, sbServicio } = require("./_seguridad");

const NECESARIAS = ["STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET", "SUPABASE_SERVICE_ROLE_KEY", "CIFRADO_TOKENS"];

async function tokenStrava(params) {
  const r = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: process.env.STRAVA_CLIENT_ID, client_secret: process.env.STRAVA_CLIENT_SECRET, ...params })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) {
    const e = new Error("Strava no ha aceptado la autorización. Vuelve a conectar.");
    e.status = 400;
    throw e;
  }
  return d;
}

const filaDe = async (uid) => {
  const filas = await sbServicio("/rest/v1/strava_conexion?select=*&user_id=eq." + encodeURIComponent(uid));
  return (Array.isArray(filas) && filas[0]) || null;
};

async function guardar(uid, t, atleta) {
  await sbServicio("/rest/v1/strava_conexion?on_conflict=user_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: {
      user_id: uid,
      atleta: atleta,
      access_token: cifrar(t.access_token),
      refresh_token: cifrar(t.refresh_token),
      expires_at: Number(t.expires_at) || 0,
      actualizado: new Date().toISOString()
    }
  });
}

/* Token de acceso válido: si caduca en menos de 2 minutos se renueva. */
async function accesoVigente(uid) {
  const fila = await filaDe(uid);
  if (!fila) return null;
  if (Number(fila.expires_at) * 1000 > Date.now() + 120000) return { fila, token: descifrar(fila.access_token) };
  const t = await tokenStrava({ grant_type: "refresh_token", refresh_token: descifrar(fila.refresh_token) });
  await guardar(uid, t, fila.atleta);
  return { fila, token: t.access_token };
}

module.exports = async (req, res) => {
  /* Primero quién llama: a un anónimo no se le cuenta ni qué falta configurar. */
  const usuario = await usuarioDe(req);
  if (!usuario) return responder(res, 401, { error: "Inicia sesión para conectar Strava." });
  const faltan = NECESARIAS.filter((k) => !process.env[k]);
  if (faltan.length) return responder(res, 503, { error: "Strava aún no está configurado en Vercel.", faltan });
  if (!(await consumirCupo(usuario, "strava", 120, 3600))) return responder(res, 429, { error: "Demasiadas peticiones a Strava. Espera un poco." });

  try {
    if (req.method === "GET") {
      const fila = await filaDe(usuario.id);
      return responder(res, 200, { clientId: process.env.STRAVA_CLIENT_ID, conectado: Boolean(fila), atleta: fila ? fila.atleta : null });
    }
    if (req.method !== "POST") return responder(res, 405, { error: "método no permitido" });

    const b = await leerCuerpo(req, 4096);
    if (!b) return responder(res, 413, { error: "petición demasiado grande" });

    if (b.accion === "token") {
      const code = String(b.code || "");
      if (!/^[A-Za-z0-9]{10,100}$/.test(code)) return responder(res, 400, { error: "código no válido" });
      const t = await tokenStrava({ grant_type: "authorization_code", code: code });
      const a = t.athlete || {};
      const atleta = {
        id: a.id || null,
        nombre: [a.firstname, a.lastname].filter(Boolean).join(" ").slice(0, 80),
        foto: /^https:\/\//.test(a.profile_medium || "") ? a.profile_medium : ""
      };
      await guardar(usuario.id, t, atleta);
      return responder(res, 200, { conectado: true, atleta });
    }

    if (b.accion === "actividades") {
      const acc = await accesoVigente(usuario.id);
      if (!acc) return responder(res, 200, { conectado: false, actividades: [] });
      const r = await fetch("https://www.strava.com/api/v3/athlete/activities?per_page=30", {
        headers: { Authorization: "Bearer " + acc.token }
      });
      if (r.status === 401) return responder(res, 409, { error: "Strava ha retirado el permiso. Vuelve a conectar." });
      const d = await r.json().catch(() => []);
      if (!r.ok) return responder(res, 502, { error: "Strava no responde ahora mismo." });
      const actividades = (Array.isArray(d) ? d : []).map((x) => ({
        id: Number(x.id) || 0,
        nombre: String(x.name || "").slice(0, 120),
        tipo: String(x.sport_type || x.type || "").slice(0, 40),
        fecha: String(x.start_date_local || ""),
        km: Math.round((Number(x.distance) || 0) / 10) / 100,
        seg: Number(x.moving_time) || 0,
        desnivel: Math.round(Number(x.total_elevation_gain) || 0),
        fc: x.average_heartrate ? Math.round(x.average_heartrate) : null
      }));
      return responder(res, 200, { conectado: true, atleta: acc.fila.atleta, actividades });
    }

    if (b.accion === "desconectar") {
      const fila = await filaDe(usuario.id);
      if (fila) {
        try {
          await fetch("https://www.strava.com/oauth/deauthorize", {
            method: "POST", headers: { Authorization: "Bearer " + descifrar(fila.access_token) }
          });
        } catch (e) { /* aunque Strava no conteste, aquí se borra igual */ }
        await sbServicio("/rest/v1/strava_conexion?user_id=eq." + encodeURIComponent(usuario.id), { method: "DELETE" });
      }
      return responder(res, 200, { conectado: false });
    }

    return responder(res, 400, { error: "petición no válida" });
  } catch (e) {
    console.error("strava:", e && e.message, e && e.detalle);
    return responder(res, e && e.status === 400 ? 400 : 502, { error: e && e.status === 400 ? e.message : "No se ha podido hablar con Strava." });
  }
};
