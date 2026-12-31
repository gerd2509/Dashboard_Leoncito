/**
 * Incentivos por moto de los aliados EFECTIVA y ALFIN (vendedores Realzza, Mi Panel).
 *
 *  · EFECTIVA (dealers): por moto, según el MAF (monto de la moto):
 *      ≥ 4,000 → S/ 50 · ≥ 6,000 → S/ 70 · ≥ 9,000 → S/ 100 (menos de 4,000 no paga).
 *  · ALFIN (Credi Altoque): solo motos con MAF mayor a 3,000, por orden de venta en el mes:
 *      1ª moto S/ 150 (100 + 50) · 2ª S/ 100 · desde la 3ª, S/ 170 cada una.
 */

export const TRAMOS_EFECTIVA: readonly { desde: number; pago: number }[] = [
  { desde: 9000, pago: 100 },
  { desde: 6000, pago: 70 },
  { desde: 4000, pago: 50 },
];
export const ALFIN_MAF_MIN = 3000;

/** Pago de UNA moto Efectiva según su MAF. */
export function pagoMotoEfectiva(maf: number): number {
  const m = Number(maf) || 0;
  return TRAMOS_EFECTIVA.find(t => m >= t.desde)?.pago ?? 0;
}

/** Pago de la moto Alfin número `n` del mes (1 = primera). */
export function pagoMotoAlfin(n: number): number {
  if (n <= 0) return 0;
  if (n === 1) return 150;
  if (n === 2) return 100;
  return 170;
}

/** Pago total por `cantidad` motos Alfin (con MAF > 3,000) en el mes. */
export function pagoAlfin(cantidad: number): number {
  let s = 0;
  for (let i = 1; i <= Math.max(0, Math.floor(cantidad)); i++) s += pagoMotoAlfin(i);
  return s;
}

export interface ResumenEfectiva { motos: number; pago: number; porTramo: { desde: number; pago: number; n: number }[]; sinIncentivo: number; }
export interface ResumenAlfin { motos: number; pago: number; sinIncentivo: number; }

/** Resumen Efectiva a partir de los MAF de las motos del mes. */
export function resumenEfectiva(mafs: number[]): ResumenEfectiva {
  const porTramo = TRAMOS_EFECTIVA.map(t => ({ ...t, n: 0 }));
  let pago = 0, sinIncentivo = 0;
  for (const maf of mafs) {
    const p = pagoMotoEfectiva(maf);
    if (!p) { sinIncentivo++; continue; }
    pago += p;
    porTramo.find(t => t.pago === p)!.n++;
  }
  return { motos: mafs.length, pago, porTramo, sinIncentivo };
}

/** Resumen Alfin a partir de los MAF de las motos del mes (solo cuentan las de MAF > 3,000). */
export function resumenAlfin(mafs: number[]): ResumenAlfin {
  const validas = mafs.filter(m => (Number(m) || 0) > ALFIN_MAF_MIN).length;
  return { motos: validas, pago: pagoAlfin(validas), sinIncentivo: mafs.length - validas };
}
