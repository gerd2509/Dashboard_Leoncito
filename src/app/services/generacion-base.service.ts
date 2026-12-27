import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, firstValueFrom } from 'rxjs';
import * as XLSX from 'xlsx';
import { environment } from '../../environments/environment';

/** Archivos propios de cada generación (AFECTACIONES y PRIMERAS CUOTAS van en Carga de Datos). */
export type ArchivoGeneracion = 'afiliaciones' | 'masiva';

export interface Generacion {
  id: number;
  tipo: 'FIN_MES' | 'QUINCENA';
  periodo: string;        // 'YYYY-MM' = mes de la base que se entrega
  fecha_corte: string;    // 'YYYY-MM-DD'
  estado: string;
  creado_por: string | null;
  creado_en: string;
  afiliaciones: number;
  afiliaciones_entran: number;
  masiva: number;
  candidatos: number;
  candidatos_en: string | null;
  base: number;
  base_en: string | null;
  asignado_en: string | null;
}

export interface ResumenCandidatos {
  success: boolean;
  universo: number; entran: number; retanqueo: number; dormidos: number; dormidos_extra: number;
  /** Retanqueo cruzado con la «base actual» del mes del corte. */
  ret_en_base: number; ret_en_gestion: number; ret_nuevos: number;
  base_actual: { mes?: string; cartera_piso?: number | null; fin_mes?: number };
  descartes: { motivo: string; n: number }[];
  por_vigencia: { vigencia: string; n: number }[];
  calculado_en: string | null;
}

export interface Candidato {
  dni: string; cuotas_adeuda: number; cuotas_pagadas: number; ultima_fecha_pago: string | null; dias: number | null;
  atraso_max: number; ult_estado: string; vivienda: string; microzona: string; tipo_cliente: string;
  vcto_prox: string | null; atraso_ult_cv: number | null; rango: number | null; vigencia: string;
  retanqueo: boolean; dormido: boolean; en_base: boolean; en_gestion: boolean; entra: boolean; motivo: string | null;
}

/** Paso 3: resumen de la base armada. */
export interface ResumenBase {
  success: boolean;
  total: number; entran: number; afiliaciones: number; con_numeros: number; sin_numeros: number;
  con_proveedor: number; con_cel_actual: number; con_gestion: number; sin_masiva: number;
  descartes: { motivo: string; n: number }[];
  por_tipo_base: { k: string; n: number }[];
  por_tipo_cliente: { k: string; n: number }[];
  por_zona: { k: string; n: number }[];
  armado_en: string | null;
}

/** Fila de la base armada (= Sheet1 del DniSeleccionador). */
export type FilaBase = Record<string, string | number | boolean | null>;

export interface EstadoProveedor {
  success: boolean; dnis: number; con_celular: number; actualizado_en: string | null;
  ultima_carga: { archivo: string | null; filas: number; modo: string; cargado_por: string | null; creado_en: string } | null;
}

/** Paso 4: asignación (destino de cada zona, sedes activas del CAP y resumen). */
export interface ConfigCall { asesora: string; sedes: string[]; cantidad: number; }
export interface AvisosAsignacion {
  sin_destino: { zona: string; n: number }[];
  sedes_sin_vendedores: { sede: string; n: number }[];
  vendedores_sin_cartera: { sede: string; vendedor: string }[];
}
export interface EstadoAsignacion {
  success: boolean;
  zonas: { zona: string; n: number; destino: string | null; por_defecto: string | null }[];
  sedes: { sede: string; vendedores: string[] }[];
  cfg: { call?: ConfigCall; avisos?: AvisosAsignacion } | null;
  asignado_en: string | null;
  resumen: {
    por_sede_canal: { sede: string; canal: string; n: number }[];
    por_vendedor: { sede: string; vendedor: string; piso: number; contact: number; realzza: number; call: number; total: number }[];
    avisos: AvisosAsignacion | null;
  } | null;
}

export interface LocalFijo { local: string; sede: string | null; filtro_bds: boolean; }
export interface MicrozonaFija { microzona: string; zona: string | null; atendida: boolean; dormidos: boolean; }

export interface ResumenGeneracion {
  success: boolean;
  afiliaciones: {
    total: number; entran: number; dnis_entran: number;
    por_estado: { estado: string; bancarizacion: string; n: number; entra: boolean }[];
  };
  masiva: {
    total: number; dnis: number; con_telefono: number;
    por_bancarizacion: { bancarizacion: string; n: number }[];
  };
  archivos: { tipo: ArchivoGeneracion; archivo: string | null; filas: number; cargado_por: string | null; creado_en: string }[];
}

/** Generación de Base (solo admin): corridas de fin de mes / quincena y sus archivos. */
@Injectable({ providedIn: 'root' })
export class GeneracionBaseService {
  private http = inject(HttpClient);
  private root = `${environment.generacionBase}/generaciones`;
  private cfg = `${environment.generacionBase}/config`;

  listar(): Observable<Generacion[]> {
    return this.http.get<Generacion[]>(this.root);
  }

