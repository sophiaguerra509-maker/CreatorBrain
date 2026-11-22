/** Normaliza la URL raíz del proyecto Supabase aunque se haya copiado por error
 * una URL de endpoint como ...supabase.co/rest/v1 o .../auth/v1.
 */
export function normalizeSupabaseUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  let parsed;
  try { parsed = new URL(raw); }
  catch { throw new Error('SUPABASE_URL no es válida. Usa la URL raíz del proyecto, por ejemplo https://tu-proyecto.supabase.co.'); }
  if (!['https:', 'http:'].includes(parsed.protocol)) {
    throw new Error('SUPABASE_URL debe comenzar con https:// (o http:// solo para pruebas locales).');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('SUPABASE_URL debe ser únicamente la URL raíz del proyecto, sin credenciales, parámetros ni fragmentos.');
  }
  let pathname = parsed.pathname.replace(/\/+$/, '');
  const knownSuffixes = ['/rest/v1', '/auth/v1', '/storage/v1', '/realtime/v1'];
  for (const suffix of knownSuffixes) {
    if (pathname.toLowerCase().endsWith(suffix)) {
      pathname = pathname.slice(0, -suffix.length).replace(/\/+$/, '');
      break;
    }
  }
  parsed.pathname = pathname || '/';
  return parsed.toString().replace(/\/$/, '');
}
