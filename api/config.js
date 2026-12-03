/*
 * Configuración pública de Supabase.
 *
 * Devuelve la URL y la clave "publishable" que el navegador necesita para
 * hablar con Supabase. Ninguna de las dos es secreta: viajan dentro del
 * JavaScript que descarga cualquiera que abra la web. Lo que protege los
 * datos son las políticas RLS de Supabase, no esconder esta clave.
 *
 * La clave "secret" no debe aparecer aquí jamás.
 *
 * Orden de preferencia:
 *   1. Las variables de entorno del proyecto, si están definidas. Así se
 *      pueden cambiar desde Vercel sin tocar el código.
 *   2. Los valores del propio proyecto, escritos abajo. Garantizan que la
 *      respuesta sea válida en local y en producción aunque no haya
 *      ninguna variable configurada.
 *
 * Se escribe con la firma más básica que admite el runtime de Vercel
 * (module.exports = (req, res) => ...) y se responde con la API de Node
 * (statusCode + setHeader + end), sin usar los ayudantes res.status() /
 * res.json(), que no existen en todos los entornos.
 */

const SUPABASE_URL_POR_DEFECTO = "https://wulaobuoxfwjzycpjdxw.supabase.co";
const SUPABASE_PUBLISHABLE_POR_DEFECTO = "";

function primeraConValor(env, nombres) {
  for (let i = 0; i < nombres.length; i++) {
    const v = env[nombres[i]];
    if (typeof v === "string" && v.trim() !== "") {
      return { nombre: nombres[i], valor: v.trim() };
    }
  }
  return { nombre: null, valor: "" };
}

module.exports = (req, res) => {
  let cuerpo;

  try {
    const env = (typeof process !== "undefined" && process.env) || {};

    const url = primeraConValor(env, [
      "NEXT_PUBLIC_SUPABASE_URL",
      "SUPABASE_URL",
      "VITE_SUPABASE_URL",
      "PUBLIC_SUPABASE_URL"
    ]);
    const anon = primeraConValor(env, [
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_ANON_KEY",
      "SUPABASE_PUBLISHABLE_KEY",
      "VITE_SUPABASE_ANON_KEY",
      "PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_KEY"
    ]);

    const supabaseUrl = url.valor || SUPABASE_URL_POR_DEFECTO;
    const supabaseAnonKey = anon.valor || SUPABASE_PUBLISHABLE_POR_DEFECTO;

    cuerpo = {
      configurado: Boolean(supabaseUrl && supabaseAnonKey),
      supabaseUrl: supabaseUrl,
      supabaseAnonKey: supabaseAnonKey,
      faltan: [],
      origen: {
        url: url.nombre || "valor por defecto del proyecto",
        anonKey: anon.nombre || "valor por defecto del proyecto"
      },
      entorno: env.VERCEL_ENV || "local"
    };
  } catch (e) {
    /* Ni así se deja al navegador sin configuración utilizable. */
    cuerpo = {
      configurado: Boolean(SUPABASE_URL_POR_DEFECTO && SUPABASE_PUBLISHABLE_POR_DEFECTO),
      supabaseUrl: SUPABASE_URL_POR_DEFECTO,
      supabaseAnonKey: SUPABASE_PUBLISHABLE_POR_DEFECTO,
      faltan: [],
      origen: { url: "valor por defecto del proyecto", anonKey: "valor por defecto del proyecto" },
      entorno: "desconocido",
      error: (e && e.message) || String(e)
    };
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.end(JSON.stringify(cuerpo));
};