  crear(tipo: Generacion['tipo'], periodo: string, fechaCorte: string): Observable<{ success: boolean; id: number }> {
    return this.http.post<{ success: boolean; id: number }>(this.root, { tipo, periodo, fecha_corte: fechaCorte });
  }

  eliminar(id: number): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${this.root}/${id}`);
  }

  resumen(id: number): Observable<ResumenGeneracion> {
    return this.http.get<ResumenGeneracion>(`${this.root}/${id}/resumen`);
  }

  /** Paso 2: calcula los candidatos en el servidor (tarda ~30 s) y los guarda en la generación. */
  calcularCandidatos(id: number): Observable<{ success: boolean; universo: number }> {
    return this.http.post<{ success: boolean; universo: number }>(`${this.root}/${id}/candidatos`, {});
  }

  resumenCandidatos(id: number): Observable<ResumenCandidatos> {
    return this.http.get<ResumenCandidatos>(`${this.root}/${id}/candidatos/resumen`);
  }

  /** Detalle para Excel: solo los que entran, o todos (con el motivo de descarte). */
  candidatos(id: number, todos = false): Observable<Candidato[]> {
    return this.http.get<Candidato[]>(`${this.root}/${id}/candidatos${todos ? '?todos=1' : ''}`);
  }

  /** Paso 3: arma la base (datos de la última compra, teléfonos, gestión, masiva). ~40 s. */
  armarBase(id: number): Observable<{ success: boolean; filas: number }> {
    return this.http.post<{ success: boolean; filas: number }>(`${this.root}/${id}/base`, {});
  }

  resumenBase(id: number): Observable<ResumenBase> {
    return this.http.get<ResumenBase>(`${this.root}/${id}/base/resumen`);
  }

  base(id: number, todos = false): Observable<FilaBase[]> {
    return this.http.get<FilaBase[]>(`${this.root}/${id}/base${todos ? '?todos=1' : ''}`);
  }

  /** Paso 4 */
  asignacion(id: number): Observable<EstadoAsignacion> {
    return this.http.get<EstadoAsignacion>(`${this.root}/${id}/asignacion`);
  }

  asignar(id: number, call: ConfigCall): Observable<{ success: boolean; filas: number; avisos: AvisosAsignacion }> {
    return this.http.post<{ success: boolean; filas: number; avisos: AvisosAsignacion }>(`${this.root}/${id}/asignar`, { call });
  }

  /** Destino fijo de una zona ('' = el de por defecto). */
  guardarDestino(zona: string, destino: string): Observable<{ success: boolean }> {
    return this.http.put<{ success: boolean }>(`${this.cfg}/zona-destino`, { zona, destino });
  }

  proveedor(): Observable<EstadoProveedor> {
    return this.http.get<EstadoProveedor>(`${environment.generacionBase}/proveedor`);
  }

  /**
   * Sube la lista del Proveedor Externo (DNI + Cel1-3). Sirve la plantilla entera
   * (2_Plantilla_DniSeleccionador_Filtrado: se usa la hoja PROVEDOR) o un Excel solo con esa tabla.
   * 'combinar' actualiza/agrega por DNI; 'reemplazar' borra la lista anterior.
   */
  async subirProveedor(archivo: File, modo: 'combinar' | 'reemplazar',
                       avance: (txt: string, pct: number) => void): Promise<{ filas: number; sinDni: number }> {
    avance('Leyendo el Excel en tu equipo…', 0);
    await new Promise(r => setTimeout(r, 30));
    const buf = await archivo.arrayBuffer();
    // Si es la plantilla entera (33 MB, 5 hojas) solo se lee la hoja PROVEDOR: mucho más rápido.
    const nombres = XLSX.read(buf, { type: 'array', bookSheets: true }).SheetNames;
    const hojaProv = nombres.find(n => /PROVE/i.test(n));
    const wb = XLSX.read(buf, { type: 'array', ...(hojaProv ? { sheets: hojaProv } : {}) });
    const norm = (h: any) => String(h ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const CLAVES = ['DNITXT', 'DNI', 'NRODOCUMENTOCPT', 'NRODOCUMENTO', 'DOCUMENTO', 'DNICLIENTE'];
    const esCel = (h: any) => /^(CEL|CELULAR|TELEFONO|TEL|MOVIL)[0-9]*$/.test(norm(h));
    // Primero la hoja que se llame PROVEDOR/PROVEEDOR; si no, la primera con DNI + celulares.
    const hojas = [...wb.SheetNames].sort((a, b) => Number(/PROVE/i.test(b)) - Number(/PROVE/i.test(a)));
    let filas: any[][] = [], iCab = -1;
    for (const nombre of hojas) {
      const f = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[nombre], { header: 1, raw: true, defval: null, blankrows: false });
      const i = f.slice(0, 15).findIndex(r => Array.isArray(r) && r.some(h => CLAVES.includes(norm(h))) && r.some(esCel));
      if (i >= 0) { filas = f; iCab = i; break; }
    }
    if (iCab < 0) throw new Error('No encontré una hoja con la columna del DNI y Cel1, Cel2, Cel3.');
    const headers = filas[iCab].map(h => (h === null || h === undefined ? '' : String(h).trim()));
    const data = filas.slice(iCab + 1);
    if (!data.length) throw new Error('La hoja no tiene filas debajo de los encabezados.');

    const B = 2000, total = Math.ceil(data.length / B);
    let guardadas = 0, sinDni = 0;
    for (let b = 0; b < total; b++) {
      avance(`Guardando bloque ${b + 1} de ${total}…`, Math.round((b / total) * 100));
      const body = { headers, rows: data.slice(b * B, (b + 1) * B), inicio: b === 0, modo };
      let r: any = null;
      for (let intento = 1; ; intento++) {
        try { r = await firstValueFrom(this.http.post<any>(`${environment.generacionBase}/proveedor/lote`, body)); break; }
        catch (e: any) {
          if (intento >= 3 || (e?.status && e.status < 500)) {
            throw new Error(e?.error?.message || `Falló el bloque ${b + 1} de ${total}. Vuelve a subir el archivo.`);
          }
          await new Promise(res => setTimeout(res, 3000 * intento));
        }
      }
      guardadas += Number(r?.filas) || 0;
      sinDni += Number(r?.sin_dni) || 0;
    }
    avance('Terminando…', 100);
    await firstValueFrom(this.http.post(`${environment.generacionBase}/proveedor/fin`, { archivo: archivo.name, filas: guardadas, modo }));
    return { filas: guardadas, sinDni };
  }

  config(): Observable<{ success: boolean; locales: LocalFijo[]; microzonas: MicrozonaFija[] }> {
    return this.http.get<{ success: boolean; locales: LocalFijo[]; microzonas: MicrozonaFija[] }>(this.cfg);
  }

  guardarLocal(l: LocalFijo): Observable<{ success: boolean }> {
    return this.http.put<{ success: boolean }>(`${this.cfg}/local`, l);
  }

  guardarMicrozona(m: MicrozonaFija): Observable<{ success: boolean }> {
    return this.http.put<{ success: boolean }>(`${this.cfg}/microzona`, m);
  }

  /**
   * Lee el Excel aquí y lo manda por bloques. La fila de encabezados es la primera que tenga
   * una columna DNI (en AFILIACIONES las columnas A:B son metadatos del reporte). Volver a
   * subir un archivo lo REEMPLAZA (el primer bloque borra lo anterior de esa generación).
   */
  async subir(id: number, tipo: ArchivoGeneracion, archivo: File,
              avance: (txt: string, pct: number) => void): Promise<{ filas: number; sinDni: number }> {
    avance('Leyendo el Excel en tu equipo…', 0);
    await new Promise(r => setTimeout(r, 30));
    const wb = XLSX.read(await archivo.arrayBuffer(), { type: 'array' });
    const esDni = (h: any) => String(h ?? '').toUpperCase().replace(/[^A-Z]/g, '') === 'DNI';
    let filas: any[][] = [], iCab = -1;
    for (const nombre of wb.SheetNames) {
      const f = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[nombre], { header: 1, raw: true, defval: null, blankrows: false });
      const i = f.slice(0, 15).findIndex(r => Array.isArray(r) && r.some(esDni));
      if (i >= 0) { filas = f; iCab = i; break; }
    }
    if (iCab < 0) throw new Error('No encontré la columna DNI en el archivo.');
    const headers = filas[iCab].map(h => (h === null || h === undefined ? '' : String(h).trim()));
    const data = filas.slice(iCab + 1);
    if (!data.length) throw new Error('El archivo no tiene filas debajo de los encabezados.');

    const B = 2000, total = Math.ceil(data.length / B);
    let guardadas = 0, sinDni = 0;
    for (let b = 0; b < total; b++) {
      avance(`Guardando bloque ${b + 1} de ${total}…`, Math.round((b / total) * 100));
      const body = { headers, rows: data.slice(b * B, (b + 1) * B), inicio: b === 0 };
      let r: any = null;
      for (let intento = 1; ; intento++) {
        try { r = await firstValueFrom(this.http.post<any>(`${this.root}/${id}/archivo/${tipo}/lote`, body)); break; }
        catch (e: any) {
          if (intento >= 3 || (e?.status && e.status < 500)) {
            throw new Error(e?.error?.message || `Falló el bloque ${b + 1} de ${total}. Vuelve a subir el archivo.`);
          }
          await new Promise(res => setTimeout(res, 3000 * intento));
        }
      }
      guardadas += Number(r?.filas) || 0;
      sinDni += Number(r?.sin_dni) || 0;
    }
    avance('Terminando…', 100);
    await firstValueFrom(this.http.post(`${this.root}/${id}/archivo/${tipo}/fin`, { archivo: archivo.name, filas: guardadas }));
    return { filas: guardadas, sinDni };
  }
}
