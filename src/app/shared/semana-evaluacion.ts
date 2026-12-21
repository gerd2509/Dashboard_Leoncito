/**
 * Semana de evaluación Realzza (misma regla que `_ruge.js` del servidor): de lunes a sábado.
 * Si un feriado cae en esos días, no se cuenta y la semana se extiende hasta el domingo.
 */
export const FERIADOS_EVALUACION = ['2026-12-25', '2027-01-01'];

const sumar = (iso: string, n: number): string => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Días que cuentan en la semana que empieza en `lunes` (aaaa-mm-dd). */
export function diasSemanaEvaluacion(lunes: string): string[] {
  const dias = [0, 1, 2, 3, 4, 5].map(i => sumar(lunes, i)).filter(d => !FERIADOS_EVALUACION.includes(d));
  if (dias.length < 6) dias.push(sumar(lunes, 6));
  return dias;
}

/** Último día para evaluar: el sábado, o el domingo si la semana tuvo feriado. */
export function ultimoDiaEvaluacion(lunes: string): string {
  return diasSemanaEvaluacion(lunes).at(-1)!;
}

/** 'sábado' o 'domingo' (para textos como "Vence el sábado"). */
export function nombreDia(iso: string): string {
  return ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][new Date(`${iso}T12:00:00Z`).getUTCDay()];
}

/** Letra del día para la grilla: L M X J V S D. */
export function letraDia(iso: string): string {
  return ['D', 'L', 'M', 'X', 'J', 'V', 'S'][new Date(`${iso}T12:00:00Z`).getUTCDay()];
}
