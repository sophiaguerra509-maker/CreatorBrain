/** Cálculos compartidos de avance para el sistema de objetivos SMART. */
export function avanceObjetivo(baseDatos, objetivo) {
  const totalPasos = Number.isInteger(Number(objetivo.totalPasos)) && Number(objetivo.totalPasos) > 0
    ? Number(objetivo.totalPasos)
    : 1;
  const pasosCompletados = Math.min(
    totalPasos,
    baseDatos.pasos_objetivo.filter((paso) => paso.objetivoId === objetivo.id).length,
  );

  return {
    pasos: pasosCompletados,
    porcentaje: Math.min(100, Math.round((pasosCompletados / totalPasos) * 100)),
  };
}
