import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

/** Publicación en Market Place con su captura (reglas en services/_publicaciones.js del servidor). */
export interface PublicacionMp {
  id: number; fecha: string; asesor: string; tienda: string;
  foto: string;            // URL firmada temporal (2 h)
  enlace: string; subido_en: string; archivo_en: string | null;
  estado: 'PENDIENTE' | 'VALIDA' | 'NO_VALIDA'; motivo: string; revisado_por: string; revisado_en: string | null;
  tardia: boolean;         // la jefatura la revisó otro día (igual cuenta)
  vencida: boolean;        // pendiente de un día anterior
}
export interface EquipoPublicaciones { asesor: string; tienda: string; subidas: number; validas: number; pendientes: number; rechazadas: number; }
export interface MisPublicaciones { hoy: string; desde: string; meta: number; rows: PublicacionMp[]; /** tienda con vista previa antes del inicio (no cuenta) */ vistaPrevia?: boolean; }
export interface ControlPublicaciones extends MisPublicaciones { fecha: string; motivos: string[]; equipo: EquipoPublicaciones[]; }

/** Día en que empieza (= DESDE de _publicaciones.js). */
export const PUBLICACIONES_INICIO = '2027-01-02';

@Injectable({ providedIn: 'root' })
export class PublicacionesMpService {
  private http = inject(HttpClient);
  private url = `${environment.gestionBase || environment.apiBase}/publicaciones-mp`;

  mias(): Observable<MisPublicaciones> { return this.http.get<MisPublicaciones>(`${this.url}/mias`); }
  subir(foto: string, enlace: string, archivoEn: string | null): Observable<{ success: boolean; fila: PublicacionMp }> {
    return this.http.post<{ success: boolean; fila: PublicacionMp }>(this.url, { foto, enlace, archivo_en: archivoEn });
  }
  quitar(id: number): Observable<{ success: boolean }> { return this.http.delete<{ success: boolean }>(`${this.url}/${id}`); }
  control(fecha: string): Observable<ControlPublicaciones> {
    return this.http.get<ControlPublicaciones>(this.url, { params: new HttpParams().set('fecha', fecha) });
  }
  revisar(id: number, cuerpo: { ok: true } | { ok: false; motivo: string } | { deshacer: true }): Observable<{ success: boolean; fila: PublicacionMp }> {
    return this.http.post<{ success: boolean; fila: PublicacionMp }>(`${this.url}/${id}/revisar`, cuerpo);
  }
}

/** Reduce la captura (máx. 1600 px, JPEG) para subirla rápido desde el celular. */
export function comprimirCaptura(archivo: File): Promise<string> {
  return new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onerror = () => mal(new Error('No se pudo leer la imagen.'));
    lector.onload = () => {
      const img = new Image();
      img.onerror = () => mal(new Error('El archivo no es una imagen válida.'));
      img.onload = () => {
        const max = 1600, k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        const ctx = c.getContext('2d');
        if (!ctx) { mal(new Error('No se pudo procesar la imagen.')); return; }
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        ok(c.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(lector.result);
    };
    lector.readAsDataURL(archivo);
  });
}

/** Fecha del archivo (lastModified) como 'YYYY-MM-DD HH:mm' (hora del celular): dato de apoyo para la jefatura. */
export function fechaArchivo(archivo: File): string | null {
  if (!archivo.lastModified) return null;
  const d = new Date(archivo.lastModified), p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** '2027-01-04 10:42:11' → '10:42' */
export const horaDe = (ts: string | null) => (ts ? ts.slice(11, 16) : '');
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
/** '2027-01-04' → '4-ene' */
export const diaPub = (f: string | null) => (f ? `${+f.slice(8, 10)}-${MESES[+f.slice(5, 7) - 1]}` : '');
