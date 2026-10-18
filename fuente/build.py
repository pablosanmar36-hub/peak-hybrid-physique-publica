# -*- coding: utf-8 -*-
"""
Build de PeakHybridPhysique.

1. final_artifact_v3.html: la versión de un solo archivo (Babel en el navegador)
   que se usa como artifact y como copia en el escritorio.
2. La web de Vercel (la carpeta de encima de fuente/): el JSX se compila aquí
   con esbuild y Tailwind se genera aquí con su CLI. Así el navegador no ejecuta
   código generado en vivo y la política CSP puede prohibir eval y scripts ajenos.

Uso: python fuente/build.py
"""
import hashlib, io, os, re, shutil, subprocess

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(AQUI).replace("\\", "/")
os.chdir(AQUI)

body = io.open("v3_component_body.jsx", encoding="utf-8").read()
html = io.open("final_artifact_v3.html", encoding="utf-8").read()

ini = '<script type="text/babel" data-presets="react">'
fin = "\nconst root = ReactDOM.createRoot"
a = html.index(ini) + len(ini)
b = html.index(fin, a)
nuevo = html[:a] + "\n" + body + html[b:]
io.open("final_artifact_v3.html", "w", encoding="utf-8", newline="").write(nuevo)
print("artifact", len(nuevo))


# ── web: JS compilado ──
ini_shim = "<script>\nif (window.pdfjsLib)"
i = nuevo.index(ini_shim) + len("<script>\n")
j = nuevo.index("</script>", i)
shim = nuevo[i:j].replace(
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
    "/vendor/pdf.worker.min.js")
render = nuevo[nuevo.index(fin) + 1: nuevo.index("</script>", nuevo.index(fin))]
os.makedirs("web", exist_ok=True)
io.open("web/app_src.jsx", "w", encoding="utf-8", newline="").write(
    shim + "\n" + body + "\n" + render)

npx = shutil.which("npx") or shutil.which("npx.cmd")
subprocess.run([npx, "--yes", "esbuild@0.23.0", "web/app_src.jsx",
                "--loader:.jsx=jsx", "--jsx=transform", "--target=es2019", "--minify",
                "--keep-names", "--charset=utf8", "--log-level=error",
                "--outfile=" + REPO + "/app.js"], check=True)
subprocess.run([npx, "--yes", "tailwindcss@3.4.17", "-c", "web/tailwind.config.js",
                "-i", "web/entrada.css", "-o", "web/tw.css", "--minify"],
               check=True, capture_output=True)
css = io.open("web/tw.css", encoding="utf-8").read() + \
    "\nhtml,body{background:#06080B}#root{min-height:100vh}\n"
io.open(REPO + "/app.css", "w", encoding="utf-8", newline="").write(css)

def huella(ruta):
    return hashlib.sha256(open(ruta, "rb").read()).hexdigest()[:12]

icono = re.search(r'<link rel="icon"[^>]*>', nuevo).group(0)
vendor = ["react.production.min.js", "react-dom.production.min.js", "prop-types.min.js",
          "Recharts.min.js", "pdf.min.js", "supabase.js"]
scripts = "\n".join('<script src="/vendor/%s"></script>' % v for v in vendor)
doc = u'''<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>PeakHybridPhysique</title>
%s
<link rel="stylesheet" href="/app.css?v=%s">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#06080b">
<link rel="apple-touch-icon" href="/landing/icono-180.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="PeakHybrid">
</head>
<body>
<div id="root"></div>
%s
<script src="/app.js?v=%s"></script>
</body>
</html>
''' % (icono, huella(REPO + "/app.css"), scripts, huella(REPO + "/app.js"))
io.open(REPO + "/app.html", "w", encoding="utf-8", newline="").write(doc)
print("web app.html", len(doc), "app.js", os.path.getsize(REPO + "/app.js"),
      "app.css", os.path.getsize(REPO + "/app.css"))
