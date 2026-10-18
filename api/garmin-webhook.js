/*
 * Receptor de Garmin: cada vez que el reloj sincroniza, Garmin manda aquí
 * los entrenos, el resumen del día (pulso, pasos), el sueño y la HRV.
 *
 * En el Garmin Developer Portal se configura como endpoint (push o ping):
 *   https://<dominio-de-la-app>/api/garmin-webhook?clave=<GARMIN_WEBHOOK_SECRET>
 *
 * Seguridad:
 *   - Sin la clave secreta en la URL no se acepta nada.
 *   - Solo se guardan datos de cuentas de Garmin conectadas en la app.
 *   - En modo «ping», solo se descargan URLs de apis.garmin.com.
 *   - Garmin espera un 200 rápido; los fallos quedan en los logs de Vercel.
 */
const { responder, leerCuerpo, igualSeguro, sbServicio } = require("./_seguridad");
const { conexionDe, tokenVigente, apiGarmin, guardarDatos, LISTAS } = require("./_garmin");

module.exports = async (req, res) => {
  if (req.method !== "POST") return responder(res, 405, { error: "Usa POST." });
  const secreto = process.env.GARMIN_WEBHOOK_SECRET;
  const clave = new URL(req.url, "http://x").searchParams.get("clave") || "";
  if (!secreto || !igualSeguro(clave, secreto)) return responder(res, 401, { error: "no autorizado" });

  const cuerpo = await leerCuerpo(req, 4 * 1024 * 1024);
  if (!cuerpo || typeof cuerpo !== "object") return responder(res, 413, { error: "demasiado grande" });

  const cache = {};
  const conexion = async (garminId) => {
    if (typeof garminId !== "string" || !garminId || garminId.length > 100) return null;
    if (!(garminId in cache)) cache[garminId] = await conexionDe("garmin_user_id=eq." + encodeURIComponent(garminId));
    return cache[garminId];
  };

  let guardados = 0;
  try {
    /* El atleta quitó el permiso desde Garmin Connect. */
    for (const d of Array.isArray(cuerpo.deregistrations) ? cuerpo.deregistrations : []) {
      const fila = await conexion(d && d.userId);
      if (fila) await sbServicio("/rest/v1/garmin_conexion?user_id=eq." + encodeURIComponent(fila.user_id), { method: "DELETE" });
    }
    for (const p of Array.isArray(cuerpo.userPermissionsChange) ? cuerpo.userPermissionsChange : []) {
      const fila = await conexion(p && p.userId);
      if (fila && Array.isArray(p.permissions)) {
        await sbServicio("/rest/v1/garmin_conexion?user_id=eq." + encodeURIComponent(fila.user_id), {
          method: "PATCH", body: { permisos: p.permissions.slice(0, 20).map(String) }
        });
      }
    }

    for (const lista of Object.keys(LISTAS)) {
      const items = Array.isArray(cuerpo[lista]) ? cuerpo[lista].slice(0, 2000) : [];
      const porUsuario = {};
      for (const it of items) {
        const fila = it ? await conexion(it.userId) : null;
        if (!fila) continue;
        if (typeof it.callbackURL === "string") {
          /* Modo ping: hay que pedir los datos a Garmin con el token del atleta. */
          let url;
          try { url = new URL(it.callbackURL); } catch (e) { continue; }
          if (url.protocol !== "https:" || url.hostname !== "apis.garmin.com") continue;
          try {
            const datos = await apiGarmin(await tokenVigente(fila), url.toString());
            (porUsuario[fila.user_id] = porUsuario[fila.user_id] || []).push(...(Array.isArray(datos) ? datos : []));
          } catch (e) { console.error("garmin-webhook ping:", e && e.message); }
        } else {
          (porUsuario[fila.user_id] = porUsuario[fila.user_id] || []).push(it);
        }
      }
      for (const uid of Object.keys(porUsuario)) guardados += await guardarDatos(uid, LISTAS[lista], porUsuario[uid]);
    }
  } catch (e) {
    console.error("garmin-webhook:", e && e.message, e && e.detalle);
  }
  return responder(res, 200, { ok: true, guardados });
};
