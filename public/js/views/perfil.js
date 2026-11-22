import { api } from "../api.js";
import { esc, loading, errorBox, empty, toast, icon, REDES, fechaLarga, isoLocal, formError } from "../ui.js";

const MAX = 5;

function gafete(p) {
  return `
  <div class="badge-hang">
    <div class="lanyard" aria-hidden="true"></div>
    <div class="clip" aria-hidden="true"></div>
    <article class="paper badge" aria-label="Gafete de ${esc(p.nombre)}">
      <div class="slot" aria-hidden="true"></div>
      <div class="ph" aria-hidden="true">${p.foto ? `<img src="${esc(p.foto)}" alt="Foto de perfil" />` : esc(p.nombre.trim()[0]?.toUpperCase() ?? "C")}</div>
      <h2 data-b-nombre>${esc(p.nombre)}</h2>
      <dl>
        <div><dt>Nicho</dt><dd data-b-nicho>${esc(p.nicho)}</dd></div>
        <div><dt>Redes</dt><dd data-b-redes>${esc(p.redes.join(", "))}</dd></div>
        <div><dt>Frecuencia</dt><dd data-b-frec>${esc(p.frecuencia)}</dd></div>
      </dl>
      <div class="barcode" aria-hidden="true"></div>
    </article>
  </div>`;
}

function formPerfil(p) {
  return `
  <form class="paper b-musgo form-grid cols-2" data-perfil>
    <h2 class="full">Editar mis datos</h2>
    <div class="field"><label for="pf-nombre">Nombre</label><input id="pf-nombre" class="input" name="nombre" maxlength="60" required value="${esc(p.nombre)}" /></div>
    <div class="field"><label for="pf-nicho">Nicho</label><input id="pf-nicho" class="input" name="nicho" maxlength="60" required value="${esc(p.nicho)}" /></div>
    <div class="field full"><label for="pf-foto">Foto para mi ID card</label><input id="pf-foto" class="input" type="file" name="foto" accept="image/png,image/jpeg,image/webp" /><span class="hint">JPG, PNG o WebP. Máximo 2 MB.</span></div>
    <div class="field"><label for="pf-frec">Frecuencia de publicación</label><input id="pf-frec" class="input" name="frecuencia" maxlength="40" required value="${esc(p.frecuencia)}" placeholder="Ej. 3 veces por semana" /></div>
    <fieldset class="field" style="border:0;padding:0;margin:0">
      <legend class="label" style="margin-bottom:5px">Redes sociales</legend>
      <div class="checks">${REDES.map((r) => `<label><input type="checkbox" name="redes" value="${r}" ${p.redes.includes(r) ? "checked" : ""}/>${r}</label>`).join("")}</div>
    </fieldset>
    <div class="full"><button class="btn" type="submit">Guardar perfil</button></div>
  </form>`;
}

function punch(o, recien) {
  const hechos = o.pasos.length;
  const plan = o.pasosPlan || Array.from({ length: o.totalPasos }, (_, i) => ({ posicion: i + 1, descripcion: `Paso ${i + 1}`, completado: i < hechos }));
  const holes = plan.map((step, index) => {
    const perforada = step.completado;
    const siguiente = !perforada && index === hechos;
    const label = esc(step.descripcion || `Paso ${index + 1}`);
    return siguiente
      ? `<button class="hole siguiente" data-perforar="${o.id}" title="Completar: ${label}" aria-label="Completar paso ${index + 1}: ${label}">${index + 1}</button>`
      : `<span class="hole ${perforada ? "perforada" : ""} ${perforada && index === hechos - 1 && recien ? "recien" : ""}" role="img" aria-label="Paso ${index + 1} ${perforada ? "completado" : "pendiente"}" title="${label}">${index + 1}</span>`;
  }).join("");
  const stepRows = plan.map((step, index) => `
    <li class="punch-step ${step.completado ? "is-done" : ""}">
      <span class="punch-step-mark" aria-hidden="true">${step.completado ? "✓" : index + 1}</span>
      <span>${esc(step.descripcion || `Paso ${index + 1}`)}</span>
      <small>${step.completado ? "Completado" : "Pendiente"}</small>
    </li>`).join("");
  const completo = hechos === o.totalPasos;
  return `
  <article class="paper punch" data-obj="${o.id}">
    <div class="punch-head">
      <div><p class="eyebrow" style="color:var(--musgo);margin:0">Punch card</p><h3>${esc(o.titulo)}</h3></div>
      <button class="link" data-borrar="${o.id}" style="color:var(--rojo)">Eliminar</button>
    </div>
    <div class="punch-meta">
      <span>Meta: <b>${esc(o.meta)} ${esc(o.metrica)}</b></span>
      <span>Plazo: <b>${esc(fechaLarga(o.plazo))}</b></span>
    </div>
    <div class="holes" aria-label="Perforaciones de progreso">${holes}</div>
    <div class="progress" style="margin-top:14px" role="progressbar" aria-valuenow="${o.porcentaje}" aria-valuemin="0" aria-valuemax="100" aria-label="Avance"><span style="width:${o.porcentaje}%"></span></div>
    <div class="punch-foot">
      <span class="pct">${o.porcentaje}%<span class="muted" style="font-family:var(--font-texto);font-size:14px;font-weight:500"> · ${hechos}/${o.totalPasos} pasos</span></span>
      <div style="display:flex;gap:8px">
        <button class="btn ghost sm" data-deshacer="${o.id}" ${hechos ? "" : "disabled"}>Deshacer</button>
        <button class="btn sm" data-perforar="${o.id}" ${completo ? "disabled" : ""}>${completo ? "¡Completado!" : "Completar siguiente paso"}</button>
      </div>
    </div>
    <section class="punch-plan" aria-label="Pasos del objetivo">
      <div class="punch-plan-head"><h4>Mi ruta para lograrlo</h4><span>${hechos} de ${o.totalPasos} completados</span></div>
      <ol>${stepRows}</ol>
    </section>
    <details class="punch-edit">
      <summary>Editar mis pasos</summary>
      <form data-plan="${o.id}" class="punch-edit-form">
        <label for="plan-${o.id}">Un paso por línea (${o.totalPasos} en total)</label>
        <textarea class="input" id="plan-${o.id}" name="pasosPlan" rows="${Math.min(o.totalPasos, 7)}" required>${plan.map(step => step.descripcion || "").join("\n").replace(/</g,"&lt;").replace(/>/g,"&gt;")}</textarea>
        <button class="btn ghost sm" type="submit">Guardar pasos</button>
      </form>
    </details>
  </article>`;
}

