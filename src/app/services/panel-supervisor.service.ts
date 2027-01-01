import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { EstadoAsesorSemana, ResultadoSemana } from './eval-vendedor.service';

export type ProcesoPanel = 'evaluaciones' | 'reportes' | 'cierre' | 'seguimiento' | 'rellamadas';
export interface MarcaPanel { corte: string; item: number; hora: string | null; quien: string; mio: boolean; }
export interface CierrePanel { hora: string; tarde: boolean; quien: string | null; }
export interface AsesorPanel {
  asesor: string; llamadas: number; agenda: number; market: number; kommo: number;
  /** publicaciones en Market Place validadas hoy (tope 2) y las que faltan revisar */
  publicaciones?: number; publicacionesPend?: number;
  evaluacion: EstadoAsesorSemana | null; exclusion: string | null;
  seguimiento: string[];          // días de esta semana con anotación (aaaa-mm-dd)
}
export interface DiaPanel {
  fecha: string; estado: 'cuenta' | 'descanso' | 'sin' | 'hoy' | 'futuro' | 'feriado';
  reportes: number; controles: number; cierre: string | null; aTiempo: boolean;
}
export interface TiendaPanel {
  tienda: string; supervisor: string; asesores: AsesorPanel[];
  hoy: { marcas: MarcaPanel[]; controles: number; cierre: CierrePanel | null; cierreAyer: CierrePanel | null };
  semana: { esperados: number; aTiempo: number; faltan: number; resultado: ResultadoSemana } | null;
  mes: {
    pct: number | null; dias: number;
    procesos: { k: ProcesoPanel; hecho: number; meta: number; pct: number | null }[];
    calendario: DiaPanel[];
    semanas: { lunes: string; sabado: string; dias?: string[]; cerrada: boolean; prueba: boolean; aTiempo: number; esperados: number; resultado: ResultadoSemana }[];
    motos: { total: number; meta: number; enMeta: number; porAsesor: { asesor: string; motos: number; retirado: boolean }[] } | null;
  };
}
/** Respuesta de /panel-supervisor (reglas de cálculo en services/_panel.js del servidor). */
export interface PanelSupervisor {
  hoy: string; ayer: string; hora: string; anio: number; mes: number; lunes: string; sabado: string;
  /** Días que cuentan en la semana (sin feriados; entonces incluye el domingo). */
  diasSemana?: string[];
  prueba: boolean; midiendo: boolean; evaluacionesDesde: string;
  metas: { llamadas: number; agenda: number; market: number; kommo: number; publicaciones?: number; publicacionesDesde?: string; rellamadas: number; motos: number; reportes: number };
  tiendas: TiendaPanel[];
}
export interface AgendaPanel {
  id: string; asesor: string; fuente: string; dni: string; celular: string; cliente: string; producto: string;
  motivo: string; comentario: string; fecha: string; hora: string; dias: number;
}

@Injectable({ providedIn: 'root' })
export class PanelSupervisorService {
  private http = inject(HttpClient);
  private url = `${environment.gestionBase}/panel-supervisor`;

  cargar(anio: number, mes: number): Observable<PanelSupervisor> {
    return this.http.get<PanelSupervisor>(this.url, { params: new HttpParams().set('anio', anio).set('mes', mes) });
  }
  agendamientos(): Observable<{ hoy: string; tiendas: { tienda: string; rows: AgendaPanel[] }[] }> {
    return this.http.get<{ hoy: string; tiendas: { tienda: string; rows: AgendaPanel[] }[] }>(`${this.url}/agendamientos`);
  }
}
