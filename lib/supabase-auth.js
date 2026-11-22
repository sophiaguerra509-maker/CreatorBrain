import { normalizeSupabaseUrl } from './supabase-url.js';

/** Cliente mínimo de Supabase Auth para el servidor Node (sin exponer tokens al navegador). */
export function createSupabaseAuth({ url, anonKey, fetchImpl = fetch }) {
  const base = normalizeSupabaseUrl(url);
  const key = String(anonKey || '');
  const configured = Boolean(base && key);

  async function request(path, { method = 'GET', body, accessToken } = {}) {
    if (!configured) throw new Error('Supabase Auth no está configurado.');
    const headers = { apikey: key, Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const response = await fetchImpl(`${base}/auth/v1${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.msg || data.message || data.error_description || data.error || 'No se pudo completar la operación de autenticación.');
      error.status = response.status;
      error.code = data.code || data.error_code || null;
      throw error;
    }
    return data;
  }

  return {
    configured,
    signUp: (email, password, displayName, redirectTo) => request(`/signup?redirect_to=${encodeURIComponent(redirectTo)}`, { method: 'POST', body: { email, password, data: { display_name: displayName } } }),
    signIn: (email, password) => request('/token?grant_type=password', { method: 'POST', body: { email, password } }),
    refresh: (refreshToken) => request('/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: refreshToken } }),
    getUser: (accessToken) => request('/user', { accessToken }),
    updatePassword: (accessToken, password) => request('/user', { method: 'PUT', accessToken, body: { password } }),
    signOut: (accessToken) => request('/logout', { method: 'POST', accessToken }),
    recover: (email, redirectTo) => request(`/recover?redirect_to=${encodeURIComponent(redirectTo)}`, { method: 'POST', body: { email } }),
  };
}
