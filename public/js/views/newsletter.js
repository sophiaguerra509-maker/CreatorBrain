import { api } from "../api.js";
import { esc, loading, errorBox, empty, fechaLarga } from "../ui.js";

export default async function newsletter(main, { sub }) {
  const root = document.createElement("div");
  main.replaceChildren(root);
  root.innerHTML = `
    <header class="vista-head">
      <div>
        <p class="eyebrow">Radar internacional · señales para creadores</p>
        <h1>Newsletter semanal</h1>
        <p>Tendencias y noticias reales de TikTok, Instagram, YouTube, Pinterest y la economía de creadores. El radar combina fuentes internacionales y enlaza cada titular con su publicación original.</p>
      </div>
    </header>
    <div data-body>${loading()}</div>`;
  const body = root.querySelector("[data-body]");
  let datosNewsletter;
  let categoriaActiva = decodeURIComponent(sub ?? "");

  function pintar() {
    const lista = datosNewsletter.tendencias.filter((t) => t.categoria === categoriaActiva);
    body.innerHTML = `
      ${datosNewsletter.aviso ? `<p class="form-error" role="status">${esc(datosNewsletter.aviso)}</p>` : `<p class="muted" style="margin:0 0 12px">Fuente: ${esc(datosNewsletter.origen || "Feeds de noticias")} · Actualizado: ${esc(datosNewsletter.actualizado ? new Date(datosNewsletter.actualizado).toLocaleString("es") : "—")} · ${esc(datosNewsletter.analisis || "Clasificación automática")}</p>`}
      <div class="folder">
        <div class="folder-tabs" role="tablist" aria-label="Categorías" aria-orientation="vertical">
          ${datosNewsletter.categorias
            .map(
              (c) =>
                `<button class="ftab" role="tab" id="ft-${c}" data-cat="${c}" aria-selected="${c === categoriaActiva}" aria-controls="hoja" tabindex="${c === categoriaActiva ? 0 : -1}">${c}</button>`,
            )
            .join("")}
        </div>
        <article class="paper folder-sheet" id="hoja" role="tabpanel" aria-labelledby="ft-${categoriaActiva}">
          <div class="sheet-head">
            <h2>${esc(categoriaActiva)}</h2>
            <time datetime="${datosNewsletter.semana ?? ""}">${datosNewsletter.semana ? `Actualizado · semana del ${esc(fechaLarga(datosNewsletter.semana))}` : "Sin edición publicada"}</time>
          </div>
          ${
            lista.length
              ? `<div class="trend-list">${lista
                  .map(
                    (t) => `<section class="trend">
                      <h3>${esc(t.titulo)}</h3>
                      <p>${esc(t.resumen)}</p>
                      <p class="fuente">${t.clasificadaPor ? `<span class="tag">Analizada por IA</span> · ` : ""}Fuente: ${t.url ? `<a href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">${esc(t.fuente)} ↗</a>` : esc(t.fuente)}${t.publicado ? ` · ${esc(new Date(t.publicado).toLocaleDateString("es"))}` : ""}</p>
                    </section>`,
                  )
                  .join("")}</div>`
              : empty("Esta carpeta está vacía esta semana", "El agente no encontró tendencias de esta categoría. Revisa otra pestaña.")
          }
        </article>
      </div>`;
  }

  async function cargar() {
    body.innerHTML = loading();
    try {
      datosNewsletter = await api("/tendencias");
      if (!datosNewsletter.categorias.includes(categoriaActiva)) categoriaActiva = datosNewsletter.categorias.find((c) => datosNewsletter.tendencias.some((t) => t.categoria === c)) ?? datosNewsletter.categorias[0];
      pintar();
    } catch (e) {
      body.innerHTML = errorBox(e.message);
    }
  }

  const elegir = (cat, foco) => {
    categoriaActiva = cat;
    history.replaceState(null, "", `#/newsletter/${encodeURIComponent(cat)}`);
    pintar();
    if (foco) body.querySelector(`[data-cat="${cat}"]`).focus();
  };

  root.addEventListener("click", (e) => {
    if (e.target.closest("[data-retry]")) return cargar();
    const tab = e.target.closest("[data-cat]");
    if (tab) elegir(tab.dataset.cat);
  });
  root.addEventListener("keydown", (e) => {
    if (!e.target.closest("[data-cat]")) return;
    const i = datosNewsletter.categorias.indexOf(categoriaActiva);
    const delta = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!delta) return;
    e.preventDefault();
    elegir(datosNewsletter.categorias[(i + delta + datosNewsletter.categorias.length) % datosNewsletter.categorias.length], true);
  });

  await cargar();
}
