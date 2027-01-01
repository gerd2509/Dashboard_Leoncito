// Gestión del mes de un asesor Realzza (Evaluación de Vendedores). Misma fórmula que la
// medición de Cierre de Gestión y el Panel de Supervisión:
//   · Metas por día: 30 llamadas, 5 agendamientos, 5 market place, 2 KOMMO (sin KOMMO para quien no lo maneja)
//     y, desde el 2-ene-2027, 2 publicaciones en Market Place VALIDADAS por la jefatura (captura en Mi Panel;
//     las pendientes de revisar no suman hasta que se validan, aunque sea tarde).
//   · Cada meta del día cuenta hasta 100 %; se promedian las metas y luego los días.
//   · Cuentan los días laborables; un feriado solo si ese día registró gestión.
//   · El día en curso no cuenta hasta que termina (salvo que sea el único día).
//   · La llave es 90 %; el porcentaje se muestra sin redondear hacia arriba.
import { FERIADOS_EVALUACION } from './semana-evaluacion';

export const METAS_GESTION_MES = { llamadas: 30, agenda: 5, market: 5, kommo: 2, publicaciones: 2 } as const;
/** Desde este día las publicaciones en Market Place son la 5ª meta (= DESDE de _publicaciones.js). */
export const PUBLICACIONES_DESDE = '2027-01-02';
export type AmbitoGestion = keyof typeof METAS_GESTION_MES;
export const AMBITOS_GESTION: { k: AmbitoGestion; etiqueta: string }[] = [
  { k: 'llamadas', etiqueta: 'Llamadas' }, { k: 'agenda', etiqueta: 'Agendam.' },
  { k: 'market', etiqueta: 'Market Place' }, { k: 'kommo', etiqueta: 'KOMMO' },
  { k: 'publicaciones', etiqueta: 'Publicac. MP' },
];
export const LLAVE_GESTION = 0.9;

export type RealGestion = Record<AmbitoGestion, number>;
export interface DiaEntrada { fecha: string; laborable: boolean; real: RealGestion; /** publicaciones aún sin revisar */ pendPub?: number; }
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

const cero = (): RealGestion => ({ llamadas: 0, agenda: 0, market: 0, kommo: 0, publicaciones: 0 });
export const realVacio = cero;

/** `dias`: del 1 al último día con dato (incluido hoy), ordenados. */
export function calcularGestionMes(dias: DiaEntrada[], hoy: string, kommo: boolean): GestionMes {
  const base = AMBITOS_GESTION.filter(a => a.k !== 'kommo' || kommo).map(a => a.k);
  // Metas que aplican ese día (las publicaciones, desde PUBLICACIONES_DESDE).
  const usaDia = (fecha: string) => base.filter(k => k !== 'publicaciones' || fecha >= PUBLICACIONES_DESDE);
  const val = (r: RealGestion, k: AmbitoGestion) => r[k] || 0;
  const pctDia = (fecha: string, r: RealGestion) => { const u = usaDia(fecha); return u.reduce((s, k) => s + Math.min(val(r, k) / METAS_GESTION_MES[k], 1), 0) / u.length; };
  const conGestion = (r: RealGestion) => base.some(k => val(r, k) > 0);
  const salida: DiaGestion[] = dias.map(d => {
    // Feriado: no se mide. El 25-dic-2026 contaba solo si gestionó; desde 2027 no cuenta nunca.
    const feriado = FERIADOS_EVALUACION.includes(d.fecha);
    const estado: DiaGestion['estado'] = feriado && (d.fecha >= '2027-01-01' || !conGestion(d.real)) ? 'feriado' : !d.laborable ? 'descanso' : d.fecha === hoy ? 'en-curso' : 'cuenta';
    return { ...d, estado, pct: estado === 'descanso' || estado === 'feriado' ? null : pctDia(d.fecha, d.real) };
  });
  let cuentan = salida.filter(d => d.estado === 'cuenta');
  if (!cuentan.length) cuentan = salida.filter(d => d.estado === 'en-curso');
  const metas = {} as GestionMes['metas'];
  for (const a of AMBITOS_GESTION) {
    const m = METAS_GESTION_MES[a.k];
    const conMeta = cuentan.filter(d => usaDia(d.fecha).includes(a.k));
    const aplica = base.includes(a.k) && (a.k !== 'publicaciones' || conMeta.length > 0);
    metas[a.k] = {
      aplica,
      real: conMeta.reduce((s, d) => s + val(d.real, a.k), 0),
      pct: aplica && conMeta.length ? conMeta.reduce((s, d) => s + Math.min(val(d.real, a.k) / m, 1), 0) / conMeta.length : 0,
      diasOk: aplica ? conMeta.filter(d => val(d.real, a.k) >= m).length : 0,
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
