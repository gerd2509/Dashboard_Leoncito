import { ASESORES_CALL_CENTER_CARTERA } from './asesores';
import { esSedeRealzza, tiendaDeSedeRealzza } from './canal-usuario';

/**
 * FÓRMULA ÚNICA de bonos Realzza. La usan Ventas Realzza (tabla "Proyección de bonos por
 * vendedor") y Pago de Bonos: así los dos módulos SIEMPRE dan lo mismo. Si cambia una
 * regla, se cambia AQUÍ y en ningún otro lado.
 *
 * Reglas (mes cerrado nunca cambia):
 *  • Una venta cuenta en su mes de VENTA a valor pleno, aunque después se anule (congelada).
 *  • La NC / incautación resta en su mes de AFECTACIÓN (sin AF registrado → mes de la venta).
 *    NC del mismo mes de la venta = se anulan (0). NC de una venta de un mes anterior (ya
 *    pagada) → resta ahora, sea refacturación o no.
 *  • Venta en OTRA tienda Realzza: suma/resta (venta y su NC, con las mismas reglas) al
 *    COMISIONABLE del asesor, no al cierre de la tienda.
 *  • Venta "sin derivación" (no CALL, no extranjero, sin atribución manual): suma al cierre
 *    de la tienda, NO al asesor.
 *  • Fila CALL: Patricia siempre; las 6 de Call Center hasta oct-2026; y toda venta con
 *    tipo base CALL. Fila BRILLA: el grupo Brilla. La fila CALL suma al cierre pero su bono
 *    NO se paga en Realzza: se paga en la sección Call (bonoDeFilaRz).
 *  • Cierre de la tienda = todo lo vendido físicamente en ella − sus NC del período
 *    (= KPI "Monto real ventas" de Ventas Realzza).
 */

export type TiendaRz = 'REALZZA' | 'REALZZA PIURA' | 'REALZZA LIMA';
export const TIENDAS_RZ: TiendaRz[] = ['REALZZA', 'REALZZA PIURA', 'REALZZA LIMA'];

/** Una fila de venta (o NC) normalizada para el cálculo de bonos. */
export interface VentaBonoRz {
  vendedor: string;     // nombre completo en mayúsculas
  tipoBase: string;
  tienda: TiendaRz;     // tienda FÍSICA (etiqueta de la venta)
  monto: number;        // valor absoluto
  esVenta: boolean;     // monto original > 0 (cuenta como venta en su mes)
  esNC: boolean;        // NOTA DE CRÉDITO / INCAUTACIÓN
  fechaCv: Date;
  fechaAf: Date | null; // fecha de afectación (null → se usa fechaCv)
  orfana: boolean;      // sin derivación → no comisiona
}

export interface FilaBonoRz {
  clave: string;        // 'CALL' | 'BRILLA' | nombre completo
  ventas: number;       // ventas del período en ESTA tienda (redondeado)
  nc: number;           // NC del período en ESTA tienda (redondeado)
  otras: number;        // neto en otras tiendas (venta − NC) (redondeado)
  otrasDetalle: { tienda: TiendaRz; monto: number }[];
  neto: number;         // ventas − nc + otras = COMISIONABLE
  ops: number;          // n.º de ventas en esta tienda (para el ticket)
}

export interface ResultadoBonosRz {
  filas: FilaBonoRz[];
  /** Cierre de la tienda (lo que muestra el KPI de Ventas Realzza). */
  cierre: { ventas: number; nc: number; neto: number };
  /** Totales de la tabla (exactos, redondeados una sola vez). */
  totales: { ventas: number; nc: number; otras: number; neto: number };
  /** Lo vendido sin derivación (neto) en esta tienda: está en el cierre, no en los asesores. */
  sinDerivacion: number;
}

const GRUPO_BRILLA = new Set([
  'PAIVA ROJAS ANTHONNY RAY AMERICO',
  'SANDOVAL CHAFLOQUE BRISA ALEXANDRA',
  'CASTILLO AGUILAR ANYELA VANESSA',
]);
export const PATRICIA_CALL = 'MORETO DELGADO PATRICIA ESTEFANY';

const esReductora = (estado: any) => {
  const e = (estado || '').toString().trim().toUpperCase();
  return e === 'NOTA DE CRÉDITO' || e === 'NOTA DE CREDITO' || e.includes('INCAUTAC');
};

/** ¿Venta sin derivación que NO comisiona al asesor? (mismo criterio en toda la app). */
export function esOrfanaRz(sinDerivacion: any, extranjero: any, asesorManual: any, tipoBase: any): boolean {
  if (extranjero || asesorManual) return false;
  return !!sinDerivacion && (tipoBase || '').toString().trim().toUpperCase() !== 'CALL';
}

