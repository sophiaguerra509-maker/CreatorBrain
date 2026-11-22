import { api } from "../api.js";
import { esc, loading, errorBox, empty, toast, icon, DIAS, MESES, parseISO, isoLocal, fechaLarga, fechaCorta } from "../ui.js";

function miniCal(hoy, dias) {
  const ref = parseISO(hoy);
  const y = ref.getFullYear();
  const m = ref.getMonth();
  const offset = (new Date(y, m, 1).getDay() + 6) % 7;
  const total = new Date(y, m + 1, 0).getDate();
  const set = new Set(dias);
  let html = DIAS.map((d) => `<span class="dow">${d[0]}</span>`).join("");
  html += "<span></span>".repeat(offset);
  for (let d = 1; d <= total; d++) {
    const iso = isoLocal(new Date(y, m, d));
    const cls = [iso === hoy && "hoy", set.has(iso) && "pub"].filter(Boolean).join(" ");
    const label = `${d} de ${MESES[m]}${set.has(iso) ? ", con publicación" : ""}${iso === hoy ? ", hoy" : ""}`;
    html += `<span class="d ${cls}" aria-label="${label}">${d}</span>`;
  }
  return { titulo: `${MESES[m]} ${y}`, html };
}

const hookMini = (h) => `
  <article class="hook" style="padding:12px 0;border-bottom:1px dashed rgba(36,48,38,.2)">
    <span class="tag">${esc(h.categoria)}</span>
    <p class="hook-text" style="font-size:18px;margin:6px 0 8px">${esc(h.texto)}</p>
    <div class="hook-actions" style="border:0;padding:0;margin:0">
      <button class="act like" data-like="${h.id}" aria-pressed="${h.meGusta}" aria-label="Me gusta, ${h.likes}">${icon.heart}<span>${h.likes}</span></button>
      <button class="act save" data-save="${h.id}" aria-pressed="${h.guardado}">${icon.star}${h.guardado ? "Guardado" : "Guardar"}</button>
    </div>
  </article>`;

