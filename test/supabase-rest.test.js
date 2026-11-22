import test from 'node:test';
import assert from 'node:assert/strict';
import { SupabaseRest } from '../lib/supabase-rest.js';

test('PostgREST usa el access token del usuario y filtros codificados', async () => {
  let call;
  const db = new SupabaseRest({
    url: 'https://example.supabase.co/', anonKey: 'publishable', accessToken: 'user-access-token',
    fetchImpl: async (url, options) => {
      call = { url, options };
      return new Response(JSON.stringify([{ id: 'g1' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  });
  const result = await db.select('goals', { select: '*', user_id: 'eq.abc-123', order: 'created_at.desc' });
  assert.match(call.url, /^https:\/\/example\.supabase\.co\/rest\/v1\/goals\?/);
  assert.equal(call.options.headers.Authorization, 'Bearer user-access-token');
  assert.equal(call.options.headers.apikey, 'publishable');
  assert.equal(result[0].id, 'g1');
});

test('PostgREST serializa inserciones y solicita la fila creada', async () => {
  let call;
  const db = new SupabaseRest({
    url: 'https://example.supabase.co', anonKey: 'publishable', accessToken: 'user-token',
    fetchImpl: async (url, options) => {
      call = { url, options };
      return new Response(JSON.stringify([{ id: 'note-1' }]), { status: 201, headers: { 'Content-Type': 'application/json' } });
    },
  });
  const result = await db.insert('brainstorm_notes', { body: 'Idea', user_id: 'user-1' });
  assert.equal(call.options.method, 'POST');
  assert.deepEqual(JSON.parse(call.options.body), { body: 'Idea', user_id: 'user-1' });
  assert.equal(call.options.headers.Prefer, 'return=representation');
  assert.equal(result[0].id, 'note-1');
});

test('PostgREST rechaza la construcción sin sesión autenticada', () => {
  assert.throws(() => new SupabaseRest({ url: 'https://example.supabase.co', anonKey: 'publishable' }));
});
