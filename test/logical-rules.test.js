import test from 'node:test';
import assert from 'node:assert/strict';
import { avanceObjetivo } from '../lib/recomendaciones.js';
import { readFile } from 'node:fs/promises';

test('el porcentaje de Punch Card no supera 100% y evita división entre cero', () => {
  const db = { pasos_objetivo: [
    { objetivoId: 'goal-1' }, { objetivoId: 'goal-1' }, { objetivoId: 'goal-1' },
    { objetivoId: 'goal-1' }, { objetivoId: 'goal-2' },
  ] };
  assert.deepEqual(avanceObjetivo(db, { id: 'goal-1', totalPasos: 3 }), { pasos: 3, porcentaje: 100 });
  assert.deepEqual(avanceObjetivo(db, { id: 'goal-2', totalPasos: 0 }), { pasos: 1, porcentaje: 100 });
});

test('el centro de notificaciones importa la función que formatea las fechas', async () => {
  const source = await readFile(new URL('../public/js/views/inicio.js', import.meta.url), 'utf8');
  assert.match(source, /import\s*\{[^}]*fechaCorta[^}]*\}\s*from\s*["']\.\.\/ui\.js["']/);
  assert.match(source, /fechaCorta\(n\.fecha\)/);
});

test('el servidor limita concurrencia RSS y aplica enfriamiento si la fuente falla', async () => {
  const source = await readFile(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(source, /Math\.min\(6, tareas\.length\)/);
  assert.match(source, /edadCache < 5 \* 60_000/);
});
