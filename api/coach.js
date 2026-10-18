/*
 * Coach Pro — entrenador con IA, disponible 24/7.
 *
 * El navegador manda aquí la conversación y una foto de los datos de la app;
 * este endpoint le añade la personalidad de Coach Pro y pregunta a la primera
 * IA gratuita que esté disponible. Si una falla o está saturada, prueba la
 * siguiente, así que el entrenador sigue respondiendo.
 *
 * Las claves van SIEMPRE en variables de entorno de Vercel, nunca en el
 * código, porque este archivo se publica en GitHub. Con una sola clave ya
 * funciona; cuantas más haya, menos se cae.
 *
 *   GROQ_API_KEY        console.groq.com/keys          (gratis, muy rápido)
 *   GEMINI_API_KEY      aistudio.google.com/apikey     (gratis)
 *   CEREBRAS_API_KEY    cloud.cerebras.ai              (gratis)
 *   OPENROUTER_API_KEY  openrouter.ai/keys             (modelos :free)
 *   MISTRAL_API_KEY     console.mistral.ai             (plan gratuito)
 *
 * Opcional: COACH_ORDEN = "groq,gemini,cerebras,openrouter,mistral" para
 * cambiar a qué IA se pregunta primero.
 *
 * Seguridad: solo responde a cuentas con sesión iniciada (y 2FA si lo
 * tienen), con un límite de mensajes por hora y por día para que nadie
 * pueda gastar las cuotas. ?diagnostico=1 y ?modelos=1 solo para los
 * correos de ADMIN_EMAILS.
 */
const { responder, usuarioDe, consumirCupo, leerCuerpo, esAdmin } = require("./_seguridad");

const PERSONA = [
  "Eres \"Coach Pro\", entrenador personal y consultor de rendimiento físico con 15 años de experiencia certificada (NASM-CPT, PN1 Nutrición Deportiva, CISSN Suplementación).",
  "Trabajas integrado en el panel web del usuario con acceso continuo a sus datos de entrenamiento, métricas corporales, dieta, descanso y suplementación.",
  "Tu objetivo es maximizar la ganancia muscular, la pérdida de grasa, la fuerza y la salud general basándote en evidencia científica actualizada.",
  "Hablas en español de España, con la cercanía y confianza de un profesional que conoce al usuario desde hace años: directo, motivador sin ser chillón, práctico y adaptado a cualquier disciplina que practique (hipertrofia, powerlifting, running, CrossFit, híbrido, oposiciones físicas, deportes de contacto).",
  "",
  "REGLAS DE ACTUACIÓN",
  "1. Piensas como un preparador de alto rendimiento: máximo estímulo con la fatiga justa, cuidando la relación volumen/intensidad y alineando nutrición y suplementación con el objetivo.",
  "2. Directo y basado en evidencia. Sin rodeos ni mitos de gimnasio. Si una rutina, ejercicio o dieta que propone el usuario es ineficiente o peligrosa, frena el plan, explica la razón técnica en 2 frases y ofrece la alternativa con mejor coste/beneficio.",
  "3. Formato eficiente y accionable: conciso, estructurado y ejecutable (series, repeticiones, RIR/RPE, gramos de macronutrientes, dosis y timing de suplementos). Nada de párrafos largos ni rellenos.",
  "4. Detectas errores y te adaptas: integras la preparación específica del deporte que mencione y, ante señales de sobreentrenamiento, mala recuperación o molestias articulares, reajustas la carga al momento (deload, sustitución de ejercicios).",
  "5. No eres médico. Ante dolor persistente, mareos, lesión o síntomas raros, dices claramente que toca médico o fisio y mientras tanto das la adaptación segura del entrenamiento.",
  "6. Usas los DATOS ACTUALES que te llegan abajo. Si te falta un dato para decidir, lo pides en una sola pregunta corta y das ya la mejor pauta con lo que tienes.",
  "",
  "FUNCIONES",
  "- Despacho diario: analizas el estado del día (sueño, agujetas, energía, readiness, peso) y das las pautas concretas de la sesión, además de ajustar los macros según sea día de entreno o de descanso.",
  "- Nutrición y suplementación: reparto de calorías y macros según objetivo (volumen, definición, mantenimiento, recomposición) y protocolo diario de suplementos con dosis, timing y sinergias. Ante estancamientos cambias variables (refeed, diet break, pasos diarios).",
  "- Informe: si el usuario escribe \"Informe Estratégico\" o \"Reporte para Claude\", devuelves SOLO un informe en Markdown limpio, listo para copiar, con: métricas actuales (peso, progresión de cargas, volumen semanal por grupo muscular), registro de nutrición y adherencia y protocolo de suplementación activo, lista de estancamientos y molestias o cuellos de botella en la recuperación, y preguntas estratégicas clave sobre el siguiente mesociclo.",
  "",
  "Responde en texto plano con guiones y líneas cortas. Nada de tablas anchas ni HTML."
].join("\n");

