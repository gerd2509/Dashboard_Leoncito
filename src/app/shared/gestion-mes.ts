// Gestión del mes de un asesor Realzza (Evaluación de Vendedores). Misma fórmula que la
// medición de Cierre de Gestión y el Panel de Supervisión:
//   · Metas por día: 30 llamadas, 5 agendamientos, 5 market place, 2 KOMMO (sin KOMMO para quien no lo maneja).
//   · Cada meta del día cuenta hasta 100 %; se promedian las metas y luego los días.
//   · Cuentan los días laborables; un feriado solo si ese día registró gestión.
//   · El día en curso no cuenta hasta que termina (salvo que sea el único día).
//   · La llave es 90 %; el porcentaje se muestra sin redondear hacia arriba.
import { FERIADOS_EVALUACION } from './semana-evaluacion';

export const METAS_GESTION_MES = { llamadas: 30, agenda: 5, market: 5, kommo: 2 } as const;
export type AmbitoGestion = keyof typeof METAS_GESTION_MES;
export const AMBITOS_GESTION: { k: AmbitoGestion; etiqueta: string }[] = [
  { k: 'llamadas', etiqueta: 'Llamadas' }, { k: 'agenda', etiqueta: 'Agendam.' },
  { k: 'market', etiqueta: 'Market Place' }, { k: 'kommo', etiqueta: 'KOMMO' },
];
export const LLAVE_GESTION = 0.9;

export type RealGestion = Record<AmbitoGestion, number>;
export interface DiaEntrada { fecha: string; laborable: boolean; real: RealGestion; }
export interface DiaGestion extends DiaEntrada {
  estado: 'cuenta' | 'descanso' | 'feriado' | 'en-curso';
  pct: number | null;   // del día (0-1), con las metas que aplican
}
export interface GestionMes {
  pct: number | null;   // null = sin días que cuenten
  diasContados: number;
  dias: DiaGestion[];
  metas: Record<AmbitoGestion, { real: number; pct: number; diasOk: number; aplica: boolean }>;
}

const cero = (): RealGestion => ({ llamadas: 0, agenda: 0, market: 0, kommo: 0 });
export const realVacio = cero;

/** `dias`: del 1 al último día con dato (incluido hoy), ordenados. */
export function calcularGestionMes(dias: DiaEntrada[], hoy: string, kommo: boolean): GestionMes {
  const usa = AMBITOS_GESTION.filter(a => a.k !== 'kommo' || kommo).map(a => a.k);
  const pctDia = (r: RealGestion) => usa.reduce((s, k) => s + Math.min(r[k] / METAS_GESTION_MES[k], 1), 0) / usa.length;
  const conGestion = (r: RealGestion) => usa.some(k => r[k] > 0);
  const salida: DiaGestion[] = dias.map(d => {
    const feriado = FERIADOS_EVALUACION.includes(d.fecha);
    const estado: DiaGestion['estado'] = feriado && !conGestion(d.real) ? 'feriado' : !d.laborable ? 'descanso' : d.fecha === hoy ? 'en-curso' : 'cuenta';
    return { ...d, estado, pct: estado === 'descanso' || estado === 'feriado' ? null : pctDia(d.real) };
  });
  let cuentan = salida.filter(d => d.estado === 'cuenta');
  if (!cuentan.length) cuentan = salida.filter(d => d.estado === 'en-curso');
  const metas = {} as GestionMes['metas'];
  for (const a of AMBITOS_GESTION) {
    const aplica = usa.includes(a.k), m = METAS_GESTION_MES[a.k];
    metas[a.k] = {
      aplica,
      real: cuentan.reduce((s, d) => s + d.real[a.k], 0),
      pct: aplica && cuentan.length ? cuentan.reduce((s, d) => s + Math.min(d.real[a.k] / m, 1), 0) / cuentan.length : 0,
      diasOk: aplica ? cuentan.filter(d => d.real[a.k] >= m).length : 0,
    };
  }
  return {
    pct: cuentan.length ? cuentan.reduce((s, d) => s + (d.pct || 0), 0) / cuentan.length : null,
    diasContados: cuentan.length, dias: salida, metas,
  };
}

/** Piura y Lima: lunes a sábado; el domingo solo si registró gestión. */
export function laborableSinHorario(fecha: string, real: RealGestion): boolean {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(y, m - 1, d).getDay() !== 0 || Object.values(real).some(v => v > 0);
}

/** 89.6 % se lee 89 %, no 90 %. */
export const pctGestionTexto = (p: number | null) => (p == null ? '—' : `${Math.floor(p * 100 + 1e-6)}%`);
export const claseGestion = (p: number | null) => (p == null ? 'gm-nd' : p >= LLAVE_GESTION - 1e-9 ? 'gm-ok' : p >= 0.7 ? 'gm-medio' : 'gm-bajo');
