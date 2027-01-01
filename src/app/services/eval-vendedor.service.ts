import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

/** Las 5 variables de calificación (escala 1 a 5). */
export const VARIABLES_EVAL = [
  { k: 'conocimiento_producto', label: 'Conocimiento de producto', corto: 'Producto' },
  { k: 'financiamiento', label: 'Manejo de financiamiento', corto: 'Financiam.' },
  { k: 'tecnica_cierre', label: 'Técnica de ventas y cierre', corto: 'Cierre' },
  { k: 'manejo_objeciones', label: 'Manejo de objeciones', corto: 'Objeciones' },
  { k: 'productividad_embudo', label: 'Productividad diaria y embudo', corto: 'Embudo' },
] as const;
export type VariableEval = typeof VARIABLES_EVAL[number]['k'];

export interface EvalVendedor {
  id?: number;
  anio: number;
  mes: number;
  tienda?: string | null;
  vendedor: string;
  conocimiento_producto: number | null;
  financiamiento: number | null;
  tecnica_cierre: number | null;
  manejo_objeciones: number | null;
  productividad_embudo: number | null;
  diagnostico?: string | null;
  plan_accion?: string | null;
  compromiso_motos?: number | null;
  motos_al_evaluar?: number | null;
  evaluado_por?: string | null;
  actualizado_en?: string;
}

export interface SoporteBitacora {
  id?: number;
  fecha: string;              // aaaa-mm-dd
  tienda?: string | null;
  vendedor: string;
  tipo_accion?: string | null;
  variable?: string | null;
  detalle: string;
  compromiso?: string | null;
  registrado_por?: string | null;
}

export interface EmbudoAsesor {
  kommo: number; mp: number; interesados: number; dias_activos: number; llamadas: number;
  int_dni: number;     // clientes únicos (DNI) marcados INTERESADO en el mes
  compraron: number;   // de esos DNI, cuántos compraron en Realzza (≤31 días)
}

export interface EvalMes {
  anio: number;
  mes: number;
  evaluaciones: EvalVendedor[];
  soporte: Record<string, { ultima: string | null; n_mes: number }>;
  embudo: Record<string, EmbudoAsesor>;
  /** Tiendas Realzza a cargo del usuario; null = todas (administrador o jefatura general). */
  tiendas?: string[] | null;
}

/** Ruge Realzza: las 5 variables de la nota semanal del jefe (mismas de la evaluación). */
export const VARIABLES_RUGE = [
  { k: 'conocimiento', label: 'Conocimiento del producto', corto: 'Producto' },
  { k: 'financiamiento', label: 'Manejo de financiamiento', corto: 'Financiam.' },
  { k: 'cierre', label: 'Técnica de cierre', corto: 'Cierre' },
  { k: 'objeciones', label: 'Manejo de objeciones', corto: 'Objeciones' },
  { k: 'embudo', label: 'Productividad del embudo', corto: 'Embudo' },
] as const;
export type VariableRuge = typeof VARIABLES_RUGE[number]['k'];

export interface NotaSemanal {
  id?: number;
  vendedor: string;
  semana: string;              // lunes aaaa-mm-dd
  tienda?: string | null;
  conocimiento: number | null;
  financiamiento: number | null;
  cierre: number | null;
  objeciones: number | null;
  embudo: number | null;
  comentarios: Partial<Record<VariableRuge, string>>;
  evaluador?: string | null;
  actualizado_en?: string;
  nota?: number | null;
}

/** Cumplimiento de los supervisores: todo el equipo evaluado de lunes a sábado (cálculo en _ruge.js del servidor). */
export type ResultadoSemana = 'cumplio' | 'parcial' | 'no_cumplio' | 'en_curso' | 'sin_equipo';
export type EstadoAsesorSemana = 'a_tiempo' | 'tarde' | 'falta' | 'pendiente' | 'excluido';
export const MOTIVOS_EXCLUSION = [
  { valor: 'VACACIONES', texto: 'Vacaciones toda la semana' },
  { valor: 'DESCANSO MÉDICO', texto: 'Descanso médico toda la semana' },
  { valor: 'INGRESO RECIENTE', texto: 'Ingresó y trabajó menos de 3 días' },
] as const;
export type AsesorSemana = Record<VariableRuge, number | null> & {
  vendedor: string; estado: EstadoAsesorSemana; fecha: string | null; evaluador: string | null; nota: number | null;
  exclusion: { id: number; motivo: string; registrado_por: string | null } | null;
};
export interface TiendaSemana {
  tienda: string; supervisor: string; esperados: number; aTiempo: number; tarde: number; faltan: number; excluidos: number;
  pct: number | null; resultado: ResultadoSemana; dias: string[]; asesores: AsesorSemana[];
}
export interface SemanaSupervision { lunes: string; sabado: string; cerrada: boolean; prueba: boolean; tiendas: TiendaSemana[]; }
export interface CumplimientoSupervisores {
  anio: number; mes: number; hoy: string; desde: string; semanas: SemanaSupervision[];
  resumen: { tienda: string; supervisor: string; semanas: number; cumplidas: number; parciales: number; noCumplidas: number;
    esperados: number; aTiempo: number; tarde: number; faltan: number; pct: number | null }[];
}

