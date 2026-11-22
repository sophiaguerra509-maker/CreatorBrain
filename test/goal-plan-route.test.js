import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('el servidor registra PUT /api/objetivos/:id/plan antes de delegar al backend Supabase', async () => {
  const source = await readFile(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(source, /route\("PUT",\s*"\/api\/objetivos\/:id\/plan"/);
  assert.match(source, /const result = await handleSupabaseApi\(req\.method, url\.pathname/);
});
