import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

/** Una gestión KOMMO (Leoncito o Realzza) en la tabla unificada gestion_kommo. */
export interface GestionKommo {
  id?: number;
  marca_temporal?: string;
  registrado_por?: string;
  canal: string;                 // LEONCITO | REALZZA
  tienda?: string;
  fecha_lead_asignado?: string;
  nombre_cliente?: string;
  asesor: string;
  sede?: string;
  dni_cliente: string;
  celular_gestionado?: string;
  tipo_cliente?: string;
  estado_gestion: string;        // CONTACTO | NO CONTACTO
  resultado_gestion?: string;
  market_place?: string;         // SI | NO
  mk_presupuesto?: string;       // MK - Presupuesto: SI | NO
  producto_interes?: string;
  motivo_interes?: string;
  motivo_agendamiento?: string;
  fecha_interes_agend?: string; hora_interes_agend?: string; comentario_agend?: string;
  fecha_interes_deriv?: string; hora_interes_deriv?: string; comentario_deriv?: string;
  motivo_no_interes?: string;
  comentario_adicional?: string;
  motivo_no_atendible?: string;
  comentario_na?: string;
  motivo_no_contacto?: string;
  motivo_no_cierre?: string;
  comentario_venta_no_concretada?: string;
  origen?: string;               // sheet | dashboard
}

/** Fila del embudo Market Place (GET /gestion-kommo/embudo-mp). */
export interface RegistroEmbudoMP {
  id: string; fecha: string; hora: string; asesor: string; sede: string; dni: string;
  nombre_cliente: string | null; celular_gestionado: string | null; tipo_cliente: string | null;
  estado_gestion: string | null; resultado_gestion: string | null; mk_presupuesto: string | null;
  producto_interes: string | null; motivo_no_cierre: string | null;
  codigo_cv: string | null; fecha_venta: string | null; monto_venta: number | null;
  productos_venta: string | null; sede_venta: string | null; vendedor_venta: string | null;
  tipo_base_venta?: string | null;
}

/** Venta MARKET PLACE del periodo (mismo conteo que Embudos de Gestión) + su registro Kommo. */
export interface VentaMP {
  codigo_cv: string; fecha_venta: string; sede: string; vendedor: string; tipo_base: string;
  monto: number; productos: string | null; estado_venta: string | null; dni: string; cliente: string | null;
  reg_id: number | null; reg_fecha: string | null; reg_asesor: string | null; reg_presupuesto: string | null;
  reg_resultado: string | null; reg_origen: string | null; regs_no_mp: number;
}

/**
 * CRUD de la gestión KOMMO contra gestion-service (tabla gestion_kommo). Reemplaza
 * el Google Form: registrar / listar / editar / eliminar van directo a la BD.
 */
@Injectable({ providedIn: 'root' })
export class GestionKommoService {
  private http = inject(HttpClient);
  private url = `${environment.gestionBase || environment.apiBase}/gestion-kommo`;

  registrar(payload: Partial<GestionKommo>): Observable<any> {
    return this.http.post(this.url, payload);
  }

  listar(opts?: { canal?: string; desde?: string; hasta?: string; asesor?: string; sede?: string }): Observable<GestionKommo[]> {
    let params = new HttpParams();
    if (opts?.canal)  params = params.set('canal', opts.canal);
    if (opts?.desde)  params = params.set('desde', opts.desde);
    if (opts?.hasta)  params = params.set('hasta', opts.hasta);
    if (opts?.asesor) params = params.set('asesor', opts.asesor);
    if (opts?.sede)   params = params.set('sede', opts.sede);   // REALZZA PIURA / REALZZA LIMA (dentro de canal REALZZA)
    return this.http.get<GestionKommo[]>(this.url, { params });
  }

  /** Registros MARKET PLACE Realzza del rango + presupuesto + 1ª venta posterior por DNI. */
  embudoMarketPlace(desde: string, hasta: string, tienda = ''): Observable<RegistroEmbudoMP[]> {
    let params = new HttpParams().set('desde', desde).set('hasta', hasta);
    if (tienda) params = params.set('tienda', tienda);
    return this.http.get<RegistroEmbudoMP[]>(`${this.url}/embudo-mp`, { params });
  }

  ventasMarketPlace(desde: string, hasta: string, tienda = ''): Observable<VentaMP[]> {
    let params = new HttpParams().set('desde', desde).set('hasta', hasta);
    if (tienda) params = params.set('tienda', tienda);
    return this.http.get<VentaMP[]>(`${this.url}/ventas-mp`, { params });
  }

  actualizar(id: number, body: Partial<GestionKommo>): Observable<any> {
    return this.http.put(`${this.url}/${id}`, body);
  }

  eliminar(id: number): Observable<any> {
    return this.http.delete(`${this.url}/${id}`);
  }
}
