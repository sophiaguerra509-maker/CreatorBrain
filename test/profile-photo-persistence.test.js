import test from 'node:test';
import assert from 'node:assert/strict';
import { SupabaseRest } from '../lib/supabase-rest.js';
import { handleSupabaseApi } from '../lib/supabase-api.js';

test('el ID Card guarda la foto en Storage y recupera una URL firmada al volver a cargar el perfil', async () => {
  const userId = '00000000-0000-4000-8000-000000000099';
  let profile = null;
  let uploaded = false;
  let signedCount = 0;
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname.startsWith('/storage/v1/object/profile-photos/')) {
      uploaded = true;
      return new Response(JSON.stringify({ Key: `${userId}/avatar.png` }), { status: 200 });
    }
    if (url.pathname === '/storage/v1/object/sign/profile-photos/' + userId + '/avatar.png') {
      signedCount += 1;
      return new Response(JSON.stringify({ signedURL: `/object/sign/profile-photos/${userId}/avatar.png?token=photo-${signedCount}` }), { status: 200 });
    }
    if (url.pathname === '/rest/v1/profiles' && init.method === 'GET') {
      return new Response(JSON.stringify(profile ? [profile] : []), { status: 200 });
    }
    if (url.pathname === '/rest/v1/profiles' && init.method === 'POST') {
      const body = JSON.parse(init.body);
      profile = { ...body, id: userId };
      return new Response(JSON.stringify([profile]), { status: 201 });
    }
    return new Response(JSON.stringify({ message: `Unexpected ${init.method || 'GET'} ${url.pathname}` }), { status: 404 });
  };
  const db = new SupabaseRest({ url: 'https://creatorbrain-test.supabase.co', anonKey: 'test-key', accessToken: 'test-token', fetchImpl });
  const ctx = { supabase: db, user: { id: userId, displayName: 'Sophia', email: 'sophia@example.test' } };
  const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pWQAAAAASUVORK5CYII=';
  const saved = await handleSupabaseApi('PUT', '/api/perfil', {
    nombre: 'Sophia', nicho: 'Cocina', frecuencia: '3 veces por semana', redes: ['Instagram'], foto: photo,
  }, new URLSearchParams(), ctx);
  assert.equal(uploaded, true);
  assert.equal(profile.avatar_path, `${userId}/avatar.png`);
  assert.match(saved.foto, /token=photo-1$/);
  const reloaded = await handleSupabaseApi('GET', '/api/perfil', {}, new URLSearchParams(), ctx);
  assert.match(reloaded.foto, /token=photo-2$/);
  assert.equal(signedCount, 2);
});
