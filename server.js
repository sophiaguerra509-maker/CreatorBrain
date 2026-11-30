import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { load, transaction, newId } from "./lib/db.js";
import { avanceObjetivo } from "./lib/recomendaciones.js";
import { createSupabaseAuth } from "./lib/supabase-auth.js";
import { SupabaseRest } from "./lib/supabase-rest.js";
import { handleSupabaseApi } from "./lib/supabase-api.js";
import { validarTextoObligatorio as texto, validarOpcion as enLista, validarEntero as entero, validarFechaISO as fecha } from "./lib/validaciones.js";

// Carga .env sin dependencias externas; las variables ya definidas en el entorno tienen prioridad.
try {
  const envText = await readFile(path.resolve(".env"), "utf8");
  for (const line of envText.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || match[1] in process.env) continue;
    process.env[match[1]] = match[2].replace(/^([\"'])(.*)\1$/, "$2");
  }
} catch (error) { if (error.code !== "ENOENT") throw error; }

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.resolve("public");
// Identidad fija usada únicamente por el backend JSON heredado; Supabase usa el UUID de la sesión verificada.
const USUARIO = "u1";

const CATEGORIAS = ["Alimentos", "Belleza", "Lifestyle", "Educativo", "Humor", "Tutorial", "Salud", "Arte"];
const NEWS_CATEGORIAS = ["Plataformas", "Formatos", "Economía creator", "IA y herramientas", "Algoritmos", "Marcas y colaboraciones", "Comunidad", "Tendencias globales"];
const FORMATOS = ["Reel", "Carrusel", "Historia", "Post", "TikTok", "Video"];
const REDES = ["Instagram", "TikTok", "YouTube"];
const MOTIVOS = ["inapropiado", "spam", "ofensivo", "otro"];
const COLORES = ["amarillo", "rosa", "celeste"];
const MAX_OBJETIVOS = 5;
const REPORTES_PARA_OCULTAR = 3;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const supabaseAuth = createSupabaseAuth({ url: process.env.SUPABASE_URL, anonKey: process.env.SUPABASE_ANON_KEY });
const authAttempts = new Map();
const DATA_BACKEND = process.env.CREATORBRAIN_DATA_BACKEND || "json";
const PUBLIC_SIGNUPS_ENABLED = process.env.ALLOW_PUBLIC_SIGNUPS !== "false";
let newsletterCache = { at: 0, data: null };

// En producción nunca permitir el fallback silencioso al JSON de una sola cuenta.
if (process.env.NODE_ENV === "production") {
  if (DATA_BACKEND !== "supabase") {
    throw new Error("Configuración de producción inválida: CREATORBRAIN_DATA_BACKEND debe ser supabase.");
  }
  if (!supabaseAuth.configured) {
    throw new Error("Configuración de producción incompleta: define SUPABASE_URL y SUPABASE_ANON_KEY.");
  }
  let productionSiteUrl;
  try { productionSiteUrl = new URL(process.env.SITE_URL || ""); }
  catch { throw new Error("Configuración de producción incompleta: SITE_URL debe ser la URL HTTPS pública de CreatorBrain."); }
  if (productionSiteUrl.protocol !== "https:") {
    throw new Error("Configuración de producción inválida: SITE_URL debe comenzar con https://.");
  }
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};

const hoyISO = () => new Date().toISOString().slice(0, 10);


/* ---------- Serializadores ---------- */

function hookDTO(db, h) {
  const autor = db.perfiles.find((p) => p.id === h.autorId);
  return {
    ...h,
    autorNombre: autor?.nombre ?? "Anónimo",
    likes: db.likes.filter((l) => l.hookId === h.id).length,
    meGusta: db.likes.some((l) => l.hookId === h.id && l.usuarioId === USUARIO),
    guardado: db.favoritos.some((f) => f.hookId === h.id && f.usuarioId === USUARIO),
    reportado: db.reportes_hooks.some((r) => r.hookId === h.id && r.usuarioId === USUARIO),
    esMio: h.autorId === USUARIO,
  };
}

function objetivoDTO(db, o) {
  const pasos = db.pasos_objetivo
    .filter((p) => p.objetivoId === o.id)
    .sort((a, b) => a.posicion - b.posicion);
  const avance = avanceObjetivo(db, o);
  // Mantener el detalle de cada perforación y exponer el contador por separado.
  // Antes, avance.pasos (un número) sobrescribía el arreglo de pasos.
  return { ...o, pasos, pasosCompletados: avance.pasos, porcentaje: avance.porcentaje };
}

function publicacionDTO(db, p) {
  const hook = p.hookId ? db.hooks.find((h) => h.id === p.hookId) : null;
  return {
    ...p,
    hook: hook ? { id: hook.id, texto: hook.texto, visibilidad: hook.visibilidad } : null,
    estadisticas: db.estadisticas.find((s) => s.publicacionId === p.id) ?? null,
  };
}

const ultimaSemana = (db) =>
  db.tendencias.filter((t) => t.estado === "publicada").map((t) => t.semana).sort().at(-1) ?? null;

function generarNotificacionesProximas(db) {
  const hoy = new Date(`${hoyISO()}T00:00:00`);
  const manana = new Date(hoy);
  manana.setDate(manana.getDate() + 1);
  const fechasPermitidas = new Set([hoy.toISOString().slice(0, 10), manana.toISOString().slice(0, 10)]);
  const publicacionesVigentes = db.publicaciones.filter((p) =>
    p.usuarioId === USUARIO && p.estado === "programada" && fechasPermitidas.has(p.fecha)
  );
  const clavesVigentes = new Set(publicacionesVigentes.map((p) => `pub:${p.id}:${p.fecha}`));

  // Eliminar avisos de publicaciones borradas, publicadas, reprogramadas o vencidas.
  db.notificaciones = db.notificaciones.filter((n) =>
    n.usuarioId !== USUARIO || n.tipo !== "publicacion" || clavesVigentes.has(n.clave)
  );

  for (const p of publicacionesVigentes) {
    const clave = `pub:${p.id}:${p.fecha}`;
    if (db.notificaciones.some((n) => n.usuarioId === USUARIO && n.clave === clave)) continue;
    const dias = Math.round((new Date(`${p.fecha}T00:00:00`) - hoy) / 86_400_000);
    db.notificaciones.push({
      id: newId("not"),
      usuarioId: USUARIO,
      clave,
      aviso: dias === 0 ? `Hoy publicas "${p.titulo}"` : `Mañana publicas "${p.titulo}"`,
      fecha: new Date().toISOString(),
      leido: false,
      tipo: "publicacion",
    });
  }
}

/* ---------- Newsletter: titulares reales vía Google News RSS ---------- */
const NEWS_QUERIES = {
  "Plataformas": '(TikTok OR Instagram OR YouTube OR Twitch) creator updates social media',
  "Formatos": 'short-form video trends OR creator content formats OR social media storytelling trends',
  "Economía creator": 'creator economy monetization trends sponsorship creator business',
  "IA y herramientas": 'AI tools for content creators social media creator technology',
  "Algoritmos": 'Instagram TikTok YouTube algorithm discovery reach changes creators',
  "Marcas y colaboraciones": 'influencer marketing brand partnerships creator campaigns trends',
  "Comunidad": 'online creator communities audience engagement social media trends',
  "Tendencias globales": 'global social media trends digital culture creators this week',
};
function xmlText(value = "") {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => { const codePoint = Number(n); return codePoint >= 0 && codePoint <= 0x10FFFF ? String.fromCodePoint(codePoint) : " "; }).replace(/\s+/g, " ").trim();
}
function campoRSS(item, name) {
  const raw = item.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, "i"))?.[1] || "";
  return xmlText(raw);
}
function resumenRSS(item) {
  const raw = campoRSS(item, "description") || campoRSS(item, "content:encoded");
  if (!raw) return "Resumen no disponible en el feed. Abre el enlace para consultar la noticia original.";
  return raw.length > 260 ? `${raw.slice(0, 257).trim()}…` : raw;
}
async function clasificarConBot(noticias) {
  if (!OPENAI_API_KEY || !noticias.length) return noticias;
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST", headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(18000),
      body: JSON.stringify({ model: OPENAI_MODEL, temperature: 0.1, response_format: { type: "json_object" }, messages: [
        { role: "system", content: "Eres un editor de noticias para una plataforma de creadores. Analiza exclusivamente titulares y descripciones reales. No inventes hechos. Devuelve JSON con clave items, un arreglo con {id, categoria, resumen}. categoria debe ser una de: Plataformas, Formatos, Economía creator, IA y herramientas, Algoritmos, Marcas y colaboraciones, Comunidad, Tendencias globales. resumen debe ser una síntesis neutral de máximo 35 palabras basada solo en el texto proporcionado. Si el texto es insuficiente, escribe 'Consulta la fuente original para conocer los detalles'. Conserva exactamente cada id." },
        { role: "user", content: JSON.stringify(noticias.map(({id,titulo,resumen,categoria})=>({id,titulo,descripcion:resumen,categoria_sugerida:categoria}))) }
      ] })
    });
    if (!response.ok) throw new Error(`OpenAI ${response.status}`);
    const payload = await response.json();
    const parsed = JSON.parse(payload.choices?.[0]?.message?.content || "{}");
    const byId = new Map((parsed.items || []).map(item => [item.id, item]));
    return noticias.map(n => {
      const result = byId.get(n.id);
      const categoria = NEWS_CATEGORIAS.includes(result?.categoria) ? result.categoria : n.categoria;
      const resumen = typeof result?.resumen === "string" && result.resumen.trim() ? result.resumen.trim().slice(0, 300) : n.resumen;
      return { ...n, categoria, resumen, clasificadaPor: "CreatorBrain AI" };
    });
  } catch (error) {
    console.warn("El bot de clasificación no pudo enriquecer las noticias; se conservan los datos RSS:", error.message);
    return noticias;
  }
}
const MERCADOS_RSS = [
  { gl: "US", hl: "en-US", ceid: "US:en" },
  { gl: "GB", hl: "en-GB", ceid: "GB:en" },
  { gl: "IN", hl: "en-IN", ceid: "IN:en" },
  { gl: "AU", hl: "en-AU", ceid: "AU:en" },
];

