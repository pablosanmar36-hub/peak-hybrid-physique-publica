/* Pruebas del motor de programas: catálogo completo, bloque híbrido sin pesos
   de nadie y progresión con pesos elegidos por el atleta.
   Uso: node fuente/pruebas/prueba_programas.js */
const fs = require("fs");
const vm = require("vm");
const path = require("path");
const FUENTE = path.join(__dirname, "..");
let fallos = 0;
const ok = (c, t) => { console.log((c ? "  OK   " : "  FALLO ") + t); if (!c) fallos++; };

function cargar(archivo, extra) {
  /* El JSX se pasa a JS con esbuild y se ejecuta todo el módulo con React simulado. */
  const { execFileSync } = require("child_process");
  const js = execFileSync(process.platform === "win32" ? "npx.cmd" : "npx",
    ["--yes", "esbuild@0.23.0", "--loader=jsx", "--jsx=transform"],
    { input: fs.readFileSync(archivo, "utf8"), maxBuffer: 64 * 1024 * 1024, shell: process.platform === "win32" }).toString();
  const ctx = { React: { useState() {}, useEffect() {}, useRef() {}, createElement() {} }, Recharts: {}, LucideIcons: {}, console: console };
  vm.createContext(ctx);
  vm.runInContext(js + ";\n" + extra, ctx, { filename: archivo });
  return ctx;
}
const EXPORTA = "this.X = { crearPrograma, DATA, isoDe, fechaDeISO, masDias, " +
  "fasesDe: typeof fasesDe === 'undefined' ? null : fasesDe, " +
  "fijarPlanes: typeof fijarPlanes === 'undefined' ? null : fijarPlanes, " +
  "programaDe: typeof programaDe === 'undefined' ? null : programaDe, " +
  "FAMILIAS: typeof FAMILIAS === 'undefined' ? null : FAMILIAS, " +
  "ejDeSemana: typeof ejDeSemana === 'undefined' ? null : ejDeSemana, " +
  "planEn: typeof planEn === 'undefined' ? null : planEn, " +
  "plan: () => typeof PLAN_ACT === 'undefined' ? null : PLAN_ACT, " +
  "dentroBloque, semanaBloque };";

const nuevo = cargar(path.join(FUENTE, "v3_component_body.jsx"), EXPORTA).X;

console.log("Fases");
ok(nuevo.fasesDe(8).join() === "base,base,base,deload,intensidad,intensidad,intensidad,descarga", "8 semanas = el bloque original");
ok(nuevo.fasesDe(4).join() === "base,base,intensidad,descarga", "4 semanas: base, intensidad y test");
ok(nuevo.fasesDe(12).filter((f) => f === "deload").length === 2 && nuevo.fasesDe(12)[11] === "descarga", "12 semanas: 2 descargas + test");
ok(nuevo.fasesDe(16).filter((f) => f === "deload").length === 3, "16 semanas: 3 descargas");

console.log("Catálogo completo");
let combos = 0, problemas = [];
nuevo.FAMILIAS.forEach((fam) => fam.duraciones.forEach((n) => {
  combos++;
  const p = nuevo.programaDe(fam.id + "." + n);
  if (!p) { problemas.push(fam.id + "." + n + " no existe"); return; }
  const dias = p.dias7 || p.sesiones;
  if (!p.dias7 && p.sesiones.length !== fam.diasDef.length) problemas.push(fam.id + ": sesiones y días no cuadran");
  dias.forEach((s) => {
    if (!s.titulo || !s.objetivo) problemas.push(fam.id + ": sesión sin título u objetivo");
    s.principales.concat(s.accesorios).forEach((e) => {
      ["series", "reps", "peso"].forEach((k) => {
        if (Array.isArray(e[k]) && e[k].length !== n) problemas.push(fam.id + "." + n + " " + e.ej + "." + k + " mide " + e[k].length);
      });
      for (let w = 1; w <= n; w++) {
        const r = nuevo.ejDeSemana(e, w, n);
        if (!(Number.isInteger(r.series) && r.series >= 1)) problemas.push(fam.id + "." + n + " " + r.ej + " semana " + w + ": series " + r.series);
        if (typeof r.reps !== "string" || !r.reps) problemas.push(fam.id + " " + r.ej + ": reps " + r.reps);
      }
    });
  });
}));
ok(problemas.length === 0, combos + " programas (familia × duración) válidos" + (problemas.length ? ": " + problemas.slice(0, 5).join(" | ") : ""));
ok(nuevo.FAMILIAS.length >= 18, nuevo.FAMILIAS.length + " familias");
const tipos = new Set(nuevo.FAMILIAS.map((f) => f.tipo)), niveles = new Set(nuevo.FAMILIAS.map((f) => f.nivel));
ok(tipos.size === 7 && niveles.size === 3, "7 tipos y 3 niveles");
const durs = new Set([].concat.apply([], nuevo.FAMILIAS.map((f) => f.duraciones)));
ok(durs.has(4) && durs.has(16), "de 1 mes (4 semanas) a 4 meses (16)");
const pub = nuevo.programaDe("hibrido-avz.8");
const conKg = JSON.stringify(pub.dias7).match(/[^"]*\d kg[^"]*/g) || [];
ok(conKg.length === 0, "la versión pública del bloque original no lleva los kilos de nadie" + (conKg.length ? ": " + conKg.slice(0, 3).join(" | ") : ""));

