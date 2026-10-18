(function () {
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* sesión abierta: el botón de la barra lo dice */
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if ((k === "peakHybridPhysique.auth" || /^sb-.*-auth-token$/.test(k)) && localStorage.getItem(k)) {
        var b = document.getElementById("navEntrar"); b.textContent = "Tu app →"; break;
      }
    }
  } catch (e) {}

  /* luz que sigue al ratón */
  var fx = document.getElementById("bgfx");
  window.addEventListener("pointermove", function (e) {
    fx.style.setProperty("--mx", e.clientX + "px"); fx.style.setProperty("--my", e.clientY + "px");
  }, { passive: true });

  /* teléfono que se inclina */
  var stage = document.getElementById("stage"), phone = document.getElementById("phone");
  if (!reduce && window.matchMedia("(hover: hover)").matches) {
    stage.addEventListener("pointermove", function (e) {
      var r = stage.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      phone.style.transform = "rotateY(" + (-16 + x * 22) + "deg) rotateX(" + (8 - y * 16) + "deg) rotateZ(2deg)";
    });
    stage.addEventListener("pointerleave", function () { phone.style.transform = ""; });
  }

  /* palabra que rota */
  var words = ["Hyrox.", "Running.", "Pliometría.", "Recuperación.", "Hyrox."], wi = 0, rot = document.getElementById("rot");
  if (!reduce) setInterval(function () {
    wi = (wi + 1) % words.length;
    rot.animate([{ opacity: 1, transform: "translateY(0)" }, { opacity: 0, transform: "translateY(-18px)" }], { duration: 260, fill: "forwards" }).onfinish = function () {
      rot.textContent = words[wi];
      rot.animate([{ opacity: 0, transform: "translateY(18px)" }, { opacity: 1, transform: "translateY(0)" }], { duration: 320, fill: "forwards" });
    };
  }, 2600);

  /* porcentaje del móvil */
  var sp = document.getElementById("sPct"), t0 = null;
  function tick(t) { if (!t0) t0 = t; var p = Math.min(1, (t - t0 - 600) / 2600); if (p > 0) sp.textContent = Math.round(74 * (1 - Math.pow(1 - p, 3))) + "%"; if (p < 1) requestAnimationFrame(tick); }
  reduce ? (sp.textContent = "74%") : requestAnimationFrame(tick);

  /* contadores y apariciones */
  function contar(el) {
    var fin = +el.dataset.count, ini = performance.now();
    (function f(t) { var p = Math.min(1, (t - ini) / 1400); el.textContent = Math.round(fin * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(f); })(ini);
  }
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add("in");
      if (e.target.dataset.count) contar(e.target);
      io.unobserve(e.target);
    });
  }, { threshold: .15 });
  document.querySelectorAll(".reveal, [data-count], #gauge").forEach(function (el) { io.observe(el); });

  /* ── demo: el motor de progresión ── */
  var kg = document.getElementById("kg"), reps = document.getElementById("reps"), series = document.getElementById("series");
  var fmt = function (n) { return (Math.round(n * 10) / 10).toString().replace(".", ","); };
  var weeks = document.getElementById("weeks"), lbl = document.getElementById("weekLbl");
  for (var w = 1; w <= 8; w++) {
    var d = document.createElement("div"); if (w === 4 || w === 8) d.className = "dl"; d.innerHTML = "<i></i>"; weeks.appendChild(d);
    var s = document.createElement("small"); s.textContent = w === 4 || w === 8 ? "S" + w + " ↓" : "S" + w; lbl.appendChild(s);
  }
  function pinta(el) { el.style.setProperty("--p", ((el.value - el.min) / (el.max - el.min) * 100) + "%"); }
  function calcula() {
    [kg, reps, series].forEach(pinta);
    var k = +kg.value, r = +reps.value, s = +series.value, prox, txt, col;
    document.getElementById("kgOut").textContent = fmt(k) + " kg";
    document.getElementById("repsOut").textContent = r;
    document.getElementById("seriesOut").textContent = s + " / 4";
    if (s < 4) {
      prox = k; col = "var(--hyrox)";
      txt = "Completaste " + s + " de 4 series. Hasta que salgan todas, el peso se queda en <b>" + fmt(k) + " kg</b>: subir ahora sería construir sobre fatiga.";
    } else if (r >= 8) {
      prox = k + 2.5; col = "var(--lime)";
      txt = "Sacaste las 4 series en el tope del rango (8 reps). Has ganado la subida: <b>+2,5 kg</b> y vuelves a buscar 6 reps limpias.";
    } else if (r >= 6) {
      prox = k; col = "var(--run)";
      txt = "Estás dentro del rango (" + r + " reps). Mismo peso y a por <b>" + (r + 1) + " reps</b>: cuando llegues a 8 en todas, sube.";
    } else if (r >= 5) {
      prox = k; col = "var(--hyrox)";
      txt = "Te quedaste por debajo del rango. Una semana mala no significa nada: repites <b>" + fmt(k) + " kg</b>. Si vuelve a pasar, bajaremos un 10 %.";
    } else {
      prox = Math.round(k * 0.9 / 2.5) * 2.5; col = "var(--bad)";
      txt = "Solo " + r + " reps: ese peso hoy te supera. Bajamos un 10 % a <b>" + fmt(prox) + " kg</b> para que vuelvas a progresar con técnica limpia.";
    }
    if (k < 50 && s === 4 && r >= 6 && r < 8) txt += " Tu referencia pasa a ser " + fmt(k) + " kg, no los 50 del plan.";
    var dlt = prox - k, dEl = document.getElementById("delta");
    var big = document.getElementById("nextKg"); big.textContent = fmt(prox); big.style.color = col;
    dEl.textContent = dlt > 0 ? "▲ +" + fmt(dlt) + " kg" : dlt < 0 ? "▼ −" + fmt(-dlt) + " kg" : "= mismo peso";
    dEl.style.color = col; dEl.style.border = "1px solid " + col; dEl.style.background = "rgba(255,255,255,.03)";
    document.getElementById("why").innerHTML = txt;
    var paso = dlt > 0 ? 2.5 : dlt < 0 ? 0 : 1.2, base = prox;
    Array.prototype.forEach.call(weeks.children, function (el, i) {
      var v = base + paso * Math.max(0, i - 1); if (i === 0) v = k;
      if (i === 3 || i === 7) v = v * 0.6;
      el.firstChild.style.height = Math.max(12, Math.min(100, (v - 20) / 50 * 100)) + "%";
    });
  }
  [kg, reps, series].forEach(function (el) { el.addEventListener("input", calcula); });
  calcula();

  /* precios mensual / anual */
  document.querySelectorAll(".toggle button").forEach(function (b) {
    b.addEventListener("click", function () {
      document.querySelectorAll(".toggle button").forEach(function (x) { x.classList.toggle("on", x === b); x.setAttribute("aria-selected", x === b); });
      var per = b.dataset.per;
      document.querySelectorAll("[data-m]").forEach(function (el) { el.textContent = el.dataset[per]; });
    });
  });

  /* ══ PORTAL: mantener pulsado hasta el 100 % ══ */
  var core = document.getElementById("core"), progV = document.getElementById("progV"), pctN = document.getElementById("pctN"), flash = document.getElementById("flash");
  var DUR = 1400, prog = 0, holding = false, last = 0, done = false, raf = null;
  function paint() { progV.setAttribute("stroke-dashoffset", 289 * (1 - prog)); pctN.textContent = Math.round(prog * 100); }
  function loop(t) {
    var dt = last ? t - last : 16; last = t;
    prog += (holding ? dt / DUR : -dt / (DUR * .45));
    prog = Math.max(0, Math.min(1, prog));
    paint();
    if (holding && navigator.vibrate && Math.round(prog * 100) % 25 === 0 && prog > 0 && prog < 1) navigator.vibrate(8);
    if (prog >= 1 && !done) return entrar();
    if (holding || prog > 0) raf = requestAnimationFrame(loop); else { raf = null; last = 0; }
  }
  function start(e) { if (done) return; if (e) e.preventDefault(); holding = true; core.classList.add("holding"); if (!raf) { last = 0; raf = requestAnimationFrame(loop); } }
  function stop() { holding = false; core.classList.remove("holding"); }
  function entrar() {
    done = true; holding = false;
    var r = core.getBoundingClientRect();
    flash.style.setProperty("--cx", (r.left + r.width / 2) + "px");
    flash.style.setProperty("--cy", (r.top + r.height / 2) + "px");
    if (navigator.vibrate) navigator.vibrate([20, 40, 60]);
    requestAnimationFrame(function () { flash.classList.add("go"); });
    setTimeout(function () { location.href = "/app"; }, reduce ? 50 : 1150);
  }
  core.addEventListener("pointerdown", start);
  ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { core.addEventListener(ev, stop); });
  core.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  core.addEventListener("keydown", function (e) { if ((e.key === " " || e.key === "Enter") && !e.repeat) start(e); });
  core.addEventListener("keyup", function (e) { if (e.key === " " || e.key === "Enter") stop(); });
  window.addEventListener("pageshow", function (e) { if (e.persisted) { done = false; prog = 0; paint(); flash.classList.remove("go"); } });
})();