function convertirItemRSS(itemXml, categoria, mercado, indice) {
  const titulo = campoRSS(itemXml, "title");
  const url = campoRSS(itemXml, "link");
  if (!titulo || !/^https?:\/\//i.test(url)) return null;
  return {
    id: `news_${categoria}_${mercado.gl}_${indice}_${Buffer.from(titulo).toString("base64url").slice(0, 8)}`,
    categoria,
    titulo,
    resumen: resumenRSS(itemXml),
    fuente: campoRSS(itemXml, "source") || "Google News",
    url,
    publicado: campoRSS(itemXml, "pubDate"),
    mercado: mercado.gl,
    semana: hoyISO(),
    estado: "publicada",
    origen: "noticia_real",
  };
}

async function consultarFeedRSS(categoria, mercado) {
  const query = encodeURIComponent(NEWS_QUERIES[categoria]);
  const url = `https://news.google.com/rss/search?q=${query}&hl=${mercado.hl}&gl=${mercado.gl}&ceid=${mercado.ceid}`;
  const response = await fetch(url, {
    headers: { "User-Agent": "CreatorBrain/1.0 news-reader" },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`RSS ${response.status}`);
  const xml = await response.text();
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)]
    .slice(0, 4)
    .map((match, index) => convertirItemRSS(match[1], categoria, mercado, index))
    .filter(Boolean);
}

async function consultarFuentesRSS() {
  const tareas = NEWS_CATEGORIAS.flatMap((categoria) =>
    MERCADOS_RSS.map((mercado) => ({ categoria, mercado })));
  const resultados = [];
  let siguienteTarea = 0;
  // Limita las peticiones simultáneas para reducir respuestas 429 de la fuente RSS.
  async function trabajadorRSS() {
    while (siguienteTarea < tareas.length) {
      const tarea = tareas[siguienteTarea++];
      try {
        resultados.push(...await consultarFeedRSS(tarea.categoria, tarea.mercado));
      } catch (error) {
        console.warn(`No se pudo consultar ${tarea.categoria} (${tarea.mercado.gl}):`, error.message);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, tareas.length) }, () => trabajadorRSS()));
  return resultados;
}

