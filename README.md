# PeakHybridPhysique

Aplicación web personal de entrenamiento híbrido: fuerza, carrera y preparación
para Hyrox, con seguimiento de nutrición, suplementación, salud y readiness.

## Qué es

Una página de presentación (`index.html`, en `/`) y la app estática y autocontenida (`app.html`, en `/app`). No necesita servidor,
ni instalación de dependencias, ni proceso de compilación: el JSX se compila en
el navegador al abrir la página.

## Tecnología

- **React 18.2** y **ReactDOM** (builds UMD desde cdnjs)
- **Babel Standalone 7.24.7** — compila el JSX en el navegador
- **Recharts 2.15.4** — gráficas
- **pdf.js 3.11.174** — lectura del menú del comedor en PDF
- **Tailwind** (Play CDN) — utilidades de layout
- **Google Fonts** — Barlow Condensed e Inter
- Iconos SVG propios y todas las imágenes incrustadas en base64

## Estructura

```
peak-hybrid-physique/
├── index.html          página de presentación (landing)
├── app.html            la aplicación completa (/app)
├── landing/            logos y fotos de la landing
├── api/
│   └── config.js       función serverless: configuración pública de Supabase
├── vercel.json
├── .gitignore
└── README.md
```

## Desarrollo local

Cualquier servidor estático vale. Por ejemplo:

```bash
python -m http.server 8000
```

Y abrir `http://localhost:8000`.

## Despliegue en Vercel

Importar el repositorio en Vercel con **Framework Preset: Other**, dejando
vacíos *Build Command* y *Output Directory*. Se sirve tal cual, y Vercel
detecta por sí solo la función de `api/`.

## Supabase

La autenticación y la base de datos van contra Supabase. La URL y la clave
anónima no están escritas en `app.html`: el navegador las pide a
`/api/config`, que las lee de las variables de entorno del proyecto en Vercel.

En Vercel → Settings → Environment Variables hay que definir:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Si faltan, la app no falla: sigue funcionando con el almacenamiento local y
muestra un aviso en pantalla indicando qué variable falta.

## Datos y privacidad

Todo lo que se anota (series, pesos, readiness, sesiones de la base, ideas y
ajustes) se guarda en el navegador, con una entrada por fecha. No se envía a
ningún servidor.

Dos funciones dependen de la plataforma de Claude y quedan desactivadas fuera
de ella, sin romper el resto de la aplicación: el guardado sincronizado entre
dispositivos y el análisis del menú del comedor en PDF.

## Pendiente

- Manifest, service worker e iconos para instalarla como PWA en Android
