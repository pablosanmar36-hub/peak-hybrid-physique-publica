/*
 * Borrar la cuenta entera (derecho de supresión del RGPD).
 *
 *   POST /api/cuenta { accion: "borrar", confirmacion: "BORRAR" }
 *
 * Exige sesión (y 2FA si lo tiene) y haber entrado hace menos de 30 minutos,
 * como Strava o Garmin, para que nadie pueda borrarla con un móvil olvidado
 * abierto. Borra el usuario de Supabase Auth; todas las tablas cuelgan de él
 * con ON DELETE CASCADE, así que se van sus datos, avisos, publicaciones,
 * reacciones, comentarios y las conexiones con Strava y Garmin.
 *
 * Necesita SUPABASE_SERVICE_ROLE_KEY en Vercel.
 */
const { responder, usuarioDe, consumirCupo, leerCuerpo, sbServicio, descifrar } = require("./_seguridad");

function ultimoAcceso(token) {
  try {
    const p = JSON.parse(Buffer.from(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    const marcas = (Array.isArray(p.amr) ? p.amr : []).map((x) => Number(x && x.timestamp) || 0);
    return Math.max(0, ...marcas) * 1000;
  } catch (e) { return 0; }
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return responder(res, 405, { error: "Usa POST." });
  const usuario = await usuarioDe(req);
  if (!usuario) return responder(res, 401, { error: "Inicia sesión para gestionar tu cuenta." });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return responder(res, 503, { error: "Falta configurar el servidor (SUPABASE_SERVICE_ROLE_KEY).", faltan: ["SUPABASE_SERVICE_ROLE_KEY"] });
  if (!(await consumirCupo(usuario, "cuenta", 5, 3600))) return responder(res, 429, { error: "Demasiados intentos. Espera un rato." });

  const b = await leerCuerpo(req, 2048);
  if (!b || b.accion !== "borrar" || b.confirmacion !== "BORRAR") return responder(res, 400, { error: "Escribe BORRAR para confirmar." });
  if (Date.now() - ultimoAcceso(usuario.token) > 30 * 60 * 1000) {
    return responder(res, 403, { error: "Por seguridad, cierra sesión y vuelve a entrar. Después podrás borrar la cuenta.", reautenticar: true });
  }

  try {
    /* Retira el permiso en Strava antes de borrar la conexión. */
    try {
      const filas = await sbServicio("/rest/v1/strava_conexion?select=access_token&user_id=eq." + encodeURIComponent(usuario.id));
      if (Array.isArray(filas) && filas[0] && process.env.CIFRADO_TOKENS) {
        await fetch("https://www.strava.com/oauth/deauthorize", {
          method: "POST", headers: { Authorization: "Bearer " + descifrar(filas[0].access_token) }
        });
      }
    } catch (e) { /* sin Strava o sin tabla: se sigue */ }

    /* Garmin exige retirar el registro cuando el atleta borra su cuenta aquí. */
    try {
      const g = require("./_garmin");
      const fila = await g.conexionDe("user_id=eq." + encodeURIComponent(usuario.id));
      if (fila && process.env.GARMIN_CLIENT_ID) await g.apiGarmin(await g.tokenVigente(fila), "/user/registration", "DELETE");
    } catch (e) { /* sin Garmin o sin tabla: se sigue */ }

    await sbServicio("/auth/v1/admin/users/" + encodeURIComponent(usuario.id), { method: "DELETE" });
    return responder(res, 200, { borrada: true });
  } catch (e) {
    console.error("cuenta: no se pudo borrar", e && e.message, e && e.detalle);
    return responder(res, 502, { error: "No se ha podido borrar la cuenta ahora mismo. Inténtalo más tarde." });
  }
};
