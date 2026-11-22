import { normalizeSupabaseUrl } from './supabase-url.js';

/** Cliente PostgREST por petición. Usa siempre el access token del usuario para que RLS se aplique. */
export class SupabaseRest {
  constructor({ url, anonKey, accessToken, fetchImpl = fetch }) {
    this.base = normalizeSupabaseUrl(url);
    this.anonKey = String(anonKey || '');
    this.accessToken = String(accessToken || '');
    this.fetchImpl = fetchImpl;
    if (!this.base || !this.anonKey || !this.accessToken) throw new Error('Falta la configuración o la sesión autenticada de Supabase.');
  }

  async request(tableOrRpc, { method = 'GET', query = {}, body, prefer = 'return=representation', rpc = false } = {}) {
    const path = rpc ? `/rest/v1/rpc/${tableOrRpc}` : `/rest/v1/${tableOrRpc}`;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) params.set(key, String(value));
    }
    const suffix = params.size ? `?${params}` : '';
    const headers = {
      apikey: this.anonKey,
      Authorization: `Bearer ${this.accessToken}`,
      Accept: 'application/json',
      Prefer: prefer,
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await this.fetchImpl(`${this.base}${path}${suffix}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const raw = await response.text();
    let data = null;
    if (raw) { try { data = JSON.parse(raw); } catch { data = raw; } }
    if (!response.ok) {
      const error = new Error(data?.message || data?.details || data?.hint || `Supabase respondió ${response.status}.`);
      error.status = response.status;
      error.code = data?.code || null;
      throw error;
    }
    return data;
  }

  select(table, query) { return this.request(table, { query, method: 'GET' }); }
  insert(table, rows, prefer = 'return=representation') { return this.request(table, { method: 'POST', body: rows, prefer }); }
  upsert(table, rows, onConflict, prefer = 'resolution=merge-duplicates,return=representation') {
    return this.request(table, { method: 'POST', query: { on_conflict: onConflict }, body: rows, prefer });
  }
  update(table, query, patch) { return this.request(table, { method: 'PATCH', query, body: patch, prefer: 'return=representation' }); }
  delete(table, query) { return this.request(table, { method: 'DELETE', query, prefer: 'return=representation' }); }
  rpc(name, args = {}) { return this.request(name, { method: 'POST', body: args, rpc: true, prefer: 'return=representation' }); }

  async storageUpload(bucket, objectPath, bytes, contentType) {
    const safePath = String(objectPath).split('/').map(encodeURIComponent).join('/');
    const response = await this.fetchImpl(`${this.base}/storage/v1/object/${encodeURIComponent(bucket)}/${safePath}`, {
      method: 'POST',
      headers: { apikey: this.anonKey, Authorization: `Bearer ${this.accessToken}`, 'Content-Type': contentType, 'x-upsert': 'true' },
      body: bytes,
      signal: AbortSignal.timeout(20000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(data.message || `Storage respondió ${response.status}.`); error.status = response.status; throw error; }
    return data;
  }

  async storageRemove(bucket, objectPaths) {
    const response = await this.fetchImpl(`${this.base}/storage/v1/object/${encodeURIComponent(bucket)}`, {
      method: 'DELETE',
      headers: { apikey: this.anonKey, Authorization: `Bearer ${this.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: Array.isArray(objectPaths) ? objectPaths : [objectPaths] }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(data.message || `Storage respondió ${response.status}.`); error.status = response.status; throw error; }
    return data;
  }

  async storageSignedUrl(bucket, objectPath, expiresIn = 3600) {
    const safePath = String(objectPath).split('/').map(encodeURIComponent).join('/');
    const response = await this.fetchImpl(`${this.base}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${safePath}`, {
      method: 'POST',
      headers: { apikey: this.anonKey, Authorization: `Bearer ${this.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn }),
      signal: AbortSignal.timeout(12000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(data.message || `Storage respondió ${response.status}.`); error.status = response.status; throw error; }
    const signed = data.signedURL || data.signedUrl;
    return signed?.startsWith('http') ? signed : signed?.startsWith('/storage/v1/') ? `${this.base}${signed}` : `${this.base}/storage/v1${signed || ''}`;
  }
}
