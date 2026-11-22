import test from 'node:test';
import assert from 'node:assert/strict';
import { handleSupabaseApi } from '../lib/supabase-api.js';

test('Supabase rechaza filtros de calendario con fechas imposibles o invertidas antes de consultar', async () => {
  const context = { user: { id: 'user-test' }, supabase: {} };
  await assert.rejects(
    handleSupabaseApi('GET', '/api/publicaciones', {}, new URLSearchParams('desde=2026-02-31'), context),
    (error) => error.status === 400 && /fecha inicial/.test(error.message),
  );
  await assert.rejects(
    handleSupabaseApi('GET', '/api/publicaciones', {}, new URLSearchParams('desde=2026-12-20&hasta=2026-12-01'), context),
    (error) => error.status === 400 && /posterior/.test(error.message),
  );
});