function deduplicarNoticias(noticias) {
  return [...new Map(noticias.map((noticia) => [noticia.url, noticia])).values()];
}

function crearResumenNewsletter(noticias) {
  return {
    semana: hoyISO(),
    categorias: NEWS_CATEGORIAS,
    tendencias: noticias,
    conteo: Object.fromEntries(NEWS_CATEGORIAS.map((categoria) =>
      [categoria, noticias.filter((noticia) => noticia.categoria === categoria).length])),
    actualizado: new Date().toISOString(),
    origen: "Google News RSS · radar internacional (EE. UU., Reino Unido, India y Australia)",
    analisis: OPENAI_API_KEY
      ? "Clasificación y síntesis asistida por IA cuando está disponible"
      : "Clasificación por tema y mercado RSS; análisis IA opcional",
  };
}

async function noticiasReales() {
  const edadCache = Date.now() - newsletterCache.at;
  if (newsletterCache.data && edadCache < 30 * 60_000) return newsletterCache.data;
  if (!newsletterCache.data && newsletterCache.at && edadCache < 5 * 60_000) return null;

  const noticiasRSS = await consultarFuentesRSS();
  if (!noticiasRSS.length) {
    // Evita repetir 32 peticiones en cada recarga cuando el proveedor limita el acceso.
    newsletterCache = { at: Date.now(), data: null };
    return null;
  }

  const noticiasClasificadas = await clasificarConBot(noticiasRSS);
  const noticiasUnicas = deduplicarNoticias(noticiasClasificadas);
  const resumen = crearResumenNewsletter(noticiasUnicas);
  newsletterCache = { at: Date.now(), data: resumen };
  return resumen;
}

/* ---------- Rutas ---------- */

const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const regex = new RegExp(
    `^${pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)"))}$`,
  );
  routes.push({ method, regex, keys, handler });
};

route("GET", "/api/resumen", async () => {
  const resumen = await transaction((db) => {
    generarNotificacionesProximas(db);
    const perfil = db.perfiles.find((p) => p.id === USUARIO);
    const objetivo = db.objetivos.find((o) => o.usuarioId === USUARIO);
    const mes = hoyISO().slice(0, 7);
    return {
      hoy: hoyISO(),
      perfil,
      objetivo: objetivo ? objetivoDTO(db, objetivo) : null,
      totalObjetivos: db.objetivos.filter((o) => o.usuarioId === USUARIO).length,
      diasConPublicacion: [
        ...new Set(db.publicaciones.filter((p) => p.usuarioId === USUARIO && p.fecha.startsWith(mes)).map((p) => p.fecha)),
      ],
      hooks: db.hooks
        .filter((h) => h.visibilidad === "publico" && !h.oculto)
        .map((h) => hookDTO(db, h))
        .sort((a, b) => b.likes - a.likes || b.vistas - a.vistas)
        .slice(0, 2),
      notificaciones: db.notificaciones
        .filter((n) => n.usuarioId === USUARIO)
        .sort((a, b) => b.fecha.localeCompare(a.fecha))
        .slice(0, 6),
    };
  });
  // Home y Newsletter consumen exactamente el mismo radar RSS; nunca mostramos
  // tendencias de demostración o registros antiguos como noticias actuales.
  const newsletter = await noticiasReales();
  resumen.tendencias = newsletter ? newsletter.tendencias.slice(0, 2) : [];
  resumen.newsletterDisponible = Boolean(newsletter);
  return resumen;
});

/* Perfil */
route("GET", "/api/perfil", async () => (await load()).perfiles.find((p) => p.id === USUARIO));
route("PUT", "/api/perfil", async (_, body) =>
  transaction((db) => {
    const perfil = db.perfiles.find((p) => p.id === USUARIO);
    perfil.nombre = texto(body.nombre, "nombre", 60);
    perfil.nicho = texto(body.nicho, "nicho", 60);
    perfil.frecuencia = texto(body.frecuencia, "frecuencia", 40);
    if (body.foto !== undefined) {
      if (body.foto !== null && (typeof body.foto !== "string" || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(body.foto) || body.foto.length > 2_800_000)) fail(400, "La foto debe ser JPG, PNG o WebP y pesar máximo 2 MB.");
      perfil.foto = body.foto;
    }
    if (!Array.isArray(body.redes) || !body.redes.length) fail(400, "Elige al menos una red social.");
    perfil.redes = body.redes.map((r) => enLista(r, REDES, "La red"));
    return perfil;
  }),
);

/* Objetivos */
route("GET", "/api/objetivos", async () => {
  const db = await load();
  return db.objetivos.filter((o) => o.usuarioId === USUARIO).map((o) => objetivoDTO(db, o));
});

function leerObjetivo(body) {
  const plazo = fecha(body.plazo, "El plazo");
  if (plazo < hoyISO()) fail(400, "El plazo debe ser una fecha futura.");
  return {
    titulo: texto(body.titulo, "objetivo", 80),
    metrica: texto(body.metrica, "métrica", 40),
    meta: texto(String(body.meta ?? ""), "meta", 20),
    plazo,
    totalPasos: entero(body.totalPasos, "El número de pasos", 3, 12),
  };
}

route("POST", "/api/objetivos", async (_, body) =>
  transaction((db) => {
    const activos = db.objetivos.filter((o) => o.usuarioId === USUARIO).length;
    if (activos >= MAX_OBJETIVOS) fail(409, "Ya tienes 5 objetivos activos. Completa o elimina uno para crear otro.");
    const objetivo = { id: newId("o"), usuarioId: USUARIO, ...leerObjetivo(body), creado: new Date().toISOString() };
    db.objetivos.push(objetivo);
    return objetivoDTO(db, objetivo);
  }),
);

