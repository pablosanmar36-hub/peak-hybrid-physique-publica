/*
 * Garmin Connect (API oficial, OAuth 2.0 PKCE): utilidades compartidas por
 * /api/garmin (conectar, desconectar) y /api/garmin-webhook (datos que
 * manda Garmin cada vez que el reloj sincroniza).
 */
const { cifrar, descifrar, sbServicio } = require("./_seguridad");

const TOKEN_URL = "https://diauth.garmin.com/di-oauth2-service/oauth/token";
const API = "https://apis.garmin.com/wellness-api/rest";

async function tokenGarmin(params) {
  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GARMIN_CLIENT_ID, client_secret: process.env.GARMIN_CLIENT_SECRET, ...params }).toString()
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) {
    const e = new Error("Garmin no ha aceptado la autorización. Vuelve a conectar.");
    e.status = 400;
    throw e;
  }
  return d;
}

async function guardarConexion(uid, garminId, t, permisos) {
  await sbServicio("/rest/v1/garmin_conexion?on_conflict=user_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: {
      user_id: uid,
      garmin_user_id: garminId,
      access_token: cifrar(t.access_token),
      refresh_token: cifrar(t.refresh_token),
      /* Se renueva 10 minutos antes de que caduque, como recomienda Garmin. */
      expires_at: Math.floor(Date.now() / 1000) + Math.max(60, (Number(t.expires_in) || 86400) - 600),
      permisos: Array.isArray(permisos) ? permisos.slice(0, 20).map(String) : [],
      actualizado: new Date().toISOString()
    }
  });
}

async function conexionDe(filtro) {
  const filas = await sbServicio("/rest/v1/garmin_conexion?select=*&" + filtro);
  return (Array.isArray(filas) && filas[0]) || null;
}

/* Token válido de una conexión; si ha caducado, se renueva y se guarda. */
async function tokenVigente(fila) {
  if (Number(fila.expires_at) > Date.now() / 1000) return descifrar(fila.access_token);
  const t = await tokenGarmin({ grant_type: "refresh_token", refresh_token: descifrar(fila.refresh_token) });
  await guardarConexion(fila.user_id, fila.garmin_user_id, t, fila.permisos);
  return t.access_token;
}

async function apiGarmin(token, ruta, metodo) {
  const r = await fetch(ruta.indexOf("https://") === 0 ? ruta : API + ruta, {
    method: metodo || "GET",
    headers: { Authorization: "Bearer " + token }
  });
  if (!r.ok) {
    const e = new Error("Garmin respondió " + r.status);
    e.status = r.status;
    throw e;
  }
  const texto = await r.text();
  try { return texto ? JSON.parse(texto) : null; } catch (e) { return null; }
}

/* ── Normalizar lo que manda Garmin: solo se guarda lo que la app usa ── */
const num = (x) => (typeof x === "number" && isFinite(x) ? x : null);
const fechaDe = (seg, offset) => {
  if (num(seg) === null) return null;
  return new Date((seg + (num(offset) || 0)) * 1000).toISOString().slice(0, 10);
};
const fechaOk = (f) => (typeof f === "string" && /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : null);

const TIPOS = {
  actividad: (a) => {
    const fecha = fechaDe(a.startTimeInSeconds, a.startTimeOffsetInSeconds);
    if (!fecha) return null;
    return {
      clave: String(a.summaryId || a.activityId || a.startTimeInSeconds).slice(0, 100),
      fecha: fecha,
      datos: {
        nombre: String(a.activityName || "").slice(0, 120),
        tipo: String(a.activityType || "").slice(0, 40),
        inicio: new Date(a.startTimeInSeconds * 1000).toISOString(),
        seg: num(a.durationInSeconds),
        km: num(a.distanceInMeters) !== null ? Math.round(a.distanceInMeters / 10) / 100 : 0,
        fc: num(a.averageHeartRateInBeatsPerMinute),
        fcMax: num(a.maxHeartRateInBeatsPerMinute),
        kcal: num(a.activeKilocalories),
        desnivel: num(a.totalElevationGainInMeters)
      }
    };
  },
  dia: (d) => {
    const fecha = fechaOk(d.calendarDate) || fechaDe(d.startTimeInSeconds, d.startTimeOffsetInSeconds);
    if (!fecha) return null;
    return {
      clave: fecha,
      fecha: fecha,
      datos: {
        fcReposo: num(d.restingHeartRateInBeatsPerMinute),
        fcMedia: num(d.averageHeartRateInBeatsPerMinute),
        fcMax: num(d.maxHeartRateInBeatsPerMinute),
        fcMin: num(d.minHeartRateInBeatsPerMinute),
        pasos: num(d.steps),
        km: num(d.distanceInMeters) !== null ? Math.round(d.distanceInMeters / 10) / 100 : null,
        kcalActivas: num(d.activeKilocalories),
        estres: num(d.averageStressLevel)
      }
    };
  },
  sueno: (s) => {
    const fecha = fechaOk(s.calendarDate) || fechaDe(s.startTimeInSeconds, s.startTimeOffsetInSeconds);
    if (!fecha) return null;
    const nota = s.overallSleepScore && typeof s.overallSleepScore === "object" ? num(s.overallSleepScore.value) : num(s.overallSleepScore);
    return {
      clave: fecha,
      fecha: fecha,
      datos: {
        seg: num(s.durationInSeconds),
        profundo: num(s.deepSleepDurationInSeconds),
        ligero: num(s.lightSleepDurationInSeconds),
        rem: num(s.remSleepInSeconds),
        despierto: num(s.awakeDurationInSeconds),
        nota: nota
      }
    };
  },
  hrv: (h) => {
    const fecha = fechaOk(h.calendarDate);
    if (!fecha) return null;
    return { clave: fecha, fecha: fecha, datos: { media: num(h.lastNightAvg), pico: num(h.lastNight5MinHigh) } };
  }
};
/* Nombre de cada lista en las notificaciones de Garmin → tipo de la app. */
const LISTAS = { activities: "actividad", dailies: "dia", sleeps: "sueno", hrv: "hrv" };

async function guardarDatos(uid, tipo, items) {
  const filas = [];
  items.forEach((x) => {
    const n = x && typeof x === "object" ? TIPOS[tipo](x) : null;
    if (n) filas.push({ user_id: uid, tipo: tipo, clave: n.clave, fecha: n.fecha, datos: n.datos, recibido: new Date().toISOString() });
  });
  if (!filas.length) return 0;
  await sbServicio("/rest/v1/garmin_datos?on_conflict=user_id,tipo,clave", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: filas
  });
  return filas.length;
}

module.exports = { tokenGarmin, guardarConexion, conexionDe, tokenVigente, apiGarmin, guardarDatos, LISTAS, TIPOS };
