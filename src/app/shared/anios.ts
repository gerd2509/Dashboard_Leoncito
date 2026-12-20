/** Años para los selectores: desde 2025 hasta el año en curso (se amplía solo cada enero). */
export function aniosDisponibles(desde = 2025): number[] {
  const hasta = Math.max(desde, new Date().getFullYear());
  return Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);
}