console.log("Bloque híbrido de la biblioteca");
const HIBRIDO = { id: "hibrido-avz.8", inicio: "2026-09-14", desde: "2026-09-14" };
nuevo.fijarPlanes([HIBRIDO]);
const PN = nuevo.crearPrograma({}, []);
let sinTitulo = [];
for (let i = 0; i < 56; i++) {
  const f = nuevo.masDias(new Date(2026, 8, 14), i), s = PN.sesion(f);
  if (!s.titulo) sinTitulo.push(nuevo.isoDe(f));
  if (!s.descanso && s.principales.some((e) => /\d\s*kg/i.test(String(e.peso)))) sinTitulo.push("kg " + nuevo.isoDe(f));
}
ok(sinTitulo.length === 0, "8 semanas con sesión y sin kilos de partida" + (sinTitulo.length ? ": " + sinTitulo.slice(0, 6).join(", ") : ""));
ok(nuevo.semanaBloque(new Date(2026, 9, 5)) === 4 && nuevo.dentroBloque(new Date(2026, 10, 8)) && !nuevo.dentroBloque(new Date(2026, 10, 9)), "semanas y límites del bloque");
ok(!nuevo.programaDe("peak-bloque-1"), "el bloque personal ya no existe");

console.log("Programa de la biblioteca con pesos elegidos");
nuevo.fijarPlanes([{ id: "fuerza-ini.8", inicio: "2026-10-05", desde: "2026-10-05" }]);
const reg2 = {};
const a2 = (iso, ej, peso, series, reps) => { (reg2[iso] = reg2[iso] || {})[ej] = { peso: peso, series: series, reps: reps }; };
let P = nuevo.crearPrograma(reg2, []);
let s1 = P.sesion(new Date(2026, 9, 5));
ok(s1.titulo.startsWith("Full body A") && s1.principales[0].peso === "a elegir", "semana 1, antes de anotar: peso a elegir");
ok(P.sesion(new Date(2026, 9, 6)).descanso === true && P.estadoDia(new Date(2026, 9, 6), {}).descanso === true, "martes: descanso");
a2("2026-10-05", "Sentadilla", "60", "3", "5,5,5");
a2("2026-10-05", "Press banca", "50", "3", "5,5,4");
a2("2026-10-05", "Remo con barra", "40", "3", "8,8,8");
P = nuevo.crearPrograma(reg2, []);
const s2 = P.sesion(new Date(2026, 9, 12));
const ej = (s, n) => s.principales.concat(s.accesorios).filter((e) => e.ej === n)[0];
ok(ej(s2, "Sentadilla").peso === "65 kg", "sentadilla: completó 3×5 con 60 → 65 kg (" + ej(s2, "Sentadilla").peso + ")");
ok(ej(s2, "Press banca").peso === "50 kg" && ej(s2, "Press banca").objetivo === 5, "banca: se quedó en 4 → mismo peso y a por 5");
ok(ej(s2, "Remo con barra").peso === "42,5 kg", "remo: 3×8 con 40 → 42,5 kg");
const s4 = P.sesion(new Date(2026, 9, 26));
ok(ej(s4, "Sentadilla").series === 2 && /descarga/i.test(ej(s4, "Sentadilla").motivoFase), "semana 4: descarga con menos series");
const s6 = P.sesion(new Date(2026, 10, 9));
ok(ej(s6, "Sentadilla").rir === "RIR 1-2", "segunda mitad: RIR 1-2");

console.log("Running: el volumen sube solo");
nuevo.fijarPlanes([{ id: "run-5k.8", inicio: "2026-10-05", desde: "2026-10-08" }]);
P = nuevo.crearPrograma({}, []);
const iv = (w) => P.sesion(nuevo.masDias(new Date(2026, 9, 6), (w - 1) * 7)).principales[0];
ok(iv(1).reps === "1' corriendo + 2' andando" && iv(1).series === 8, "semana 1: 8 × (1' + 2')");
ok(parseInt(iv(7).reps, 10) > 5, "semana 7: bloques de " + parseInt(iv(7).reps, 10) + "' corriendo");
const cont = (w) => P.sesion(nuevo.masDias(new Date(2026, 9, 10), (w - 1) * 7)).principales[0];
ok(cont(1).reps === "10 min" && cont(7).reps === "30 min", "carrera continua: 10 → 30 min");
ok(cont(8).ej === "Test 5 km", "última semana: test de 5 km");
ok(!nuevo.dentroBloque(new Date(2026, 9, 6)) && nuevo.dentroBloque(new Date(2026, 9, 8)), "lo anterior a «desde» no cuenta como fallado");

console.log("Cambiar de programa no reescribe el pasado");
nuevo.fijarPlanes([HIBRIDO, { id: "hiper-int.12", inicio: "2026-10-05", desde: "2026-10-08", dias: [0, 1, 3, 4] }]);
P = nuevo.crearPrograma({}, []);
ok(P.sesion(new Date(2026, 9, 7)).titulo === PN.sesion(new Date(2026, 9, 7)).titulo, "el 7 de octubre sigue siendo del bloque híbrido");
ok(P.sesion(new Date(2026, 9, 8)).titulo === "Torso B", "el 8 de octubre ya es del programa nuevo (" + P.sesion(new Date(2026, 9, 8)).titulo + ")");
ok(nuevo.plan().nombre === "Hipertrofia torso-pierna", "programa de hoy: el nuevo");
nuevo.fijarPlanes([{ id: "no-existe.8", inicio: "2026-10-05" }, { id: "fuerza-ini.8", inicio: "x" }]);
ok(nuevo.plan().ninguno === true, "entradas corruptas: se ignoran sin romper la app");

console.log(fallos ? "\n" + fallos + " FALLOS" : "\nTodo bien");
process.exit(fallos ? 1 : 0);
