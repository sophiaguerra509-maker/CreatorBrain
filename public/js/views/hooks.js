import { api } from "../api.js";
import { esc, loading, errorBox, empty, toast, icon, CATEGORIAS, formError } from "../ui.js";

const TABS = [
  { id: "explorar", label: "Explorar" },
  { id: "mios", label: "Mis hooks" },
  { id: "guardados", label: "Guardados" },
];
const MOTIVOS = [
  ["inapropiado", "Inapropiado"],
  ["spam", "Spam"],
  ["ofensivo", "Ofensivo"],
  ["otro", "Otro"],
];

const vistos = new Set();

function registrarVistas(hooks) {
  for (const h of hooks) {
    if (h.esMio || h.visibilidad !== "publico" || vistos.has(h.id)) continue;
    vistos.add(h.id);
    api(`/hooks/${h.id}/vista`, { method: "POST" }).catch(() => {});
  }
}

function hookCard(h) {
  const privado = h.visibilidad === "privado";
  return `
  <article class="paper hook ${privado ? "b-azul" : "b-musgo"}" data-id="${h.id}">
    <div class="hook-meta">
      <span class="tag">${esc(h.categoria)}</span>
      ${privado ? `<span class="lock">${icon.lock}Privado</span>` : `<span>${icon.eye.replace("<svg", '<svg style="width:15px;height:15px;vertical-align:-3px"')} ${h.vistas} vistas</span>`}
      <span>por ${esc(h.esMio ? "ti" : h.autorNombre)}</span>
      ${h.origen === "calendario" ? `<span>· desde el calendario</span>` : ""}
    </div>
    <p class="hook-text">${esc(h.texto)}</p>
    <div class="hook-actions">
      <button class="act like" data-act="like" aria-pressed="${h.meGusta}" aria-label="Me gusta, ${h.likes}">${icon.heart}<span>${h.likes}</span></button>
      <button class="act save" data-act="save" aria-pressed="${h.guardado}">${icon.star}<span>${h.guardado ? "En tu frasco" : "Guardar"}</span></button>
      ${
        h.esMio
          ? `<button class="act" data-act="vis">${privado ? "Hacer público" : "Hacer privado"}</button>${
              privado ? `<button class="act delete" data-act="delete" aria-label="Eliminar este hook privado">${icon.trash}Eliminar</button>` : ""
            }`
          : `<button class="act report" data-act="report" ${h.reportado ? "disabled" : ""}>${icon.flag}${h.reportado ? "Reportado" : "Reportar"}</button>`
      }
    </div>
  </article>`;
}

function reportForm() {
  return `
  <form class="report-box" data-report-form>
    <fieldset style="border:0;padding:0;margin:0">
      <legend class="label" style="margin-bottom:6px">¿Por qué reportas este hook?</legend>
      <div class="checks">
        ${MOTIVOS.map(([v, l], i) => `<label><input type="radio" name="motivo" value="${v}" ${i === 0 ? "checked" : ""}/>${l}</label>`).join("")}
      </div>
    </fieldset>
    <div class="field">
      <label for="rep-com">Comentario (opcional)</label>
      <input id="rep-com" class="input" name="comentario" maxlength="200" />
    </div>
    <div style="display:flex;gap:8px">
      <button class="btn sm" type="submit">Enviar reporte</button>
      <button class="btn ghost sm" type="button" data-cancel-report>Cancelar</button>
    </div>
  </form>`;
}

function deleteConfirm(h) {
  return `
  <div class="delete-confirm" role="alertdialog" aria-label="Confirmar eliminación" data-delete-confirm>
    <p>¿Eliminar este hook privado? Se quitará también de tu frasco y de las publicaciones del calendario donde lo usaste. Esta acción no se puede deshacer.</p>
    <div style="display:flex;gap:8px">
      <button class="btn danger sm" type="button" data-confirm-delete>Sí, eliminar</button>
      <button class="btn ghost sm" type="button" data-cancel-delete>Cancelar</button>
    </div>
  </div>`;
}

