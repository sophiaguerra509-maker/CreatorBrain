const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

let toastTimer;
export function toast(msg, tipo = "ok") {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.toggle("err", tipo === "err");
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 1800);
}

export const CATEGORIAS = ["Alimentos", "Belleza", "Lifestyle", "Educativo", "Humor", "Tutorial", "Salud", "Arte"];
export const FORMATOS = ["Reel", "Carrusel", "Historia", "Post", "TikTok", "Video"];
export const REDES = ["Instagram", "TikTok", "YouTube"];
export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parseISO = (s) => new Date(`${s}T12:00:00`);
export const fechaLarga = (s) => parseISO(s).toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" });
export const fechaCorta = (s) => new Date(s).toLocaleDateString("es", { day: "numeric", month: "short" });

export const loading = () => `<div class="loading" role="status"><span class="spinner"></span><span class="sr-only">Cargando…</span></div>`;
export const errorBox = (msg) =>
  `<div class="paper error-box" role="alert"><h2>No pudimos cargar esta sección</h2><p class="muted" style="margin:6px 0 12px">${esc(msg)}</p><button class="btn" data-retry>Intentar de nuevo</button></div>`;
export const empty = (titulo, texto) => `<div class="empty"><strong>${esc(titulo)}</strong>${esc(texto)}</div>`;

export const icon = {
  heart: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>`,
  star: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>`,
  eye: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`,
  flag: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4h11l-2 4 2 4H5"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>`,
  left: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>`,
  right: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`,
  send: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12 20 4l-6 16-3-7z"/></svg>`,
};

export const isComposing = (e) => e.isComposing || e.keyCode === 229;

/** Muestra un error de formulario debajo del formulario, sin culpar a la persona. */
export function formError(form, msg) {
  let box = form.querySelector(".form-error");
  if (!msg) return box?.remove();
  if (!box) {
    box = document.createElement("p");
    box.className = "form-error";
    box.setAttribute("role", "alert");
    form.prepend(box);
  }
  box.textContent = msg;
}
