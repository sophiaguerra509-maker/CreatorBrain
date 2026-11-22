import { api } from "../api.js";
import { esc, loading, errorBox, toast, formError, icon } from "../ui.js";

export async function montarIdeas(panel) {
  const estado = { notas: [], hilos: [], activa: null };
  let notaEnMovimiento = null;

  panel.innerHTML = loading();

  function pintarHilos() {
    const svg = panel.querySelector("svg.hilos");
    const cork = panel.querySelector(".cork");
    if (!svg || !cork) return;
    const byId = Object.fromEntries(estado.notas.map((n) => [n.id, n]));
    const tablero = cork.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${Math.max(1, tablero.width)} ${Math.max(1, tablero.height)}`);
    svg.innerHTML = estado.hilos
      .map((h) => {
        const a = panel.querySelector(`[data-nota="${h.a}"]`);
        const b = panel.querySelector(`[data-nota="${h.b}"]`);
        if (!a || !b || !byId[h.a] || !byId[h.b]) return "";
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        const x1 = ra.left + ra.width / 2 - tablero.left;
        const y1 = ra.top + 11 - tablero.top;
        const x2 = rb.left + rb.width / 2 - tablero.left;
        const y2 = rb.top + 11 - tablero.top;
        return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`;
      })
      .join("");
  }

  function pintar() {
    panel.innerHTML = `
      <div class="ideas-bar">
        <form data-nueva-idea>
          <label for="idea-txt" class="sr-only">Nueva idea</label>
          <input id="idea-txt" class="input" name="texto" maxlength="40" required placeholder="Nueva idea (hasta 40 caracteres)" />
          <button class="btn" type="submit">${icon.plus}Pegar nota</button>
        </form>
      </div>
      <p class="ideas-help" style="margin-bottom:12px">Toca una nota y luego otra para unirlas con un hilo rojo. Repite para quitarlo. Arrastra para reacomodar.</p>
      <div class="cork" aria-label="Tablero de ideas, ${estado.notas.length} notas y ${estado.hilos.length} hilos">
        <svg class="hilos" aria-hidden="true"></svg>
        ${
          estado.notas.length
            ? estado.notas
                .map(
                  (n) => `<div class="nota ${n.color} ${estado.activa === n.id ? "activa" : ""}" data-nota="${n.id}" role="button" tabindex="0" aria-pressed="${estado.activa === n.id}" style="left:${n.x}%;top:${n.y}%">${esc(n.texto)}<button class="del" data-del="${n.id}" aria-label="Eliminar nota ${esc(n.texto)}">×</button></div>`,
                )
                .join("")
            : `<p style="position:absolute;inset:0;display:grid;place-items:center;color:var(--crema);text-align:center;padding:20px">Tu tablero está vacío. Pega la primera idea arriba.</p>`
        }
      </div>`;
    requestAnimationFrame(pintarHilos);
  }

  async function cargar() {
    try {
      const r = await api("/ideas");
      estado.notas = r.notas;
      estado.hilos = r.hilos;
      pintar();
    } catch (e) {
      panel.innerHTML = errorBox(e.message);
    }
  }

  async function tocarNota(id) {
    if (!estado.activa) {
      estado.activa = id;
      return pintar();
    }
    if (estado.activa === id) {
      estado.activa = null;
      return pintar();
    }
    try {
      const r = await api("/ideas/hilos", { method: "POST", body: { a: estado.activa, b: id } });
      estado.hilos = r.accion === "creado" ? [...estado.hilos, r.hilo] : estado.hilos.filter((h) => h.id !== r.hilo.id);
      toast(r.accion === "creado" ? "Ideas unidas con hilo" : "Hilo quitado");
    } catch (err) {
      toast(err.message, "err");
    }
    estado.activa = null;
    pintar();
  }

  const onClick = async (e) => {
    if (e.target.closest("[data-retry]")) return cargar();
    const del = e.target.closest("[data-del]");
    if (del) {
      e.stopPropagation();
      try {
        await api(`/ideas/${del.dataset.del}`, { method: "DELETE" });
        estado.notas = estado.notas.filter((n) => n.id !== del.dataset.del);
        estado.hilos = estado.hilos.filter((h) => h.a !== del.dataset.del && h.b !== del.dataset.del);
        if (estado.activa === del.dataset.del) estado.activa = null;
        toast("Nota eliminada");
        pintar();
      } catch (err) {
        toast(err.message, "err");
      }
    }
  };

  const onKey = (e) => {
    const nota = e.target.closest?.("[data-nota]");
    if (nota && e.target === nota && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      tocarNota(nota.dataset.nota);
    }
  };

  const onDown = (e) => {
    const nota = e.target.closest("[data-nota]");
    if (!nota || e.target.closest("[data-del]")) return;
    const tablero = panel.querySelector(".cork").getBoundingClientRect();
    const r = nota.getBoundingClientRect();
    notaEnMovimiento = { nota, id: nota.dataset.nota, tablero, dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, movio: false };
    nota.setPointerCapture(e.pointerId);
  };

  const onMove = (e) => {
    if (!notaEnMovimiento) return;
    if (!notaEnMovimiento.movio && Math.hypot(e.clientX - notaEnMovimiento.x0, e.clientY - notaEnMovimiento.y0) < 6) return;
    notaEnMovimiento.movio = true;
    notaEnMovimiento.nota.classList.add("arrastrando");
    const { tablero, dx, dy, nota } = notaEnMovimiento;
    const porcentajeX = Math.min(92, Math.max(0, ((e.clientX - dx - tablero.left) / tablero.width) * 100));
    const porcentajeY = Math.min(90, Math.max(0, ((e.clientY - dy - tablero.top) / tablero.height) * 100));
    nota.style.left = `${porcentajeX}%`;
    nota.style.top = `${porcentajeY}%`;
    notaEnMovimiento.x = porcentajeX;
    notaEnMovimiento.y = porcentajeY;
    pintarHilos();
  };

  const onUp = async () => {
    if (!notaEnMovimiento) return;
    const a = notaEnMovimiento;
    notaEnMovimiento = null;
    if (!a.movio) return tocarNota(a.id);
    a.nota.classList.remove("arrastrando");
    const n = estado.notas.find((x) => x.id === a.id);
    n.x = Math.round(a.x);
    n.y = Math.round(a.y);
    api(`/ideas/${a.id}`, { method: "PUT", body: { x: n.x, y: n.y } }).catch((err) => toast(err.message, "err"));
  };

  const onCancel = () => {
    if (!notaEnMovimiento) return;
    notaEnMovimiento.nota.classList.remove("arrastrando");
    notaEnMovimiento = null;
    pintarHilos();
  };

  const onSubmit = async (e) => {
    if (!e.target.matches("[data-nueva-idea]")) return;
    e.preventDefault();
    const form = e.target;
    try {
      const nota = await api("/ideas", { method: "POST", body: { texto: new FormData(form).get("texto") } });
      estado.notas.push(nota);
      toast("Idea pegada en el tablero");
      pintar();
      panel.querySelector("#idea-txt").focus();
    } catch (err) {
      formError(form, err.message);
    }
  };

  const onResize = () => panel.querySelector(".cork") && pintarHilos();

  panel.addEventListener("click", onClick);
  panel.addEventListener("keydown", onKey);
  panel.addEventListener("pointerdown", onDown);
  panel.addEventListener("pointermove", onMove);
  panel.addEventListener("pointerup", onUp);
  panel.addEventListener("pointercancel", onCancel);
  panel.addEventListener("submit", onSubmit);
  window.addEventListener("resize", onResize);

  await cargar();

  return () => {
    panel.removeEventListener("click", onClick);
    panel.removeEventListener("keydown", onKey);
    panel.removeEventListener("pointerdown", onDown);
    panel.removeEventListener("pointermove", onMove);
    panel.removeEventListener("pointerup", onUp);
    panel.removeEventListener("pointercancel", onCancel);
    panel.removeEventListener("submit", onSubmit);
    window.removeEventListener("resize", onResize);
  };
}
