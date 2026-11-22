import { api } from "./api.js";
import { esc, fechaCorta } from "./ui.js";
import inicio from "./views/inicio.js";
import hooks from "./views/hooks.js";
import calendario from "./views/calendario.js";
import newsletter from "./views/newsletter.js";
import perfil from "./views/perfil.js";

const VISTAS = { inicio, hooks, calendario, newsletter, perfil };
const TITULOS = {
  inicio: "Inicio",
  hooks: "Banco de hooks",
  calendario: "Calendario",
  newsletter: "Newsletter",
  perfil: "Perfil y objetivos",
};

const main = document.getElementById("vista");
let limpiar = null;

function rutaActual() {
  const [ruta, sub] = location.hash.replace(/^#\/?/, "").split("/");
  return { ruta: VISTAS[ruta] ? ruta : "inicio", sub };
}

async function render() {
  const { ruta, sub } = rutaActual();
  document.querySelectorAll("[data-ruta]").forEach((a) => {
    if (a.dataset.ruta === ruta) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.getElementById("avatar").toggleAttribute("aria-current", ruta === "perfil");
  if (ruta === "perfil") document.getElementById("avatar").setAttribute("aria-current", "page");
  document.title = `${TITULOS[ruta]} · CreatorBrain`;

  limpiar?.();
  limpiar = null;
  const result = await VISTAS[ruta](main, { sub, refrescarAvisos: cargarAvisos });
  if (typeof result === "function") limpiar = result;
}

window.addEventListener("hashchange", () => {
  render();
  window.scrollTo({ top: 0 });
  main.focus({ preventScroll: true });
});

/* Centro de notificaciones */
const bell = document.getElementById("bell");
const panel = document.getElementById("notif-panel");

async function cargarAvisos() {
  try {
    const { notificaciones, perfil } = await api("/resumen");
    document.getElementById("avatar").textContent = perfil.nombre.trim()[0]?.toUpperCase() ?? "C";
    const nuevas = notificaciones.filter((n) => !n.leido).length;
    bell.querySelector(".bell-dot").hidden = !nuevas;
    bell.setAttribute("aria-label", nuevas ? `Notificaciones, ${nuevas} sin leer` : "Notificaciones");
    panel.innerHTML = `<h2 style="font-size:18px">Avisos</h2>${
      notificaciones.length
        ? `<ul>${notificaciones
            .map((n) => `<li class="${n.leido ? "" : "nueva"}">${esc(n.aviso)}<time>${fechaCorta(n.fecha)}</time></li>`)
            .join("")}</ul>`
        : `<p class="muted" style="margin-top:8px">No tienes avisos por ahora.</p>`
    }`;
  } catch {
    panel.innerHTML = `<p class="muted">No pudimos cargar los avisos.</p>`;
  }
}

bell.addEventListener("click", async () => {
  const abrir = panel.hidden;
  panel.hidden = !abrir;
  bell.setAttribute("aria-expanded", String(abrir));
  if (abrir && !bell.querySelector(".bell-dot").hidden) {
    await api("/notificaciones/leer", { method: "POST" }).catch(() => {});
    bell.querySelector(".bell-dot").hidden = true;
  }
});
document.addEventListener("click", (e) => {
  if (!panel.hidden && !panel.contains(e.target) && !bell.contains(e.target)) {
    panel.hidden = true;
    bell.setAttribute("aria-expanded", "false");
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !panel.hidden) {
    panel.hidden = true;
    bell.setAttribute("aria-expanded", "false");
    bell.focus();
  }
});

let appStarted = false;
window.addEventListener("creatorbrain:authenticated", () => {
  if (appStarted) return;
  appStarted = true;
  cargarAvisos();
  render();
});
