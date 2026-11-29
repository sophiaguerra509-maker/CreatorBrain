import { api } from "../api.js";
import { esc, loading, errorBox, empty, toast, icon, CATEGORIAS, FORMATOS, REDES, MESES, DIAS, isoLocal, parseISO, fechaLarga, formError } from "../ui.js";
import { montarIdeas } from "./ideas.js";

const inicioSemana = (d) => {
  const x = new Date(d);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};

export default async function calendario(main, { sub, refrescarAvisos }) {
  const root = document.createElement("div");
  main.replaceChildren(root);
  const hoy = isoLocal(new Date());
  const estado = {
    tab: sub === "ideas" ? "ideas" : "calendario",
    modo: "mes",
    cursor: new Date(),
    sel: hoy,
    detalle: null,
    filtros: { red: "", formato: "", etiqueta: "" },
    pubs: [],
    hooks: [],
  };
  let desmontarIdeas = null;

  root.innerHTML = `
    <header class="vista-head">
      <div>
        <p class="eyebrow">Planificación</p>
        <h1>Calendario</h1>
        <p>Programa tus publicaciones, registra sus resultados y ordena las ideas que aún no tienen fecha.</p>
      </div>
    </header>
    <div class="pills" role="tablist" aria-label="Secciones del calendario" style="margin-bottom:18px">
      <button class="pill" role="tab" data-tab="calendario" id="tab-cal" aria-controls="cal-panel">Calendario</button>
      <button class="pill" role="tab" data-tab="ideas" id="tab-ideas" aria-controls="cal-panel">Lluvia de ideas</button>
    </div>
    <section id="cal-panel" role="tabpanel"></section>`;
  const panel = root.querySelector("#cal-panel");

  /* ---------- Render calendario ---------- */

  const chip = (p) =>
    `<button class="chip ${p.red} ${p.estado}" data-pub="${p.id}" title="${esc(p.titulo)}"><span>${esc(p.titulo)}</span><small>${esc(p.formato)} · ${esc(p.red)}</small></button>`;

  function rejillaMes() {
    const y = estado.cursor.getFullYear();
    const m = estado.cursor.getMonth();
    const start = inicioSemana(new Date(y, m, 1));
    const porDia = Object.groupBy ? Object.groupBy(estado.pubs, (p) => p.fecha) : estado.pubs.reduce((a, p) => ((a[p.fecha] ??= []).push(p), a), {});
    let html = DIAS.map((d) => `<div class="cal-dow" aria-hidden="true">${d}</div>`).join("");
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      if (i === 35 && d.getMonth() !== m) break;
      const iso = isoLocal(d);
      const lista = porDia[iso] ?? [];
      const cls = [d.getMonth() !== m && "fuera", iso === hoy && "hoy", iso === estado.sel && "sel"].filter(Boolean).join(" ");
      html += `<div class="cal-cell ${cls}" data-dia="${iso}" role="button" tabindex="0" aria-label="${d.getDate()} de ${MESES[d.getMonth()]}, ${lista.length} publicaciones">
        <span class="n">${d.getDate()}</span>${lista.map(chip).join("")}</div>`;
    }
    return `<div class="cal-grid">${html}</div>`;
  }

  function listaSemana() {
    const start = inicioSemana(estado.cursor);
    let html = "";
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = isoLocal(d);
      const lista = estado.pubs.filter((p) => p.fecha === iso);
      html += `<div class="week-day ${iso === hoy ? "hoy" : ""}">
        <button class="dn" data-dia="${iso}" style="background:none;border:0;text-align:left;cursor:pointer;color:inherit"><small>${DIAS[i]}</small>${d.getDate()}</button>
        <div class="chips">${lista.length ? lista.map(chip).join("") : `<span class="muted">Sin publicaciones</span>`}</div></div>`;
    }
    return `<div class="week-list">${html}</div>`;
  }

  function tituloPeriodo() {
    if (estado.modo === "mes") return `${MESES[estado.cursor.getMonth()]} ${estado.cursor.getFullYear()}`;
    const s = inicioSemana(estado.cursor);
    const e = new Date(s);
    e.setDate(s.getDate() + 6);
    return `${s.getDate()} ${MESES[s.getMonth()].slice(0, 3)} – ${e.getDate()} ${MESES[e.getMonth()].slice(0, 3)}`;
  }

  const opciones = (lista, actual, vacio) =>
    `${vacio ? `<option value="">${vacio}</option>` : ""}${lista.map((v) => `<option ${v === actual ? "selected" : ""}>${esc(v)}</option>`).join("")}`;

  function formPublicacion(p) {
    const misPrivados = estado.hooks.filter((h) => h.esMio && h.visibilidad === "privado");
    const publicos = estado.hooks.filter((h) => h.visibilidad === "publico");
    return `
    <form class="form-grid" data-form-pub ${p ? `data-edit="${p.id}"` : ""}>
      <div class="field"><label for="p-fecha">Día</label><input id="p-fecha" class="input" type="date" name="fecha" required value="${p?.fecha ?? estado.sel}" /></div>
      <div class="field"><label for="p-tit">Título</label><input id="p-tit" class="input" name="titulo" maxlength="60" required value="${esc(p?.titulo ?? "")}" placeholder="Ej. Receta de 5 minutos" /></div>
      <div class="form-grid cols-2">
        <div class="field"><label for="p-for">Formato</label><select id="p-for" class="input" name="formato">${opciones(FORMATOS, p?.formato)}</select></div>
        <div class="field"><label for="p-red">Red</label><select id="p-red" class="input" name="red">${opciones(REDES, p?.red)}</select></div>
      </div>
      <div class="field"><label for="p-eti">Etiquetas</label><input id="p-eti" class="input" name="etiquetas" value="${esc(p?.etiquetas.join(", ") ?? "")}" placeholder="recetas, rapido" /><span class="hint">Separadas por coma, hasta 6.</span></div>
      ${
        p
          ? ""
          : `<fieldset style="border:0;padding:0;margin:0;display:grid;gap:8px">
        <legend class="label" style="margin-bottom:6px">Hook</legend>
        <div class="checks">
          <label><input type="radio" name="hookModo" value="ninguno" checked />Sin hook</label>
          <label><input type="radio" name="hookModo" value="nuevo" />Nuevo (privado)</label>
          <label><input type="radio" name="hookModo" value="banco" />Del banco</label>
        </div>
        <div data-hook-nuevo hidden class="form-grid">
          <input class="input" name="hookNuevo" maxlength="120" aria-label="Texto del hook nuevo" placeholder="Escribe tu hook" />
          <select class="input" name="hookCategoria" aria-label="Categoría del hook">${opciones(CATEGORIAS)}</select>
          <span class="hint">${icon.lock.replace("<svg", '<svg style="width:13px;height:13px;vertical-align:-2px"')} Nace privado. Podrás compartirlo después.</span>
        </div>
        <select data-hook-banco hidden class="input" name="hookId" aria-label="Elegir hook del banco">
          ${misPrivados.length ? `<optgroup label="Mis hooks privados">${misPrivados.map((h) => `<option value="${h.id}">${esc(h.texto)}</option>`).join("")}</optgroup>` : ""}
          <optgroup label="Banco público">${publicos.map((h) => `<option value="${h.id}">${esc(h.texto)}</option>`).join("")}</optgroup>
        </select>
      </fieldset>`
      }
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" type="submit">${p ? "Guardar cambios" : `${icon.plus}Programar publicación`}</button>
        ${p ? `<button class="btn ghost" type="button" data-cancel-edit>Cancelar</button>` : ""}
      </div>
    </form>`;
  }

  function detalle(p) {
    const s = p.estadisticas;
    const tasa = s && s.alcance ? ((s.interacciones / s.alcance) * 100).toFixed(1) : null;
    return `
    <div class="paper b-azul" data-detalle="${p.id}">
      <div class="card-head"><span class="tag">${esc(p.formato)} · ${esc(p.red)}</span><button class="link" data-cerrar>Cerrar</button></div>
      <h2>${esc(p.titulo)}</h2>
      <p class="muted" style="margin:4px 0 10px">${esc(fechaLarga(p.fecha))} · ${p.estado === "publicada" ? "Publicada" : "Programada"}</p>
      ${p.etiquetas.length ? `<p class="muted">${p.etiquetas.map((e) => `#${esc(e)}`).join(" ")}</p>` : ""}
      ${
        p.hook
          ? `<div style="margin:12px 0;padding:10px 12px;background:rgba(255,255,255,.45);border-left:3px solid var(--dorado)">
              <p class="label">Hook ${p.hook.visibilidad === "privado" ? `<span class="lock">${icon.lock}privado</span>` : ""}</p>
              <p style="font-family:var(--font-titulo);font-weight:800;font-size:17px">${esc(p.hook.texto)}</p>
              ${p.hook.visibilidad === "privado" ? `<button class="link" data-compartir="${p.hook.id}" style="margin-top:6px">Compartir en el banco</button>` : ""}
            </div>`
          : ""
      }
      <h3 style="margin-top:16px">Estadísticas</h3>
      ${s ? `<div class="stats-row"><div><strong>${s.alcance.toLocaleString("es")}</strong><span>Alcance</span></div><div><strong>${s.interacciones.toLocaleString("es")}</strong><span>Interacc.</span></div><div><strong>+${s.seguidores}</strong><span>Seguidores</span></div></div><p class="muted" style="margin-top:6px">Tasa de interacción: ${tasa} %</p>` : `<p class="muted">Aún no registras resultados.</p>`}
      <form class="form-grid" data-form-stats style="margin-top:10px">
        <div class="form-grid" style="grid-template-columns:repeat(3,1fr)">
          <div class="field"><label for="s-al">Alcance</label><input id="s-al" class="input" type="number" min="0" step="1" required name="alcance" value="${s?.alcance ?? ""}" /></div>
          <div class="field"><label for="s-in">Interacc.</label><input id="s-in" class="input" type="number" min="0" step="1" required name="interacciones" value="${s?.interacciones ?? ""}" /></div>
          <div class="field"><label for="s-se">Seguidores</label><input id="s-se" class="input" type="number" min="0" step="1" required name="seguidores" value="${s?.seguidores ?? ""}" /></div>
        </div>
        <button class="btn sec sm" type="submit">Guardar estadísticas</button>
      </form>
      <div style="display:flex;gap:8px;margin-top:14px;padding-top:12px;border-top:1px dashed rgba(36,48,38,.2)">
        <button class="btn ghost sm" data-editar>Editar</button>
        <button class="btn danger sm" data-eliminar>Eliminar</button>
      </div>
    </div>`;
  }

  function lateral() {
    if (estado.detalle === "editar") {
      const p = estado.pubs.find((x) => x.id === estado.editId);
      return `<div class="paper b-dorado"><h2 style="margin-bottom:12px">Editar publicación</h2>${formPublicacion(p)}</div>`;
    }
    const p = estado.detalle && estado.pubs.find((x) => x.id === estado.detalle);
    if (p) return detalle(p);
    const delDia = estado.pubs.filter((x) => x.fecha === estado.sel);
    return `
      <div class="paper b-arcilla">
        <h2>${esc(fechaLarga(estado.sel))}</h2>
        <div style="display:grid;gap:6px;margin:10px 0 4px">${delDia.length ? delDia.map(chip).join("") : `<p class="muted">Nada programado este día.</p>`}</div>
      </div>
      <div class="paper b-dorado" style="margin-top:18px">
        <h2 style="margin-bottom:12px">Nueva publicación</h2>
        ${formPublicacion()}
      </div>`;
  }

  function pintarCalendario() {
    const f = estado.filtros;
    panel.innerHTML = `
      <div class="toolbar">
        <label for="fr">Red</label><select id="fr" class="dark-select" data-filtro="red">${opciones(REDES, f.red, "Todas")}</select>
        <label for="ff">Formato</label><select id="ff" class="dark-select" data-filtro="formato">${opciones(FORMATOS, f.formato, "Todos")}</select>
        <label for="fe">Etiqueta</label><input id="fe" class="dark-select" data-filtro="etiqueta" value="${esc(f.etiqueta)}" placeholder="ej. recetas" style="width:130px" />
      </div>
      <div class="cal-layout">
        <div class="paper b-musgo">
          <div class="card-head">
            <div class="cal-nav">
              <button class="icon-btn" data-nav="-1" aria-label="Periodo anterior">${icon.left}</button>
              <h2 style="text-transform:capitalize;min-width:170px;text-align:center" aria-live="polite">${tituloPeriodo()}</h2>
              <button class="icon-btn" data-nav="1" aria-label="Periodo siguiente">${icon.right}</button>
              <button class="btn ghost sm" data-hoy>Hoy</button>
            </div>
            <div class="pills" role="group" aria-label="Vista">
              <button class="pill" data-modo="mes" aria-pressed="${estado.modo === "mes"}">Mes</button>
              <button class="pill" data-modo="semana" aria-pressed="${estado.modo === "semana"}">Semana</button>
            </div>
          </div>
          <div data-rejilla>${estado.modo === "mes" ? rejillaMes() : listaSemana()}</div>
        </div>
        <aside data-lateral aria-label="Detalle del día">${lateral()}</aside>
      </div>`;
  }

  const pintarLateral = () => (panel.querySelector("[data-lateral]").innerHTML = lateral());

  async function cargarCalendario() {
    panel.innerHTML = loading();
    const q = new URLSearchParams(Object.entries(estado.filtros).filter(([, v]) => v));
    try {
      const [pubs, explorar, mios] = await Promise.all([
        api(`/publicaciones?${q}`),
        estado.hooks.length ? null : api("/hooks?vista=explorar"),
        estado.hooks.length ? null : api("/hooks?vista=mios"),
      ]);
      estado.pubs = pubs;
      if (explorar) estado.hooks = [...mios, ...explorar.filter((h) => !h.esMio)];
      pintarCalendario();
    } catch (e) {
      panel.innerHTML = errorBox(e.message);
    }
  }

  /* ---------- Tabs ---------- */

  async function mostrarTab() {
    root.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === estado.tab)));
    panel.setAttribute("aria-labelledby", estado.tab === "ideas" ? "tab-ideas" : "tab-cal");
    desmontarIdeas?.();
    desmontarIdeas = null;
    if (estado.tab === "ideas") desmontarIdeas = await montarIdeas(panel);
    else await cargarCalendario();
  }

  /* ---------- Eventos ---------- */

  root.addEventListener("click", async (e) => {
    const t = e.target;
    const tab = t.closest("[data-tab]");
    if (tab) {
      estado.tab = tab.dataset.tab;
      history.replaceState(null, "", `#/calendario${estado.tab === "ideas" ? "/ideas" : ""}`);
      return mostrarTab();
    }
    if (estado.tab !== "calendario") return;
    if (t.closest("[data-retry]")) return cargarCalendario();

    const nav = t.closest("[data-nav]");
    if (nav) {
      const d = new Date(estado.cursor);
      if (estado.modo === "mes") d.setMonth(d.getMonth() + Number(nav.dataset.nav), 1);
      else d.setDate(d.getDate() + 7 * Number(nav.dataset.nav));
      estado.cursor = d;
      return pintarCalendario();
    }
    if (t.closest("[data-hoy]")) {
      estado.cursor = new Date();
      estado.sel = hoy;
      estado.detalle = null;
      return pintarCalendario();
    }
    const modo = t.closest("[data-modo]");
    if (modo) {
      estado.modo = modo.dataset.modo;
      estado.cursor = parseISO(estado.sel);
      return pintarCalendario();
    }
    const pub = t.closest("[data-pub]");
    if (pub) {
      estado.detalle = pub.dataset.pub;
      estado.sel = estado.pubs.find((p) => p.id === pub.dataset.pub).fecha;
      return pintarCalendario();
    }
    const dia = t.closest("[data-dia]");
    if (dia) {
      estado.sel = dia.dataset.dia;
      estado.detalle = null;
      pintarCalendario();
      return panel.querySelector("#p-tit")?.focus({ preventScroll: window.innerWidth >= 1000 });
    }
    if (t.closest("[data-cerrar]") || t.closest("[data-cancel-edit]")) {
      estado.detalle = estado.detalle === "editar" ? estado.editId : null;
      return pintarLateral();
    }
    if (t.closest("[data-editar]")) {
      estado.editId = estado.detalle;
      estado.detalle = "editar";
      return pintarLateral();
    }
    try {
      if (t.closest("[data-eliminar]")) {
        const p = estado.pubs.find((x) => x.id === estado.detalle);
        if (!confirm(`¿Eliminar "${p.titulo}"? Sus estadísticas también se borrarán.`)) return;
        await api(`/publicaciones/${p.id}`, { method: "DELETE" });
        estado.detalle = null;
        toast("Publicación eliminada");
        await refrescarAvisos();
        return cargarCalendario();
      }
      const comp = t.closest("[data-compartir]");
      if (comp) {
        const box = comp.parentElement;
        if (box.querySelector(".share-confirm")) return;
        comp.insertAdjacentHTML(
          "afterend",
          `<div class="share-confirm" role="alertdialog" aria-label="Confirmar compartir"><p>Este hook se verá en el banco público y cualquiera podrá guardarlo. ¿Compartirlo?</p><div style="display:flex;gap:8px"><button class="btn sm" data-confirmar-compartir="${comp.dataset.compartir}">Sí, compartir</button><button class="btn ghost sm" data-no-compartir>Cancelar</button></div></div>`,
        );
        return box.querySelector("[data-confirmar-compartir]").focus();
      }
      if (t.closest("[data-no-compartir]")) return t.closest(".share-confirm").remove();
      const conf = t.closest("[data-confirmar-compartir]");
      if (conf) {
        await api(`/hooks/${conf.dataset.confirmarCompartir}`, { method: "PUT", body: { visibilidad: "publico" } });
        estado.hooks = [];
        toast("Hook compartido en el banco");
        return cargarCalendario();
      }
    } catch (err) {
      toast(err.message, "err");
    }
  });

  root.addEventListener("keydown", (e) => {
    const cell = e.target.closest?.(".cal-cell");
    if (cell && e.target === cell && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      cell.click();
    }
  });

  root.addEventListener("change", (e) => {
    const f = e.target.closest("[data-filtro]");
    if (f) {
      const v = f.value.trim();
      estado.filtros[f.dataset.filtro] = f.dataset.filtro === "etiqueta" ? v.toLowerCase().replace(/^#/, "") : v;
      estado.detalle = null;
      return cargarCalendario();
    }
    if (e.target.name === "hookModo") {
      const form = e.target.closest("form");
      form.querySelector("[data-hook-nuevo]").hidden = e.target.value !== "nuevo";
      form.querySelector("[data-hook-banco]").hidden = e.target.value !== "banco";
    }
  });

  root.addEventListener("submit", async (e) => {
    const form = e.target;
    // La lluvia de ideas gestiona su propio formulario dentro de montarIdeas().
    // No interceptarlo aquí evita que el submit delegado del calendario interfiera.
    if (!form.matches("[data-form-pub], [data-form-stats]")) return;
    e.preventDefault();
    const fd = new FormData(form);
    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    try {
      if (form.matches("[data-form-pub]")) {
        const body = {
          fecha: fd.get("fecha"),
          titulo: fd.get("titulo"),
          formato: fd.get("formato"),
          red: fd.get("red"),
          etiquetas: String(fd.get("etiquetas") ?? "").split(","),
        };
        const modo = fd.get("hookModo");
        if (modo === "nuevo") {
          body.hookNuevo = fd.get("hookNuevo");
          body.hookCategoria = fd.get("hookCategoria");
        }
        if (modo === "banco") body.hookId = fd.get("hookId");
        if (form.dataset.edit) {
          await api(`/publicaciones/${form.dataset.edit}`, { method: "PUT", body });
          estado.detalle = form.dataset.edit;
          toast("Publicación actualizada");
        } else {
          const p = await api("/publicaciones", { method: "POST", body });
          estado.detalle = p.id;
          if (modo === "nuevo") estado.hooks = [];
          toast("Publicación programada");
        }
        estado.sel = body.fecha;
        estado.cursor = parseISO(body.fecha);
        await refrescarAvisos();
        return await cargarCalendario();
      }
      if (form.matches("[data-form-stats]")) {
        const id = form.closest("[data-detalle]").dataset.detalle;
        const p = await api(`/publicaciones/${id}/estadisticas`, {
          method: "PUT",
          body: { alcance: fd.get("alcance"), interacciones: fd.get("interacciones"), seguidores: fd.get("seguidores") },
        });
        estado.pubs = estado.pubs.map((x) => (x.id === id ? p : x));
        toast("Estadísticas guardadas");
        await refrescarAvisos();
        return pintarCalendario();
      }
    } catch (err) {
      formError(form, err.message);
    } finally {
      btn.disabled = false;
    }
  });

  await mostrarTab();
  return () => desmontarIdeas?.();
}
