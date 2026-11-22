import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupabaseAuth } from '../lib/supabase-auth.js';

test('Supabase Auth construye login con email y password sin exponer la clave en URL', async () => {
  let call;
  const auth = createSupabaseAuth({
    url: 'https://example.supabase.co/', anonKey: 'publishable-test',
    fetchImpl: async (url, options) => {
      call = { url, options };
      return new Response(JSON.stringify({ access_token: 'access', refresh_token: 'refresh', user: { id: 'user-1' } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  });
  const result = await auth.signIn('creator@example.com', 'password with spaces');
  assert.equal(call.url, 'https://example.supabase.co/auth/v1/token?grant_type=password');
  assert.equal(call.options.headers.apikey, 'publishable-test');
  assert.deepEqual(JSON.parse(call.options.body), { email: 'creator@example.com', password: 'password with spaces' });
  assert.equal(result.access_token, 'access');
});

test('Supabase Auth envía el access token solo como Authorization al consultar usuario', async () => {
  let call;
  const auth = createSupabaseAuth({
    url: 'https://example.supabase.co', anonKey: 'publishable-test',
    fetchImpl: async (url, options) => {
      call = { url, options };
      return new Response(JSON.stringify({ id: 'user-1', email: 'creator@example.com' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  });
  const user = await auth.getUser('access-secret');
  assert.equal(call.url, 'https://example.supabase.co/auth/v1/user');
  assert.equal(call.options.headers.Authorization, 'Bearer access-secret');
  assert.equal(user.id, 'user-1');
});

test('Supabase Auth devuelve error tipado cuando el proveedor rechaza credenciales', async () => {
  const auth = createSupabaseAuth({
    url: 'https://example.supabase.co', anonKey: 'publishable-test',
    fetchImpl: async () => new Response(JSON.stringify({ message: 'Invalid login credentials' }), { status: 400, headers: { 'Content-Type': 'application/json' } }),
  });
  await assert.rejects(() => auth.signIn('a@b.com', 'wrongpass'), error => error.status === 400);
});

test('Supabase Auth dirige confirmación de correo al callback de CreatorBrain', async () => {
  let call;
  const auth = createSupabaseAuth({
    url: 'https://example.supabase.co', anonKey: 'publishable-test',
    fetchImpl: async (url, options) => {
      call = { url, options };
      return new Response(JSON.stringify({ user: { id: 'user-1' } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  });
  await auth.signUp('creator@example.com', 'password-123', 'Creator', 'https://creatorbrain.app/auth-callback.html');
  assert.equal(call.url, 'https://example.supabase.co/auth/v1/signup?redirect_to=https%3A%2F%2Fcreatorbrain.app%2Fauth-callback.html');
});
