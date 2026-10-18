# PeakHybridPhysique

App web de entrenamiento híbrido para cualquier atleta: fuerza, carrera y
HYROX, con nutrición, suplementación, salud y readiness.

## Qué es

- `index.html` (en `/`): la página de presentación.
- `app.html` (en `/app`): la aplicación.
- Cada atleta elige su programa en **Entreno → Programas**. La biblioteca tiene
  18 familias (fuerza, hipertrofia, híbrido, running, HYROX, pérdida de grasa
  y en casa), en 3 niveles y de 4 a 16 semanas.
- Nadie empieza con pesos de otra persona: la primera semana cada uno elige
  los suyos y, a partir de ahí, las cargas se ajustan a lo que anota.

## Estructura

```
peak-hybrid-physique-publica/
├── index.html, landing/     página de presentación
├── app.html, app.js, app.css  la app compilada (no se editan a mano)
├── fuente/
│   ├── v3_component_body.jsx  el código fuente de la app
│   ├── build.py               compila la app
│   └── pruebas/               pruebas del motor de programas
├── api/                    funciones serverless de Vercel
├── supabase/               SQL de las tablas, con RLS
├── vendor/                 librerías servidas desde el propio dominio
├── vercel.json             cabeceras de seguridad (CSP) y rutas
├── SEGURIDAD.md            cómo está protegida y qué hay que configurar
└── README.md
```

## Compilar y probar

```bash
py fuente/build.py
```

Genera `app.js`, `app.css` y `app.html`. El JSX se compila con esbuild y
Tailwind con su CLI, así que el navegador no ejecuta código generado al vuelo
y la CSP puede prohibir `eval` y los scripts de fuera.

```bash
node fuente/pruebas/prueba_programas.js
```

Para verla en local vale cualquier servidor estático:

```bash
py -m http.server 8000
```

## Tecnología

- React 18, Recharts y pdf.js, servidos desde `/vendor`.
- Tailwind, compilado en el build.
- Supabase: cuentas, 2FA y base de datos con RLS.
- Funciones de Vercel en `api/`:
  - `config`: configuración pública de Supabase.
  - `coach`: entrenador con IA.
  - `cuenta`: borrar la cuenta.
  - `avisos`: notificaciones push.
  - `strava` y `garmin`: conexiones con esas plataformas.

## Despliegue en Vercel

Importar el repositorio con **Framework Preset: Other** y dejar vacíos
*Build Command* y *Output Directory*. Lo que no se publica está en
`.vercelignore`.

Las variables de entorno y los ajustes de Supabase están en `SEGURIDAD.md`.
La URL y la clave publishable de Supabase llegan al navegador desde
`/api/config`. Las claves secretas solo viven en Vercel, nunca en el código.

## Datos

- Lo que anota cada atleta se guarda en su navegador y se sincroniza con su
  cuenta (tabla `estado_app`, una fila por usuario con RLS), así que se ve
  igual en todos sus dispositivos.
- Cada atleta puede descargar sus datos y borrar la cuenta entera.
