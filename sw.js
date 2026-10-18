/* Peak Hybrid Physique: recibe los avisos y los muestra aunque la web esté cerrada. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

/* Necesario para que el navegador ofrezca instalarla como aplicación; no guarda nada en caché. */
self.addEventListener("fetch", () => {});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { cuerpo: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.titulo || "Peak Hybrid Physique", {
    body: d.cuerpo || "",
    icon: "/landing/icono-192.png",
    badge: "/landing/icono-192.png",
    tag: d.tag || "ph",
    data: { url: d.url || "/app" }
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/app";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    for (const c of cs) if (c.url.includes("/app") && "focus" in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});
