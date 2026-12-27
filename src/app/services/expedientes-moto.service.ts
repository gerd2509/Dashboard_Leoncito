import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

/** Documento del expediente (el servidor decide cuáles aplican a cada venta). */
export interface DocExpediente { clave: string; nombre: string; ok: boolean; }

/** Una moto facturada y su expediente (reglas en services/_expedientes.js del servidor). */
export interface FilaExpediente {
  codigo_cv: number; fecha_cv: string; vendedor: string; tienda: string; producto: string; tipo_producto: string;
  entidad: string; monto: number; cuota_inicial: number; dni: string;
  casado: boolean | null; banc_en: string | null; docs_en: string | null; inmat_en: string | null;
  entregado_en: string | null; verificado_en: string | null; verificado_por: string; observacion: string;
  /** 1..4 = el paso que falta · 5 = entregado */
  paso: number; vence: string | null; atrasado: boolean; diasAtraso: number; dias: number;
  documentos: DocExpediente[]; completos: number; total: number; verificado: boolean; observado: boolean;
}
export interface ResumenVendedorExp {
  vendedor: string; tienda: string; motos: number; p1: number; p2: number; p3: number; p4: number;
  porVerificar: number; verificados: number; atrasados: number;
}
/** Marca del asesor: un paso, si es casado(a), un documento, o entregar. */
export type MarcaExpediente =
  { paso: 'banc' | 'docs' | 'inmat'; hecho: boolean } | { casado: boolean } | { doc: string; ok: boolean } | { entregar: true };

@Injectable({ providedIn: 'root' })
export class ExpedientesMotoService {
  private http = inject(HttpClient);
  private url = `${environment.gestionBase || environment.apiBase}/expedientes-moto`;

  mios(): Observable<{ hoy: string; plazo: number; desde: string; rows: FilaExpediente[] }> {
    return this.http.get<{ hoy: string; plazo: number; desde: string; rows: FilaExpediente[] }>(`${this.url}/mios`);
  }
  marcar(cv: number, marca: MarcaExpediente): Observable<{ success: boolean; fila: FilaExpediente }> {
    return this.http.post<{ success: boolean; fila: FilaExpediente }>(`${this.url}/${cv}`, marca);
  }
  control(anio: number, mes: number): Observable<{ hoy: string; anio: number; mes: number; plazo: number; rows: FilaExpediente[]; vendedores: ResumenVendedorExp[] }> {
    const params = new HttpParams().set('anio', anio).set('mes', mes);
    return this.http.get<{ hoy: string; anio: number; mes: number; plazo: number; rows: FilaExpediente[]; vendedores: ResumenVendedorExp[] }>(this.url, { params });
  }
  verificar(cv: number, ok: boolean, observacion = ''): Observable<{ success: boolean; fila: FilaExpediente }> {
    return this.http.post<{ success: boolean; fila: FilaExpediente }>(`${this.url}/${cv}/verificar`, ok ? { ok: true } : { ok: false, observacion });
  }
}

/** Día en que empieza el control para asesores y jefes (el admin lo ve antes, como vista previa). */
export const EXPEDIENTES_DESDE = '2027-01-02';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
/** '2026-12-17' o '2026-12-17 10:30' → '17-dic' */
export const diaCorto = (f: string | null): string => (f ? `${+f.slice(8, 10)}-${MESES[+f.slice(5, 7) - 1]}` : '');