function jar(hooks, sel) {
  const visibles = hooks.slice(0, 12);
  const extra = hooks.length - visibles.length;
  return `
  <div class="jar-wrap">
    <div>
      <div class="jar" role="group" aria-label="Frasco de hooks guardados">
        <img class="jar-art" src="/assets/frasco-creatorbrain.png" alt="Frasco de vidrio de CreatorBrain" />
        <div class="jar-body">
          ${
            hooks.length
              ? visibles
                  .map(
                    (h, i) =>
                      `<button class="candy c${i % 6}" data-candy="${h.id}" aria-pressed="${h.id === sel}" aria-label="Leer hook: ${esc(h.texto)}"></button>`,
                  )
                  .join("")
              : `<p class="jar-empty">Tu frasco está vacío. Guarda hooks con la estrella ★ para llenarlo de dulces.</p>`
          }
        </div>
        <span class="jar-label">Sweet hooks · ${hooks.length}</span>
      </div>
      ${extra > 0 ? `<p class="limit-note" style="text-align:center;margin-top:10px">El frasco muestra 12 dulces. Los ${extra} restantes están en la lista.</p>` : ""}
    </div>
    <div class="jar-reading" aria-live="polite">
      ${
        sel
          ? hookCard(hooks.find((h) => h.id === sel))
          : hooks.length
            ? `<div class="paper b-rosa">${empty("Toca un dulce", "Cada dulce es un hook guardado. Tócalo para leerlo completo aquí.")}</div>`
            : `<div class="paper b-rosa">${empty("Aún no guardaste hooks", "Ve a Explorar y toca Guardar en los que te inspiren.")}<p style="text-align:center"><a class="btn" href="#/hooks/explorar">Explorar hooks</a></p></div>`
      }
      ${extra > 0 ? `<div class="hook-list" style="margin-top:16px">${hooks.slice(12).map(hookCard).join("")}</div>` : ""}
    </div>
  </div>`;
}

const addForm = () => `
  <form class="paper b-dorado form-grid cols-2" data-add style="margin-top:24px">
    <h2 class="full">Agregar un hook al banco</h2>
    <div class="field full">
      <label for="h-texto">Tu hook</label>
      <input id="h-texto" name="texto" class="input" maxlength="120" required placeholder="Ej. Nadie te cuenta esto sobre…" />
      <span class="hint" data-count>0/120 · Los hooks son privados hasta que decidas compartirlos.</span>
    </div>
    <div class="field">
      <label for="h-vis">Visibilidad</label>
      <select id="h-vis" name="visibilidad" class="input"><option value="privado" selected>Privado · solo yo</option><option value="publico">Compartir con la comunidad</option></select>
    </div>
    <div class="field">
      <label for="h-cat">Categoría</label>
      <select id="h-cat" name="categoria" class="input">${CATEGORIAS.map((c) => `<option>${c}</option>`).join("")}</select>
    </div>
    <div style="display:flex;align-items:flex-end"><button class="btn" type="submit" style="width:100%">${icon.plus}Agregar hook</button></div>
  </form>`;

