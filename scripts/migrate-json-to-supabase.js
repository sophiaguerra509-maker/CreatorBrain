/**
 * Importa los datos de la cuenta legacy u1 a una cuenta Auth ya existente.
 * Seguro por defecto: solo muestra un resumen. Para escribir, añade --apply.
 * No importa los perfiles/hooks de demostración de otras cuentas ni el newsletter
 * de muestra (sus titulares no son una fuente vigente).
 */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const envFile = path.resolve('.env');
try {
  const raw = await readFile(envFile, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
} catch (e) { if (e.code !== 'ENOENT') throw e; }

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CREATORBRAIN_MIGRATION_USER_ID } = process.env;
const apply = process.argv.includes('--apply');
const legacyUserId = process.env.CREATORBRAIN_LEGACY_USER_ID || 'u1';
const db = JSON.parse(await readFile(path.resolve('data/db.json'), 'utf8'));

function stableUuid(namespace, legacyId) {
  const hex = createHash('sha1').update(`creatorbrain:${namespace}:${legacyId}`).digest('hex').slice(0, 32).split('');
  hex[12] = '5';
  hex[16] = ((parseInt(hex[16], 16) & 3) | 8).toString(16);
  const s = hex.join('');
  return `${s.slice(0,8)}-${s.slice(8,12)}-${s.slice(12,16)}-${s.slice(16,20)}-${s.slice(20)}`;
}
const uid = CREATORBRAIN_MIGRATION_USER_ID;
const id = (kind, oldId) => stableUuid(kind, oldId);
const own = (rows, field = 'usuarioId') => rows.filter(x => x[field] === legacyUserId);
const ownHooks = db.hooks.filter(h => h.autorId === legacyUserId);
const hookIds = new Set(ownHooks.map(h => h.id));
const ownGoals = own(db.objetivos);
const goalIds = new Set(ownGoals.map(g => g.id));
const ownNotes = own(db.ideas_notas);
const noteIds = new Set(ownNotes.map(n => n.id));
const ownPublications = own(db.publicaciones);
const publicationIds = new Set(ownPublications.map(p => p.id));
const ownHookLikes = db.likes.filter(x => x.usuarioId === legacyUserId && hookIds.has(x.hookId));
const ownHookFavorites = db.favoritos.filter(x => x.usuarioId === legacyUserId && hookIds.has(x.hookId));
const ownHookReports = db.reportes_hooks.filter(x => x.usuarioId === legacyUserId && hookIds.has(x.hookId));

const rows = {
  profiles: (() => {
    const p = db.perfiles.find(x => x.id === legacyUserId);
    return p ? [{ id: uid, display_name: p.nombre || '', bio: '', niche: p.nicho || '', social_networks: p.redes || [], posting_frequency: p.frecuencia || '', preferred_language: 'es' }] : [];
  })(),
  goals: ownGoals.map(g => ({ id: id('goal', g.id), user_id: uid, title: g.titulo, metric: g.metrica || '', target_value: String(g.meta ?? ''), deadline: g.plazo || null, total_steps: Number(g.totalPasos || 10), punch_shape: 'circle', created_at: g.creado || new Date().toISOString() })),
  goal_steps: db.pasos_objetivo.filter(p => goalIds.has(p.objetivoId)).map(p => ({ id: id('goal_step', p.id), goal_id: id('goal', p.objetivoId), position: p.posicion, description: `Perforación completada #${p.posicion}`, completed_at: p.fecha || null, created_at: p.fecha || new Date().toISOString() })),
  hooks: ownHooks.map(h => ({ id: id('hook', h.id), author_id: uid, body: h.texto, category: h.categoria, visibility: h.visibilidad === 'publico' ? 'public' : 'private', source: h.origen === 'calendario' ? 'personal' : 'community', is_hidden: Boolean(h.oculto), views: Number(h.vistas || 0), created_at: h.fecha || new Date().toISOString() })),
  hook_likes: ownHookLikes.map(x => ({ user_id: uid, hook_id: id('hook', x.hookId) })),
  hook_favorites: ownHookFavorites.map(x => ({ user_id: uid, hook_id: id('hook', x.hookId) })),
  hook_reports: ownHookReports.map(x => ({ id: id('hook_report', x.id), hook_id: id('hook', x.hookId), reporter_id: uid, reason: x.motivo || 'otro', comment: x.comentario || '', status: ({ pendiente: 'pending', revisado: 'reviewed', descartado: 'dismissed' })[x.estado] || 'pending', created_at: x.fecha || new Date().toISOString() })),
  calendar_events: ownPublications.map(p => ({ id: id('calendar_event', p.id), user_id: uid, title: p.titulo, event_date: p.fecha, format: p.formato || '', platform: p.red || '', tags: p.etiquetas || [], status: ({ programada: 'planned', publicada: 'published', borrador: 'draft' })[p.estado] || 'planned', hook_id: p.hookId && hookIds.has(p.hookId) ? id('hook', p.hookId) : null, created_at: new Date().toISOString() })),
  publication_stats: db.estadisticas.filter(s => publicationIds.has(s.publicacionId)).map(s => ({ event_id: id('calendar_event', s.publicacionId), reach: Number(s.alcance || 0), interactions: Number(s.interacciones || 0), followers_gained: Number(s.seguidores || 0) })),
  brainstorm_notes: ownNotes.map(n => ({ id: id('brainstorm_note', n.id), user_id: uid, body: n.texto, x: Number(n.x ?? 50), y: Number(n.y ?? 50), color: n.color || 'yellow' })),
  brainstorm_threads: db.ideas_hilos.filter(t => noteIds.has(t.a) && noteIds.has(t.b)).map(t => { const [note_a,note_b] = [id('brainstorm_note', t.a), id('brainstorm_note', t.b)].sort(); return { id: id('brainstorm_thread', t.id), user_id: uid, note_a, note_b }; }),
  notifications: own(db.notificaciones).map(n => ({ id: id('notification', n.id), user_id: uid, message: n.aviso, kind: n.tipo || 'general', dedupe_key: n.clave || null, is_read: Boolean(n.leido), created_at: n.fecha || new Date().toISOString() })),
  user_activity: own(db.actividad).map((a, i) => ({ id: id('activity', `${legacyUserId}-${i}-${a.fecha}`), user_id: uid, section: a.seccion, filters: a.filtros || {}, created_at: a.fecha || new Date().toISOString() })),
};

