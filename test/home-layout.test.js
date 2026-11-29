import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const inicio = await readFile(new URL('../public/js/views/inicio.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../public/css/styles.css', import.meta.url), 'utf8');

test('Inicio distribuye las tarjetas en una cuadrícula con centro de notificaciones', () => {
  for (const area of ['home-objective', 'home-calendar', 'home-notifications', 'home-hooks', 'home-trends']) {
    assert.match(inicio, new RegExp(`class="paper [^"]*${area}`));
  }
  assert.match(inicio, /resumen\.notificaciones\.slice\(0, 4\)/);
  assert.doesNotMatch(inicio, /Ver centro completo|data-open-notifications/);
  assert.match(css, /grid-template-areas:\s*"objective calendar notifications"\s*"hooks hooks trends"/);
  assert.match(css, /grid-template-areas:\s*"objective calendar"\s*"hooks hooks"\s*"trends notifications"/);
});