export default async function hooks(main, { sub }) {
  const root = document.createElement("div");
  main.replaceChildren(root);
  const estado = { tab: TABS.some((t) => t.id === sub) ? sub : "explorar", categoria: "", orden: "fecha", candy: null, lista: [] };

  root.innerHTML = `
    <header class="vista-head">
      <div>
        <p class="eyebrow">Biblioteca colaborativa</p>
        <h1>Banco de hooks</h1>
        <p>Frases de apertura que detienen el scroll. Explora las de la comunidad, guarda tus favoritas en el frasco y comparte las tuyas.</p>
      </div>
    </header>
    <div class="pills" role="tablist" aria-label="Secciones del banco" style="margin-bottom:18px">
      ${TABS.map((t) => `<button class="pill" role="tab" id="tab-${t.id}" data-tab="${t.id}" aria-controls="hooks-panel">${t.label}</button>`).join("")}
    </div>
    <div class="toolbar" data-toolbar>
      <label for="f-cat">Categoría</label>
      <select id="f-cat" class="dark-select"><option value="">Todas</option>${CATEGORIAS.map((c) => `<option>${c}</option>`).join("")}</select>
      <label for="f-ord">Ordenar por</label>
      <select id="f-ord" class="dark-select"><option value="fecha">Más recientes</option><option value="vistas">Más vistas</option><option value="likes">Más me gusta</option></select>
    </div>
    <section id="hooks-panel" role="tabpanel"></section>
    <div data-addwrap></div>`;

  const panel = root.querySelector("#hooks-panel");

  function pintar() {
    root.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === estado.tab)));
    panel.setAttribute("aria-labelledby", `tab-${estado.tab}`);
    root.querySelector("[data-toolbar]").hidden = estado.tab === "guardados";
    root.querySelector("[data-addwrap]").innerHTML = estado.tab === "guardados" ? "" : addForm();
  }

  function pintarLista() {
    if (estado.tab === "guardados") {
      panel.innerHTML = jar(estado.lista, estado.candy);
      return;
    }
    if (!estado.lista.length) {
      panel.innerHTML = `<div class="paper">${
        estado.tab === "mios"
          ? empty("Aún no tienes hooks", "Escribe el primero en el formulario de abajo.")
          : empty("No hay hooks en esta categoría", "Prueba otra categoría o agrega uno nuevo.")
      }</div>`;
      return;
    }
    panel.innerHTML = `<div class="hook-list tilt">${estado.lista.map(hookCard).join("")}</div>`;
  }

  async function cargar() {
    panel.innerHTML = loading();
    const q = new URLSearchParams({ vista: estado.tab, orden: estado.orden });
    if (estado.categoria) q.set("categoria", estado.categoria);
    try {
      estado.lista = await api(`/hooks?${q}`);
      if (estado.tab === "explorar") registrarVistas(estado.lista);
      pintarLista();
    } catch (e) {
      panel.innerHTML = errorBox(e.message);
    }
  }

  const actualizar = (h) => {
    const i = estado.lista.findIndex((x) => x.id === h.id);
    if (i >= 0) estado.lista[i] = h;
  };

  root.addEventListener("click", async (e) => {
    const tab = e.target.closest("[data-tab]");
    if (tab) {
      estado.tab = tab.dataset.tab;
      estado.candy = null;
      history.replaceState(null, "", `#/hooks/${estado.tab}`);
      pintar();
      return cargar();
    }
    if (e.target.closest("[data-retry]")) return cargar();
    const candy = e.target.closest("[data-candy]");
    if (candy) {
      estado.candy = estado.candy === candy.dataset.candy ? null : candy.dataset.candy;
      return pintarLista();
    }
    if (e.target.closest("[data-cancel-report]")) return e.target.closest("[data-report-form]").remove();
    if (e.target.closest("[data-cancel-delete]")) {
      const caja = e.target.closest("[data-delete-confirm]");
      const tarjeta = caja.closest("[data-id]");
      caja.remove();
      return tarjeta.querySelector('[data-act="delete"]')?.focus();
    }
    const confirmarBorrado = e.target.closest("[data-confirm-delete]");
    if (confirmarBorrado) {
      const idBorrar = confirmarBorrado.closest("[data-id]").dataset.id;
      confirmarBorrado.disabled = true;
      try {
        const r = await api(`/hooks/${idBorrar}`, { method: "DELETE" });
        const n = r.publicacionesDesvinculadas ?? 0;
        toast(n ? `Hook eliminado · se quitó de ${n} publicación${n === 1 ? "" : "es"}` : "Hook eliminado");
        estado.candy = null;
        return cargar();
      } catch (err) {
        confirmarBorrado.disabled = false;
        return toast(err.message, "err");
      }
    }

    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const card = btn.closest("[data-id]");
    const id = card.dataset.id;
    const h = estado.lista.find((x) => x.id === id);
    try {
      if (btn.dataset.act === "like") {
        const r = await api(`/hooks/${id}/like`, { method: h.meGusta ? "DELETE" : "POST" });
        actualizar(r);
        btn.setAttribute("aria-pressed", String(r.meGusta));
        btn.querySelector("span").textContent = r.likes;
        btn.setAttribute("aria-label", `Me gusta, ${r.likes}`);
      } else if (btn.dataset.act === "save") {
        const r = await api(`/hooks/${id}/guardar`, { method: "POST" });
        toast(r.guardado ? "Guardado en tu frasco" : "Quitado del frasco");
        if (estado.tab === "guardados") {
          estado.candy = null;
          return cargar();
        }
        actualizar(r);
        btn.setAttribute("aria-pressed", String(r.guardado));
        btn.querySelector("span").textContent = r.guardado ? "En tu frasco" : "Guardar";
      } else if (btn.dataset.act === "vis") {
        const nueva = h.visibilidad === "publico" ? "privado" : "publico";
        const r = await api(`/hooks/${id}`, { method: "PUT", body: { visibilidad: nueva } });
        actualizar(r);
        toast(nueva === "publico" ? "Hook publicado en el banco" : "Hook marcado como privado");
        if (estado.tab === "explorar") return cargar();
        pintarLista();
      } else if (btn.dataset.act === "delete") {
        if (card.querySelector("[data-delete-confirm]")) return;
        root.querySelectorAll("[data-delete-confirm], [data-report-form]").forEach((f) => f.remove());
        card.insertAdjacentHTML("beforeend", deleteConfirm(h));
        card.querySelector("[data-cancel-delete]").focus();
      } else if (btn.dataset.act === "report") {
        root.querySelectorAll("[data-report-form]").forEach((f) => f.remove());
        card.insertAdjacentHTML("beforeend", reportForm());
        card.querySelector("input[name=motivo]").focus();
      }
    } catch (err) {
      toast(err.message, "err");
    }
  });

  root.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target;
    const fd = new FormData(form);
    if (form.matches("[data-report-form]")) {
      const id = form.closest("[data-id]").dataset.id;
      try {
        const r = await api(`/hooks/${id}/reporte`, { method: "POST", body: { motivo: fd.get("motivo"), comentario: fd.get("comentario") } });
        toast(r.oculto ? "Reporte enviado. El hook quedó oculto para revisión" : "Reporte enviado. Gracias por cuidar el banco");
        cargar();
      } catch (err) {
        formError(form, err.message);
      }
    }
    if (form.matches("[data-add]")) {
      const btn = form.querySelector("button[type=submit]");
      btn.disabled = true;
      try {
        await api("/hooks", { method: "POST", body: { texto: fd.get("texto"), categoria: fd.get("categoria"), visibilidad: fd.get("visibilidad") } });
        form.reset();
        form.querySelector("[data-count]").textContent = "0/120 · Los hooks son privados hasta que decidas compartirlos.";
        formError(form, null);
        toast("Hook agregado al banco");
        cargar();
      } catch (err) {
        formError(form, err.message);
        form.querySelector("#h-texto").setAttribute("aria-invalid", "true");
      } finally {
        btn.disabled = false;
      }
    }
  });

  root.addEventListener("input", (e) => {
    if (e.target.id === "h-texto") {
      e.target.removeAttribute("aria-invalid");
      root.querySelector("[data-count]").textContent = `${e.target.value.length}/120 · Los hooks son privados hasta que decidas compartirlos.`;
    }
  });

  root.querySelector("#f-cat").addEventListener("change", (e) => {
    estado.categoria = e.target.value;
    cargar();
  });
  root.querySelector("#f-ord").addEventListener("change", (e) => {
    estado.orden = e.target.value;
    cargar();
  });

  pintar();
  await cargar();
}
