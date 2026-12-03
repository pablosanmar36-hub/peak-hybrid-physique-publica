/*
 * Envía los avisos del día a los dispositivos apuntados (tabla avisos_push).
 * Lo lanza el cron de Vercel tres veces al día: ?momento=manana|mediodia|noche.
 *
 * Variables de entorno necesarias en Vercel (nunca en el código):
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY  claves de los avisos
 *   SUPABASE_SERVICE_ROLE_KEY            clave secret NUEVA de Supabase
 *   CRON_SECRET                          para que solo el cron pueda llamarlo
 */
const webpush = require("web-push");
const { igualSeguro } = require("./_seguridad");

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "https://wulaobuoxfwjzycpjdxw.supabase.co";
const PLAN = { 1: "Push A", 2: "Carrera", 3: "Pull A", 4: "Series de carrera", 5: "Push B", 6: "Lower A", 0: "Pull B" };

function hoyMadrid() {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" })
    .formatToParts(new Date()).reduce((o, x) => ((o[x.type] = x.value), o), {});
  const dias = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { iso: p.year + "-" + p.month + "-" + p.day, dia: dias[p.weekday] };
}

async function sb(ruta, clave) {
  const r = await fetch(SB_URL + "/rest/v1/" + ruta, { headers: { apikey: clave, Authorization: "Bearer " + clave } });
  if (!r.ok) throw new Error("Supabase " + r.status + " en " + ruta.split("?")[0]);
  return r.json();
}

function mensajes(momento, prefs, hoy, datos) {
  const sesion = PLAN[hoy.dia];
  const out = [];
  if (momento === "manana" && prefs.entreno !== false)
    out.push({ titulo: "Hoy toca " + sesion, cuerpo: "Revisa los pesos que te marca la app antes de empezar.", tag: "entreno" });
  if (momento === "mediodia") {
    if (prefs.nutricion !== false)
      out.push({ titulo: "Nutrición", cuerpo: "¿Vas bien de proteína? Reparte 30-40 g en cada comida.", tag: "nutricion" });
    if (prefs.suplementos !== false)
      out.push({ titulo: "Suplementos", cuerpo: "Creatina 5 g, también los días de descanso.", tag: "suplementos" });
  }
  if (momento === "noche" && prefs.registro !== false) {
    const reg = (datos.registroEjercicios || {})[hoy.iso];
    const series = (datos.seriesHechas || {})[hoy.iso];
    const vacio = (o) => !o || (typeof o === "object" && Object.keys(o).length === 0);
    if (vacio(reg) && vacio(series))
      out.push({ titulo: "Te falta registrar " + sesion, cuerpo: "Apunta series y pesos para que la progresión de la semana que viene sea buena.", tag: "registro" });
    if (prefs.descanso !== false)
      out.push({ titulo: "Recuperación", cuerpo: "Apunta a 7-9 h de sueño esta noche.", tag: "descanso" });
  }
  return out;
}

module.exports = async (req, res) => {
  const fin = (code, obj) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(obj)); };
  const env = process.env;
  /* CRON_SECRET es obligatorio: sin él este endpoint quedaría abierto y
     cualquiera podría lanzarle avisos a los dispositivos apuntados. */
  const faltan = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "SUPABASE_SERVICE_ROLE_KEY", "CRON_SECRET"].filter((k) => !env[k]);
  if (faltan.length) return fin(500, { error: "faltan variables", faltan });
  if (!igualSeguro(req.headers.authorization, "Bearer " + env.CRON_SECRET)) return fin(401, { error: "no autorizado" });

  const momento = (req.query && req.query.momento) || new URL(req.url, "http://x").searchParams.get("momento") || "manana";
  const clave = env.SUPABASE_SERVICE_ROLE_KEY;
  webpush.setVapidDetails("mailto:avisos@peak-hybrid-physique.app", env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);

  try {
    const hoy = hoyMadrid();
    const subs = await sb("avisos_push?select=endpoint,user_id,suscripcion,prefs", clave);
    const estados = {};
    let enviados = 0, borrados = 0;
    for (const s of subs) {
      if (!(s.user_id in estados)) {
        const f = momento === "noche" ? await sb("estado_app?select=datos&user_id=eq." + s.user_id, clave) : [];
        estados[s.user_id] = (f[0] && f[0].datos) || {};
      }
      for (const m of mensajes(momento, s.prefs || {}, hoy, estados[s.user_id])) {
        try { await webpush.sendNotification(s.suscripcion, JSON.stringify({ ...m, url: "/app" })); enviados++; }
        catch (e) {
          if (e.statusCode === 404 || e.statusCode === 410) {
            await fetch(SB_URL + "/rest/v1/avisos_push?endpoint=eq." + encodeURIComponent(s.endpoint),
              { method: "DELETE", headers: { apikey: clave, Authorization: "Bearer " + clave } });
            borrados++; break;
          }
        }
      }
    }
    fin(200, { momento, dispositivos: subs.length, enviados, borrados });
  } catch (e) { console.error("avisos:", e && e.message); fin(500, { error: "fallo al enviar los avisos" }); }
};
