import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSupabaseUrl } from '../lib/supabase-url.js';

test('keeps a project root URL unchanged', () => {
  assert.equal(normalizeSupabaseUrl('https://abc123.supabase.co'), 'https://abc123.supabase.co');
});
test('removes an accidentally copied REST endpoint suffix', () => {
  assert.equal(normalizeSupabaseUrl('https://abc123.supabase.co/rest/v1'), 'https://abc123.supabase.co');
});
test('removes an accidentally copied Auth endpoint suffix', () => {
  assert.equal(normalizeSupabaseUrl('https://abc123.supabase.co/auth/v1/'), 'https://abc123.supabase.co');
});
test('rejects invalid project URLs with a clear message', () => {
  assert.throws(() => normalizeSupabaseUrl('not-a-url'), /SUPABASE_URL no es válida/);
});
