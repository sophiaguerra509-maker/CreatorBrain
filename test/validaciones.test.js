import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validarTextoObligatorio,
  validarEntero,
  validarOpcion,
  validarFechaISO,
  normalizarTexto,
} from '../lib/validaciones.js';

test('los textos obligatorios rechazan vacíos y respetan el máximo', () => {
  assert.equal(validarTextoObligatorio('  Sophia  ', 'nombre', 20), 'Sophia');
  assert.throws(() => validarTextoObligatorio('   ', 'nombre', 20), { status: 400 });
  assert.throws(() => validarTextoObligatorio('x'.repeat(21), 'nombre', 20), { status: 400 });
});

test('los enteros rechazan campos vacíos, letras, decimales y valores fuera de rango', () => {
  assert.equal(validarEntero('6', 'pasos', 3, 12), 6);
  for (const invalid of ['', '   ', 'seis', '6.5', null, true, 13, -1]) {
    assert.throws(() => validarEntero(invalid, 'pasos', 3, 12), { status: 400 });
  }
});

test('las fechas ISO validan calendario real y años bisiestos', () => {
  assert.equal(validarFechaISO('2028-02-29', 'plazo'), '2028-02-29');
  assert.throws(() => validarFechaISO('2027-02-29', 'plazo'), { status: 400 });
  assert.throws(() => validarFechaISO('2026-04-31', 'plazo'), { status: 400 });
  assert.throws(() => validarFechaISO('2026-13-01', 'plazo'), { status: 400 });
});

test('las opciones solo aceptan valores permitidos y la normalización ignora acentos', () => {
  assert.equal(validarOpcion('TikTok', ['TikTok', 'Instagram'], 'Red'), 'TikTok');
  assert.throws(() => validarOpcion('X', ['TikTok', 'Instagram'], 'Red'), { status: 400 });
  assert.equal(normalizarTexto('  CÓMO   CREAR  '), 'como crear');
});