export default async function inicio(main) {
  const root = document.createElement("div");
  main.replaceChildren(root);
  root.innerHTML = loading();

  async function cargar() {
    let resumen;
    try {
      resumen = await api("/resumen");
    } catch (e) {
      root.innerHTML = errorBox(e.message);
      return;
    }
    const nombre = resumen.perfil.nombre.split(" ")[0];
    const calendarioMini = miniCal(resumen.hoy, resumen.diasConPublicacion);
    const objetivoDestacado = resumen.objetivo;

    root.innerHTML = `
      <header class="vista-head saludo">
        <div>
          <p class="eyebrow">${esc(fechaLarga(resumen.hoy))}</p>
          <h1>Hola, ${esc(nombre)} <span>¿qué creamos hoy?</span></h1>
          <p>Tu espacio de creación de un vistazo: objetivos, calendario, hooks y tendencias.</p>
        </div>
      </header>

      <div class="grid home-grid tilt">
        <section class="paper b-dorado home-objective" aria-labelledby="t-obj">
          <div class="card-head"><h2 id="t-obj">Objetivo SMART</h2><a class="link" href="#/perfil">Punch cards</a></div>
          ${
            objetivoDestacado
              ? `<p style="font-weight:700">${esc(objetivoDestacado.titulo)}</p>
                 <p class="muted" style="margin:4px 0 14px">${esc(objetivoDestacado.metrica)} · plazo ${esc(fechaLarga(objetivoDestacado.plazo))}</p>
                 <div style="display:flex;align-items:flex-end;justify-content:space-between;margin-bottom:8px">
                   <span class="big-num">${objetivoDestacado.porcentaje}%</span>
                   <span class="muted">${objetivoDestacado.pasosCompletados} de ${objetivoDestacado.totalPasos} pasos</span>
                 </div>
                 <div class="progress" role="progressbar" aria-valuenow="${objetivoDestacado.porcentaje}" aria-valuemin="0" aria-valuemax="100" aria-label="Avance del objetivo"><span style="width:${objetivoDestacado.porcentaje}%"></span></div>
                 <div class="home-goal-steps">
                   <div class="home-goal-steps-head"><b>Pasos para conseguirlo</b><a class="link" href="#/perfil">Editar</a></div>
                   <ol>${(objetivoDestacado.pasosPlan || []).map((step, index) => `<li class="${step.completado ? "is-done" : ""}"><span>${step.completado ? "✓" : index + 1}</span><span>${esc(step.descripcion || `Paso ${index + 1}`)}</span></li>`).join("")}</ol>
                 </div>
                 <p class="muted" style="margin-top:12px">Tienes ${resumen.totalObjetivos} de 5 objetivos activos.</p>`
              : empty("Sin objetivos todavía", "Crea tu primer objetivo SMART en Perfil.") + `<a class="btn" href="#/perfil">Crear objetivo</a>`
          }
        </section>

        <section class="paper b-arcilla home-calendar" aria-labelledby="t-cal">
          <div class="card-head"><h2 id="t-cal" style="text-transform:capitalize">${calendarioMini.titulo}</h2><a class="link" href="#/calendario">Abrir</a></div>
          <div class="mini-cal">${calendarioMini.html}</div>
          <p class="muted" style="margin-top:10px">${resumen.diasConPublicacion.length} días con publicaciones este mes.</p>
        </section>

        <section class="paper b-musgo home-notifications" aria-labelledby="t-notif-home">
          <div class="card-head">
            <h2 id="t-notif-home">Centro de notificaciones</h2>
            <span class="notif-count">${resumen.notificaciones.filter((n) => !n.leido).length} nuevas</span>
          </div>
          <div class="home-notif-list">
            ${resumen.notificaciones.length
              ? resumen.notificaciones.slice(0, 4).map((n) => `
                  <article class="home-notif-item ${n.leido ? '' : 'sin-leer'}">
                    <span class="home-notif-mark" aria-hidden="true">${n.leido ? '·' : '✦'}</span>
                    <div><p>${esc(n.aviso)}</p><time>${esc(fechaCorta(n.fecha))}</time></div>
                  </article>`).join("")
              : `<div class="home-notif-empty"><span aria-hidden="true">✧</span><strong>Todo en calma</strong><p>No tienes avisos pendientes. Aquí aparecerán recordatorios de tus publicaciones y actividad.</p></div>`}
          </div>
          <button class="home-notif-open" type="button" data-open-notifications>Ver centro completo <span aria-hidden="true">↗</span></button>
        </section>

        <section class="paper b-azul home-hooks" aria-labelledby="t-hooks">
          <div class="card-head"><h2 id="t-hooks">Hooks que inspiran</h2><a class="link" href="#/hooks">Abrir el banco</a></div>
          <div data-hooks>${resumen.hooks.length ? resumen.hooks.map(hookMini).join("") : empty("El banco está vacío", "Agrega el primer hook.")}</div>
        </section>

        <section class="paper b-musgo home-trends" aria-labelledby="t-tend">
          <div class="card-head"><h2 id="t-tend">Tendencias de la semana</h2><a class="link" href="#/newsletter">Newsletter</a></div>
          <div class="tend-mini">
            ${
              resumen.tendencias.length
                ? resumen.tendencias.map((t) => `<article><span class="tag">${esc(t.categoria)}</span><h3>${esc(t.titulo)}</h3><p class="muted">${esc(t.resumen)}</p></article>`).join("")
                : empty("Sin tendencias", "El newsletter de esta semana aún no está listo.")
            }
          </div>
        </section>
      </div>`;
  }

  root.addEventListener("click", async (e) => {
    if (e.target.closest("[data-retry]")) return cargar();
    if (e.target.closest("[data-open-notifications]")) {
      document.getElementById("bell")?.click();
      return;
    }
    const like = e.target.closest("[data-like]");
    const save = e.target.closest("[data-save]");
    try {
      if (like) {
        const on = like.getAttribute("aria-pressed") === "true";
        const h = await api(`/hooks/${like.dataset.like}/like`, { method: on ? "DELETE" : "POST" });
        like.setAttribute("aria-pressed", String(h.meGusta));
        like.querySelector("span").textContent = h.likes;
        like.setAttribute("aria-label", `Me gusta, ${h.likes}`);
      }
      if (save) {
        const h = await api(`/hooks/${save.dataset.save}/guardar`, { method: "POST" });
        save.setAttribute("aria-pressed", String(h.guardado));
        save.lastChild.textContent = h.guardado ? "Guardado" : "Guardar";
        toast(h.guardado ? "Guardado en tu frasco" : "Quitado del frasco");
      }
    } catch (err) {
      toast(err.message, "err");
    }
  });

  await cargar();
}
