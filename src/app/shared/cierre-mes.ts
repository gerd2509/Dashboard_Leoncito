/**
 * Regla "al cierre del mes" (un mes cerrado NUNCA cambia), también al pasar de un año a otro:
 *  · La venta suma en su mes de VENTA (CV) aunque después se anule.
 *  · La nota de crédito / incautación resta en su mes de AFECTACIÓN (AF).
 *  · N° de operaciones/motos: no cuenta la anulada dentro del MISMO mes de la venta, ni la
 *    refacturación de una NC de un mes anterior (la operación ya contó con la original).
 */
const texto = (e: any): string => (e ?? '').toString().toUpperCase();

/** Nota de crédito o incautación: resta monto en su mes de afectación. */
export function esReductora(estado: any): boolean {
  const e = texto(estado);
  return e.includes('NOTA DE') || e.includes('INCAUTAC');
}

function esAnulada(estado: any): boolean {
  const e = texto(estado);
  return esReductora(e) || e.includes('ERROR DEL SISTEMA') || e.includes('MORAS MAL COBRADAS') || e.includes('ANULAD');
}

/** ¿La anulación cae en el mismo mes de la venta? (sin fecha de afectación = mismo mes). */
export function afectadaMismoMes(r: any): boolean {
  if (!+r.anio_af || !+r.mes_af) return true;
  return +r.anio_af === +r.anio_cv && +r.mes_af === +r.mes_cv;
}

/** ¿La fila cuenta como operación (o moto) de su mes de venta? */
export function cuentaOperacion(r: any): boolean {
  if (r.es_refacturacion) return false;
  return !(esAnulada(r.estado_venta) && afectadaMismoMes(r));
}

/** Quita filas repetidas: una venta que cruza de año llega al pedir cualquiera de los dos. */
export function sinRepetidas<T extends { codigo_cv?: any }>(filas: T[]): T[] {
  const vistos = new Set<string>();
  return filas.filter(f => {
    const k = (f.codigo_cv ?? '').toString().trim();
    if (!k) return true;
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}
