/*
 * Conexión con Garmin Connect (API oficial de Garmin, OAuth 2.0 PKCE).
 *
 * El navegador genera el code_verifier y lleva al atleta a Garmin; a la
 * vuelta manda aquí el code y el verifier, y este endpoint los canjea con el
 * client secret (que nunca sale del servidor). Los tokens se guardan
 * cifrados y los datos llegan solos a /api/garmin-webhook.
 *
 * Variables de entorno en Vercel:
 *   GARMIN_CLIENT_ID, GARMIN_CLIENT_SECRET   del Garmin Developer Portal
 *   GARMIN_WEBHOOK_SECRET                    texto aleatorio (ver SEGURIDAD.md)
 *   SUPABASE_SERVICE_ROLE_KEY, CIFRADO_TOKENS
 *
 *   GET  /api/garmin                                   -> { clientId, conectado }
 *   POST /api/garmin { accion: "token", code, verifier }
 *   POST /api/garmin { accion: "desconectar" }
 */
const { responder, usuarioDe, consumirCupo, leerCuerpo, sbServicio } = require("./_seguridad");
const { tokenGarmin, guardarConexion, conexionDe, tokenVigente, apiGarmin } = require("./_garmin");

const NECESARIAS = ["GARMIN_CLIENT_ID", "GARMIN_CLIENT_SECRET", "GARMIN_WEBHOOK_SECRET", "SUPABASE_SERVICE_ROLE_KEY", "CIFRADO_TOKENS"];

module.exports = async (req, res) => {
  const usuario = await usuarioDe(req);
  if (!usuario) return responder(res, 401, { error: "Inicia sesión para conectar Garmin." });
  const faltan = NECESARIAS.filter((k) => !process.env[k]);
  if (faltan.length) return responder(res, 503, { error: "Garmin aún no está configurado en Vercel.", faltan });
  if (!(await consumirCupo(usuario, "garmin", 120, 3600))) return responder(res, 429, { error: "Demasiadas peticiones. Espera un poco." });

  try {
    if (req.method === "GET") {
      const fila = await conexionDe("user_id=eq." + encodeURIComponent(usuario.id));
      return responder(res, 200, { clientId: process.env.GARMIN_CLIENT_ID, conectado: Boolean(fila), permisos: fila ? fila.permisos : [] });
    }
    if (req.method !== "POST") return responder(res, 405, { error: "método no permitido" });
    const b = await leerCuerpo(req, 4096);
    if (!b) return responder(res, 413, { error: "petición demasiado grande" });

    if (b.accion === "token") {
      const code = String(b.code || "");
      const verifier = String(b.verifier || "");
      if (!/^[A-Za-z0-9._~-]{8,512}$/.test(code)) return responder(res, 400, { error: "código no válido" });
      if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return responder(res, 400, { error: "verificador no válido" });
      const t = await tokenGarmin({ grant_type: "authorization_code", code: code, code_verifier: verifier, redirect_uri: String(b.vuelta || "") });
      const id = await apiGarmin(t.access_token, "/user/id");
      const garminId = id && typeof id.userId === "string" ? id.userId.slice(0, 100) : "";
      if (!garminId) return responder(res, 502, { error: "Garmin no ha devuelto tu identificador." });
      /* Una cuenta de Garmin solo puede estar unida a un atleta. */
      const otra = await conexionDe("garmin_user_id=eq." + encodeURIComponent(garminId));
      if (otra && otra.user_id !== usuario.id) return responder(res, 409, { error: "Esa cuenta de Garmin ya está conectada a otro atleta." });
      let permisos = [];
      try { permisos = (await apiGarmin(t.access_token, "/user/permissions")) || []; } catch (e) { permisos = []; }
      await guardarConexion(usuario.id, garminId, t, permisos);
      return responder(res, 200, { conectado: true, permisos });
    }

    if (b.accion === "desconectar") {
      const fila = await conexionDe("user_id=eq." + encodeURIComponent(usuario.id));
      if (fila) {
        /* Garmin exige avisarle cuando el atleta desconecta desde nuestra app. */
        try { await apiGarmin(await tokenVigente(fila), "/user/registration", "DELETE"); } catch (e) { /* se borra igual */ }
        await sbServicio("/rest/v1/garmin_conexion?user_id=eq." + encodeURIComponent(usuario.id), { method: "DELETE" });
      }
      if (b.borrarDatos === true) await sbServicio("/rest/v1/garmin_datos?user_id=eq." + encodeURIComponent(usuario.id), { method: "DELETE" });
      return responder(res, 200, { conectado: false });
    }

    return responder(res, 400, { error: "petición no válida" });
  } catch (e) {
    console.error("garmin:", e && e.message, e && e.detalle);
    return responder(res, e && e.status === 400 ? 400 : 502, { error: e && e.status === 400 ? e.message : "No se ha podido hablar con Garmin." });
  }
};
