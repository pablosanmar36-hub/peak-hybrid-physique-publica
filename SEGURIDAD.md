# Seguridad de Peak Hybrid Physique

Este archivo no se publica en la web (`.vercelignore`).

## Qué protege a cada atleta

- **Datos aislados por cuenta.** Cada cuenta tiene su fila en `estado_app`, protegida con RLS, y su propio cajón en el navegador (`peakHybridPhysique.v1.u.<id>`). Si dos personas usan el mismo dispositivo, sus datos nunca se mezclan. Al cerrar sesión se borran del dispositivo, pero siguen en la nube.
- **Sin pisarse entre dispositivos.** Cada campo guarda la hora de su último cambio y, al juntar, gana el más reciente. La escritura es optimista con la columna `version`: si otro dispositivo guardó entre medias, se vuelve a leer y a juntar.
- **Las actualizaciones de la app no tocan los datos.** Los valores del código solo se usan de partida; lo guardado por cada atleta siempre manda. El código ya no contiene datos personales de nadie.
- **2FA opcional (TOTP).** Se activa en Cuenta → Seguridad. Con el 2FA activado, la base de datos no da nada sin el segundo paso (política restrictiva `aal2`), y la API tampoco.
- **API protegida.** Todos los endpoints exigen sesión. Además hay límite de uso por cuenta (`consumir_cupo`), tamaño máximo de petición y errores sin detalles internos.
- **Strava y Garmin.** Los tokens se guardan cifrados con AES-256-GCM y solo los lee el servidor. La vuelta lleva un `state` aleatorio contra CSRF; Garmin usa además PKCE. Al webhook de Garmin solo entra quien tiene la clave secreta, solo se guardan datos de cuentas conectadas y en modo ping solo se descarga de apis.garmin.com.
- **Navegador.** CSP estricta (`script-src 'self'`, sin `eval` ni código incrustado), HSTS y anti-clickjacking. Las librerías se alojan en la propia web, con huella verificada contra cdnjs y npm.
- **Comunidad.** El nombre y la fecha de cada publicación los pone la base de datos, así que nadie puede hacerse pasar por otro. Hay límites contra el spam y validación de las cifras del ranking.
- **RGPD.** Puedes descargar tus datos (Ajustes), borrarlos y borrar la cuenta entera (Cuenta → Seguridad). Borrar la cuenta exige haber entrado hace menos de 30 minutos y borra todo en cascada.

## SQL que hay que ejecutar (Supabase → SQL Editor)

Ejecuta los archivos en este orden: `estado_app.sql`, `avisos_push.sql`, `comunidad.sql`, `strava.sql`, `garmin.sql` y `seguridad.sql`. Se pueden repetir sin romper nada.

`ficha_pablo.sql` es solo para la cuenta de Pablo y no está en git.

## Variables de entorno en Vercel

| Variable | Para qué |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | La clave **secret NUEVA** de Supabase. La antigua estuvo expuesta y hay que revocarla. |
| `CIFRADO_TOKENS` | 32 bytes aleatorios en base64. Genérala tú con `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. |
| `ADMIN_EMAILS` | Correos que pueden usar `/api/coach?diagnostico=1`. |
| `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` | De strava.com/settings/api. |
| `GARMIN_CLIENT_ID`, `GARMIN_CLIENT_SECRET` | Del Garmin Developer Portal, cuando Garmin apruebe la app. |
| `GARMIN_WEBHOOK_SECRET` | Texto aleatorio largo (genéralo igual que `CIFRADO_TOKENS`). En el portal de Garmin, los endpoints de Activity y Health apuntan a `https://<dominio-de-la-app>/api/garmin-webhook?clave=<este texto>`. |
| `CRON_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Avisos push. |

## Ajustes del panel de Supabase

- Authentication → Sign In / Providers → Email: «Confirm email» activado. «Secure email change» y «Secure password change», activados.
- Authentication → Policies (o Passwords): longitud mínima de 10, con letras y números. «Leaked password protection», si el plan lo incluye.
- Authentication → Multi-Factor: TOTP activado.
- Authentication → URL Configuration: Site URL `https://<dominio-de-la-app>`, con solo esa URL de redirección (`https://<dominio-de-la-app>/**`).
- Project Settings → API Keys: revoca la clave secret antigua y crea una nueva.

## Otras cuentas

- **GitHub y Vercel:** verificación en dos pasos activada. En Vercel, «Deployment Protection» en las vistas previas.
- **Supabase:** verificación en dos pasos en la cuenta del panel.