const total = Object.values(rows).reduce((n, a) => n + a.length, 0);
console.log(`\nCreatorBrain · ${apply ? 'MODO IMPORTACIÓN' : 'VISTA PREVIA (sin cambios)'}\n`);
console.log(`Cuenta legacy: ${legacyUserId}`);
console.log(`Cuenta Supabase destino: ${uid || '(falta CREATORBRAIN_MIGRATION_USER_ID)'}`);
for (const [table, data] of Object.entries(rows)) console.log(`${table.padEnd(22)} ${data.length}`);
console.log(`TOTAL                  ${total}`);
const skippedFavorites = db.favoritos.filter(x => x.usuarioId === legacyUserId && !hookIds.has(x.hookId)).length;
const skippedLikes = db.likes.filter(x => x.usuarioId === legacyUserId && !hookIds.has(x.hookId)).length;
console.log(`\nNo se importan perfiles/hooks de otras cuentas demo ni noticias antiguas. Favoritos demo omitidos: ${skippedFavorites}; likes demo omitidos: ${skippedLikes}.`);
if (!apply) {
  console.log('\nNo se escribió nada. Revisa el resumen. Para importar, configura las variables requeridas y ejecuta: node scripts/migrate-json-to-supabase.js --apply');
  process.exit(0);
}
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !uid) {
  console.error('\nFaltan SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY o CREATORBRAIN_MIGRATION_USER_ID. No se realizó ninguna escritura.');
  process.exit(1);
}
const baseUrl = SUPABASE_URL.replace(/\/$/, '');
const headers = { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' };
const accountResponse = await fetch(`${baseUrl}/auth/v1/admin/users/${encodeURIComponent(uid)}`, { headers });
if (!accountResponse.ok) throw new Error(`No se encontró la cuenta Auth destino o falta permiso admin (${accountResponse.status}). ${await accountResponse.text()}`);
const order = ['profiles','goals','goal_steps','hooks','hook_likes','hook_favorites','hook_reports','calendar_events','publication_stats','brainstorm_notes','brainstorm_threads','notifications','user_activity'];
const conflicts = { profiles: 'id', goals: 'id', goal_steps: 'id', hooks: 'id', hook_likes: 'user_id,hook_id', hook_favorites: 'user_id,hook_id', hook_reports: 'id', calendar_events: 'id', publication_stats: 'event_id', brainstorm_notes: 'id', brainstorm_threads: 'id', notifications: 'id', user_activity: 'id' };
for (const table of order) {
  if (!rows[table].length) continue;
  const endpoint = `${baseUrl}/rest/v1/${table}?on_conflict=${encodeURIComponent(conflicts[table])}`;
  const payloads = table === 'goal_steps'
    ? [...rows[table]].sort((a,b) => a.goal_id.localeCompare(b.goal_id) || a.position - b.position).map(row => [row])
    : [rows[table]];
  for (const payload of payloads) {
    const response = await fetch(endpoint, { method: 'POST', headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(payload) });
    if (!response.ok) throw new Error(`Error importando ${table} (${response.status}): ${await response.text()}`);
  }
  console.log(`✓ ${table}: ${rows[table].length} registros`);
}
console.log('\nImportación terminada. Conserva data/db.json como respaldo hasta verificar cada módulo en la aplicación.');
