import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGoalPlan } from '../lib/goal-steps.js';

test('valida y normaliza los pasos escritos para una Punch Card', () => {
  assert.deepEqual(validateGoalPlan([' Investigar audiencia ', 'Crear calendario', 'Publicar'], 3), ['Investigar audiencia', 'Crear calendario', 'Publicar']);
});

test('rechaza una cantidad de pasos distinta al número de perforaciones', () => {
  assert.throws(() => validateGoalPlan(['Uno', 'Dos'], 3), /exactamente 3 pasos/);
});

test('rechaza pasos vacíos y descripciones demasiado largas', () => {
  assert.throws(() => validateGoalPlan(['Uno', '', 'Tres'], 3), /No dejes pasos vacíos/);
  assert.throws(() => validateGoalPlan(['x'.repeat(121), 'Dos', 'Tres'], 3), /120 caracteres/);
});
