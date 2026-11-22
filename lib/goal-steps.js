export function validateGoalPlan(raw, totalSteps) {
  if (!Array.isArray(raw)) throw new Error('Escribe los pasos de tu objetivo, uno por línea.');
  const steps = raw.map((value) => typeof value === 'string' ? value.trim() : '');
  if (steps.length !== Number(totalSteps)) {
    throw new Error(`Escribe exactamente ${totalSteps} pasos para que coincidan con las perforaciones.`);
  }
  if (steps.some((step) => !step)) throw new Error('No dejes pasos vacíos. Escribe uno en cada línea.');
  if (steps.some((step) => step.length > 120)) throw new Error('Cada paso admite un máximo de 120 caracteres.');
  return steps;
}
