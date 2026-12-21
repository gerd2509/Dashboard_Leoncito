import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, Subject } from 'rxjs';
import { environment } from '../../environments/environment';

/** Valores de la plantilla de cierre diario (Realzza). */
export interface ValoresCierre {
  mkp_presupuesto: number | null;
  mkp_organico: number | null;
  kommos_dia: number | null;
  interesados_dia: number | null;
  clientes_hot: number | null;
  ventas_dia: number | null;
  monto_dia: number | null;
  unidades_mes: number | null;
  monto_mes: number | null;
  ticket_prom_mes: number | null;
}

export interface CierreDiario extends ValoresCierre {
  id?: string;
  fecha: string;            // aaaa-mm-dd
  tienda: string;           // REALZZA | REALZZA PIURA | REALZZA LIMA
  clientes_hot_detalle?: string | null;
  observaciones?: string | null;
  sugerido?: Partial<ValoresCierre> | null;
  registrado_por?: string | null;
  creado_en?: string;
  actualizado_en?: string;
}

/** Un corte del cronograma diario de reportes de las jefaturas Realzza. */
export interface CorteCronograma {
  orden: number;
  id: string;
  hora: string;             // 'HH:MM' (24 h) en que salta el recordatorio
  etiqueta: string;         // texto de la hora tal cual en el cronograma
  horaLima?: string;        // si Lima tiene otra hora para este corte
  etiquetaLima?: string;
  titulo: string;
  items: string[];
  objetivo: string;
  cierre?: boolean;         // el de las 8:00 p.m. (plantilla de cierre)
}

/** Cronograma diario de reportes de gestión, ventas y cierre (por horas) — Realzza. */
export const CRONOGRAMA_REALZZA: CorteCronograma[] = [
  { orden: 1, id: 'apertura', hora: '09:00', etiqueta: 'Apertura de tienda', horaLima: '10:00', etiquetaLima: '10:00 a. m.', titulo: 'Apertura de tienda',
    items: ['Foto de apertura de tienda', 'Enviar CAP de tienda', 'Reunión con el equipo / Inventario',
      'Gestión de Kommo (cantidad de chats/leads pendientes por responder)'],
    objetivo: 'Medir la carga inicial de mensajes sin responder al abrir el turno.' },
  { orden: 2, id: 'h11', hora: '11:00', etiqueta: '11:00 a. m.', horaLima: '11:30', etiquetaLima: '11:30 a. m.', titulo: 'Video de exhibición',
    items: ['Video de exhibición de la tienda respectiva (Chiclayo y Piura 11:00 a. m. · Lima 11:30 a. m.)'],
    objetivo: 'Verificar orden, limpieza, presentación de productos/motos y exhibición activa en tienda.' },
  { orden: 3, id: 'h12', hora: '12:00', etiqueta: '12:00 p. m.', titulo: 'Primer corte operativo',
    items: ['Gestión de Kommo', 'Avance de registro de llamadas', 'Avance de registro de Marketplace',
      'Avance de registro de Kommo', 'Avance de ventas respectivo'],
    objetivo: 'Primer corte operativo de la mañana: control de canales, registros en tiempo real y avance comercial.' },
  { orden: 4, id: 'h15', hora: '15:00', etiqueta: '3:00 p. m.', titulo: 'Corte de mitad de tarde',
    items: ['Gestión de Kommo', 'Avance de registro de llamadas', 'Avance de registro de Marketplace',
      'Avance de registro de Kommo', 'Avance de ventas respectivo'],
    objetivo: 'Control de ritmo de gestión a mitad de tarde, seguimiento de pendientes y progreso de ventas.' },
  { orden: 5, id: 'h17', hora: '17:00', etiqueta: '5:00 p. m.', titulo: 'Corte previo al cierre + LIVE',
    items: ['Gestión de Kommo', 'Avance de registro de llamadas', 'Avance de registro de Marketplace',
      'Avance de registro de Kommo', 'Avance de ventas respectivo', 'Transmisión LIVE por asesor (envío de constancia/evidencia)'],
    objetivo: 'Corte previo al cierre, avance de ventas y ejecución obligatoria de LIVE por asesor con constancia.' },
  { orden: 6, id: 'h19', hora: '19:00', etiqueta: '7:00 p. m.', titulo: 'Último corte operativo',
    items: ['Gestión de Kommo', 'Avance de registro de llamadas', 'Avance de registro de Marketplace',
      'Avance de registro de Kommo', 'Avance de ventas respectivo'],
    objetivo: 'Último corte operativo de gestión de canales, registros y avance de ventas.' },
  { orden: 7, id: 'h20', hora: '20:00', etiqueta: '8:00 p. m. (Cierre del día)', titulo: 'Plantilla de cierre', cierre: true,
    items: ['Foto de salida de cierre de tienda', 'Cierre de las ventas del día',
      'Plantilla de Cierre completa (MKP total/presup./orgánico, Kommos, interesados, clientes HOT, cierre del día, avance de unidades y ticket promedio)'],
    objetivo: 'Consolidado diario oficial de resultados de prospección, leads calientes y ventas del mes.' },
];

@Injectable({ providedIn: 'root' })
export class CierreDiarioService {
  private http = inject(HttpClient);
  private url = `${environment.gestionBase || environment.apiBase}/cierre-diario`;

  /** Para abrir el panel del cronograma desde cualquier pantalla (p.ej. vista previa del admin). */
  readonly abrirCronograma$ = new Subject<string | null>();

  sugerido(fecha: string, tienda: string): Observable<ValoresCierre> {
    return this.http.get<ValoresCierre>(`${this.url}/sugerido`, { params: new HttpParams().set('fecha', fecha).set('tienda', tienda) });
  }

  listar(opts: { desde?: string; hasta?: string; tienda?: string }): Observable<CierreDiario[]> {
    let params = new HttpParams();
    if (opts.desde) params = params.set('desde', opts.desde);
    if (opts.hasta) params = params.set('hasta', opts.hasta);
    if (opts.tienda) params = params.set('tienda', opts.tienda);
    return this.http.get<CierreDiario[]>(this.url, { params });
  }

  /** Guarda en el servidor los checks del cronograma (los ve el administrador en Pulso). */
  /** Marcas propias del día guardadas en el servidor (para verlas en cualquier equipo). */
  leerMarcasCronograma(fecha: string): Observable<{ corte: string; item: number; hecho: boolean }[]> {
    return this.http.get<{ corte: string; item: number; hecho: boolean }[]>(`${environment.gestionBase}/cronograma/marcas`, { params: new HttpParams().set('fecha', fecha) });
  }
  marcasCronograma(fecha: string, marcas: { corte: string; item: number; hecho: boolean }[]): Observable<{ success: boolean }> {
    return this.http.post<{ success: boolean }>(`${environment.gestionBase}/cronograma/marcas`, { fecha, marcas });
  }

  guardar(c: CierreDiario): Observable<{ success: boolean; id: string }> {
    return this.http.post<{ success: boolean; id: string }>(this.url, c);
  }
}
