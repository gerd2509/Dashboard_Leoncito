import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEvent, HttpParams } from '@angular/common/http';
import { Observable, firstValueFrom, timeout } from 'rxjs';
import * as XLSX from 'xlsx';
import { environment } from '../../environments/environment';

/** Datasets que se pueden cargar desde el módulo Carga de Ventas. */
export type CargaTipo = 'ventas' | 'margen' | 'primeras-cuotas';

/** Datasets que se cargan POR PARTES (el navegador lee el Excel y manda bloques). */
export const CARGA_POR_LOTES: CargaTipo[] = ['ventas', 'primeras-cuotas'];

/** Avance de una carga por partes. */
export interface AvanceLotes { fase: 'leyendo' | 'subiendo'; hechos: number; total: number; }

/** Resultado de una carga (POST .../import). Los campos varían según el dataset. */
export interface ResultadoCargaVentas {
  success: boolean;
  filas: number;
  insertados?: number;    // ventas (upsert por CodigoCV)
  actualizados?: number;  // ventas
  codigos?: number;       // margen (nº de CodigoCV distintos)
  reemplazados?: number;  // margen (filas reemplazadas)
  updated_at: string;
  message?: string;
  procesando?: boolean;   // margen: el backend procesa en segundo plano → hay que consultar /estado
  faltan?: string[];      // ventas: columnas de siempre que no venían en el archivo (no se tocaron)
}

/** Venta Realzza con el DNI del cliente (GET /ventas-realzza/ventas-cliente). */
export interface VentaCliente {
  codigo_cv: number | string; fecha: string; dni: string; cliente: string | null; vendedor: string | null;
  sede: string; productos: string | null; monto: number; es_moto: boolean;
}

/** Estado de la tabla destino (GET .../estado). */
export interface EstadoVentas {
  success: boolean;
  total: number;
  updated_at: string | null;
  ultimaCarga: {
    cargado_por: string | null;
    archivo: string | null;
    filas: number;
    insertados?: number;
    actualizados?: number;
    codigos?: number;
    reemplazados?: number;
    creado_en: string;
  } | null;
  procesando?: boolean;      // margen: hay una carga corriendo en segundo plano
  error?: string | null;     // margen: mensaje de la última carga que falló en background
}

/**
 * Carga de Excel hacia el backend (sheets-api → Neon). Soporta dos destinos:
 * 'ventas' (tabla ventas, upsert por CodigoCV) y 'margen' (tabla margen_ventas,
 * reemplazo por CodigoCV). El navegador solo sube el archivo crudo (multipart).
 */
@Injectable({ providedIn: 'root' })
export class CargaVentasService {
  private http = inject(HttpClient);
  // ventas-service si está configurado; si no, cae al monolito sheets-api.
  private root = environment.ventasBase || environment.apiBase;

  private pathDe(tipo: CargaTipo): string {
    switch (tipo) {
      case 'margen':          return 'margen-ventas';
      case 'primeras-cuotas': return 'primeras-cuotas';
      default:                return 'ventas';
    }
  }

  /**
   * Carga POR PARTES: el Excel se lee aquí (el servidor no tiene memoria para abrir
   * AFECTACIONES desde 2020 con todas sus columnas) y se manda en bloques {headers, rows}.
   * En PRIMERAS CUOTAS todas las cuotas de un CodigoCV van en el mismo bloque, porque el
   * servidor reemplaza por CodigoCV. Al final se registra la carga.
   */
  async importarPorLotes(tipo: CargaTipo, archivo: File, cargadoPor: string,
                         avance: (a: AvanceLotes) => void): Promise<ResultadoCargaVentas> {
    avance({ fase: 'leyendo', hechos: 0, total: 0 });
    await new Promise(r => setTimeout(r, 30));   // deja pintar el aviso antes de leer
    const wb = XLSX.read(await archivo.arrayBuffer(), { type: 'array' });
    // Con varias hojas se usa la que tiene CodigoCV y más columnas (no siempre la primera).
    const esCv = (h: any) => String(h ?? '').toLowerCase().replace(/[^a-z]/g, '') === 'codigocv';
    let aoa: any[][] = [], ancho = -1;
    for (const nombre of wb.SheetNames) {
      const filas = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[nombre], { header: 1, raw: true, defval: null, blankrows: false });
      const cab = filas[0] || [];
      if (cab.some(esCv) && cab.length > ancho) { aoa = filas; ancho = cab.length; }
    }
    const headers = (aoa[0] || []).map(h => String(h ?? '').trim());
    const iCv = headers.findIndex(esCv);
    if (iCv < 0) throw new Error('El archivo no tiene la columna CodigoCV.');
    let data = aoa.slice(1).filter(f => f && f[iCv] !== null && f[iCv] !== '');
    if (!data.length) throw new Error('El archivo no tiene filas con CodigoCV.');