export interface MotosVendedor {
  anio: number; mes: number; corte: string | null;
  rows: { vendedor: string; anio: number; mes: number; motos: number; ventas: number }[];
}

/** Gestión de un asesor en un día (GET /ruge/gestion-mes). */
export interface GestionDiaAsesor {
  fecha: string; asesor: string; llamadas: number; agenda: number; market: number; kommo: number;
  /** publicaciones en Market Place validadas (tope 2) y las que aún no revisa la jefatura */
  publicaciones?: number; publicacionesPend?: number;
}

/** GET /mi-ruge: lo del asesor de la sesión para su categoría Ruge Realzza. */
export interface MiRuge {
  hoy: string; anio: number; mes: number; tienda: string | null;
  notas: { semana: string; nota: number | null }[];
  gestion: GestionDiaAsesor[];
}

/** Evaluación y Plan de Desarrollo por Vendedor — Realzza. */

@Injectable({ providedIn: 'root' })
export class EvalVendedorService {
  private http = inject(HttpClient);
  private g = environment.gestionBase;
  private v = environment.ventasBase;
  /** Ficha que debe abrirse al entrar al módulo (desde el Panel de Supervisión). */
  abrirFicha: { vendedor: string; semana: string } | null = null;

  motos(anio: number, mes: number): Observable<MotosVendedor> {
    return this.http.get<MotosVendedor>(`${this.v}/ventas-realzza/motos-vendedor`, { params: new HttpParams().set('anio', anio).set('mes', mes) });
  }
  delMes(anio: number, mes: number): Observable<EvalMes> {
    return this.http.get<EvalMes>(`${this.g}/eval-vendedor`, { params: new HttpParams().set('anio', anio).set('mes', mes) });
  }
  guardar(ev: EvalVendedor): Observable<{ success: boolean; evaluacion: EvalVendedor }> {
    return this.http.post<{ success: boolean; evaluacion: EvalVendedor }>(`${this.g}/eval-vendedor`, ev);
  }
  bitacora(vendedor: string): Observable<SoporteBitacora[]> {
    return this.http.get<SoporteBitacora[]>(`${this.g}/eval-soporte`, { params: new HttpParams().set('vendedor', vendedor) });
  }
  agregarBitacora(b: SoporteBitacora): Observable<{ success: boolean; id: number }> {
    return this.http.post<{ success: boolean; id: number }>(`${this.g}/eval-soporte`, b);
  }
  notasSemanales(desde: string, hasta: string): Observable<NotaSemanal[]> {
    return this.http.get<NotaSemanal[]>(`${this.g}/ruge/evaluaciones`, { params: new HttpParams().set('desde', desde).set('hasta', hasta) });
  }
  guardarNotaSemanal(n: NotaSemanal): Observable<{ success: boolean; evaluacion: NotaSemanal }> {
    return this.http.post<{ success: boolean; evaluacion: NotaSemanal }>(`${this.g}/ruge/evaluaciones`, n);
  }
  /** Gestión de cada asesor Realzza por día del mes (hasta hoy), sin agendamientos pasados. */
  gestionMes(anio: number, mes: number): Observable<GestionDiaAsesor[]> {
    return this.http.get<GestionDiaAsesor[]>(`${this.g}/ruge/gestion-mes`, { params: new HttpParams().set('anio', anio).set('mes', mes) });
  }
  /** Mi Panel (Ruge Realzza): tienda, notas semanales y gestión por día del asesor de la sesión. */
  miRuge(anio: number, mes: number): Observable<MiRuge> {
    return this.http.get<MiRuge>(`${this.g}/mi-ruge`, { params: new HttpParams().set('anio', anio).set('mes', mes) });
  }
  supervisores(anio: number, mes: number): Observable<CumplimientoSupervisores> {
    return this.http.get<CumplimientoSupervisores>(`${this.g}/ruge/supervisores`, { params: new HttpParams().set('anio', anio).set('mes', mes) });
  }
  excluirDeSemana(x: { vendedor: string; tienda: string; semana: string; motivo: string }): Observable<{ success: boolean }> {
    return this.http.post<{ success: boolean }>(`${this.g}/ruge/exclusiones`, x);
  }
  quitarExclusion(id: number): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${this.g}/ruge/exclusiones/${id}`);
  }
  borrarBitacora(id: number): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${this.g}/eval-soporte/${id}`);
  }
}
