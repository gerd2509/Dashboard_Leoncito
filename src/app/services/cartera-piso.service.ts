import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { CarteraPisoFila } from '../features/avance-cartera/avance-cartera.component';

export interface CarteraPisoMes {
  anio: number; mes: number; archivo: string | null; filas: number;
  subidoPor: string | null; subidoEn: string;
}

/** Carteras de piso guardadas por mes (tablas cartera_piso_mes / cartera_piso_cli). */
@Injectable({ providedIn: 'root' })
export class CarteraPisoService {
  private http = inject(HttpClient);
  private base = `${environment.gestionBase || environment.apiBase}/cartera-piso`;

  meses(): Observable<CarteraPisoMes[]> {
    return this.http.get<CarteraPisoMes[]>(`${this.base}/meses`);
  }
  obtener(anio: number, mes: number): Observable<CarteraPisoFila[]> {
    return this.http.get<CarteraPisoFila[]>(`${this.base}/${anio}/${mes}`);
  }
  guardar(anio: number, mes: number, archivo: string, clientes: CarteraPisoFila[]): Observable<{ success: boolean; filas: number }> {
    return this.http.put<{ success: boolean; filas: number }>(`${this.base}/${anio}/${mes}`, { archivo, clientes });
  }
  quitar(anio: number, mes: number): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${this.base}/${anio}/${mes}`);
  }
}