/** Fila de la BD (endpoint /ventas-realzza/modulo) → VentaBonoRz (null si no aplica). */
export function ventaBonoDesdeFila(r: any): VentaBonoRz | null {
  const sede = (r.sede || '').toString();
  if (!esSedeRealzza(sede)) return null;
  const bruto = Number(r.monto_consolidado) || 0;
  const monto = Math.abs(bruto);
  if (!monto) return null;
  const fechaCv = new Date(+r.anio_cv, (+r.mes_cv || 1) - 1, +r.dia_cv || 1);
  const fechaAf = +r.anio_af && +r.mes_af ? new Date(+r.anio_af, +r.mes_af - 1, +r.dia_af || 1) : null;
  const tipoBase = (r.tipo_base || '').toString().trim().toUpperCase();
  return {
    vendedor: (r.vendedor || 'SIN VENDEDOR').toString().trim().toUpperCase(),
    tipoBase, tienda: tiendaDeSedeRealzza(sede), monto, esVenta: bruto > 0, esNC: esReductora(r.estado_venta),
    fechaCv, fechaAf, orfana: esOrfanaRz(r.sin_derivacion, r.extranjero, r.asesor_manual, tipoBase),
  };
}

/** Clave de la fila de bono (antes de acortar el nombre para mostrar). */
export function claveBonoRz(vendedor: string, tipoBase: string, fecha: Date): string {
  const v = (vendedor || '').toString().trim().toUpperCase();
  const antesDelCorteCall = fecha.getFullYear() < 2026 || (fecha.getFullYear() === 2026 && fecha.getMonth() + 1 < 11);
  if (v === PATRICIA_CALL) return 'CALL';
  if (antesDelCorteCall && ASESORES_CALL_CENTER_CARTERA.has(v)) return 'CALL';
  if ((tipoBase || '').toString().trim().toUpperCase() === 'CALL') return 'CALL';
  if (GRUPO_BRILLA.has(v)) return 'BRILLA';
  return v;
}

/** Tienda "dueña" del vendedor (CAP). Las de Call Center se toman como Chiclayo; quien
 *  no está en el CAP se queda en la tienda donde vendió (nunca es "otra tienda"). */
export function tiendaCapRz(vendedor: string, etiqueta: TiendaRz,
                            tiendaDeVendedor: (v: string, fallback: string) => string): TiendaRz {
  if (ASESORES_CALL_CENTER_CARTERA.has(vendedor)) return 'REALZZA';
  return tiendaDeVendedor(vendedor, etiqueta) as TiendaRz;
}

/**
 * Calcula la tabla de bonos de UNA tienda (o 'TODAS') en el rango [desde, hasta].
 * `tiendaDeVendedor` = AsesoresPorTienda.tiendaDeVendedor (CAP).
 */
export function calcularBonosRealzza(ventas: VentaBonoRz[], tienda: TiendaRz | 'TODAS', desde: Date, hasta: Date,
                                     tiendaDeVendedor: (v: string, fallback: string) => string): ResultadoBonosRz {
  const d0 = new Date(desde); d0.setHours(0, 0, 0, 0);
  const d1 = new Date(hasta); d1.setHours(23, 59, 59, 999);
  const enRango = (f: Date) => f >= d0 && f <= d1;
  const todas = tienda === 'TODAS';

  type Acum = { ventas: number; nc: number; otras: Map<TiendaRz, number>; ops: number };
  const m = new Map<string, Acum>();
  const acum = (k: string) => { let a = m.get(k); if (!a) { a = { ventas: 0, nc: 0, otras: new Map(), ops: 0 }; m.set(k, a); } return a; };
  let cV = 0, cNC = 0, orfV = 0, orfNC = 0;

  for (const v of ventas) {
    const ventaEnRango = v.esVenta && enRango(v.fechaCv);
    const ncEnRango = v.esNC && enRango(v.fechaAf ?? v.fechaCv);
    if (!ventaEnRango && !ncEnRango) continue;
    const propia = todas || v.tienda === tienda;
    if (propia) {
      if (ventaEnRango) cV += v.monto;
      if (ncEnRango) cNC += v.monto;
      if (v.orfana) { if (ventaEnRango) orfV += v.monto; if (ncEnRango) orfNC += v.monto; continue; }
      if (ventaEnRango) { const a = acum(claveBonoRz(v.vendedor, v.tipoBase, v.fechaCv)); a.ventas += v.monto; a.ops++; }
      if (ncEnRango) acum(claveBonoRz(v.vendedor, v.tipoBase, v.fechaCv)).nc += v.monto;
    } else {
      // Venta/NC en OTRA tienda de un vendedor de ESTA tienda → solo su comisionable.
      if (v.orfana || tiendaCapRz(v.vendedor, v.tienda, tiendaDeVendedor) !== tienda) continue;
      const a = acum(claveBonoRz(v.vendedor, v.tipoBase, v.fechaCv));
      const delta = (ventaEnRango ? v.monto : 0) - (ncEnRango ? v.monto : 0);
      a.otras.set(v.tienda, (a.otras.get(v.tienda) || 0) + delta);
    }
  }

  const filas: FilaBonoRz[] = [];
  let tV = 0, tNC = 0, tO = 0;
  m.forEach((a, clave) => {
    const otrasRaw = [...a.otras.values()].reduce((s, x) => s + x, 0);
    tV += a.ventas; tNC += a.nc; tO += otrasRaw;
    const ventasR = Math.round(a.ventas), ncR = Math.round(a.nc), otrasR = Math.round(otrasRaw);
    if (!ventasR && !ncR && !otrasR) return;
    filas.push({
      clave, ventas: ventasR, nc: ncR, otras: otrasR, neto: ventasR - ncR + otrasR, ops: a.ops,
      otrasDetalle: [...a.otras.entries()].filter(([, x]) => Math.round(x) !== 0).map(([t, x]) => ({ tienda: t, monto: Math.round(x) })),
    });
  });
  filas.sort((a, b) => b.neto - a.neto);

  const cierre = { ventas: Math.round(cV), nc: Math.round(cNC), neto: Math.round(cV) - Math.round(cNC) };
  const totales = { ventas: Math.round(tV), nc: Math.round(tNC), otras: Math.round(tO), neto: Math.round(tV) - Math.round(tNC) + Math.round(tO) };
  // Sin derivación = lo que completa el cierre (cuadra exacto: cierre = asesores − otras + sin derivación).
  const sinDerivacion = cierre.neto - (totales.neto - totales.otras);
  void orfV; void orfNC;
  return { filas, cierre, totales, sinDerivacion };
}