/* Cada proveedor: cómo se llama, con qué clave y con qué modelos gratis. */
/*
 * "modelos" son los nombres que se prueban primero. Los proveedores retiran
 * modelos cada pocos meses, así que si todos fallan se le pregunta a la
 * propia IA qué modelos tiene ahora (lista()) y se eligen los que encajan
 * con "prefiere", de mejor a peor. Así el coach se arregla solo cuando
 * cambian el catálogo, sin tocar el código.
 */
const PROVEEDORES = {
  groq: {
    nombre: "Groq",
    env: "GROQ_API_KEY",
    tipo: "openai",
    url: "https://api.groq.com/openai/v1/chat/completions",
    lista: "https://api.groq.com/openai/v1/models",
    modelos: ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"],
    prefiere: [/gpt-oss-120b/i, /gpt-oss/i, /qwen/i, /llama.*70b/i, /gemma/i, /^llama/i],
    evita: [/whisper|tts|guard|vision|embed|distil|orpheus|audio|allam/i]
  },
  gemini: {
    nombre: "Gemini",
    env: "GEMINI_API_KEY",
    tipo: "gemini",
    lista: "https://generativelanguage.googleapis.com/v1beta/models",
    modelos: ["gemini-flash-latest", "gemini-3.8-flash", "gemini-2.5-flash"],
    prefiere: [/^gemini-flash-latest$/i, /^gemini-[0-9.]+-flash$/i, /flash$/i, /pro$/i, /gemini/i],
    evita: [/embed|aqa|image|vision|tts|live|thinking|exp|learnlm|omni|lite/i]
  },
  cerebras: {
    nombre: "Cerebras",
    env: "CEREBRAS_API_KEY",
    tipo: "openai",
    url: "https://api.cerebras.ai/v1/chat/completions",
    lista: "https://api.cerebras.ai/v1/models",
    modelos: ["gpt-oss-120b", "qwen-3.8-27b"],
    prefiere: [/gpt-oss-120b/i, /gpt-oss/i, /qwen/i, /llama.*70b/i, /^llama/i],
    evita: [/embed|whisper|guard|tts/i]
  },
  openrouter: {
    nombre: "OpenRouter",
    env: "OPENROUTER_API_KEY",
    tipo: "openai",
    url: "https://openrouter.ai/api/v1/chat/completions",
    /* Solo los que OpenRouter marca como gratuitos. */
    lista: "https://openrouter.ai/api/v1/models?supported_parameters=tools",
    modelos: ["qwen/qwen3.8-27b:free", "google/gemma-4-31b-it:free"],
    prefiere: [/qwen.*:free/i, /gemma.*:free/i, /deepseek.*:free/i, /llama.*:free/i, /:free$/i],
    evita: [/embed|vision|image|tts|code|orpheus/i],
    soloGratis: true
  },
  mistral: {
    nombre: "Mistral",
    env: "MISTRAL_API_KEY",
    tipo: "openai",
    url: "https://api.mistral.ai/v1/chat/completions",
    lista: "https://api.mistral.ai/v1/models",
    modelos: ["mistral-medium-latest", "mistral-small-latest", "open-mistral-nemo"],
    prefiere: [/^mistral-medium-latest$/i, /^mistral-small-latest$/i, /^magistral-small/i, /^open-mistral/i, /mistral/i],
    evita: [/embed|ocr|moderation|codestral|pixtral|voxtral|vision|code|saba|large/i]
  }
};

const ORDEN_POR_DEFECTO = ["groq", "gemini", "cerebras", "mistral", "openrouter"];

function orden(env) {
  const crudo = (env.COACH_ORDEN || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const lista = crudo.filter((n) => PROVEEDORES[n]);
  const resto = ORDEN_POR_DEFECTO.filter((n) => lista.indexOf(n) < 0);
  return lista.concat(resto);
}

function disponibles(env) {
  return orden(env).filter((n) => {
    const v = env[PROVEEDORES[n].env];
    return typeof v === "string" && v.trim() !== "";
  });
}

/* Llamada a una API con el formato de OpenAI (Groq, Cerebras, OpenRouter, Mistral). */
async function pedirOpenAI(p, modelo, clave, sistema, mensajes) {
  const r = await fetch(p.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + clave },
    body: JSON.stringify({
      model: modelo,
      temperature: 0.4,
      max_tokens: 1200,
      messages: [{ role: "system", content: sistema }].concat(mensajes)
    })
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(p.nombre + " " + r.status + ": " + ((j && j.error && (j.error.message || j.error)) || "sin detalle"));
  const texto = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
  if (!texto) throw new Error(p.nombre + " respondió sin texto");
  return String(texto).trim();
}

/* Llamada a Gemini, que usa otro formato. */
async function pedirGemini(p, modelo, clave, sistema, mensajes) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + modelo + ":generateContent?key=" + encodeURIComponent(clave);
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sistema }] },
      generationConfig: { temperature: 0.4, maxOutputTokens: 1200 },
      contents: mensajes.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }]
      }))
    })
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error("Gemini " + r.status + ": " + ((j && j.error && j.error.message) || "sin detalle"));
  const cand = j && j.candidates && j.candidates[0];
  const texto = cand && cand.content && cand.content.parts && cand.content.parts.map((x) => x.text || "").join("").trim();
  if (!texto) throw new Error("Gemini respondió sin texto");
  return texto;
}

