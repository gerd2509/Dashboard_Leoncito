// Lista de asesores Realzza de las 3 tiendas (Maestro CAP, solo activos), agrupada por tienda
// para los combos de registro del administrador o de una jefatura general. Cada asesor lleva la
// sede con la que se guarda su registro ('REALZZA' = Chiclayo, como siempre).
import DataSource from 'devextreme/data/data_source';
import ArrayStore from 'devextreme/data/array_store';
import { CapSedesService } from '../services/cap-sedes.service';

export type SedeRealzza = 'REALZZA' | 'REALZZA PIURA' | 'REALZZA LIMA';
export interface AsesorRealzza { nombre: string; tienda: string; sede: SedeRealzza; }

const TIENDAS: { cap: string; tienda: string; sede: SedeRealzza }[] = [
  { cap: 'REALZZA CHICLAYO', tienda: 'Realzza Chiclayo', sede: 'REALZZA' },
  { cap: 'REALZZA PIURA', tienda: 'Realzza Piura', sede: 'REALZZA PIURA' },
  { cap: 'REALZZA LIMA', tienda: 'Realzza Lima', sede: 'REALZZA LIMA' },
];

/** Un asesor que figura en dos tiendas queda en la primera (Chiclayo, Piura, Lima). */
export async function cargarAsesoresRealzza(cap: CapSedesService): Promise<AsesorRealzza[]> {
  const listas = await Promise.all(TIENDAS.map(t => cap.vendedoresActivos(t.cap).catch(() => [] as string[])));
  const vistos = new Set<string>(), out: AsesorRealzza[] = [];
  TIENDAS.forEach((t, i) => listas[i].slice().sort().forEach(nombre => {
    if (vistos.has(nombre)) return;
    vistos.add(nombre); out.push({ nombre, tienda: t.tienda, sede: t.sede });
  }));
  return out;
}

/** Fuente para dx-select-box con [grouped]="true", displayExpr/valueExpr 'nombre'. Grupos en orden Chiclayo, Piura, Lima. */
export function fuenteAgrupada(lista: AsesorRealzza[]): DataSource {
  const orden = (t: string) => TIENDAS.findIndex(x => x.tienda === t);
  return new DataSource({
    store: new ArrayStore({ data: lista.map(a => ({ ...a, grupo: `${orden(a.tienda) + 1}. ${a.tienda}` })) }),
    group: 'grupo', searchExpr: 'nombre', paginate: false,
  });
}