const objetivoPropio = (db, id) => {
  const o = db.objetivos.find((x) => x.id === id && x.usuarioId === USUARIO);
  if (!o) fail(404, "No encontramos ese objetivo.");
  return o;
};

route("PUT", "/api/objetivos/:id", async ({ id }, body) =>
  transaction((db) => {
    const o = objetivoPropio(db, id);
    const datos = leerObjetivo({ ...o, ...body });
    const hechos = db.pasos_objetivo.filter((p) => p.objetivoId === id).length;
    if (datos.totalPasos < hechos) fail(400, `Ya perforaste ${hechos} pasos; el total no puede ser menor.`);
    Object.assign(o, datos);
    return objetivoDTO(db, o);
  }),
);

route("DELETE", "/api/objetivos/:id", async ({ id }) =>
  transaction((db) => {
    objetivoPropio(db, id);
    db.objetivos = db.objetivos.filter((o) => o.id !== id);
    db.pasos_objetivo = db.pasos_objetivo.filter((p) => p.objetivoId !== id);
    return { ok: true };
  }),
);

route("POST", "/api/objetivos/:id/pasos", async ({ id }) =>
  transaction((db) => {
    const o = objetivoPropio(db, id);
    const hechos = db.pasos_objetivo.filter((p) => p.objetivoId === id).length;
    if (hechos >= o.totalPasos) fail(409, "Este objetivo ya tiene todos sus pasos perforados.");
    db.pasos_objetivo.push({ id: newId("p"), objetivoId: id, posicion: hechos + 1, fecha: new Date().toISOString() });
    return objetivoDTO(db, o);
  }),
);

route("DELETE", "/api/objetivos/:id/pasos/ultimo", async ({ id }) =>
  transaction((db) => {
    const o = objetivoPropio(db, id);
    const pasos = db.pasos_objetivo.filter((p) => p.objetivoId === id);
    if (!pasos.length) fail(409, "No hay pasos perforados para deshacer.");
    const ultimo = pasos.reduce((a, b) => (b.posicion > a.posicion ? b : a));
    db.pasos_objetivo = db.pasos_objetivo.filter((p) => p.id !== ultimo.id);
    return objetivoDTO(db, o);
  }),
);

/* Hooks */
// Esta ruta debe estar registrada también en el enrutador HTTP principal.
// En modo Supabase, handleSupabaseApi realiza la actualización usando el usuario autenticado.
// El modo JSON antiguo no almacena descripciones de pasos de forma compatible.
route("PUT", "/api/objetivos/:id/plan", async () =>
  fail(501, "La edición de pasos personalizados requiere el backend Supabase. Activa CREATORBRAIN_DATA_BACKEND=supabase.")
);

route("GET", "/api/hooks", async (_, __, query) => {
  const db = await load();
  const vista = query.get("vista") ?? "explorar";
  const categoria = query.get("categoria");
  const orden = query.get("orden") ?? "fecha";

  let lista;
  if (vista === "mios") lista = db.hooks.filter((h) => h.autorId === USUARIO);
  else if (vista === "guardados") {
    const ids = new Set(db.favoritos.filter((f) => f.usuarioId === USUARIO).map((f) => f.hookId));
    lista = db.hooks.filter((h) => ids.has(h.id) && !h.oculto && (h.visibilidad === "publico" || h.autorId === USUARIO));
  } else lista = db.hooks.filter((h) => h.visibilidad === "publico" && !h.oculto);

  if (categoria && CATEGORIAS.includes(categoria)) lista = lista.filter((h) => h.categoria === categoria);

  const dto = lista.map((h) => hookDTO(db, h));
  const comparadores = {
    vistas: (a, b) => b.vistas - a.vistas,
    likes: (a, b) => b.likes - a.likes,
    fecha: (a, b) => b.fecha.localeCompare(a.fecha),
  };
  return dto.sort(comparadores[orden] ?? comparadores.fecha);
});

const normalizar = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

route("POST", "/api/hooks", async (_, body) =>
  transaction((db) => {
    const t = texto(body.texto, "hook", 120);
    const categoria = enLista(body.categoria, CATEGORIAS, "La categoría");
    if (db.hooks.some((h) => normalizar(h.texto) === normalizar(t))) fail(409, "Ese hook ya existe en el banco.");
    const origen = body.origen === "calendario" ? "calendario" : "banco";
    const hook = {
      id: newId("h"),
      texto: t,
      categoria,
      autorId: USUARIO,
      fecha: new Date().toISOString(),
      visibilidad: enLista(body.visibilidad ?? "privado", ["publico", "privado"], "La visibilidad"),
      origen,
      oculto: false,
      vistas: 0,
    };
    db.hooks.push(hook);
    return hookDTO(db, hook);
  }),
);

const hookVisible = (db, id) => {
  const h = db.hooks.find((x) => x.id === id);
  if (!h || (h.visibilidad === "privado" && h.autorId !== USUARIO)) fail(404, "No encontramos ese hook.");
  return h;
};

route("PUT", "/api/hooks/:id", async ({ id }, body) =>
  transaction((db) => {
    const h = hookVisible(db, id);
    if (h.autorId !== USUARIO) fail(403, "Solo la persona autora puede cambiar la visibilidad.");
    h.visibilidad = enLista(body.visibilidad, ["publico", "privado"], "La visibilidad");
    return hookDTO(db, h);
  }),
);

// Esta ruta debe estar registrada también aquí para que el enrutador principal la deje pasar a handleSupabaseApi.
route("DELETE", "/api/hooks/:id", async ({ id }) =>
  transaction((db) => {
    const h = hookVisible(db, id);
    if (h.autorId !== USUARIO) fail(403, "Solo la persona autora puede eliminar este hook.");
    if (h.visibilidad !== "privado") fail(409, "Solo puedes eliminar hooks privados. Si quieres borrarlo, hazlo privado primero.");
    const vinculadas = db.publicaciones.filter((p) => p.hookId === id);
    vinculadas.forEach((p) => { p.hookId = null; });
    db.hooks = db.hooks.filter((x) => x.id !== id);
    db.likes = db.likes.filter((l) => l.hookId !== id);
    db.favoritos = db.favoritos.filter((f) => f.hookId !== id);
    db.reportes_hooks = db.reportes_hooks.filter((r) => r.hookId !== id);
    return { ok: true, publicacionesDesvinculadas: vinculadas.length };
  }),
);