    // Bloques: ventas de 2000 filas (53 columnas); primeras cuotas (9 columnas) de ~4500 sin
    // partir un CodigoCV. Bloques grandes = pocas peticiones (el servidor limita 600 / 15 min).
    const bloques: any[][][] = [];
    if (tipo === 'primeras-cuotas') {
      data = data.map((f, i) => [f, i] as [any[], number])
        .sort((a, b) => (Number(a[0][iCv]) - Number(b[0][iCv])) || (a[1] - b[1])).map(x => x[0]);
      let actual: any[][] = [];
      for (let i = 0; i < data.length; i++) {
        actual.push(data[i]);
        const cambia = i + 1 >= data.length || String(data[i + 1][iCv]) !== String(data[i][iCv]);
        if (cambia && actual.length >= 4500) { bloques.push(actual); actual = []; }
      }
      if (actual.length) bloques.push(actual);
    } else {
      for (let i = 0; i < data.length; i += 2000) bloques.push(data.slice(i, i + 2000));
    }

    const ruta = `${this.root}/${this.pathDe(tipo)}/import`;
    const tot = { filas: 0, insertados: 0, actualizados: 0, codigos: 0, reemplazados: 0 };
    let faltan: string[] = [];   // columnas de siempre que el archivo no trae (se conservan las de la BD)
    for (let b = 0; b < bloques.length; b++) {
      avance({ fase: 'subiendo', hechos: b, total: bloques.length });
      let r: any = null;
      // Hasta 4 intentos por bloque (red / arranque en frío / reinicio del servidor). Cada intento
      // espera como máximo 3 min: si el servidor se reinicia a mitad de la carga la petición
      // nunca responde y antes la pantalla se quedaba cargando para siempre.
      for (let intento = 1; ; intento++) {
        try {
          r = await firstValueFrom(this.http.post<any>(`${ruta}/lote`, { headers, rows: bloques[b] }).pipe(timeout(180_000)));
          break;
        }
        catch (e: any) {
          if (intento >= 4 || (e?.status && e.status < 500)) {
            const msg = e?.error?.message || (e?.name === 'TimeoutError' ? 'El servidor no respondió.' : 'Se cortó la conexión.');
            throw new Error(`Falló el bloque ${b + 1} de ${bloques.length}: ${msg} Lo ya guardado se conserva; vuelve a subir el archivo para completar.`);
          }
          await new Promise(res => setTimeout(res, 5000 * intento));
        }
      }
      for (const k of Object.keys(tot) as (keyof typeof tot)[]) tot[k] += Number(r?.[k]) || 0;
      if (b === 0 && Array.isArray(r?.faltan)) faltan = r.faltan;
    }
    avance({ fase: 'subiendo', hechos: bloques.length, total: bloques.length });
    const fin = await firstValueFrom(this.http.post<any>(`${ruta}/fin`, { ...tot, archivo: archivo.name, cargado_por: cargadoPor }).pipe(timeout(60_000)));
    return tipo === 'primeras-cuotas'
      ? { success: true, filas: tot.filas, codigos: tot.codigos, reemplazados: tot.reemplazados, updated_at: fin?.updated_at ?? '' }
      : { success: true, filas: tot.filas, insertados: tot.insertados, actualizados: tot.actualizados, updated_at: fin?.updated_at ?? '', faltan };
  }

  /** Sube el Excel al dataset indicado. Emite progreso de subida + respuesta final. */
  importar(tipo: CargaTipo, archivo: File, cargadoPor: string): Observable<HttpEvent<ResultadoCargaVentas>> {
    const fd = new FormData();
    fd.append('archivo', archivo);
    fd.append('cargado_por', cargadoPor);
    return this.http.post<ResultadoCargaVentas>(`${this.root}/${this.pathDe(tipo)}/import`, fd, {
      reportProgress: true,
      observe: 'events',
    });
  }

  /** Total de filas y datos de la última carga del dataset indicado. */
  estado(tipo: CargaTipo): Observable<EstadoVentas> {
    return this.http.get<EstadoVentas>(`${this.root}/${this.pathDe(tipo)}/estado`);
  }

  /**
   * Trae las ventas (tabla ventas) filtradas por año y, opcionalmente, mes y sede.
   * Usado por ventas-sedes y pizarra-metas.
   */
  obtenerVentas(anio: number, opts?: { mes?: number; sede?: string; sedekeys?: string[]; lite?: boolean; refact?: boolean }): Observable<any[]> {
    let params = new HttpParams().set('anio', anio);
    if (opts?.lite) params = params.set('campos', 'lite');   // solo columnas de Ventas Sedes
    if (opts?.refact) params = params.set('refact', 1);      // marca es_refacturacion (conteo de operaciones)
    if (opts?.mes) params = params.set('mes', opts.mes);
    if (opts?.sede) params = params.set('sede', opts.sede);
    if (opts?.sedekeys?.length) params = params.set('sedekeys', opts.sedekeys.join(','));
    return this.http.get<any[]>(`${this.root}/ventas`, { params });
  }

  /**
   * Trae el margen (tabla margen_ventas, una fila por línea de producto) filtrado
   * por año y, opcionalmente, mes y sede. Usado por ventas-sedes (Ventas por Línea
   * Real) y pizarra-metas (KPI Margen %).
   */
  obtenerMargen(anio: number, opts?: { mes?: number; sede?: string; sedekeys?: string[]; realzza?: boolean; lite?: boolean }): Observable<any[]> {
    let params = new HttpParams().set('anio', anio);
    if (opts?.lite) params = params.set('lite', 1);
    if (opts?.mes) params = params.set('mes', opts.mes);
    if (opts?.sede) params = params.set('sede', opts.sede);
    if (opts?.realzza) params = params.set('realzza', 1);   // solo filas/columnas de Realzza (mucho más liviano)
    if (opts?.sedekeys?.length) params = params.set('sedekeys', opts.sedekeys.join(','));
    return this.http.get<any[]>(`${this.root}/margen-ventas`, { params });
  }

  /**
   * Neto real mensual por SEDE (todos los meses/años) para el evolutivo de Ventas Sedes:
   * ventas − NC no refacturadas − incautaciones. Devuelve [{sede, anio, mes, ...neto}].
   */
  obtenerEvolutivoSedes(): Observable<{ sede: string; anio: number; mes: number; ventas: number; nc: number; inc: number; neto: number }[]> {
    return this.http.get<{ sede: string; anio: number; mes: number; ventas: number; nc: number; inc: number; neto: number }[]>(`${this.root}/ventas/evolutivo`);
  }

  // ── Avance de Metas (módulo nuevo) ──
  /** Avance por sede: monto NETO + # ops por (sede, clase PROPIO/ALIADO, es_moto). */
  obtenerAvanceSedes(anio: number, mes?: number): Observable<{ sede: string; clase: 'PROPIO' | 'ALIADO'; es_moto: boolean; neto: number; ops: number }[]> {
    let params = new HttpParams().set('anio', anio);
    if (mes) params = params.set('mes', mes);
    return this.http.get<any[]>(`${this.root}/avance-sedes`, { params });
  }
  /** Avance por VENDEDOR: neto por (sede, vendedor, clase PROPIO/ALIADO). */
  obtenerAvanceVendedor(anio: number, mes?: number): Observable<{ sede: string; vendedor: string; clase: 'PROPIO' | 'ALIADO'; neto: number }[]> {
    let params = new HttpParams().set('anio', anio);
    if (mes) params = params.set('mes', mes);
    return this.http.get<any[]>(`${this.root}/avance-vendedor`, { params });
  }
  /** Metas editables del módulo Avance de Metas → { <clave>: meta }. */
  obtenerMetasAvance(): Observable<Record<string, number>> {
    return this.http.get<Record<string, number>>(`${this.root}/metas-avance`);
  }

  // ── Reporte Global (módulo nuevo) ──
  /** Neto + # ops por (sede, entidad, es_moto). Aliados = entidad ≠ LEONCITO. */
  obtenerReporteGlobal(anio: number, mes?: number, dia?: number): Observable<{ sede: string; entidad: string | null; es_moto: boolean; con_cuotas: boolean; neto: number; ops: number; monto_bruto: number; ops_bruto: number }[]> {
    let params = new HttpParams().set('anio', anio);
    if (mes) params = params.set('mes', mes);
    if (dia) params = params.set('dia', dia);
    return this.http.get<any[]>(`${this.root}/reporte-global`, { params });
  }
  /** Detalle de ventas (asesor, cliente, producto, monto, fecha) que arman una celda de
   *  cualquier cuadro "× Sede" del Reporte Global — `sedesRaw` son los textos de sede
   *  EXACTOS que el front agregó para esa fila (puede haber más de uno por sedeKey).
   *  `filtro.entidad` = Aliados/Motos por sede (GLOBAL GO/BRILLA/LEONCITO/…); `filtro.marca`
   *  / `filtro.tipo` = Motos por Marca/Tipo × sede (implica "solo motos" en el backend).
   *  `filtro.soloMoto` = Motos por Sede (entidad sola no basta: sin esto trae TODAS las
   *  ventas de esa entidad, no solo las motos). */
  obtenerReporteGlobalDetalle(
    anio: number, mes: number | undefined, dia: number | undefined, sedesRaw: string[],
    filtro: { entidad?: string; marca?: string; tipo?: string; soloMoto?: boolean; conCuotas?: boolean },
  ): Observable<{
    vendedor: string; cliente: string; producto: string; entidad: string; monto: number; dia_cv: number; mes_cv: number; anio_cv: number;
  }[]> {
    let params = new HttpParams().set('anio', anio).set('sede', sedesRaw.join(','));
    if (mes) params = params.set('mes', mes);
    if (dia) params = params.set('dia', dia);
    if (filtro.entidad !== undefined) params = params.set('entidad', filtro.entidad || '');
    if (filtro.marca) params = params.set('marca', filtro.marca);
    if (filtro.tipo) params = params.set('tipo', filtro.tipo);
    if (filtro.soloMoto) params = params.set('soloMoto', '1');
    if (filtro.conCuotas !== undefined) params = params.set('conCuotas', filtro.conCuotas ? '1' : '0');
    return this.http.get<any[]>(`${this.root}/reporte-global-detalle`, { params });
  }
  /** Motos a nivel detalle por (sede, credito PROPIO/GLOBAL, marca, tipo, vendedor) + # motos
   *  (neto, restando NC/incautaciones arrastradas) y motos_bruto (solo del periodo). */
  obtenerReporteGlobalMotos(anio: number, mes?: number, dia?: number): Observable<{ sede: string; credito: 'PROPIO' | 'GLOBAL'; marca: string; tipo: string; vendedor: string; motos: number; motos_bruto: number }[]> {
    let params = new HttpParams().set('anio', anio);
    if (mes) params = params.set('mes', mes);
    if (dia) params = params.set('dia', dia);
    return this.http.get<any[]>(`${this.root}/reporte-global-motos`, { params });
  }
  /** Ventas/margen por (sede, línea real) desde margen_ventas. */
  obtenerMargenLineaSede(anio: number, mes?: number, dia?: number): Observable<{ sede: string; linea_real: string; valor_venta: number; margen_total: number; ops: number }[]> {
    let params = new HttpParams().set('anio', anio);
    if (mes) params = params.set('mes', mes);
    if (dia) params = params.set('dia', dia);
    return this.http.get<any[]>(`${this.root}/margen-linea-sede`, { params });
  }
  /** Ventas por (tipo_producto, marca, sede) del mes — módulo "Ventas × Tipo de Producto". */
  obtenerMargenProducto(anio: number, mes?: number): Observable<{
    tipo_producto: string; marca: string; sede: string; vendedor: string;
    cantidad: number; monto: number; margen_total: number; ops: number;
  }[]> {
    let params = new HttpParams().set('anio', anio);
    if (mes) params = params.set('mes', mes);
    return this.http.get<any[]>(`${this.root}/margen-producto`, { params });
  }
  /**
   * Ventas netas por asesor × mes × categoría (Motos/Melamina/Resto) — módulo Ventas
   * por Línea y Evolutivo por Asesor. `tienda` (solo canal REALZZA): 'REALZZA' |
   * 'REALZZA PIURA' | 'REALZZA LIMA' — si no se manda, trae las 3 tiendas juntas.
   */
  obtenerVentasLineaAsesor(rango: { canal: 'CALL' | 'REALZZA'; anioDesde: number; mesDesde: number; anioHasta: number; mesHasta: number; tienda?: string }): Observable<{
    rows: { asesor: string; anio: number; mes: number; categoria: 'MOTOS' | 'MELAMINA' | 'RESTO'; monto: number; ops: number }[];
    mesesProyeccion: string[];
  }> {
    let params = new HttpParams()
      .set('canal', rango.canal)
      .set('anioDesde', rango.anioDesde).set('mesDesde', rango.mesDesde)
      .set('anioHasta', rango.anioHasta).set('mesHasta', rango.mesHasta);
    if (rango.tienda) params = params.set('tienda', rango.tienda);
    return this.http.get<any>(`${this.root}/ventas-linea-asesor`, { params });
  }
  /** Guarda (upsert) una meta editada directamente en el módulo. */
  guardarMetaAvance(clave: string, meta: number): Observable<any> {
    return this.http.put(`${this.root}/metas-avance`, { clave, meta });
  }

  /** Todas las ventas de un vendedor (para "Mi Panel"). Opcional: filtrar por año/mes. */
  obtenerVentasPorVendedor(vendedor: string, opts?: { anio?: number; mes?: number }): Observable<any[]> {
    let params = new HttpParams().set('vendedor', vendedor);
    if (opts?.anio) params = params.set('anio', opts.anio);
    if (opts?.mes) params = params.set('mes', opts.mes);
    return this.http.get<any[]>(`${this.root}/ventas`, { params });
  }

  /**
   * Ventas del evolutivo por canal (tablas ventas_call / ventas_realzza). Para
   * "Mi Panel": Call filtra por `vendedor` (nombre del asesor); Realzza por `sede`
   * (en Realzza el vendedor es la sede). El backend, con anio+mes, incluye las
   * ventas del mes (CV) ∪ las afectaciones (NC/refact) cuyo AF cae en ese mes.
   */
  obtenerVentasCanal(
    canal: 'call' | 'realzza',
    filtro: { vendedor?: string; sede?: string; anio?: number; mes?: number },
  ): Observable<any[]> {
    const path = canal === 'call' ? 'ventas-call' : 'ventas-realzza';
    let params = new HttpParams();
    if (filtro.vendedor) params = params.set('vendedor', filtro.vendedor);
    if (filtro.sede)     params = params.set('sede', filtro.sede);
    if (filtro.anio)     params = params.set('anio', filtro.anio);
    if (filtro.mes)      params = params.set('mes', filtro.mes);
    return this.http.get<any[]>(`${this.root}/${path}`, { params });
  }

  /**
   * Sueldo estimado del vendedor de PISO/SEDE (réplica del Excel de comisiones):
   * comisión Electro 1.5% + Melamina 3% + Motos 1% (neto de NC/Incau) + Bono Categoría
   * (derivada de la venta) + Bono Campañero (si el canal del CAP es CAMPAÑA).
   */
  obtenerSueldoSede(vendedor: string, anio: number, mes: number): Observable<any> {
    const params = new HttpParams().set('vendedor', vendedor).set('anio', anio).set('mes', mes);
    return this.http.get<any>(`${this.root}/ventas-sedes/sueldo`, { params });
  }

  // ── Maestro Metas por Sede (Fase 2: gate del Bono Volumen) ──
  getMetaSede(anio: number, mes: number): Observable<any[]> {
    const params = new HttpParams().set('anio', anio).set('mes', mes);
    return this.http.get<any[]>(`${this.root}/meta-sede`, { params });
  }
  guardarMetaSede(p: { sede: string; anio: number; mes: number; meta: number }): Observable<any> {
    return this.http.post<any>(`${this.root}/meta-sede`, p);
  }
  eliminarMetaSede(id: number): Observable<any> {
    return this.http.delete<any>(`${this.root}/meta-sede/${id}`);
  }

  // ── Maestro Metas por Tipo de Base (Realzza) ──
  /** Grid del maestro: tipos de base con su meta del mes. */
  getMetaTipoBase(anio: number, mes: number): Observable<any[]> {
    const params = new HttpParams().set('anio', anio).set('mes', mes);
    return this.http.get<any[]>(`${this.root}/meta-tipo-base`, { params });
  }
  /** Todas las metas del año [{tipo_base, anio, mes, meta}] → para Ventas Realzza. */
  getMetaTipoBaseAnio(anio: number): Observable<any[]> {
    const params = new HttpParams().set('anio', anio);
    return this.http.get<any[]>(`${this.root}/meta-tipo-base`, { params });
  }
  guardarMetaTipoBase(p: { tipo_base: string; anio: number; mes: number; meta: number }): Observable<any> {
    return this.http.post<any>(`${this.root}/meta-tipo-base`, p);
  }
  eliminarMetaTipoBase(id: number): Observable<any> {
    return this.http.delete<any>(`${this.root}/meta-tipo-base/${id}`);
  }

  /**
   * Conteo de LEADS KOMMO ingresados por mes (tablas leads_kommo_call/realzza),
   * según su fecha de creación. Para la "Maduración de Leads". Devuelve
   * [{ anio, mes, total }]. Opcional: filtrar por año.
   */
  obtenerLeadsPorMes(canal: 'call' | 'realzza', anio?: number, tienda?: string): Observable<{ anio: number; mes: number; total: number }[]> {
    const path = canal === 'call' ? 'leads-kommo-call' : 'leads-kommo-realzza';
    let params = new HttpParams();
    if (anio) params = params.set('anio', anio);
    if (tienda) params = params.set('tienda', tienda);
    return this.http.get<{ anio: number; mes: number; total: number }[]>(`${this.root}/${path}`, { params });
  }

  /**
   * Conteo de LEADS KOMMO ingresados por DÍA (para el gráfico de leads/día en la
   * Maduración de Leads). Devuelve [{ anio, mes, dia, total }]. Opcional: por año.
   * `tienda` (solo Realzza): 'REALZZA' | 'REALZZA PIURA' | 'REALZZA LIMA' — clasifica
   * por el nombre del Embudo de ventas de Kommo (…PIURA / …LIMA / el resto = Chiclayo).
   */
  obtenerLeadsPorDia(canal: 'call' | 'realzza', anio?: number, tienda?: string): Observable<{ anio: number; mes: number; dia: number; total: number }[]> {
    const path = canal === 'call' ? 'leads-kommo-call' : 'leads-kommo-realzza';
    let params = new HttpParams().set('por', 'dia');
    if (anio) params = params.set('anio', anio);
    if (tienda) params = params.set('tienda', tienda);
    return this.http.get<{ anio: number; mes: number; dia: number; total: number }[]>(`${this.root}/${path}`, { params });
  }

  /**
   * Leads KOMMO en DETALLE (fila por fila) de un mes — para Embudos de Gestión
   * (embudo KOMMO/LEADS): ASIGNADOS = # leads creados ese mes; CONTACTADOS = los
   * que ya tienen "Modificado por".
   */
  obtenerLeadsDetalle(canal: 'call' | 'realzza', anio: number, mes: number, tienda?: string): Observable<{ id: number; nombre_lead: string; responsable: string; modificado_por: string }[]> {
    const path = canal === 'call' ? 'leads-kommo-call' : 'leads-kommo-realzza';
    let params = new HttpParams().set('anio', anio).set('mes', mes);
    if (tienda) params = params.set('tienda', tienda);
    return this.http.get<any[]>(`${this.root}/${path}/detalle`, { params });
  }

  /**
   * Dispara la sincronización de leads de Kommo (solo Realzza — esa es la cuenta de
   * Kommo conectada) en segundo plano y responde de inmediato: una cuenta grande
   * puede tardar varios minutos y una sola petición HTTP no aguanta tanto. Hay que
   * consultar el avance con estadoSyncLeadsKommo() en vez de esperar esta respuesta.
   */
  sincronizarLeadsKommo(anio: number, mes: number): Observable<{ success: boolean; iniciado: boolean; message: string }> {
    const params = new HttpParams().set('anio', anio).set('mes', mes);
    return this.http.post<any>(`${this.root}/leads-kommo-realzza/sync-kommo`, {}, { params });
  }

  /** Avance de la sincronización en segundo plano disparada por sincronizarLeadsKommo(). */
  estadoSyncLeadsKommo(): Observable<{
    success: boolean; enProgreso: boolean; inicio: string | null;
    resultado: { filas: number; insertados: number; actualizados: number; eliminados?: number; incremental: boolean } | null;
    error: string | null;
    // De la última corrida YA TERMINADA (0 = nunca se sincronizó) — para mostrar
    // "última sincronización: hace X" sin depender de una sincronización en curso.
    ultimaSincronizacionUnix: number | null;
  }> {
    return this.http.get<any>(`${this.root}/leads-kommo-realzza/sync-kommo/estado`);
  }

  /** Fecha (YYYY-MM-DD) del primer lead de Piura/Lima en su cuenta Kommo propia; null si
   *  aún no tiene leads. aplica=false para Chiclayo (sin corte). */
  obtenerInicioCuentaKommo(tienda: string): Observable<{ aplica: boolean; fecha: string | null }> {
    return this.http.get<any>(`${this.root}/leads-kommo-realzza/inicio-cuenta`, { params: { tienda } });
  }

  /**
   * Listado de leads Kommo Realzza del mes: ID, nombre del cliente, embudo, estado,
   * fechas y quién modificó por última vez — para ver de un vistazo si está
   * respondido. `tienda`: 'REALZZA' | 'REALZZA PIURA' | 'REALZZA LIMA'.
   */
  /** `anio`/`mes` opcionales: sin ellos trae TODOS los leads (cualquier mes) — para
   *  el "Ver todo" del listado. */
  obtenerListadoLeadsKommo(anio?: number, mes?: number, tienda?: string): Observable<{
    id: number; nombre_cliente: string; embudo: string; estado: string; responsable: string; etiquetas: string;
    fecha_creacion: string; ultima_modificacion: string; modificado_por: string; respondido: boolean;
  }[]> {
    let params = new HttpParams();
    if (anio) params = params.set('anio', anio);
    if (mes) params = params.set('mes', mes);
    if (tienda) params = params.set('tienda', tienda);
    return this.http.get<any[]>(`${this.root}/leads-kommo-realzza/listado`, { params });
  }

  /**
   * Leads a cargo de cada asesor (columna Embudo de ventas de Kommo) en el rango de
   * fechas, con cuántos siguen SIN RESPONDER (columna "Modificado por" vacía — ojo:
   * no distingue entre "nunca se respondió" y "se respondió pero el lead volvió a
   * escribir y no se le respondió de nuevo", solo si el último registro de Kommo
   * quedó sin un "modificado por"). Para la Maduración de Leads.
   */
  obtenerLeadsPorAsesor(
    canal: 'call' | 'realzza',
    rango: { anioDesde: number; mesDesde: number; anioHasta: number; mesHasta: number },
    tienda?: string,
  ): Observable<{ asesor: string; total: number; sin_responder: number }[]> {
    const path = canal === 'call' ? 'leads-kommo-call' : 'leads-kommo-realzza';
    let params = new HttpParams()
      .set('anioDesde', rango.anioDesde).set('mesDesde', rango.mesDesde)
      .set('anioHasta', rango.anioHasta).set('mesHasta', rango.mesHasta);
    if (tienda) params = params.set('tienda', tienda);
    return this.http.get<any[]>(`${this.root}/${path}/por-asesor`, { params });
  }

  /**
   * Data del módulo Ventas Realzza reconstruyendo los 2 movimientos (CV y NC) de cada
   * venta por AÑO: la venta cuenta en su mes CV, la NC resta en su mes de AF. Respeta el
   * TipoBase de ventas_realzza (Realzza tal cual; CALL solo si se puso a mano).
   */
  obtenerVentasRealzzaModulo(anio: number): Observable<any[]> {
    return this.http.get<any[]>(`${this.root}/ventas-realzza/modulo`, { params: new HttpParams().set('anio', anio) });
  }
  /** Ventas Realzza (cualquier tienda, sin acotar mes) atribuidas a un código de Call
   *  (asesor_venta). Para que Mi Panel sume sus derivaciones a Realzza en el sueldo. */
  obtenerVentasRealzzaPorCC(cc: string): Observable<any[]> {
    return this.http.get<any[]>(`${this.root}/ventas-realzza/por-cc`, { params: new HttpParams().set('cc', cc) });
  }
  /** Evolutivo mensual Realzza (neto por mes) desde ventas_realzza; para el gráfico. */
  obtenerVentasRealzzaEvolutivo(tienda?: string): Observable<{ anio: number; mes: number; ventas: number; nc: number; neto: number }[]> {
    const params = tienda ? new HttpParams().set('tienda', tienda) : undefined;
    return this.http.get<{ anio: number; mes: number; ventas: number; nc: number; neto: number }[]>(`${this.root}/ventas-realzza/evolutivo`, { params });
  }
  /** Clientes que compraron en ese mes y YA tenían un registro de venta anterior (DNI sin
   *  ceros a la izquierda + fecha del último). Los demás son clientes nuevos de verdad. */
  obtenerComprasPrevias(anio: number, mes: number): Observable<{ dni: string; ultima: string }[]> {
    return this.http.get<{ dni: string; ultima: string }[]>(`${this.root}/ventas/compras-previas`, { params: new HttpParams().set('anio', anio).set('mes', mes) });
  }
  /** Ventas Realzza válidas con DNI del cliente (fechas aaaa-mm-dd), para cruzar agendamientos. */
  obtenerVentasRealzzaCliente(desde: string, hasta: string): Observable<{ corte: string | null; rows: VentaCliente[] }> {
    return this.http.get<{ corte: string | null; rows: VentaCliente[] }>(`${this.root}/ventas-realzza/ventas-cliente`,
      { params: new HttpParams().set('desde', desde).set('hasta', hasta) });
  }
  /** Operaciones netas de solo MOTOS por mes, agrupadas KOMMO / MARKET PLACE. */
  obtenerVentasRealzzaMotosFuente(rango: { anioDesde: number; mesDesde: number; anioHasta: number; mesHasta: number }, tienda?: string):
    Observable<{ anio: number; mes: number; grupo: 'KOMMO' | 'MARKETPLACE'; ops: number }[]> {
    let params = new HttpParams()
      .set('anioDesde', rango.anioDesde).set('mesDesde', rango.mesDesde)
      .set('anioHasta', rango.anioHasta).set('mesHasta', rango.mesHasta);
    if (tienda) params = params.set('tienda', tienda);
    return this.http.get<any[]>(`${this.root}/ventas-realzza/motos-fuente`, { params });
  }

  // ── Atribución de Ventas por canal ──
  //   Call    → tabla `ventas` × gestion_call (AsesorVenta/CC + TipoCliente/TipoBase).
  //   Realzza → tabla `ventas_realzza` × gestion_realzza (TipoBase) + margen_ventas.
  private atribBase(canal: 'call' | 'realzza'): string {
    return canal === 'realzza' ? 'ventas-realzza' : 'ventas-call';
  }
  private anioMes(anio?: number, mes?: number): HttpParams {
    let params = new HttpParams();
    if (anio) params = params.set('anio', anio);
    if (mes) params = params.set('mes', mes);
    return params;
  }

  /** Cruza las ventas del canal con su gestión de derivación (Call: CC+tipos; Realzza: TipoBase). */
  cruzarDerivacion(canal: 'call' | 'realzza', anio?: number, mes?: number): Observable<{ success: boolean; actualizados: number; total: number }> {
    return this.http.post<{ success: boolean; actualizados: number; total: number }>(
      `${this.root}/${this.atribBase(canal)}/cruzar`, {}, { params: this.anioMes(anio, mes) });
  }
  /** Lista TODAS las ventas del mes con su atribución (para la tabla de revisión).
   *  `tienda` (solo Realzza): REALZZA / REALZZA PIURA / REALZZA LIMA — Chiclayo si se omite. */
  listarAtribucion(canal: 'call' | 'realzza', anio?: number, mes?: number, tienda?: string): Observable<any[]> {
    let params = this.anioMes(anio, mes);
    if (tienda) params = params.set('tienda', tienda);
    return this.http.get<any[]>(`${this.root}/${this.atribBase(canal)}/atribucion`, { params });
  }
  /** Busca ese DNI en las ventas del mes + sugerencia de derivación (asignar a mano). */
  buscarVenta(canal: 'call' | 'realzza', dni: string, anio?: number, mes?: number, tienda?: string): Observable<any[]> {
    let params = this.anioMes(anio, mes).set('dni', dni);
    if (tienda) params = params.set('tienda', tienda);
    return this.http.get<any[]>(`${this.root}/${this.atribBase(canal)}/buscar`, { params });
  }
  /**
   * Edita a mano la atribución de una venta (queda protegida del re-cruce). Solo se
   * mandan los campos presentes. Call: vendedor/contacto/tipo_cliente/tipo_base.
   * Realzza: tipo_base/asesor_venta.
   */
  guardarAtribucion(canal: 'call' | 'realzza', codigo: number, datos: {
    vendedor?: string; contacto?: string; tipo_cliente?: string; tipo_base?: string; asesor_venta?: string; extranjero?: boolean;
  }): Observable<any> {
    return this.http.put(`${this.root}/${this.atribBase(canal)}/${codigo}`, datos);
  }
  /**
   * Consolida el mes hacia la tabla histórica del canal.
   *  - Call:    merge/upsert desde `ventas` → ventas_call (actualiza + agrega).
   *  - Realzza: agrega desde `ventas` → ventas_realzza SOLO lo nuevo (no cambia lo existente).
   */
  consolidarVentas(canal: 'call' | 'realzza', anio?: number, mes?: number, tienda?: string): Observable<{ success: boolean; insertados: number; actualizados?: number; total?: number }> {
    let params = this.anioMes(anio, mes);
    if (tienda) params = params.set('tienda', tienda);
    return this.http.post<{ success: boolean; insertados: number; actualizados?: number; total?: number }>(
      `${this.root}/${this.atribBase(canal)}/consolidar`, {}, { params });
  }

  // ── Atribución de SEDES (Lambayeque / Ferreñafe) → `ventas` × gestion_sedes_deriv ──
  //   La "fuente generadora" = TIPO DE BASE de la derivación; cruce SOLO por DNI + sede.
  listarAtribucionSede(sede: string, anio?: number, mes?: number): Observable<any[]> {
    // El cruce se hace EN VIVO con el formulario → cache-bust (_) para que el navegador
    // nunca reuse una respuesta cacheada y siempre traiga el estado real de la derivación.
    return this.http.get<any[]>(`${this.root}/ventas-sedes/atribucion`,
      { params: this.anioMes(anio, mes).set('sede', sede).set('_', Date.now().toString()) });
  }
  buscarVentaSede(sede: string, dni: string, anio?: number, mes?: number): Observable<any[]> {
    return this.http.get<any[]>(`${this.root}/ventas-sedes/buscar`,
      { params: this.anioMes(anio, mes).set('sede', sede).set('dni', dni).set('_', Date.now().toString()) });
  }
  /** Persiste la fuente generadora (atrib_fuente_sede) desde la derivación, por sede. */
  cruzarSede(sede: string, anio?: number, mes?: number): Observable<{ success: boolean; actualizados: number }> {
    return this.http.post<{ success: boolean; actualizados: number }>(
      `${this.root}/ventas-sedes/cruzar`, {}, { params: this.anioMes(anio, mes).set('sede', sede) });
  }
  /** Edita a mano la fuente generadora de una venta de sede. */
  guardarFuenteSede(codigo: number, fuente: string): Observable<any> {
    return this.http.put(`${this.root}/ventas-sedes/${codigo}`, { fuente });
  }
  // ── Concreción de Cartera por Sede (módulo nuevo) ──
  /** Meses que ya tienen base asignada cargada (para el selector del módulo). */
  obtenerMesesCarteraMensual(): Observable<{ anio: number; mes: number }[]> {
    return this.http.get<{ anio: number; mes: number }[]>(`${this.root}/cartera-mensual/meses`);
  }
  /** Filas de la base asignada de ese mes (para cruzarlas con las ventas en el navegador). */
  obtenerCarteraMensual(anio: number, mes: number): Observable<{ dni: string; vendedor: string; tipoBase: string; tipoCliente: string; sede: string }[]> {
    const params = new HttpParams().set('anio', anio).set('mes', mes);
    return this.http.get<any[]>(`${this.root}/cartera-mensual`, { params });
  }
  /** Sube (reemplaza) la base asignada de un mes. Emite progreso real de subida
   *  (reportProgress) — bases grandes (miles de filas) tardan en mandarse. */
  importarCarteraMensual(anio: number, mes: number, filas: { dni: string; vendedor: string; tipoBase: string; tipoCliente: string; sede: string }[]): Observable<HttpEvent<{ success: boolean; filas: number }>> {
    return this.http.post<{ success: boolean; filas: number }>(`${this.root}/cartera-mensual/import`, { anio, mes, filas }, {
      reportProgress: true,
      observe: 'events',
    });
  }
  /** Resultado congelado de un mes (vacío si ese mes todavía no se congeló). */
  obtenerSnapshotCarteraMensual(anio: number, mes: number): Observable<{ sede: string; asignados: number; vendidos: number; monto: number }[]> {
    const params = new HttpParams().set('anio', anio).set('mes', mes);
    return this.http.get<any[]>(`${this.root}/cartera-mensual/snapshot`, { params });
  }
  /** Congela el resultado ya calculado de un mes que quedó en el pasado. */
  guardarSnapshotCarteraMensual(anio: number, mes: number, filas: { sede: string; asignados: number; vendidos: number; monto: number }[]): Observable<any> {
    return this.http.post(`${this.root}/cartera-mensual/snapshot`, { anio, mes, filas });
  }

  /**
   * Sincroniza la tabla gestion_sedes_deriv con las respuestas ACTUALES del formulario
   * (POST a sheets-api). Tras esto, "Cargar lista" cruza contra la derivación al día.
   */
  sincronizarSedesDeriv(): Observable<{ success: boolean; leidas: number; insertados: number }> {
    return this.http.post<{ success: boolean; leidas: number; insertados: number }>(
      `${environment.apiBase}/gestion-sedes-deriv/sync`, {});
  }
}