/** Escalas de bono (iguales para Ventas Realzza y Pago de Bonos). */
const TABLA_CHICLAYO = [
  [150000, 2500], [145000, 2400], [140000, 2300], [135000, 2200], [130000, 2100], [125000, 2000],
  [120000, 1900], [115000, 1800], [110000, 1700], [105000, 1600], [100000, 1500], [95000, 1400],
  [90000, 1300], [85000, 1200], [80000, 1000], [75000, 800], [70000, 650], [65000, 600],
  [60000, 550], [55000, 500], [50000, 450], [45000, 400], [40000, 350], [35000, 300],
  [30000, 250], [25000, 200], [20000, 150], [15000, 100], [10000, 50],
];
const TABLA_PIURA_LIMA = [
  [126000, 1500], [120000, 1400], [114000, 1300], [108000, 1200], [102000, 1100], [96000, 1000],
  [90000, 900], [84000, 700], [78000, 600], [72000, 550], [66000, 500], [60000, 450],
  [54000, 400], [48000, 350], [42000, 300], [36000, 250], [30000, 200], [24000, 150],
  [18000, 100], [12000, 50],
];
export function bonoRealzza(tienda: string, proyeccion: number): number {
  const nueva = tienda === 'REALZZA PIURA' || tienda === 'REALZZA LIMA';
  const tabla = nueva ? TABLA_PIURA_LIMA : TABLA_CHICLAYO;
  if (!proyeccion || proyeccion < (nueva ? 12000 : 10000)) return 0;
  for (const [monto, bono] of tabla) if (proyeccion >= monto) return bono;
  return 0;
}

/** Bono de una fila: la fila CALL NO se paga en Realzza (null) — su bono sale, completo, de
 *  la sección Call (Ventas Call / Pago de Bonos), que ya incluye esas mismas ventas. */
export function bonoDeFilaRz(clave: string, tienda: string, proyeccion: number): number | null {
  return clave === 'CALL' ? null : bonoRealzza(tienda, proyeccion);
}

/**
 * Proyección del mes (misma fórmula en los dos módulos): mes cerrado o rango del mes
 * completo → el neto tal cual; mes en curso → neto / días transcurridos (ayer) × días del mes.
 */
export function proyeccionRealzza(neto: number, desde: Date, hasta: Date, hoy = new Date()): number {
  const base = Math.max(0, neto);
  const esPasado = hasta.getFullYear() < hoy.getFullYear() || (hasta.getFullYear() === hoy.getFullYear() && hasta.getMonth() < hoy.getMonth());
  const diasMesSel = new Date(hasta.getFullYear(), hasta.getMonth() + 1, 0).getDate();
  const mesCompleto = desde.getDate() === 1 && hasta.getDate() === diasMesSel
    && desde.getMonth() === hasta.getMonth() && desde.getFullYear() === hasta.getFullYear();
  if (esPasado || mesCompleto) return Math.round(base);
  const diasTranscurridos = Math.max(1, hoy.getDate() - 1);
  const diasMesActual = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate();
  return Math.round((base / diasTranscurridos) * diasMesActual);
}