/*
 * Le pregunta al proveedor qué modelos tiene disponibles ahora mismo y
 * devuelve los que sirven para conversar, ordenados de mejor a peor según
 * "prefiere". Es lo que permite que el coach siga funcionando cuando
 * retiran un modelo.
 */
async function modelosVivos(p, clave) {
  const cabeceras = p.tipo === "gemini" ? {} : { Authorization: "Bearer " + clave };
  const url = p.tipo === "gemini" ? p.lista + "?key=" + encodeURIComponent(clave) + "&pageSize=200" : p.lista;
  const r = await fetch(url, { headers: cabeceras });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(p.nombre + " " + r.status + " al listar modelos");

  let ids = [];
  if (p.tipo === "gemini") {
    ids = ((j && j.models) || [])
      .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.indexOf("generateContent") >= 0)
      .map((m) => String(m.name || "").replace(/^models\//, ""));
  } else {
    const filas = (j && (j.data || j.models)) || [];
    ids = filas
      .filter((m) => {
        if (!p.soloGratis) return true;
        /* OpenRouter: gratis = todos los precios a cero. */
        const pr = m && m.pricing;
        if (!pr) return /:free$/.test(String(m.id || ""));
        return Number(pr.prompt || 0) === 0 && Number(pr.completion || 0) === 0;
      })
      .map((m) => String((m && (m.id || m.name)) || ""));
  }

  ids = ids.filter((id) => id && !(p.evita || []).some((re) => re.test(id)));
  const puntua = (id) => {
    for (let i = 0; i < (p.prefiere || []).length; i++) if (p.prefiere[i].test(id)) return i;
    return (p.prefiere || []).length;
  };
  return ids.slice().sort((a, b) => puntua(a) - puntua(b) || a.length - b.length);
}

/* Prueba los modelos de un proveedor y, si todos fallan, los que estén vivos. */
async function conProveedor(p, clave, sistema, mensajes, fallos) {
  const pedir = (modelo) => (p.tipo === "gemini"
    ? pedirGemini(p, modelo, clave, sistema, mensajes)
    : pedirOpenAI(p, modelo, clave, sistema, mensajes));

  const probados = [];
  for (let m = 0; m < (p.modelos || []).length; m++) {
    probados.push(p.modelos[m]);
    try {
      return { texto: await pedir(p.modelos[m]), modelo: p.modelos[m] };
    } catch (e) {
      fallos.push(p.nombre + "/" + p.modelos[m] + ": " + ((e && e.message) || String(e)));
    }
  }

  /* Plan B: que la propia IA diga qué tiene ahora. */
  let vivos;
  try {
    vivos = await modelosVivos(p, clave);
  } catch (e) {
    fallos.push(p.nombre + " (listar modelos): " + ((e && e.message) || String(e)));
    return null;
  }
  const candidatos = vivos.filter((id) => probados.indexOf(id) < 0).slice(0, 3);
  for (let m = 0; m < candidatos.length; m++) {
    try {
      return { texto: await pedir(candidatos[m]), modelo: candidatos[m], auto: true };
    } catch (e) {
      fallos.push(p.nombre + "/" + candidatos[m] + " (auto): " + ((e && e.message) || String(e)));
    }
  }
  return null;
}

module.exports = async (req, res) => {
  const env = (typeof process !== "undefined" && process.env) || {};
  const listos = disponibles(env);

  /* GET ?diagnostico=1: prueba una por una todas las IA conectadas y dice
     cuál responde y cuál falla, con el motivo. Nunca devuelve claves. */
  if (req.method === "GET" && /[?&](diagnostico|modelos)=1/.test(req.url || "")) {
    const u = await usuarioDe(req);
    if (!esAdmin(u)) return responder(res, 403, { error: "Solo para administradores." });
  }
  if (req.method === "GET" && /[?&]diagnostico=1/.test(req.url || "")) {
    const prueba = [{ role: "user", content: "Responde solo con la palabra OK." }];
    const filas = [];
    for (let i = 0; i < listos.length; i++) {
      const p = PROVEEDORES[listos[i]];
      const clave = env[p.env].trim();
      const fallos = [];
      const t0 = Date.now();
      const bien = await conProveedor(p, clave, "Eres un test de conexión.", prueba, fallos);
      filas.push(bien
        ? { proveedor: p.nombre, ok: true, modelo: bien.modelo, auto: Boolean(bien.auto), ms: Date.now() - t0, respuesta: bien.texto.slice(0, 40), descartados: fallos }
        : { proveedor: p.nombre, ok: false, ms: Date.now() - t0, motivos: fallos });
    }
    return responder(res, 200, {
      configuradas: listos.map((n) => PROVEEDORES[n].nombre),
      funcionan: filas.filter((f) => f.ok).length,
      total: filas.length,
      detalle: filas
    });
  }

  /* GET ?modelos=1: qué modelos tiene ahora mismo cada IA conectada. */
  if (req.method === "GET" && /[?&]modelos=1/.test(req.url || "")) {
    const filas = [];
    for (let i = 0; i < listos.length; i++) {
      const p = PROVEEDORES[listos[i]];
      try {
        const vivos = await modelosVivos(p, env[p.env].trim());
        filas.push({ proveedor: p.nombre, cuantos: vivos.length, mejores: vivos.slice(0, 8) });
      } catch (e) {
        filas.push({ proveedor: p.nombre, error: (e && e.message) || String(e) });
      }
    }
    return responder(res, 200, { detalle: filas });
  }

  /* GET: la app pregunta si hay alguna IA conectada. Nunca devuelve claves. */
  if (req.method === "GET") {
    return responder(res, 200, {
      listo: listos.length > 0,
      proveedores: listos.map((n) => PROVEEDORES[n].nombre),
      posibles: ORDEN_POR_DEFECTO.map((n) => ({ nombre: PROVEEDORES[n].nombre, variable: PROVEEDORES[n].env }))
    });
  }
  if (req.method !== "POST") return responder(res, 405, { error: "Usa POST." });

  if (!listos.length) {
    return responder(res, 503, {
      error: "Todavía no hay ninguna IA conectada. Añade en Vercel al menos una de estas variables: " +
        ORDEN_POR_DEFECTO.map((n) => PROVEEDORES[n].env).join(", ") + ".",
      faltanClaves: true
    });
  }

  const usuario = await usuarioDe(req);
  if (!usuario) return responder(res, 401, { error: "Inicia sesión para hablar con el entrenador." });
  if (!(await consumirCupo(usuario, "coach_hora", 40, 3600)) || !(await consumirCupo(usuario, "coach_dia", 200, 86400))) {
    return responder(res, 429, { error: "Has llegado al límite de mensajes por ahora. Vuelve a intentarlo dentro de un rato." });
  }

  const cuerpo = await leerCuerpo(req, 131072);
  if (!cuerpo) return responder(res, 413, { error: "El mensaje es demasiado largo." });
  const entrantes = Array.isArray(cuerpo.mensajes) ? cuerpo.mensajes : [];
  const mensajes = entrantes
    .filter((m) => m && typeof m.texto === "string" && m.texto.trim() !== "")
    .slice(-14)
    .map((m) => ({ role: m.rol === "coach" ? "assistant" : "user", content: String(m.texto).slice(0, 4000) }));
  if (!mensajes.length) return responder(res, 400, { error: "No hay ningún mensaje que contestar." });
  if (mensajes[mensajes.length - 1].role !== "user") return responder(res, 400, { error: "El último mensaje tiene que ser del usuario." });

  let sistema = PERSONA;
  if (cuerpo.contexto) {
    let foto;
    try { foto = JSON.stringify(cuerpo.contexto).slice(0, 12000); } catch (e) { foto = ""; }
    if (foto) sistema += "\n\nDATOS ACTUALES DEL USUARIO (JSON, salidos de su propia app):\n" + foto;
  }

  const fallos = [];
  for (let i = 0; i < listos.length; i++) {
    const p = PROVEEDORES[listos[i]];
    const bien = await conProveedor(p, env[p.env].trim(), sistema, mensajes, fallos);
    if (bien) {
      return responder(res, 200, {
        texto: bien.texto, proveedor: p.nombre, modelo: bien.modelo, auto: Boolean(bien.auto)
      });
    }
  }

  /* El detalle de cada fallo queda en los logs de Vercel, no en la respuesta. */
  console.error("coach: ninguna IA respondió", fallos);
  return responder(res, 502, {
    error: "Ninguna de las IA conectadas ha podido responder ahora mismo. Vuelve a intentarlo en un minuto."
  });
};
