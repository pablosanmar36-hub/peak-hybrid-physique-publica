## Qué proyecto es este

**PeakHybridPhysique PÚBLICA: la app que Pablo venderá y publicará para todo el mundo.**
- Es una copia independiente de la app personal de Pablo, hecha el 18/10/2026.
  - Tiene su propio repo, su propio proyecto de Vercel y su propio Supabase.
  - No comparte datos ni cuentas con la personal (`../peak-hybrid-physique`).
- Los cambios que se pidan aquí se hacen solo aquí. No se tocan la app personal ni sus datos.
- Aquí no puede haber nada personal de Pablo: ni sus pesos, ni sus fechas, ni su bloque por defecto.
  - Cada atleta elige su programa en Entreno → Programas.
  - El bloque original está en la biblioteca como «hibrido-avz», sin kilos.
- Supabase propio: `wulaobuoxfwjzycpjdxw` (cuenta de Supabase aparte de la personal). Web: peak-hybrid-physique-publica.vercel.app. Si cambia el proyecto, hay que cambiarlo en estos sitios:
  - `fuente/v3_component_body.jsx`: PH_SB_URL, PH_SB_KEY y SQL_EDITOR.
  - `api/config.js`, `api/_seguridad.js` y `api/avisos.js`.
  - La CSP de `vercel.json`.
- Antes de lanzarla: dominio propio, correo con dominio, `/privacidad` y reenviar la solicitud a Garmin (ver la memoria del lanzamiento).

## Cómo se trabaja

- El código fuente está en `fuente/v3_component_body.jsx`. `app.js`, `app.css` y `app.html` se generan solos: no se editan a mano.
- Para compilar: `py fuente/build.py`.
- Pruebas del motor de programas: `node fuente/pruebas/prueba_programas.js`.
- Cada cambio terminado lleva commit y push, con mensaje en español (`feat:` / `fix:`). Después hay que ejecutar `graphify update .` aquí y en la carpeta raíz `..`.
- Seguridad: CSP estricta, cada endpoint con `usuarioDe` y RLS en todas las tablas. Nunca hay claves secretas en el código ni en el chat.

## graphify

When graphify-out/graph.json exists:
- For codebase questions, first run `graphify query "<question>"`. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts.
- After modifying code, run `graphify update .` to keep the graph current.