function formObjetivo(bloqueado) {
  const manana = new Date();
  manana.setDate(manana.getDate() + 1);
  return `
  <form class="paper b-dorado form-grid cols-2" data-objetivo style="margin-top:20px">
    <h2 class="full">Nuevo objetivo SMART</h2>
    ${bloqueado ? `<p class="form-error full">Llegaste al máximo de ${MAX} objetivos activos. Elimina o termina uno para crear otro: así tu atención no se dispersa.</p>` : ""}
    <div class="field full"><label for="o-tit">Objetivo</label><input id="o-tit" class="input" name="titulo" maxlength="80" required placeholder="Ej. Llegar a 10 000 seguidores en Instagram" ${bloqueado ? "disabled" : ""} /></div>
    <div class="field"><label for="o-meta">Meta medible</label><input id="o-meta" class="input" name="meta" maxlength="20" required placeholder="10000" ${bloqueado ? "disabled" : ""} /></div>
    <div class="field"><label for="o-met">Métrica</label><input id="o-met" class="input" name="metrica" maxlength="40" required placeholder="seguidores" ${bloqueado ? "disabled" : ""} /></div>
    <div class="field"><label for="o-pla">Plazo</label><input id="o-pla" class="input" type="date" name="plazo" required min="${isoLocal(manana)}" ${bloqueado ? "disabled" : ""} /></div>
    <div class="field"><label for="o-pas">Número de pasos</label><input id="o-pas" class="input" type="number" name="totalPasos" min="3" max="12" value="6" required ${bloqueado ? "disabled" : ""} /><span class="hint">Entre 3 y 12 perforaciones.</span></div>
    <div class="field full"><label for="o-plan">Pasos para lograr mi objetivo</label><textarea id="o-plan" class="input" name="pasosPlan" rows="6" required placeholder="1. Investigar mi audiencia&#10;2. Definir mis pilares de contenido&#10;3. Crear un calendario editorial&#10;4. Grabar mis primeros videos&#10;5. Publicar con constancia&#10;6. Revisar mis resultados" ${bloqueado ? "disabled" : ""}></textarea><span class="hint">Escribe un paso por línea. La cantidad debe coincidir con el número de pasos de arriba.</span></div>
    <div class="full"><button class="btn" type="submit" ${bloqueado ? "disabled" : ""}>${icon.plus}Crear objetivo</button></div>
  </form>`;
}