route("POST", "/api/hooks/:id/like", async ({ id }) =>
  transaction((db) => {
    const h = hookVisible(db, id);
    if (!db.likes.some((l) => l.hookId === id && l.usuarioId === USUARIO)) db.likes.push({ usuarioId: USUARIO, hookId: id });
    return hookDTO(db, h);
  }),
);
route("DELETE", "/api/hooks/:id/like", async ({ id }) =>
  transaction((db) => {
    const h = hookVisible(db, id);
    db.likes = db.likes.filter((l) => !(l.hookId === id && l.usuarioId === USUARIO));
    return hookDTO(db, h);
  }),
);

route("POST", "/api/hooks/:id/guardar", async ({ id }) =>
  transaction((db) => {
    const h = hookVisible(db, id);
    const ya = db.favoritos.some((f) => f.hookId === id && f.usuarioId === USUARIO);
    db.favoritos = ya
      ? db.favoritos.filter((f) => !(f.hookId === id && f.usuarioId === USUARIO))
      : [...db.favoritos, { usuarioId: USUARIO, hookId: id }];
    return hookDTO(db, h);
  }),
);

route("POST", "/api/hooks/:id/vista", async ({ id }) =>
  transaction((db) => {
    const h = hookVisible(db, id);
    if (h.visibilidad === "publico" && h.autorId !== USUARIO) h.vistas += 1;
    return { vistas: h.vistas };
  }),
);

route("POST", "/api/hooks/:id/reporte", async ({ id }, body) =>
  transaction((db) => {
    const h = hookVisible(db, id);
    if (h.autorId === USUARIO) fail(400, "No puedes reportar tus propios hooks.");
    if (db.reportes_hooks.some((r) => r.hookId === id && r.usuarioId === USUARIO)) fail(409, "Ya reportaste este hook.");
    const comentario = typeof body.comentario === "string" ? body.comentario.trim().slice(0, 200) : "";
    db.reportes_hooks.push({
      id: newId("r"),
      hookId: id,
      usuarioId: USUARIO,
      motivo: enLista(body.motivo, MOTIVOS, "El motivo"),
      comentario,
      fecha: new Date().toISOString(),
      estado: "pendiente",
    });
    const total = db.reportes_hooks.filter((r) => r.hookId === id && r.estado === "pendiente").length;
    if (total >= REPORTES_PARA_OCULTAR) h.oculto = true;
    return { ok: true, oculto: h.oculto };
  }),
);

/* Publicaciones */
route("GET", "/api/publicaciones", async (_, __, query) => {
  const db = await load();
  const red = query.get("red");
  const formato = query.get("formato");
  const etiqueta = query.get("etiqueta");
  const desde = query.get("desde");
  const hasta = query.get("hasta");
  db.actividad.push({ usuarioId: USUARIO, seccion: "calendario", filtros: { red, formato, etiqueta }, fecha: new Date().toISOString() });
  if (db.actividad.length > 500) db.actividad.splice(0, db.actividad.length - 500);
  return db.publicaciones
    .filter((p) => p.usuarioId === USUARIO)
    .filter((p) => !red || p.red === red)
    .filter((p) => !formato || p.formato === formato)
    .filter((p) => !etiqueta || p.etiquetas.includes(etiqueta))
    .filter((p) => !desde || p.fecha >= desde)
    .filter((p) => !hasta || p.fecha <= hasta)
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map((p) => publicacionDTO(db, p));
});

