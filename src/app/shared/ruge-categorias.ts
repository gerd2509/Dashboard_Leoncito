// ─────────────────────────────────────────────────────────────────────────────
// Ruge Realzza — categorías mensuales del vendedor (desde el 2-ene-2027).
// Mismo cálculo en Mi Panel y en Evaluación de Vendedores.
//   1. La llave: gestión del mes de 90 % o más (gestion-mes.ts). Sin ella no hay categoría.
//   2. Nivel por resultado: monto neto (ventas, solo Chiclayo) o motos del mes.
//   3. Nivel por nota: promedio de las notas semanales (3.0 / 3.5 / 4.0 / 4.5).
//   4. La categoría es el MENOR de los dos. Nota < 3.0 → sin categoría (plan de mejora).
//   · Falta evaluar una semana que ya terminó → Pendiente.
//   · Quien gana ventas y motos cobra los dos bonos; se suman a los bonos actuales.
// ─────────────────────────────────────────────────────────────────────────────
import { LLAVE_GESTION } from './gestion-mes';

export const RUGE_DESDE = '2027-01';   // primer mes que cuenta (aaaa-mm)

export type CatRuge = 'ventas' | 'motos';
export interface NivelRuge { n: number; clave: string; nombre: string; desde: number; nota: number; bono: number; }

export const NIVELES_RUGE: Record<CatRuge, NivelRuge[]> = {
  ventas: [
    { n: 1, clave: 'bronce', nombre: 'Bronce', desde: 49999, nota: 3.0, bono: 100 },
    { n: 2, clave: 'plata', nombre: 'Plata', desde: 70000, nota: 3.5, bono: 200 },
    { n: 3, clave: 'oro', nombre: 'Oro', desde: 100000, nota: 4.0, bono: 300 },
    { n: 4, clave: 'diamante', nombre: 'Diamante', desde: 130000, nota: 4.5, bono: 500 },
  ],
  motos: [
    { n: 1, clave: 'arranque', nombre: 'Arranque', desde: 5, nota: 3.0, bono: 100 },
    { n: 2, clave: 'aceleracion', nombre: 'Aceleración', desde: 8, nota: 3.5, bono: 200 },
    { n: 3, clave: 'turbo', nombre: 'Turbo', desde: 11, nota: 4.0, bono: 300 },
    { n: 4, clave: 'nitro', nombre: 'Nitro', desde: 15, nota: 4.5, bono: 500 },
  ],
};

export const TEMPORADAS_RUGE = ['Verano Salvaje', 'Rugido de Otoño', 'Invierno a Toda Marcha', 'Cierre de Reyes'];
export const temporadaRuge = (mes: number) => TEMPORADAS_RUGE[Math.floor((mes - 1) / 3)];

/** Chiclayo compite en ventas y motos; Piura y Lima, solo en motos. */
export const categoriasDeTienda = (tienda: string | null | undefined): CatRuge[] =>
  (tienda || 'REALZZA') === 'REALZZA' ? ['ventas', 'motos'] : ['motos'];

export type EstadoRuge = 'gana' | 'sin-resultado' | 'sin-gestion' | 'nota-baja' | 'pendiente';

export interface EntradaRuge {
  monto: number;
  motos: number;
  /** Promedio de las notas semanales del mes (null = ninguna). */
  nota: number | null;
  /** Semanas del mes ya terminadas que no tienen nota. */
  semanasSinNota: number;
  /** Gestión del mes (0-1; null = sin días medidos). */
  gestion: number | null;
}

export interface ResultadoRuge {
  cat: CatRuge;
  valor: number;
  porResultado: number;    // nivel que alcanza el monto / las motos (0 = ninguno)
  porNota: number;         // nivel que alcanza la nota (0 = ninguno o sin nota)
  nivel: NivelRuge | null; // categoría del mes (null = no hay)
  estado: EstadoRuge;
  bono: number;
  /** Siguiente nivel por resultado y cuánto le falta (soles o motos); null si ya está en Diamante / Nitro. */
  siguiente: { nivel: NivelRuge; falta: number; pct: number; notaFalta: number } | null;
  /** Qué frena: 'gestion' | 'pendiente' | 'nota' | 'resultado'. */
  frena: string[];
}

const nivelPorValor = (cat: CatRuge, v: number) => NIVELES_RUGE[cat].filter(x => v >= x.desde).length;
const nivelPorNota = (nota: number | null) => (nota == null ? 0 : NIVELES_RUGE.ventas.filter(x => nota >= x.nota - 1e-9).length);
const redondear = (n: number) => Math.round(n * 100) / 100;

export function calcularRuge(cat: CatRuge, e: EntradaRuge): ResultadoRuge {
  const niveles = NIVELES_RUGE[cat];
  const valor = cat === 'ventas' ? e.monto : e.motos;
  const porResultado = nivelPorValor(cat, valor);
  const porNota = nivelPorNota(e.nota);
  const llave = e.gestion != null && e.gestion >= LLAVE_GESTION - 1e-9;
  const sinNota = e.semanasSinNota > 0 || e.nota == null;
  let estado: EstadoRuge;
  if (!porResultado) estado = 'sin-resultado';
  else if (!llave) estado = 'sin-gestion';
  else if (sinNota) estado = 'pendiente';
  else if (!porNota) estado = 'nota-baja';
  else estado = 'gana';
  const final = estado === 'gana' ? Math.min(porResultado, porNota) : 0;
  const nivel = final ? niveles[final - 1] : null;

  const sig = niveles[porResultado] || null;
  const siguiente = sig ? {
    nivel: sig,
    falta: Math.max(0, cat === 'ventas' ? Math.ceil(sig.desde - valor) : sig.desde - valor),
    pct: Math.min(100, Math.max(0, (valor / sig.desde) * 100)),
    notaFalta: e.nota == null ? sig.nota : Math.max(0, redondear(sig.nota - e.nota)),
  } : null;

  const frena: string[] = [];
  if (!llave) frena.push('gestion');
  if (sinNota) frena.push('pendiente');
  else if (porNota < Math.max(porResultado, 1)) frena.push('nota');
  if (!porResultado) frena.push('resultado');

  return { cat, valor, porResultado, porNota, nivel, estado, bono: nivel?.bono || 0, siguiente, frena };
}

/** Texto corto del estado para tablas y tarjetas. */
export function textoEstadoRuge(r: ResultadoRuge): string {
  switch (r.estado) {
    case 'gana': return r.nivel!.nombre;
    case 'sin-resultado': return 'Aún sin nivel';
    case 'sin-gestion': return 'Sin categoría: gestión bajo 90%';
    case 'nota-baja': return 'Sin categoría: nota menor a 3.0';
    case 'pendiente': return 'Pendiente de evaluación';
  }
}

/** Semanas del mes: las que tienen su jueves en el mes (como Evaluación de Vendedores). */
export function semanasDelMesRuge(anio: number, mes: number): { lunes: string; domingo: string }[] {
  const p = (n: number) => String(n).padStart(2, '0');
  const iso = (d: Date) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  const d = new Date(anio, mes - 1, 1);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const out: { lunes: string; domingo: string }[] = [];
  for (let i = 0; i < 6; i++, d.setDate(d.getDate() + 7)) {
    const j = new Date(d); j.setDate(d.getDate() + 3);
    if (j.getMonth() + 1 !== mes || j.getFullYear() !== anio) continue;
    const dom = new Date(d); dom.setDate(d.getDate() + 6);
    out.push({ lunes: iso(d), domingo: iso(dom) });
  }
  return out;
}