export default async function perfil(main, { refrescarAvisos }) {
  const root = document.createElement("div");
  main.replaceChildren(root);
  root.innerHTML = loading();
  let objetivos = [];
  let datos;
  let recien = null;

  function pintarObjetivos() {
    const lista = root.querySelector("[data-lista]");
    lista.innerHTML = objetivos.length
      ? `<div class="punch-list tilt">${objetivos.map((o) => punch(o, o.id === recien)).join("")}</div>`
      : `<div class="paper">${empty("Aún no tienes objetivos", "Crea el primero abajo. Cada paso que completes será una perforación en tu punch card.")}</div>`;
    root.querySelector("[data-cuenta]").textContent = `${objetivos.length} de ${MAX} objetivos activos`;
    root.querySelector("[data-form-obj]").innerHTML = formObjetivo(objetivos.length >= MAX);
    recien = null;
  }

  async function cargar() {
    try {
      [datos, objetivos] = await Promise.all([api("/perfil"), api("/objetivos")]);
    } catch (e) {
      root.innerHTML = errorBox(e.message);
      return;
    }
    root.innerHTML = `
      <header class="vista-head">
        <div><p class="eyebrow">Quién eres y hacia dónde vas</p><h1>Perfil y objetivos</h1></div>
      </header>
      <div class="perfil-top">
        <div data-gafete>${gafete(datos)}</div>
        ${formPerfil(datos)}
      </div>
      <div class="section-title"><h2>Mis objetivos SMART</h2><span class="limit-note" data-cuenta></span></div>
      <div data-lista></div>
      <div data-form-obj></div>`;
    pintarObjetivos();
  }

  const reemplazar = (o) => {
    objetivos = objetivos.map((x) => (x.id === o.id ? o : x));
    pintarObjetivos();
  };

  root.addEventListener("input", (e) => {
    const form = e.target.closest("[data-perfil]");
    if (!form) return;
    const fd = new FormData(form);
    root.querySelector("[data-b-nombre]").textContent = fd.get("nombre") || "Tu nombre";
    root.querySelector("[data-b-nicho]").textContent = fd.get("nicho") || "—";
    root.querySelector("[data-b-frec]").textContent = fd.get("frecuencia") || "—";
    root.querySelector("[data-b-redes]").textContent = fd.getAll("redes").join(", ") || "—";
    if (!root.querySelector(".badge .ph img")) root.querySelector(".badge .ph").textContent = (fd.get("nombre") || "C").trim()[0]?.toUpperCase() ?? "C";
  });

  root.addEventListener("change", (e) => {
    if (e.target.id !== "pf-foto") return;
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 2 * 1024 * 1024) {
      toast("Elige una imagen JPG, PNG o WebP de máximo 2 MB.", "err"); e.target.value = ""; return;
    }
    const reader = new FileReader();
    reader.onload = () => { root.querySelector(".badge .ph").innerHTML = `<img src="${reader.result}" alt="Vista previa de tu foto" />`; };
    reader.readAsDataURL(file);
  });

  root.addEventListener("click", async (e) => {
    if (e.target.closest("[data-retry]")) return cargar();
    const per = e.target.closest("[data-perforar]");
    const des = e.target.closest("[data-deshacer]");
    const bor = e.target.closest("[data-borrar]");
    try {
      if (per && !per.disabled) {
        const o = await api(`/objetivos/${per.dataset.perforar}/pasos`, { method: "POST" });
        recien = o.id;
        reemplazar(o);
        toast(o.porcentaje === 100 ? "¡Objetivo completado!" : `Paso ${o.pasos.length} perforado`);
      }
      if (des) {
        const o = await api(`/objetivos/${des.dataset.deshacer}/pasos/ultimo`, { method: "DELETE" });
        reemplazar(o);
        toast("Último paso deshecho");
      }
      if (bor) {
        const o = objetivos.find((x) => x.id === bor.dataset.borrar);
        if (!confirm(`¿Eliminar el objetivo "${o.titulo}" y sus ${o.pasos.length} pasos perforados?`)) return;
        await api(`/objetivos/${o.id}`, { method: "DELETE" });
        objetivos = objetivos.filter((x) => x.id !== o.id);
        pintarObjetivos();
        toast("Objetivo eliminado");
      }
    } catch (err) {
      toast(err.message, "err");
    }
  });

  root.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target;
    const fd = new FormData(form);
    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    try {
      if (form.matches("[data-plan]")) {
        const pasosPlan = String(fd.get("pasosPlan") || "").split(/\r?\n/).map(step => step.trim());
        const objetivoId = form.dataset.plan;
        const objetivo = objetivos.find(item => item.id === objetivoId);
        const actualizado = await api(`/objetivos/${objetivoId}/plan`, { method: "PUT", body: { pasosPlan } });
        reemplazar(actualizado);
        toast("Pasos del objetivo actualizados");
        return;
      }
      if (form.matches("[data-perfil]")) {
        const archivo = fd.get("foto");
        const foto = archivo instanceof File && archivo.size ? await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(archivo); }) : datos.foto ?? null;
        datos = await api("/perfil", {
          method: "PUT",
          body: { nombre: fd.get("nombre"), nicho: fd.get("nicho"), frecuencia: fd.get("frecuencia"), redes: fd.getAll("redes"), foto },
        });
        const ph = root.querySelector(".badge .ph"); ph.innerHTML = datos.foto ? `<img src="${esc(datos.foto)}" alt="Foto de perfil" />` : esc(datos.nombre.trim()[0]?.toUpperCase() ?? "C");
        formError(form, null);
        toast("Perfil guardado");
        refrescarAvisos();
      }
      if (form.matches("[data-objetivo]")) {
        const o = await api("/objetivos", {
          method: "POST",
          body: { titulo: fd.get("titulo"), meta: fd.get("meta"), metrica: fd.get("metrica"), plazo: fd.get("plazo"), totalPasos: fd.get("totalPasos"), pasosPlan: String(fd.get("pasosPlan") || "").split(/\r?\n/).map(step => step.trim()) },
        });
        objetivos.push(o);
        pintarObjetivos();
        toast("Objetivo creado");
        return;
      }
    } catch (err) {
      formError(form, err.message);
    }
    btn.disabled = false;
  });

  await cargar();
}