function leerPublicacion(db, body) {
  const etiquetas = Array.isArray(body.etiquetas)
    ? [...new Set(body.etiquetas.map((e) => String(e).trim().toLowerCase().replace(/^#/, "")).filter(Boolean))].slice(0, 6)
    : [];
  let hookId = null;
  if (body.hookNuevo) {
    const t = texto(body.hookNuevo, "hook", 120);
    if (db.hooks.some((h) => normalizar(h.texto) === normalizar(t))) fail(409, "Ese hook ya existe; elígelo del banco.");
    const hook = {
      id: newId("h"),
      texto: t,
      categoria: enLista(body.hookCategoria ?? "Lifestyle", CATEGORIAS, "La categoría del hook"),
      autorId: USUARIO,
      fecha: new Date().toISOString(),
      visibilidad: "privado",
      origen: "calendario",
      oculto: false,
      vistas: 0,
    };
    db.hooks.push(hook);
    hookId = hook.id;
  } else if (body.hookId) {
    hookId = hookVisible(db, body.hookId).id;
  }
  return {
    fecha: fecha(body.fecha, "La fecha"),
    titulo: texto(body.titulo, "título", 60),
    formato: enLista(body.formato, FORMATOS, "El formato"),
    red: enLista(body.red, REDES, "La red"),
    etiquetas,
    hookId,
    estado: body.estado === "publicada" ? "publicada" : "programada",
  };
}

route("POST", "/api/publicaciones", async (_, body) =>
  transaction((db) => {
    const p = { id: newId("pub"), usuarioId: USUARIO, ...leerPublicacion(db, body) };
    db.publicaciones.push(p);
    generarNotificacionesProximas(db);
    return publicacionDTO(db, p);
  }),
);

const publicacionPropia = (db, id) => {
  const p = db.publicaciones.find((x) => x.id === id && x.usuarioId === USUARIO);
  if (!p) fail(404, "No encontramos esa publicación.");
  return p;
};

route("PUT", "/api/publicaciones/:id", async ({ id }, body) =>
  transaction((db) => {
    const p = publicacionPropia(db, id);
    Object.assign(p, leerPublicacion(db, { ...p, hookId: p.hookId, ...body }));
    return publicacionDTO(db, p);
  }),
);

route("DELETE", "/api/publicaciones/:id", async ({ id }) =>
  transaction((db) => {
    publicacionPropia(db, id);
    db.publicaciones = db.publicaciones.filter((p) => p.id !== id);
    db.estadisticas = db.estadisticas.filter((s) => s.publicacionId !== id);
    return { ok: true };
  }),
);

route("PUT", "/api/publicaciones/:id/estadisticas", async ({ id }, body) =>
  transaction((db) => {
    const p = publicacionPropia(db, id);
    const stats = {
      publicacionId: id,
      alcance: entero(body.alcance, "El alcance"),
      interacciones: entero(body.interacciones, "Las interacciones"),
      seguidores: entero(body.seguidores, "Los seguidores ganados"),
    };
    db.estadisticas = [...db.estadisticas.filter((s) => s.publicacionId !== id), stats];
    p.estado = "publicada";
    return publicacionDTO(db, p);
  }),
);

/* Lluvia de ideas */
route("GET", "/api/ideas", async () => {
  const db = await load();
  const notas = db.ideas_notas.filter((n) => n.usuarioId === USUARIO);
  const ids = new Set(notas.map((n) => n.id));
  return { notas, hilos: db.ideas_hilos.filter((h) => ids.has(h.a) && ids.has(h.b)) };
});

route("POST", "/api/ideas", async (_, body) =>
  transaction((db) => {
    const nota = {
      id: newId("n"),
      usuarioId: USUARIO,
      texto: texto(body.texto, "idea", 40),
      x: Math.round(8 + Math.random() * 72),
      y: Math.round(10 + Math.random() * 66),
      color: COLORES.includes(body.color) ? body.color : COLORES[db.ideas_notas.length % 3],
    };
    db.ideas_notas.push(nota);
    return nota;
  }),
);

const notaPropia = (db, id) => {
  const n = db.ideas_notas.find((x) => x.id === id && x.usuarioId === USUARIO);
  if (!n) fail(404, "No encontramos esa nota.");
  return n;
};

route("PUT", "/api/ideas/:id", async ({ id }, body) =>
  transaction((db) => {
    const n = notaPropia(db, id);
    if (body.x !== undefined) n.x = Math.min(92, Math.max(0, Number(body.x) || 0));
    if (body.y !== undefined) n.y = Math.min(90, Math.max(0, Number(body.y) || 0));
    if (body.texto !== undefined) n.texto = texto(body.texto, "idea", 40);
    return n;
  }),
);

route("DELETE", "/api/ideas/:id", async ({ id }) =>
  transaction((db) => {
    notaPropia(db, id);
    db.ideas_notas = db.ideas_notas.filter((n) => n.id !== id);
    db.ideas_hilos = db.ideas_hilos.filter((h) => h.a !== id && h.b !== id);
    return { ok: true };
  }),
);

route("POST", "/api/ideas/hilos", async (_, body) =>
  transaction((db) => {
    const a = notaPropia(db, body.a).id;
    const b = notaPropia(db, body.b).id;
    if (a === b) fail(400, "Elige dos notas distintas.");
    const existente = db.ideas_hilos.find((h) => (h.a === a && h.b === b) || (h.a === b && h.b === a));
    if (existente) {
      db.ideas_hilos = db.ideas_hilos.filter((h) => h.id !== existente.id);
      return { accion: "quitado", hilo: existente };
    }
    const hilo = { id: newId("t"), a, b };
    db.ideas_hilos.push(hilo);
    return { accion: "creado", hilo };
  }),
);

route("DELETE", "/api/ideas/hilos/:id", async ({ id }) =>
  transaction((db) => {
    db.ideas_hilos = db.ideas_hilos.filter((h) => h.id !== id);
    return { ok: true };
  }),
);

/* Newsletter */
route("GET", "/api/tendencias", async () => {
  const live = await noticiasReales();
  if (live) return live;
  return { semana: hoyISO(), categorias: NEWS_CATEGORIAS, conteo: Object.fromEntries(NEWS_CATEGORIAS.map(c => [c, 0])), tendencias: [], actualizado: null, origen: "Fuentes internacionales RSS", aviso: "No se pudo conectar con las fuentes en este momento. No mostramos noticias de demostración como si fueran tendencias reales; intenta actualizar más tarde." };
});

/* Notificaciones */
route("POST", "/api/notificaciones/leer", async () =>
  transaction((db) => {
    db.notificaciones.forEach((n) => {
      if (n.usuarioId === USUARIO) n.leido = true;
    });
    return { ok: true };
  }),
);

/* ---------- Servidor HTTP ---------- */

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function send(res, status, data, headers = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(data);
}
const json = (res, status, obj, headers = {}) => send(res, status, JSON.stringify(obj), { "Content-Type": MIME[".json"], "Cache-Control": "no-store", ...headers });

const COOKIE_ACCESS = "cb_access";
const COOKIE_REFRESH = "cb_refresh";
const cookieOptions = (maxAge) => `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
function parseCookies(req) {
  const cookies = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const separator = part.indexOf("=");
    if (separator < 1) continue;
    try {
      const key = decodeURIComponent(part.slice(0, separator).trim());
      const value = decodeURIComponent(part.slice(separator + 1).trim());
      if (key) cookies[key] = value;
    } catch { /* Ignora cookies malformadas; la sesión se validará con los tokens válidos. */ }
  }
  return cookies;
}
function sessionCookies(session) {
  const accessAge = Math.max(60, Math.min(Number(session.expires_in) || 3600, 86400));
  return [
    `${COOKIE_ACCESS}=${encodeURIComponent(session.access_token)}; ${cookieOptions(accessAge)}`,
    `${COOKIE_REFRESH}=${encodeURIComponent(session.refresh_token)}; ${cookieOptions(60 * 60 * 24 * 60)}`,
  ];
}
const clearSessionCookies = () => [
  `${COOKIE_ACCESS}=; ${cookieOptions(0)}`,
  `${COOKIE_REFRESH}=; ${cookieOptions(0)}`,
];
function authRateLimit(req, bucket, limit = 8) {
  const ip = req.socket.remoteAddress || "unknown";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  if (authAttempts.size > 5000) {
    for (const [entry, value] of authAttempts) if (value.reset < now) authAttempts.delete(entry);
  }
  const current = authAttempts.get(key) || { count: 0, reset: now + 15 * 60_000 };
  if (now > current.reset) { current.count = 0; current.reset = now + 15 * 60_000; }
  current.count += 1;
  authAttempts.set(key, current);
  if (current.count > limit) fail(429, "Demasiados intentos. Espera 15 minutos antes de volver a intentarlo.");
}
async function authenticatedContext(req, res) {
  const cookies = parseCookies(req);
  let accessToken = cookies[COOKIE_ACCESS];
  let user = null;
  let refreshed = null;
  if (accessToken) {
    try { user = await supabaseAuth.getUser(accessToken); }
    catch (error) {
      if (error.status !== 401 && error.status !== 403) throw new HttpError(503, "No pudimos verificar tu sesión. Intenta de nuevo.");
    }
  }
  if (!user?.id) {
    if (!cookies[COOKIE_REFRESH]) throw new HttpError(401, "Inicia sesión para continuar.");
    try { refreshed = await supabaseAuth.refresh(cookies[COOKIE_REFRESH]); }
    catch (error) {
      if ([400,401,403].includes(error.status)) throw new HttpError(401, "Tu sesión expiró. Inicia sesión nuevamente.");
      throw new HttpError(503, "No pudimos renovar tu sesión. Intenta de nuevo.");
    }
    if (!refreshed?.access_token || !refreshed?.user?.id) throw new HttpError(401, "Tu sesión expiró. Inicia sesión nuevamente.");
    accessToken = refreshed.access_token;
    user = refreshed.user;
    res.setHeader("Set-Cookie", sessionCookies(refreshed));
  }
  return {
    user: { id: user.id, email: user.email, displayName: user.user_metadata?.display_name || "" },
    accessToken,
    supabase: new SupabaseRest({ url: process.env.SUPABASE_URL, anonKey: process.env.SUPABASE_ANON_KEY, accessToken }),
  };
}

async function handleAuth(req, res, pathname, url) {
  if (req.method === "GET" && pathname === "/api/auth/config") return json(res, 200, { configured: supabaseAuth.configured, ready: DATA_BACKEND === "supabase" && supabaseAuth.configured, localAvailable: DATA_BACKEND !== "supabase", registrationEnabled: PUBLIC_SIGNUPS_ENABLED });
  if (DATA_BACKEND !== "supabase") return json(res, 503, { error: "El acceso por cuentas todavía no está habilitado. El modo local sigue disponible." });
  if (!supabaseAuth.configured) return json(res, 503, { error: "Falta configurar SUPABASE_URL y SUPABASE_ANON_KEY en el servidor." });
  const cookies = parseCookies(req);
  const setSession = (session, status = 200, extra = {}) => json(res, status, extra, { "Set-Cookie": sessionCookies(session) });
  const refreshSession = async () => {
    if (!cookies[COOKIE_REFRESH]) return null;
    try {
      const session = await supabaseAuth.refresh(cookies[COOKIE_REFRESH]);
      return session?.access_token ? session : null;
    } catch (error) {
      if ([400,401,403].includes(error.status)) return null;
      throw new HttpError(503, "No pudimos renovar tu sesión. Intenta de nuevo.");
    }
  };
  try {
    if (req.method === "GET" && pathname === "/api/auth/session") {
      let access = cookies[COOKIE_ACCESS];
      let user = null;
      let shouldRefresh = !access;
      if (access) {
        try { user = await supabaseAuth.getUser(access); }
        catch (error) {
          if (error.status === 401 || error.status === 403) shouldRefresh = true;
          else return json(res, 503, { error: "No pudimos verificar la sesión en este momento." });
        }
      }
      if (user?.id) return json(res, 200, { authenticated: true, user: { id: user.id, email: user.email, displayName: user.user_metadata?.display_name || "" } });
      if (!shouldRefresh) return json(res, 503, { error: "No pudimos verificar la sesión en este momento." });
      const refreshed = await refreshSession();
      if (refreshed) return setSession(refreshed, 200, { authenticated: true, user: { id: refreshed.user?.id, email: refreshed.user?.email, displayName: refreshed.user?.user_metadata?.display_name || "" } });
      return json(res, 200, { authenticated: false }, { "Set-Cookie": clearSessionCookies() });
    }
    if (!["POST"].includes(req.method)) return json(res, 405, { error: "Método no permitido." }, { Allow: "GET, POST" });
    if (!(req.headers["content-type"] || "").toLowerCase().includes("application/json")) return json(res, 415, { error: "La petición debe usar JSON." });
    const origin = req.headers.origin;
    if (origin) {
      const allowedOrigin = process.env.SITE_URL ? new URL(process.env.SITE_URL).origin : `http://${req.headers.host}`;
      if (new URL(origin).origin !== allowedOrigin) return json(res, 403, { error: "Origen de petición no permitido." });
    }
    const body = await readBody(req);
    if (pathname === "/api/auth/register") {
      if (!PUBLIC_SIGNUPS_ENABLED) return json(res, 403, { error: "CreatorBrain está en beta privada. Necesitas una invitación para crear tu cuenta." });
      authRateLimit(req, "register", 5);
      const email = texto(body.email, "correo", 254).toLowerCase();
      const password = typeof body.password === "string" ? body.password : "";
      if (password.length < 8 || password.length > 128) fail(400, "La contraseña debe tener entre 8 y 128 caracteres.");
      const displayName = texto(body.displayName, "nombre", 80);
      const siteUrl = (process.env.SITE_URL || `http://${req.headers.host}`).replace(/\/$/, "");
      const result = await supabaseAuth.signUp(email, password, displayName, `${siteUrl}/auth-callback.html`);
      if (result.access_token && result.refresh_token) return setSession(result, 201, { authenticated: true, confirmationRequired: false, user: { id: result.user?.id, email: result.user?.email, displayName } });
      return json(res, 201, { authenticated: false, confirmationRequired: true, message: "Revisa tu correo para confirmar la cuenta antes de iniciar sesión." });
    }
    if (pathname === "/api/auth/login") {
      authRateLimit(req, "login", 8);
      const email = texto(body.email, "correo", 254).toLowerCase();
      const password = typeof body.password === "string" ? body.password : "";
      if (!password || password.length > 128) fail(400, "Escribe tu contraseña.");
      const result = await supabaseAuth.signIn(email, password);
      return setSession(result, 200, { authenticated: true, user: { id: result.user?.id, email: result.user?.email, displayName: result.user?.user_metadata?.display_name || "" } });
    }
    if (pathname === "/api/auth/recover") {
      authRateLimit(req, "recover", 4);
      const email = texto(body.email, "correo", 254).toLowerCase();
      const siteUrl = (process.env.SITE_URL || `http://${req.headers.host}`).replace(/\/$/, "");
      await supabaseAuth.recover(email, `${siteUrl}/auth-callback.html`);
      return json(res, 200, { ok: true, message: "Si existe una cuenta con ese correo, recibirás instrucciones para recuperar el acceso." });
    }
    if (pathname === "/api/auth/establish") {
      const accessToken = typeof body.accessToken === "string" ? body.accessToken : "";
      const refreshToken = typeof body.refreshToken === "string" ? body.refreshToken : "";
      if (!accessToken || !refreshToken) fail(400, "No pudimos validar el enlace de acceso.");
      const user = await supabaseAuth.getUser(accessToken);
      return setSession({ access_token: accessToken, refresh_token: refreshToken, expires_in: 3600, user }, 200, { authenticated: true });
    }
    if (pathname === "/api/auth/password") {
      const context = await authenticatedContext(req, res);
      const password = typeof body.password === "string" ? body.password : "";
      if (password.length < 8 || password.length > 128) fail(400, "La nueva contraseña debe tener entre 8 y 128 caracteres.");
      await supabaseAuth.updatePassword(context.accessToken, password);
      return json(res, 200, { ok: true, message: "Tu contraseña se actualizó correctamente." });
    }
    if (pathname === "/api/auth/logout") {
      if (cookies[COOKIE_ACCESS]) await supabaseAuth.signOut(cookies[COOKIE_ACCESS]).catch(() => {});
      return json(res, 200, { ok: true }, { "Set-Cookie": clearSessionCookies() });
    }
    return json(res, 404, { error: "Ruta de autenticación no encontrada." });
  } catch (err) {
    // Diagnóstico local sin registrar correo, contraseña, cookies ni tokens.
    console.error("[CreatorBrain Auth] Falló una operación de autenticación:", {
      status: Number(err?.status) || 500,
      code: typeof err?.code === "string" ? err.code : null,
      message: String(err?.message || "Error desconocido").slice(0, 240),
    });
    if (err instanceof HttpError) return json(res, err.status, { error: err.message });
    const status = Number(err.status) || 500;
    const message = status === 400 || status === 401 || status === 422
      ? "No pudimos validar esos datos. Revisa el correo y la contraseña e inténtalo de nuevo."
      : status === 429 ? "Demasiados intentos. Espera un momento antes de volver a intentarlo."
      : "No pudimos completar la autenticación. Inténtalo de nuevo más tarde.";
    return json(res, status, { error: message });
  }
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 3_500_000) fail(413, "La petición es demasiado grande. Las fotos deben pesar máximo 2 MB.");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    const parsedBody = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
      fail(400, "El cuerpo de la petición debe ser un objeto JSON.");
    }
    return parsedBody;
  } catch {
    fail(400, "El cuerpo de la petición no es JSON válido.");
  }
}

async function serveStatic(res, pathname) {
  const rel = pathname === "/" ? "/index.html" : decodeURIComponent(pathname);
  const file = path.resolve(PUBLIC_DIR, `.${path.normalize(rel)}`);
  if (file !== PUBLIC_DIR && !file.startsWith(`${PUBLIC_DIR}${path.sep}`)) return send(res, 403, "Prohibido");
  try {
    const data = await readFile(file);
    send(res, 200, data, { "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream" });
  } catch {
    const index = await readFile(path.join(PUBLIC_DIR, "index.html"));
    send(res, 200, index, { "Content-Type": MIME[".html"] });
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    // Endpoint público y ligero para que Render compruebe que el proceso está vivo.
    if (req.method === "GET" && url.pathname === "/healthz") {
      return json(res, 200, { status: "ok", service: "creatorbrain" });
    }
    if (!url.pathname.startsWith("/api/")) return await serveStatic(res, url.pathname);
    if (url.pathname.startsWith("/api/auth/")) return await handleAuth(req, res, url.pathname, url);
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = url.pathname.match(r.regex);
      if (!m) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      const body = ["POST", "PUT"].includes(req.method) ? await readBody(req) : {};
      if (DATA_BACKEND === "supabase") {
        if (["POST", "PUT", "DELETE"].includes(req.method) && req.headers.origin) {
          const allowedOrigin = process.env.SITE_URL ? new URL(process.env.SITE_URL).origin : `http://${req.headers.host}`;
          if (new URL(req.headers.origin).origin !== allowedOrigin) throw new HttpError(403, "Origen de petición no permitido.");
        }
        const context = await authenticatedContext(req, res);
        const result = await handleSupabaseApi(req.method, url.pathname, body, url.searchParams, context, {
          getTrends: process.env.CREATORBRAIN_TEST_NO_NEWS === "1" ? async () => null : noticiasReales,
        });
        if (result === null) throw new HttpError(404, "Ruta no encontrada.");
        return json(res, 200, result);
      }
      return json(res, 200, await r.handler(params, body, url.searchParams, null));
    }
    json(res, 404, { error: "Ruta no encontrada." });
  } catch (err) {
    if (err instanceof HttpError) return json(res, err.status, { error: err.message });
    if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 600) {
      const status = err.status;
      const message = status === 401 ? "Inicia sesión para continuar." : status === 403 ? "No tienes permiso para realizar esta acción." : err.message || "No se pudo completar la operación.";
      return json(res, status, { error: message });
    }
    console.error(err);
    json(res, 500, { error: "Algo salió mal en el servidor. Intenta de nuevo en un momento." });
  }
}).listen(PORT, "0.0.0.0", () => console.log(`CreatorBrain listo en el puerto ${PORT}`));
