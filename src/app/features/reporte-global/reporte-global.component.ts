import { Component, inject, OnInit } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { lastValueFrom } from 'rxjs';
import { Workbook } from 'exceljs';
import * as FileSaver from 'file-saver';
import { CargaVentasService } from '../../services/carga-ventas.service';
import { SedeConfigService } from '../../services/sede-config.service';
import { DX_COMMON_MODULES } from '../dx_common_modules';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { AvisoErrorComponent } from '../../shared/aviso-error/aviso-error.component';
import { CargaComponent } from '../../shared/skeleton/carga.component';
import { SkeletonComponent } from '../../shared/skeleton/skeleton.component';
import { aniosDisponibles } from '../../shared/anios';

interface ColPivot {
  key: string; label: string;
  // Solo para Motos por Sede: "Propio (Leoncito)" se parte en Crédito/Contado — la
  // columna necesita un `key` propio para agregar aparte, pero el detalle (clic en la
  // celda) debe pedir la entidad REAL (LEONCITO) + este filtro extra de cuotas.
  entidadReal?: string; conCuotas?: boolean;
}
interface FilaPivot { sedeKey: string; sede: string; color: string; valores: Record<string, number>; total: number; }
interface Pivot { cols: ColPivot[]; filas: FilaPivot[]; totales: Record<string, number>; totalGeneral: number; }
interface RankVendedor {
  vendedor: string; propio: number; global: number; total: number;
  propioWanxin: number; propioSsenda: number; globalWanxin: number; globalSsenda: number;
}
interface RankSede {
  sedeKey: string; sede: string; color: string; vendedores: RankVendedor[]; propio: number; global: number; total: number;
  propioWanxin: number; propioSsenda: number; globalWanxin: number; globalSsenda: number;
}
/** Celda del detalle de motos por sede×periodo del comparativo: ops + monto de un tipo
 *  de venta puntual (GLOBAL GO / Propio Crédito / Propio Contado / otra entidad). */
interface MotoTipoCelda { ops: number; monto: number; }
interface ComparMotoSedeFila {
  sedeKey: string; sede: string; color: string;
  // periodoKey → tipoKey → celda (puede faltar un periodo o un tipo: 0 ese mes/tipo).
  porPeriodo: Partial<Record<string, Partial<Record<string, MotoTipoCelda>>>>;
  totPorTipo: Partial<Record<string, MotoTipoCelda>>;
  totMonto: number;   // suma de todos los tipos, para ordenar la tabla de mayor a menor
}

@Component({
  selector: 'app-reporte-global',
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, CargaComponent, SkeletonComponent, AvisoErrorComponent],
  templateUrl: './reporte-global.component.html',
  styleUrl: './reporte-global.component.css',
})
export class ReporteGlobalComponent implements OnInit {
  private ventas = inject(CargaVentasService);
  private sedeCfg = inject(SedeConfigService);

  form: UntypedFormGroup;
  isLoading = false;

  anios = aniosDisponibles();
  meses = [
    { v: 0, t: 'Todo el año' }, { v: 1, t: 'Enero' }, { v: 2, t: 'Febrero' }, { v: 3, t: 'Marzo' },
    { v: 4, t: 'Abril' }, { v: 5, t: 'Mayo' }, { v: 6, t: 'Junio' }, { v: 7, t: 'Julio' },
    { v: 8, t: 'Agosto' }, { v: 9, t: 'Septiembre' }, { v: 10, t: 'Octubre' }, { v: 11, t: 'Noviembre' }, { v: 12, t: 'Diciembre' },
  ];

  // Cuadros (pivots sede × columna).
  aliadosOps: Pivot | null = null;
  aliadosMonto: Pivot | null = null;
  motosOps: Pivot | null = null;
  motosMonto: Pivot | null = null;
  motosMarca: Pivot | null = null;   // motos por marca × sede (# motos)
  motosTipo: Pivot | null = null;    // motos por tipo × sede (# motos)
  rankingSedes: RankSede[] = [];     // ranking de vendedores por sede (propio/global)
  rankTot = { propio: 0, global: 0, total: 0, propioWanxin: 0, propioSsenda: 0, globalWanxin: 0, globalSsenda: 0 };
  colapsadas = new Set<string>();    // sedes colapsadas en el ranking

  toggleSede(key: string): void { this.colapsadas.has(key) ? this.colapsadas.delete(key) : this.colapsadas.add(key); }
  estaColapsada(key: string): boolean { return this.colapsadas.has(key); }
  toggleTodas(): void {
    if (this.colapsadas.size < this.rankingSedes.length) this.rankingSedes.forEach(s => this.colapsadas.add(s.sedeKey));
    else this.colapsadas.clear();
  }
  margenLinea: Pivot | null = null;
  // Margen % por sede (ventas vs margen).
  margenSede: { sedeKey: string; sede: string; color: string; ventas: number; margen: number; pct: number }[] = [];
  totMargenSede = { ventas: 0, margen: 0, pct: 0 };

  // KPIs
  kNetoGlobal = 0;
  kAliadosNeto = 0;
  kAliadosPct = 0;
  kMotosGGOps = 0;
  kMotosGGNeto = 0;
  kMargenTotal = 0;
  /** Falló la carga del reporte o del comparativo: aviso en rojo (los KPIs quedan en 0 sin parecer reales). */
  errorCarga = '';
  /** Falló el detalle de una celda: se avisa en el popup en vez de "Sin ventas". */
  detalleError = '';

  // ── Comparativo por rango de días (multi-mes, mismo día de corte en todos) ──
  // "Día 1 hasta hoy" en cada mes elegido (clamp al último día si el mes es más corto),
  // para comparar compañía completa (y por sede, incl. Piura/Lima) entre varios periodos.
  readonly diaCorte = new Date().getDate();
  /** true = TODOS los meses elegidos se cortan al mismo día (del 1 al día de hoy), para
   *  comparar "a la misma fecha"; false = meses anteriores completos + el actual a hoy. */
  mismoCorte = false;
  comparativoAbierto = false;
  toggleComparativoAbierto(): void { this.comparativoAbierto = !this.comparativoAbierto; }
  periodosDisponibles: { key: string; anio: number; mes: number; label: string }[] = [];
  periodosSel = new Set<string>();
  comparando = false;
  cargandoComparativo = false;
  comparativoKpis: { key: string; label: string; moneda: boolean; valores: Record<string, number> }[] = [];
  comparativoCols: ColPivot[] = [];
  // Detalle de motos por sede × periodo (GLOBAL GO / Propio Crédito / Propio Contado /
  // otras entidades, ops y S/, incl. Piura/Lima).
  comparativoMotosDetalle: ComparMotoSedeFila[] = [];
  comparativoMotosDetalleTot: { porPeriodo: Record<string, Partial<Record<string, MotoTipoCelda>>> } | null = null;
  // Tipos de venta (columnas) presentes en el comparativo actual, mismo orden que la
  // tabla del mes individual (GLOBAL GO, Propio Crédito/Contado, luego cada aliado).
  tiposMotoComparativo: ColPivot[] = [];
  // Motos por marca (Wanxin/Ssenda) × periodo, a nivel compañía (# operaciones).
  comparativoMarca: Pivot | null = null;
  // Motos por tipo (Moto Lineal / Mototaxi / Moto Carguera) × periodo, compañía (# operaciones).
  // La carguera viene reclasificada del backend (producto "TRIMOTO DE CARGA").
  comparativoTipo: Pivot | null = null;
  // Motos por sede × periodo (# motos, mismo conteo que marca/tipo: sin refacturaciones).
  comparativoSede: Pivot | null = null;
  // Aliados por entidad × periodo (entidad ≠ LEONCITO, # operaciones + S/ neto) — mismo
  // criterio que el KPI "Aliados (neto)" / "Operaciones Aliados" y que la tabla Aliados
  // por Entidad del mes individual.
  // Incluye además la fila PROPIO (Leoncito / sin entidad) al inicio: el subtotal de aliados
  // cuadra con el KPI y el TOTAL GENERAL (propio + aliados) con el Neto Global.
  comparativoAliados: {
    filas: { key: string; entidad: string; esPropio: boolean; porPeriodo: Partial<Record<string, MotoTipoCelda>>; tot: MotoTipoCelda }[];
    totPorPeriodo: Partial<Record<string, MotoTipoCelda>>; total: MotoTipoCelda;
    totGenPorPeriodo: Partial<Record<string, MotoTipoCelda>>; totalGen: MotoTipoCelda;
  } | null = null;

  // ── Gráfico de evolución del Comparativo (crecimiento/decrecimiento) — reutiliza
  // los mismos indicadores de comparativoKpis, así que no pide datos aparte. Mismo
  // patrón de "tipo de gráfico" + popup ampliado que Concreción de Cartera. ──
  readonly tiposChartComp: { value: 'line' | 'spline' | 'bar' | 'area'; label: string; icon: string }[] = [
    { value: 'line', label: 'Línea', icon: 'show_chart' },
    { value: 'spline', label: 'Suavizada', icon: 'ssid_chart' },
    { value: 'bar', label: 'Barras', icon: 'bar_chart' },
    { value: 'area', label: 'Área', icon: 'area_chart' },
  ];
  readonly modosChartComp: { value: 'ops' | 'monto'; label: string; icon: string }[] = [
    { value: 'monto', label: 'Montos S/', icon: 'payments' },
    { value: 'ops', label: '# Operaciones', icon: 'tag' },
  ];
  // "Compañía" = los indicadores de comparativoKpis (Neto Global, Aliados, Margen…);
  // "Por sede" = motos por sede (única dimensión por sede que tiene el comparativo),
  // sumando todos los tipos de venta (Crédito/Contado/GLOBAL GO/aliados) por sede.
  readonly vistasChartComp: { value: 'empresa' | 'sede'; label: string; icon: string }[] = [
    { value: 'empresa', label: 'Compañía', icon: 'apartment' },
    { value: 'sede', label: 'Por sede (motos)', icon: 'store' },
  ];
  chartTipoComp: 'line' | 'spline' | 'bar' | 'area' = 'line';
  modoChartComp: 'ops' | 'monto' = 'monto';
  vistaChartComp: 'empresa' | 'sede' = 'empresa';
  mostrarInfoChartComp = false;
  popupChartCompVisible = false;
  puntosComp: any[] = [];
  seriesChartComp: { key: string; nombre: string; color: string }[] = [];
  private readonly PALETA_COMP = ['#1A5FAD', '#E65100', '#2E7D32', '#6A1B9A', '#C62828', '#00838F', '#F9A825', '#5D4037'];

  cambiarTipoChartComp(t: 'line' | 'spline' | 'bar' | 'area'): void { this.chartTipoComp = t; }
  cambiarModoChartComp(m: 'ops' | 'monto'): void { this.modoChartComp = m; this.construirChartComparativo(); }
  cambiarVistaChartComp(v: 'empresa' | 'sede'): void { this.vistaChartComp = v; this.construirChartComparativo(); }

  /** Arma los puntos del gráfico — "Compañía": una serie por indicador de
   *  comparativoKpis; "Por sede": una serie por sede, sumando ops/monto de TODOS
   *  los tipos de venta de motos de comparativoMotosDetalle (ya calculados, no pide
   *  nada nuevo al backend en ninguno de los dos casos). */
  private construirChartComparativo(): void {
    if (this.vistaChartComp === 'sede') {
      this.puntosComp = this.comparativoCols.map(c => {
        const row: any = { periodo: c.label };
        for (const f of this.comparativoMotosDetalle) {
          const porTipo = f.porPeriodo[c.key] || {};
          row[f.sedeKey] = Object.values(porTipo).reduce((s, v) => s + (this.modoChartComp === 'monto' ? (v?.monto || 0) : (v?.ops || 0)), 0);
        }
        return row;
      });
      this.seriesChartComp = this.comparativoMotosDetalle.map(f => ({ key: f.sedeKey, nombre: f.sede, color: f.color }));
      return;
    }
    const kpisFiltrados = this.comparativoKpis.filter(k => k.moneda === (this.modoChartComp === 'monto'));
    this.puntosComp = this.comparativoCols.map(c => {
      const row: any = { periodo: c.label };
      for (const k of kpisFiltrados) row[k.key] = k.valores[c.key] ?? 0;
      return row;
    });
    this.seriesChartComp = kpisFiltrados.map((k, i) => ({ key: k.key, nombre: k.label, color: this.PALETA_COMP[i % this.PALETA_COMP.length] }));
  }

  /** Tooltip del gráfico en modo "Montos S/" — mismo formato que el resto de la pantalla. */
  customizeTooltipSoles = (arg: any) => ({ text: `${arg.seriesName}: ${this.soles(arg.value)}` });

  private readonly coloresSede: Record<string, string> = {
    motupe: '#1565C0', olmos: '#00695C', ferrenafe: '#6A1B9A', jayanca: '#E65100',
    mochumi: '#2E7D32', morrope: '#AD1457', lambayeque: '#283593', oyotun: '#558B2F',
    cayalti: '#00838F', chongoyape: '#4E342E', realzza: '#455A64',
    realzzapiura: '#8D6E63', realzzalima: '#C2185B', otras: '#78909C',
  };
  // Orden preferido de las entidades aliadas.
  private readonly ORDEN_ALIADO = ['GLOBAL GO', 'BRILLA', 'EFECTIVA'];

  // ── Popup "Detalle" (asesor/cliente/producto/monto/fecha) al hacer clic en una celda
  // del cuadro Aliados por Entidad × Sede. sedeKey → textos de sede TAL CUAL en la BD
  // (puede haber más de uno por sede, p.ej. con/sin prefijo "SEDE RELENOR").
  private rawSedesPorKey = new Map<string, Set<string>>();
  detalleAbierto = false;
  detalleCargando = false;
  detalleTitulo = '';
  detalleColor = '#1A5FAD';
  detalleFilas: {
    vendedor: string; cliente: string; producto: string; entidad: string; monto: number; dia_cv: number; mes_cv: number; anio_cv: number;
    codigo_cv?: number; dni?: string; estado_venta?: string; tiene_nc?: boolean; dia_af?: number; mes_af?: number; anio_af?: number;
    nc_mes_posterior?: boolean; es_refacturacion?: boolean; marca?: string; tipo?: string; sede?: string;
  }[] = [];
  // true = popup del comparativo (Motos por Marca/Tipo × Periodo): columnas extendidas
  // (código CV, DNI, NC y si la NC cayó en un mes posterior, refacturación).
  detalleCompleto = false;
  get detalleCuentan(): number { return this.detalleFilas.filter(f => !f.es_refacturacion).length; }
  get detalleRefact(): number { return this.detalleFilas.filter(f => f.es_refacturacion).length; }
  // Por periodo del comparativo: año/mes/corte de día y textos de sede (tal cual en la BD)
  // que entraron al cálculo — para pedir el detalle de una celda con el mismo universo.
  private comparativoPeriodoInfo = new Map<string, { anio: number; mes: number; dia?: number; sedesRaw: string[] }>();

  /** Clic en una celda de Motos por Entidad × Periodo → motos de esa entidad en ese periodo
   *  (compañía). Propio Crédito/Contado piden la entidad real LEONCITO + filtro de cuotas,
   *  igual que la tabla Motos por Sede del mes individual. */
  async abrirDetalleEntidadComparativo(fila: { key: string; entidad: string }, col: ColPivot): Promise<void> {
    const info = this.comparativoPeriodoInfo.get(col.key);
    if (!info || !info.sedesRaw.length) return;
    const esPropio = fila.key === 'LEONCITO_CREDITO' || fila.key === 'LEONCITO_CONTADO';
    const filtro = {
      entidad: esPropio ? 'LEONCITO' : fila.key,
      soloMoto: true,
      ...(esPropio ? { conCuotas: fila.key === 'LEONCITO_CREDITO' } : {}),
    };
    this.detalleTitulo = `Motos ${fila.entidad} — ${col.label}`;
    this.detalleColor = '#EF6C00';
    this.detalleCompleto = true;
    this.detalleAbierto = true;
    this.detalleCargando = true;
    this.detalleFilas = [];
    this.detalleError = '';
    try {
      const filas = await lastValueFrom(this.ventas.obtenerReporteGlobalDetalle(info.anio, info.mes, info.dia, info.sedesRaw, filtro));
      this.detalleFilas = filas || [];
    } catch (e) {
      console.error('Error detalle comparativo por entidad:', e);
      this.detalleError = 'No se pudo cargar el detalle. Cierra y vuelve a abrir la celda para reintentar.';
    }
    this.detalleCargando = false;
  }

  /** Clic en una celda de Motos por Marca/Tipo × Periodo → ventas de ese periodo (compañía). */
  async abrirDetalleComparativo(fila: FilaPivot, col: ColPivot, dimension: 'marca' | 'tipo' | 'sede'): Promise<void> {
    const info = this.comparativoPeriodoInfo.get(col.key);
    if (!info || !info.sedesRaw.length) return;
    const sedesRaw = dimension === 'sede' ? info.sedesRaw.filter(s => this.sedeInfo(s).key === fila.sedeKey) : info.sedesRaw;
    if (!sedesRaw.length) return;
    const filtro = dimension === 'sede' ? { soloMoto: true } : { [dimension]: fila.sedeKey };
    this.detalleTitulo = `${fila.sede} — ${col.label}`;
    this.detalleColor = '#EF6C00';
    this.detalleCompleto = true;
    this.detalleAbierto = true;
    this.detalleCargando = true;
    this.detalleFilas = [];
    this.detalleError = '';
    try {
      const filas = await lastValueFrom(this.ventas.obtenerReporteGlobalDetalle(
        info.anio, info.mes, info.dia, sedesRaw, filtro));
      this.detalleFilas = filas || [];
    } catch (e) {
      console.error('Error detalle comparativo:', e);
      this.detalleError = 'No se pudo cargar el detalle. Cierra y vuelve a abrir la celda para reintentar.';
    }
    this.detalleCargando = false;
  }
  // ── Exportar a Excel: el popup abierto, o el detalle de todos los meses del comparativo ──
  exportandoDetalle = false;
  private readonly COLS_DET_FULL = ['MES', 'CÓDIGO CV', 'FECHA', 'SEDE', 'ASESOR', 'CLIENTE', 'DNI', 'PRODUCTO', 'MARCA', 'TIPO', 'ENTIDAD',
    'MONTO (S/)', 'ESTADO', 'NOTA DE CRÉDITO', 'FECHA NC', 'NC EN MES POSTERIOR', 'REFACTURACIÓN', 'CUENTA'];
  private filaDetFull(mesLabel: string, f: any): any[] {
    return [mesLabel, f.codigo_cv, this.fechaCorta(f), this.nombreSedeDet(f.sede), f.vendedor || '', f.cliente || '', f.dni || '', f.producto || '',
      this.titulo(f.marca || ''), this.titulo(f.tipo || ''), f.entidad || '', f.monto || 0, f.estado_venta || '',
      f.tiene_nc ? 'SÍ' : 'NO', this.fechaAf(f), f.tiene_nc ? (f.nc_mes_posterior ? 'SÍ' : 'MISMO MES') : '',
      f.es_refacturacion ? 'SÍ' : 'NO', f.es_refacturacion ? 'NO' : 'SÍ'];
  }
  private hojaDetalle(wb: Workbook, nombre: string, titulo: string, headers: string[], filas: any[][]): void {
    const ws = wb.addWorksheet(nombre.replace(/[\\/?*\[\]:]/g, ' ').slice(0, 31));
    ws.addRow([titulo]).font = { bold: true, size: 12 };
    const hr = ws.addRow(headers);
    hr.eachCell(c => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEF6C00' } };
    });
    for (const f of filas) ws.addRow(f);
    const iMonto = headers.indexOf('MONTO (S/)') + 1;
    if (iMonto > 0) ws.getColumn(iMonto).numFmt = '#,##0';
    ws.columns.forEach((c, i) => {
      const h = headers[i] || '';
      c.width = h === 'PRODUCTO' ? 48 : (h === 'CLIENTE' || h === 'ASESOR') ? 32 : h === 'SEDE' ? 26 : h === 'ESTADO' ? 18 : 14;
    });
    ws.views = [{ state: 'frozen', ySplit: 2 }];
    ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: headers.length } };
  }
  private async guardarLibro(wb: Workbook, archivo: string): Promise<void> {
    const buf = await wb.xlsx.writeBuffer();
    FileSaver.saveAs(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), archivo);
  }

  /** Excel del popup abierto, tal cual se ve. */
  async exportarDetallePopup(): Promise<void> {
    if (!this.detalleFilas.length) return;
    const wb = new Workbook();
    const limpio = this.detalleTitulo.replace(/[—\s]+/g, '_').replace(/[^\wÁÉÍÓÚÑáéíóúñ_-]/g, '');
    if (this.detalleCompleto) {
      this.hojaDetalle(wb, 'Detalle', this.detalleTitulo, this.COLS_DET_FULL, this.detalleFilas.map(f => this.filaDetFull(this.mesDe(f), f)));
    } else {
      this.hojaDetalle(wb, 'Detalle', this.detalleTitulo, ['FECHA', 'ASESOR', 'CLIENTE', 'PRODUCTO', 'ENTIDAD', 'MONTO (S/)'],
        this.detalleFilas.map(f => [this.fechaCorta(f), f.vendedor || '', f.cliente || '', f.producto || '', f.entidad || '', f.monto || 0]));
    }
    await this.guardarLibro(wb, `Detalle_${limpio || 'ventas'}.xlsx`);
  }

  /** Excel con el detalle de TODAS las motos de cada mes del comparativo: una hoja por mes
   *  y una hoja "Todos los meses" (con marca, tipo, NC, refacturación y si cuenta). */
  async exportarDetalleComparativo(): Promise<void> {
    if (!this.comparativoCols.length || this.exportandoDetalle) return;
    this.exportandoDetalle = true;
    try {
      const porMes = await Promise.all(this.comparativoCols.map(async c => {
        const info = this.comparativoPeriodoInfo.get(c.key);
        if (!info || !info.sedesRaw.length) return { col: c, filas: [] as any[] };
        const filas = await lastValueFrom(this.ventas.obtenerReporteGlobalDetalle(info.anio, info.mes, info.dia, info.sedesRaw, { soloMoto: true }));
        return { col: c, filas: filas || [] };
      }));
      const wb = new Workbook();
      const hojas = porMes.map(m => ({ m, filas: m.filas.map(f => this.filaDetFull(m.col.label, f)) }));
      // Primero "Todos los meses", luego una hoja por mes.
      this.hojaDetalle(wb, 'Todos los meses', 'MOTOS — TODOS LOS MESES DEL COMPARATIVO', this.COLS_DET_FULL, hojas.flatMap(h => h.filas));
      for (const { m, filas } of hojas) {
        const cuentan = m.filas.filter((f: any) => !f.es_refacturacion).length;
        this.hojaDetalle(wb, m.col.label, `MOTOS — ${m.col.label.toUpperCase()} · ${cuentan} cuentan · ${m.filas.length} facturadas`, this.COLS_DET_FULL, filas);
      }
      await this.guardarLibro(wb, `Detalle_Motos_${this.comparativoCols.map(c => c.key).join('_')}.xlsx`);
    } catch (e) {
      console.error('Error exportando detalle del comparativo:', e);
    }
    this.exportandoDetalle = false;
  }
  private mesDe(f: { mes_cv: number; anio_cv: number }): string {
    const M = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    return `${M[(f.mes_cv || 1) - 1]} ${f.anio_cv}`;
  }

  /** Nombre legible de la sede para el detalle (Lambayeque, Realzza Piura, …). */
  nombreSedeDet(raw?: string): string { return raw ? this.sedeInfo(raw).nombre : '—'; }

  fechaAf(f: { dia_af?: number; mes_af?: number; anio_af?: number }): string {
    if (!f.anio_af || !f.mes_af) return '';
    return `${String(f.dia_af || 0).padStart(2, '0')}/${String(f.mes_af).padStart(2, '0')}/${f.anio_af}`;
  }

  get detalleTotal(): number { return this.detalleFilas.reduce((s, f) => s + (f.monto || 0), 0); }

  /** `dimension` decide por qué columna filtra el backend: 'entidad' (Aliados/Motos por
   *  sede — GLOBAL GO/BRILLA/LEONCITO/…), 'marca' (Motos por Marca × Sede — Wanxin/Ssenda)
   *  o 'tipo' (Motos por Tipo × Sede — Lineal/Mototaxi/Carguera). `soloMoto` = la tabla
   *  es de motos pero filtra por entidad sola (Motos por Sede) — sin esto, la entidad por
   *  sí sola trae TODAS sus ventas, no solo las motos. */
  async abrirDetalle(fila: FilaPivot, col: ColPivot, dimension: 'entidad' | 'marca' | 'tipo' = 'entidad', soloMoto = false): Promise<void> {
    const sedesRaw = [...(this.rawSedesPorKey.get(fila.sedeKey) || [])];
    if (!sedesRaw.length) return;
    this.detalleTitulo = `${fila.sede} — ${col.label}`;
    this.detalleColor = fila.color;
    this.detalleCompleto = false;
    this.detalleAbierto = true;
    this.detalleCargando = true;
    this.detalleFilas = [];
    this.detalleError = '';
    try {
      const { anio, mes } = this.form.value;
      const filtro = {
        ...(dimension === 'entidad' ? { entidad: col.entidadReal ?? col.key } : { [dimension]: col.key }),
        soloMoto,
        ...(col.conCuotas !== undefined ? { conCuotas: col.conCuotas } : {}),
      };
      const filas = await lastValueFrom(this.ventas.obtenerReporteGlobalDetalle(anio, mes || undefined, undefined, sedesRaw, filtro));
      this.detalleFilas = filas || [];
    } catch (e) {
      console.error('Error detalle Reporte Global:', e);
      this.detalleError = 'No se pudo cargar el detalle. Cierra y vuelve a abrir la celda para reintentar.';
    }
    this.detalleCargando = false;
  }

  cerrarDetalle(): void { this.detalleAbierto = false; }

  // ── Popup "Ver en grande" de las 3 tablas del Comparativo (KPIs / Motos por Sede ×
  // Periodo / Motos por Marca × Periodo) — mismas tablas, agrandadas en un modal. ──
  popupAmpliado: '' | 'kpis' | 'aliados' | 'motos' | 'marca' | 'tipo' | 'sede' | 'chart' = '';
  abrirAmpliado(t: 'kpis' | 'aliados' | 'motos' | 'marca' | 'tipo' | 'sede' | 'chart'): void { this.popupAmpliado = t; }
  cerrarAmpliado(): void { this.popupAmpliado = ''; }

  constructor(private fb: UntypedFormBuilder) {
    this.form = this.fb.group({ anio: [new Date().getFullYear()], mes: [0] });
  }

  async ngOnInit(): Promise<void> {
    this.construirPeriodosDisponibles();
    await this.cargar();
  }

  /** Últimos 12 meses (incluido el actual) seleccionables para el comparativo. */
  private construirPeriodosDisponibles(): void {
    const hoy = new Date();
    const arr: { key: string; anio: number; mes: number; label: string }[] = [];
    for (let i = 0; i < 12; i++) {
      const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
      const anio = d.getFullYear(), mes = d.getMonth() + 1;
      const nombreMes = this.meses.find(m => m.v === mes)?.t || '';
      arr.push({ key: `${anio}-${mes}`, anio, mes, label: i === 0 ? `${nombreMes} ${anio} (actual)` : `${nombreMes} ${anio}` });
    }
    this.periodosDisponibles = arr;
    this.periodosSel = new Set([arr[0].key]);   // mes en curso preseleccionado
  }

  togglePeriodo(key: string): void {
    if (this.periodosSel.has(key)) this.periodosSel.delete(key); else this.periodosSel.add(key);
  }

  private ultimoDiaDe(anio: number, mes: number): number { return new Date(anio, mes, 0).getDate(); }

  /** Trae reporte-global + reporte-global-motos + margen-linea-sede de cada periodo elegido:
   *  los meses anteriores COMPLETOS y el mes en curso hasta hoy (día {diaCorte}), y arma
   *  el comparativo de KPIs de compañía + motos GLOBAL GO por sede (Chiclayo/Piura/Lima incl.). */
  async compararPeriodos(): Promise<void> {
    const elegidos = this.periodosDisponibles.filter(p => this.periodosSel.has(p.key));
    if (!elegidos.length) return;
    this.cargandoComparativo = true;
    try {
      const resultados = await Promise.all(elegidos.map(async p => {
        // Mes en curso: hasta hoy. Meses anteriores: el mes completo, o —con "mismo corte"—
        // también del 1 al día de hoy (si el mes es más corto, hasta su último día).
        const hoy = new Date();
        const esMesActual = p.anio === hoy.getFullYear() && p.mes === hoy.getMonth() + 1;
        const dia = (esMesActual || this.mismoCorte) ? Math.min(this.diaCorte, this.ultimoDiaDe(p.anio, p.mes)) : undefined;
        const [rows, motos, margen] = await Promise.all([
          lastValueFrom(this.ventas.obtenerReporteGlobal(p.anio, p.mes, dia)),
          lastValueFrom(this.ventas.obtenerReporteGlobalMotos(p.anio, p.mes, dia)),
          lastValueFrom(this.ventas.obtenerMargenLineaSede(p.anio, p.mes, dia)),
        ]);
        return { periodo: p, dia, rows: this.opsFacturadas(rows || []), motos: this.motosFacturadas(motos || []), margen: margen || [] };
      }));
      // Orden cronológico (el más antiguo primero) para que el comparativo se lea como evolución.
      resultados.sort((a, b) => (a.periodo.anio - b.periodo.anio) || (a.periodo.mes - b.periodo.mes));
      this.construirComparativo(resultados);
      this.comparando = true;
    } catch (e) {
      console.error('Error comparativo Reporte Global:', e);
      this.errorCarga = 'No se pudo armar el comparativo de periodos. Revisa tu conexión e inténtalo de nuevo.';
    }
    this.cargandoComparativo = false;
  }

  limpiarComparativo(): void {
    this.comparando = false;
    this.comparativoKpis = [];
    this.comparativoMotosDetalle = [];
    this.comparativoMotosDetalleTot = null;
    this.tiposMotoComparativo = [];
    this.comparativoMarca = null;
    this.comparativoTipo = null;
    this.comparativoSede = null;
    this.comparativoAliados = null;
    this.comparativoCols = [];
    this.puntosComp = [];
    this.seriesChartComp = [];
  }

  /** % de cambio de una fila KPI entre el periodo en `idx` y el anterior (null = sin base). */
  deltaPct(fila: { valores: Record<string, number> }, idx: number): number | null {
    if (idx === 0) return null;
    const prev = fila.valores[this.comparativoCols[idx - 1].key] || 0;
    const cur = fila.valores[this.comparativoCols[idx].key] || 0;
    if (prev === 0) return cur === 0 ? 0 : null;
    return Math.round(((cur - prev) / prev) * 1000) / 10;
  }

  private celdaMotoVacia(): MotoTipoCelda { return { ops: 0, monto: 0 }; }

  private construirComparativo(resultados: { periodo: { key: string; label: string; anio: number; mes: number }; dia?: number; rows: any[]; motos: any[]; margen: any[] }[]): void {
    this.comparativoPeriodoInfo.clear();
    const norm = (e: string | null) => (e || '').toString().trim().toUpperCase();
    const hoy = new Date();
    const cols: ColPivot[] = resultados.map(r => {
      const esActual = r.periodo.anio === hoy.getFullYear() && r.periodo.mes === hoy.getMonth() + 1;
      return { key: r.periodo.key, label: r.dia && !esActual ? `${r.periodo.label} (1 al ${r.dia})` : r.periodo.label };
    });
    this.comparativoCols = cols;

    const kpiDefs: { key: string; label: string; moneda: boolean }[] = [
      { key: 'neto', label: 'Neto Global', moneda: true },
      { key: 'netoOps', label: 'Operaciones Totales', moneda: false },
      { key: 'aliados', label: 'Aliados (neto)', moneda: true },
      { key: 'aliadosOps', label: 'Operaciones Aliados', moneda: false },
      { key: 'motosOps', label: 'Motos GLOBAL GO (#)', moneda: false },
      { key: 'motosNeto', label: 'Motos GLOBAL GO (S/)', moneda: true },
      { key: 'motosPropioOps', label: 'Motos Propio (#)', moneda: false },
      { key: 'motosPropioNeto', label: 'Motos Propio (S/)', moneda: true },
      // Mismo desglose Crédito/Contado que las tablas de Motos por Sede.
      { key: 'motosPropioCreditoOps', label: 'Motos Propio — Crédito (#)', moneda: false },
      { key: 'motosPropioCreditoNeto', label: 'Motos Propio — Crédito (S/)', moneda: true },
      { key: 'motosPropioContadoOps', label: 'Motos Propio — Contado (#)', moneda: false },
      { key: 'motosPropioContadoNeto', label: 'Motos Propio — Contado (S/)', moneda: true },
      { key: 'margen', label: 'Margen Total', moneda: true },
    ];
    this.comparativoKpis = kpiDefs.map(d => ({ ...d, valores: {} }));

    const bySede = new Map<string, ComparMotoSedeFila>();
    const totPorPeriodo: Record<string, Partial<Record<string, MotoTipoCelda>>> = {};
    const tiposVistos = new Set<string>();
    const marcaEnt: { sedeKey: string; sede: string; col: string; value: number }[] = [];
    const tipoEnt: { sedeKey: string; sede: string; col: string; value: number }[] = [];
    const sedeEnt: { sedeKey: string; sede: string; col: string; value: number }[] = [];
    const aliPorEnt = new Map<string, { entidad: string; esPropio: boolean; porPeriodo: Partial<Record<string, MotoTipoCelda>>; tot: MotoTipoCelda }>();
    const aliTotPorPeriodo: Partial<Record<string, MotoTipoCelda>> = {};
    const aliTotal = this.celdaMotoVacia();
    const genTotPorPeriodo: Partial<Record<string, MotoTipoCelda>> = {};
    const genTotal = this.celdaMotoVacia();

    for (const r of resultados) {
      const k = r.periodo.key;
      const rows = r.rows.filter(x => this.sedeInfo(x.sede).key !== 'otras');
      const neto = rows.reduce((s, x) => s + (x.neto || 0), 0);
      const netoOps = rows.reduce((s, x) => s + (x.ops || 0), 0);
      const aliadosRows = rows.filter(x => norm(x.entidad) && norm(x.entidad) !== 'LEONCITO');
      const aliados = aliadosRows.reduce((s, x) => s + (x.neto || 0), 0);
      const aliadosOps = aliadosRows.reduce((s, x) => s + (x.ops || 0), 0);
      // Motos: NETO (mes de venta congelado − NC/incautaciones de su propio mes de
      // afectación). Mismo criterio bucketMoto() que "Motos por Sede" (entidad vacía
      // cuenta como Propio), así el KPI y las tablas de detalle nunca se contradicen.
      const motosGG = rows.filter(x => x.es_moto && this.bucketMoto(norm(x.entidad), !!x.con_cuotas) === 'GLOBAL GO');
      const motosOps = motosGG.reduce((s, x) => s + (x.ops || 0), 0);
      const motosNeto = motosGG.reduce((s, x) => s + (x.neto || 0), 0);
      const motosPropCredito = rows.filter(x => x.es_moto && this.bucketMoto(norm(x.entidad), !!x.con_cuotas) === 'LEONCITO_CREDITO');
      const motosPropContado = rows.filter(x => x.es_moto && this.bucketMoto(norm(x.entidad), !!x.con_cuotas) === 'LEONCITO_CONTADO');
      const motosPropioCreditoOps = motosPropCredito.reduce((s, x) => s + (x.ops || 0), 0);
      const motosPropioCreditoNeto = motosPropCredito.reduce((s, x) => s + (x.neto || 0), 0);
      const motosPropioContadoOps = motosPropContado.reduce((s, x) => s + (x.ops || 0), 0);
      const motosPropioContadoNeto = motosPropContado.reduce((s, x) => s + (x.neto || 0), 0);
      const margenRows = r.margen.filter((x: any) => this.sedeInfo(x.sede).key !== 'otras');
      const margenTotal = margenRows.reduce((s: number, x: any) => s + (x.margen_total || 0), 0);

      const valoresKpi: Record<string, number> = {
        neto, netoOps, aliados, aliadosOps, motosOps, motosNeto,
        motosPropioOps: motosPropioCreditoOps + motosPropioContadoOps,
        motosPropioNeto: motosPropioCreditoNeto + motosPropioContadoNeto,
        motosPropioCreditoOps, motosPropioCreditoNeto, motosPropioContadoOps, motosPropioContadoNeto,
        margen: margenTotal,
      };
      for (const kpi of this.comparativoKpis) kpi.valores[k] = valoresKpi[kpi.key] ?? 0;

      // MOTOS por entidad × periodo (compañía): mismo bucketMoto() que "Motos por Sede ×
      // Periodo" — GLOBAL GO / Propio Crédito / Propio Contado / cada aliado.
      const totPer = (aliTotPorPeriodo[k] = this.celdaMotoVacia());
      const genPer = (genTotPorPeriodo[k] = this.celdaMotoVacia());
      for (const x of rows.filter(x => x.es_moto)) {
        const b = this.bucketMoto(norm(x.entidad), !!x.con_cuotas);
        const esPropio = b === 'LEONCITO_CREDITO' || b === 'LEONCITO_CONTADO';
        const ent = b;
        let f = aliPorEnt.get(ent);
        if (!f) { f = { entidad: ent, esPropio, porPeriodo: {}, tot: this.celdaMotoVacia() }; aliPorEnt.set(ent, f); }
        const celda = f.porPeriodo[k] ?? (f.porPeriodo[k] = this.celdaMotoVacia());
        celda.ops += x.ops || 0; celda.monto += x.neto || 0;
        f.tot.ops += x.ops || 0; f.tot.monto += x.neto || 0;
        genPer.ops += x.ops || 0; genPer.monto += x.neto || 0;
        genTotal.ops += x.ops || 0; genTotal.monto += x.neto || 0;
        if (!esPropio) {
          totPer.ops += x.ops || 0; totPer.monto += x.neto || 0;
          aliTotal.ops += x.ops || 0; aliTotal.monto += x.neto || 0;
        }
      }

      // Detalle de motos por sede: mismo criterio que la tabla "Motos por Sede" del mes
      // individual — GLOBAL GO / Propio Crédito / Propio Contado / cada otra entidad.
      totPorPeriodo[k] = {};
      for (const x of rows.filter(x => x.es_moto)) {
        const tipo = this.bucketMoto(norm(x.entidad), !!x.con_cuotas);
        tiposVistos.add(tipo);
        const info = this.sedeInfo(x.sede);
        let f = bySede.get(info.key);
        if (!f) { f = { sedeKey: info.key, sede: info.nombre, color: this.color(info.key), porPeriodo: {}, totPorTipo: {}, totMonto: 0 }; bySede.set(info.key, f); }
        if (!f.porPeriodo[k]) f.porPeriodo[k] = {};
        if (!f.porPeriodo[k]![tipo]) f.porPeriodo[k]![tipo] = this.celdaMotoVacia();
        if (!f.totPorTipo[tipo]) f.totPorTipo[tipo] = this.celdaMotoVacia();
        if (!totPorPeriodo[k][tipo]) totPorPeriodo[k][tipo] = this.celdaMotoVacia();

        f.porPeriodo[k]![tipo]!.ops += x.ops || 0; f.porPeriodo[k]![tipo]!.monto += x.neto || 0;
        f.totPorTipo[tipo]!.ops += x.ops || 0; f.totPorTipo[tipo]!.monto += x.neto || 0;
        f.totMonto += x.neto || 0;
        totPorPeriodo[k][tipo]!.ops += x.ops || 0; totPorPeriodo[k][tipo]!.monto += x.neto || 0;
      }

      // Motos por marca (Wanxin/Ssenda/Otras) — compañía completa, en # operaciones (neto).
      const motosSede = r.motos.filter((m: any) => this.sedeInfo(m.sede).key !== 'otras');
      this.comparativoPeriodoInfo.set(k, {
        anio: r.periodo.anio, mes: r.periodo.mes, dia: r.dia,
        // Sedes de las motos (endpoint de motos) + las de las filas moto de reporte-global
        // (Motos por Entidad × Periodo sale de esas filas): mismo universo al pedir el detalle.
        sedesRaw: [...new Set<string>([...r.motos.map((m: any) => m.sede), ...rows.filter(x => x.es_moto).map(x => x.sede)]
          .filter((x: string) => this.sedeInfo(x).key !== 'otras'))],
      });
      const porMarca = new Map<string, number>();
      motosSede.forEach((m: any) => porMarca.set(m.marca, (porMarca.get(m.marca) || 0) + (m.motos || 0)));
      porMarca.forEach((v, marca) => marcaEnt.push({ sedeKey: marca, sede: this.titulo(marca), col: k, value: v }));
      // Motos por tipo — misma fuente y criterio que la de marca.
      const porTipo = new Map<string, number>();
      motosSede.forEach((m: any) => { const t = (m.tipo || 'OTRO').toString().toUpperCase(); porTipo.set(t, (porTipo.get(t) || 0) + (m.motos || 0)); });
      porTipo.forEach((v, tipo) => tipoEnt.push({ sedeKey: tipo, sede: this.titulo(tipo), col: k, value: v }));
      // Motos por sede — misma fuente y criterio.
      motosSede.forEach((m: any) => { const i = this.sedeInfo(m.sede); sedeEnt.push({ sedeKey: i.key, sede: i.nombre, col: k, value: m.motos || 0 }); });
    }

    this.comparativoMotosDetalle = [...bySede.values()].sort((a, b) => b.totMonto - a.totMonto);
    this.comparativoMotosDetalleTot = { porPeriodo: totPorPeriodo };
    // Mismo orden que motoCols en construir(): GLOBAL GO, Propio Crédito/Contado, y
    // luego cada otra entidad vista (alfabético, con BRILLA/EFECTIVA primero si aplica).
    const otrasVistas = [...tiposVistos].filter(t => t !== 'GLOBAL GO' && t !== 'LEONCITO_CREDITO' && t !== 'LEONCITO_CONTADO')
      .sort((a, b) => (this.ORDEN_ALIADO.indexOf(a) + 1 || 99) - (this.ORDEN_ALIADO.indexOf(b) + 1 || 99) || a.localeCompare(b));
    const ordenTipos = ['GLOBAL GO', 'LEONCITO_CREDITO', 'LEONCITO_CONTADO', ...otrasVistas].filter(t => tiposVistos.has(t));
    this.tiposMotoComparativo = ordenTipos.map(t => ({ key: t, label: this.labelMoto(t) }));
    this.comparativoMarca = this.buildPivot(marcaEnt, cols);
    // Orden fijo de tipos (no por total): Lineal, Mototaxi, Carguera y luego cualquier otro.
    const ordenTipoMoto = ['MOTO LINEAL', 'MOTOTAXI', 'MOTO CARGUERA'];
    const pivTipo = this.buildPivot(tipoEnt, cols);
    pivTipo.filas.sort((a, b) => (ordenTipoMoto.indexOf(a.sedeKey) + 1 || 99) - (ordenTipoMoto.indexOf(b.sedeKey) + 1 || 99) || b.total - a.total);
    this.comparativoTipo = pivTipo;
    this.comparativoSede = this.buildPivot(sedeEnt, cols);
    // Mismo orden de columnas que Motos por Sede: GLOBAL GO, Propio Crédito/Contado y
    // luego cada aliado (BRILLA/EFECTIVA primero, el resto por monto). `entidad` = key del
    // bucket; se muestra con labelMoto().
    const ordenFijo = ['GLOBAL GO', 'LEONCITO_CREDITO', 'LEONCITO_CONTADO', ...this.ORDEN_ALIADO];
    const filasAli = [...aliPorEnt.values()].sort((a, b) =>
      (ordenFijo.indexOf(a.entidad) + 1 || 99) - (ordenFijo.indexOf(b.entidad) + 1 || 99) || b.tot.monto - a.tot.monto)
      .map(f => ({ ...f, key: f.entidad, entidad: this.labelMoto(f.entidad) }));
    this.comparativoAliados = { filas: filasAli, totPorPeriodo: aliTotPorPeriodo, total: aliTotal, totGenPorPeriodo: genTotPorPeriodo, totalGen: genTotal };
    this.construirChartComparativo();
  }

  private color(k: string): string { return this.coloresSede[k] || '#607D8B'; }

  /** Normaliza la sede: quita el prefijo 'SEDE RELENOR', reconoce Realzza (separando
   *  Chiclayo/Piura/Lima) y agrupa las no-sede (oficinas / incautados / La Victoria) en "Otras". */
  private sedeInfo(raw: string): { key: string; nombre: string } {
    let n = this.sedeCfg.normalizar(raw || '');
    if (n.includes('realzza')) {
      const up = (raw || '').toString().toUpperCase();
      if (up.includes('PIURA')) return { key: 'realzzapiura', nombre: 'Realzza Piura' };
      if (up.includes('LIMA')) return { key: 'realzzalima', nombre: 'Realzza Lima' };
      return { key: 'realzza', nombre: 'Realzza Chiclayo' };
    }
    n = n.replace(/^sederelenor/, '');
    const nombre = this.sedeCfg.getConfig(n)?.nombre;
    if (nombre) return { key: n, nombre };
    return { key: 'otras', nombre: 'Otras' };
  }

  async cargar(): Promise<void> {
    this.isLoading = true;
    this.errorCarga = '';
    const { anio, mes } = this.form.value;
    try {
      const [rows, motos, margen] = await Promise.all([
        lastValueFrom(this.ventas.obtenerReporteGlobal(anio, mes || undefined)),
        lastValueFrom(this.ventas.obtenerReporteGlobalMotos(anio, mes || undefined)),
        lastValueFrom(this.ventas.obtenerMargenLineaSede(anio, mes || undefined)),
      ]);
      this.construir(this.opsFacturadas(rows || []));
      this.construirMotos(this.motosFacturadas(motos || []));
      this.construirMargen(margen || []);
    } catch (e) {
      console.error('Error reporte global:', e);
      this.aliadosOps = this.aliadosMonto = this.motosOps = this.motosMonto = this.margenLinea = null;
      this.motosMarca = this.motosTipo = null; this.rankingSedes = [];
      this.kNetoGlobal = this.kAliadosNeto = this.kAliadosPct = this.kMotosGGOps = this.kMotosGGNeto = this.kMargenTotal = 0;
      this.errorCarga = 'No se pudo cargar el reporte. Los valores en pantalla no son reales: revisa tu conexión e inténtalo de nuevo.';
    }
    this.isLoading = false;
  }

  // "Propio (Leoncito)" se separa en Crédito (cuotas>0) / Contado (cuotas=0); el resto
  // de entidades (ALFIN, EFECTIVA, BRILLA, etc.) sale cada una por su nombre. Entidad
  // vacía (sin aliado) se trata como Propio — igual criterio que Aliados por Entidad
  // (que ya la excluye de "aliado") y que /reporte-global-detalle. Compartido por la
  // tabla del mes individual y por el comparativo de varios periodos.
  /** # operaciones = ventas FACTURADAS del periodo, sin restar las NC (la venta sigue
   *  contando en su mes aunque luego tenga NC) y SIN las refacturaciones (re-venta al mismo
   *  cliente tras la NC: pertenece a la venta original) → `ops_conteo` del backend. El MONTO
   *  sigue siendo neto (facturado − NC por su mes de afectación), como dicen los rótulos. */
  private opsFacturadas<T extends { ops: number; ops_bruto: number; ops_conteo?: number }>(rows: T[]): T[] {
    return rows.map(r => ({ ...r, ops: r.ops_conteo ?? r.ops_bruto ?? 0 }));
  }
  /** Igual para las motos (`motos_conteo`). */
  private motosFacturadas<T extends { motos: number; motos_bruto: number; motos_conteo?: number }>(rows: T[]): T[] {
    return rows.map(r => ({ ...r, motos: r.motos_conteo ?? r.motos_bruto ?? 0 })).filter(r => r.motos > 0);
  }

  private bucketMoto(e: string, conCuotas: boolean): string {
    if (e === 'GLOBAL GO') return 'GLOBAL GO';
    if (e === 'LEONCITO' || !e) return conCuotas ? 'LEONCITO_CREDITO' : 'LEONCITO_CONTADO';
    return e;
  }
  private labelMoto(key: string): string {
    if (key === 'LEONCITO_CREDITO') return 'Propio — Crédito';
    if (key === 'LEONCITO_CONTADO') return 'Propio — Contado';
    return key;
  }

  /** Arma un pivot sede × columna a partir de entradas sueltas. */
  private buildPivot(entradas: { sedeKey: string; sede: string; col: string; value: number }[], cols: ColPivot[]): Pivot {
    const bySede = new Map<string, FilaPivot>();
    const totales: Record<string, number> = {};
    cols.forEach(c => (totales[c.key] = 0));
    for (const e of entradas) {
      let f = bySede.get(e.sedeKey);
      if (!f) {
        f = { sedeKey: e.sedeKey, sede: e.sede, color: this.color(e.sedeKey), valores: {}, total: 0 };
        cols.forEach(c => (f!.valores[c.key] = 0));
        bySede.set(e.sedeKey, f);
      }
      if (!(e.col in f.valores)) f.valores[e.col] = 0;
      f.valores[e.col] += e.value;
      f.total += e.value;
      totales[e.col] = (totales[e.col] || 0) + e.value;
    }
    const filas = [...bySede.values()].sort((a, b) => b.total - a.total);
    const totalGeneral = filas.reduce((s, f) => s + f.total, 0);
    return { cols, filas, totales, totalGeneral };
  }

  private construir(rowsAll: { sede: string; entidad: string | null; es_moto: boolean; con_cuotas: boolean; neto: number; ops: number; monto_bruto: number; ops_bruto: number }[]): void {
    // Solo sedes reconocidas (10 físicas + Realzza). Se excluye "Otras" (oficina/online,
    // incautados, La Victoria, variantes RETAIL) de todas las tablas y KPIs.
    const rows = rowsAll.filter(r => this.sedeInfo(r.sede).key !== 'otras');
    const norm = (e: string | null) => (e || '').toString().trim().toUpperCase();
    // Textos de sede TAL CUAL en la BD, por sedeKey normalizado — para pedir el detalle
    // de una celda sin tener que reimplementar la normalización de sede en el backend.
    this.rawSedesPorKey.clear();
    for (const r of rows) {
      const info = this.sedeInfo(r.sede);
      let s = this.rawSedesPorKey.get(info.key);
      if (!s) { s = new Set(); this.rawSedesPorKey.set(info.key, s); }
      s.add(r.sede);
    }
    // KPIs base
    this.kNetoGlobal = rows.reduce((s, r) => s + (r.neto || 0), 0);
    this.kAliadosNeto = rows.filter(r => norm(r.entidad) && norm(r.entidad) !== 'LEONCITO').reduce((s, r) => s + (r.neto || 0), 0);
    this.kAliadosPct = this.kNetoGlobal > 0 ? Math.round((this.kAliadosNeto / this.kNetoGlobal) * 1000) / 10 : 0;
    // Motos: NETO (mes de venta congelado − NC/incautaciones de su propio mes de
    // afectación), mismo criterio que Aliados/Neto Global y que Ventas Campo.
    const motosGG = rows.filter(r => r.es_moto && norm(r.entidad) === 'GLOBAL GO');
    this.kMotosGGOps = motosGG.reduce((s, r) => s + (r.ops || 0), 0);
    this.kMotosGGNeto = motosGG.reduce((s, r) => s + (r.neto || 0), 0);

    // ── A) Aliados por entidad × sede (entidad ≠ LEONCITO) ──
    const aliRows = rows.filter(r => norm(r.entidad) && norm(r.entidad) !== 'LEONCITO');
    const aliEnts = [...new Set(aliRows.map(r => norm(r.entidad)))]
      .sort((a, b) => (this.ORDEN_ALIADO.indexOf(a) + 1 || 99) - (this.ORDEN_ALIADO.indexOf(b) + 1 || 99) || a.localeCompare(b));
    const aliCols: ColPivot[] = aliEnts.map(e => ({ key: e, label: e }));
    const opsEnt: any[] = [], montoEnt: any[] = [];
    for (const r of aliRows) {
      const info = this.sedeInfo(r.sede);
      opsEnt.push({ sedeKey: info.key, sede: info.nombre, col: norm(r.entidad), value: r.ops || 0 });
      montoEnt.push({ sedeKey: info.key, sede: info.nombre, col: norm(r.entidad), value: r.neto || 0 });
    }
    this.aliadosOps = this.buildPivot(opsEnt, aliCols);
    this.aliadosMonto = this.buildPivot(montoEnt, aliCols);

    // ── B) Motos por sede (GLOBAL GO / Propio Leoncito —Crédito/Contado— / cada otra
    //      entidad por su nombre: ALFIN, EFECTIVA, BRILLA, etc.) ──
    // "Propio (Leoncito)" se separa en Crédito (cuotas>0) y Contado (cuotas=0) para un
    // mejor control — SOLO en esta tabla, no en Aliados por Entidad ni en Motos por
    // Marca/Tipo, que siguen agrupando por la entidad tal cual. El resto de entidades
    // (ni GLOBAL GO ni LEONCITO) ya no se agrupan en un solo "Otros": cada una sale con
    // su propia columna, igual que en Aliados por Entidad.
    const motoRows = rows.filter(r => r.es_moto);
    const otrasEntsMoto = [...new Set(motoRows.map(r => norm(r.entidad)).filter(e => e && e !== 'GLOBAL GO' && e !== 'LEONCITO'))]
      .sort((a, b) => (this.ORDEN_ALIADO.indexOf(a) + 1 || 99) - (this.ORDEN_ALIADO.indexOf(b) + 1 || 99) || a.localeCompare(b));
    const motoCols: ColPivot[] = [
      { key: 'GLOBAL GO', label: 'GLOBAL GO' },
      { key: 'LEONCITO_CREDITO', label: 'Propio — Crédito', entidadReal: 'LEONCITO', conCuotas: true },
      { key: 'LEONCITO_CONTADO', label: 'Propio — Contado', entidadReal: 'LEONCITO', conCuotas: false },
      ...otrasEntsMoto.map(e => ({ key: e, label: e })),
    ];
    const opsMoto: any[] = [], montoMoto: any[] = [];
    for (const r of motoRows) {
      const info = this.sedeInfo(r.sede);
      const b = this.bucketMoto(norm(r.entidad), !!r.con_cuotas);
      opsMoto.push({ sedeKey: info.key, sede: info.nombre, col: b, value: r.ops || 0 });
      montoMoto.push({ sedeKey: info.key, sede: info.nombre, col: b, value: r.neto || 0 });
    }
    this.motosOps = this.buildPivot(opsMoto, motoCols);
    this.motosMonto = this.buildPivot(montoMoto, motoCols);
  }

  // Filtro de marca del RANKING (checkboxes): al menos uno debe quedar marcado.
  filtroRankWanxin = true;
  filtroRankSsenda = true;
  private motosRowsCache: { sede: string; credito: 'PROPIO' | 'GLOBAL'; marca: string; tipo: string; vendedor: string; motos: number }[] = [];

  get ambasMarcas(): boolean { return this.filtroRankWanxin && this.filtroRankSsenda; }

  toggleFiltroRank(marca: 'WANXIN' | 'SSENDA'): void {
    if (marca === 'WANXIN') {
      if (this.filtroRankWanxin && !this.filtroRankSsenda) return;   // no dejar los 2 desmarcados
      this.filtroRankWanxin = !this.filtroRankWanxin;
    } else {
      if (this.filtroRankSsenda && !this.filtroRankWanxin) return;
      this.filtroRankSsenda = !this.filtroRankSsenda;
    }
    this.recalcularRanking();
  }

  /** Tablas de motos: por marca × sede, por tipo × sede y ranking de vendedores por sede. */
  private construirMotos(rowsAll: { sede: string; credito: 'PROPIO' | 'GLOBAL'; marca: string; tipo: string; vendedor: string; motos: number; motos_bruto: number }[]): void {
    // Solo sedes reconocidas (se excluye "Otras"). NETO (mes de venta congelado − NC/
    // incautaciones de su propio mes de afectación) — r.motos ya viene así del backend.
    const rows = rowsAll.filter(r => this.sedeInfo(r.sede).key !== 'otras');
    this.motosRowsCache = rows;
    // ── Motos por MARCA × sede (# motos) ──
    const ordenMarca = ['WANXIN', 'SSENDA'];
    const marcas = [...new Set(rows.map(r => r.marca))]
      .sort((a, b) => (ordenMarca.indexOf(a) + 1 || 99) - (ordenMarca.indexOf(b) + 1 || 99) || a.localeCompare(b));
    const marcaCols: ColPivot[] = marcas.map(m => ({ key: m, label: this.titulo(m) }));
    const entMarca = rows.map(r => { const i = this.sedeInfo(r.sede); return { sedeKey: i.key, sede: i.nombre, col: r.marca, value: r.motos || 0 }; });
    this.motosMarca = this.buildPivot(entMarca, marcaCols);

    // ── Motos por TIPO × sede (# motos) — carguera ya viene reclasificada del backend ──
    const ordenTipo = ['MOTO LINEAL', 'MOTOTAXI', 'MOTO CARGUERA'];
    const tipos = [...new Set(rows.map(r => r.tipo))]
      .sort((a, b) => (ordenTipo.indexOf(a) + 1 || 99) - (ordenTipo.indexOf(b) + 1 || 99) || a.localeCompare(b));
    const tipoCols: ColPivot[] = tipos.map(t => ({ key: t, label: this.titulo(t) }));
    const entTipo = rows.map(r => { const i = this.sedeInfo(r.sede); return { sedeKey: i.key, sede: i.nombre, col: r.tipo, value: r.motos || 0 }; });
    this.motosTipo = this.buildPivot(entTipo, tipoCols);

    this.recalcularRanking();
  }

  /** Ranking de vendedores por sede (propio / global, con desglose Wanxin/Ssenda), respetando
   *  el filtro de marca de los checkboxes (al menos una marca queda siempre marcada). */
  private recalcularRanking(): void {
    const marcasOk = new Set<string>();
    if (this.filtroRankWanxin) marcasOk.add('WANXIN');
    if (this.filtroRankSsenda) marcasOk.add('SSENDA');
    // "Otras" marcas se incluyen mientras ambos filtros estén activos (vista sin filtrar).
    const soloFiltrado = !(this.filtroRankWanxin && this.filtroRankSsenda);
    const rows = this.motosRowsCache.filter(r => !soloFiltrado || marcasOk.has(r.marca));

    const bySede = new Map<string, RankSede>();
    for (const r of rows) {
      const i = this.sedeInfo(r.sede);
      let s = bySede.get(i.key);
      if (!s) { s = { sedeKey: i.key, sede: i.nombre, color: this.color(i.key), vendedores: [], propio: 0, global: 0, total: 0, propioWanxin: 0, propioSsenda: 0, globalWanxin: 0, globalSsenda: 0 }; bySede.set(i.key, s); }
      let v = s.vendedores.find(x => x.vendedor === r.vendedor);
      if (!v) { v = { vendedor: r.vendedor, propio: 0, global: 0, total: 0, propioWanxin: 0, propioSsenda: 0, globalWanxin: 0, globalSsenda: 0 }; s.vendedores.push(v); }
      const n = r.motos || 0;
      const esGlobal = r.credito === 'GLOBAL';
      if (esGlobal) { v.global += n; s.global += n; } else { v.propio += n; s.propio += n; }
      if (r.marca === 'WANXIN') {
        if (esGlobal) { v.globalWanxin += n; s.globalWanxin += n; } else { v.propioWanxin += n; s.propioWanxin += n; }
      } else if (r.marca === 'SSENDA') {
        if (esGlobal) { v.globalSsenda += n; s.globalSsenda += n; } else { v.propioSsenda += n; s.propioSsenda += n; }
      }
      v.total += n; s.total += n;
    }
    this.rankingSedes = [...bySede.values()].sort((a, b) => b.total - a.total);
    this.rankingSedes.forEach(s => s.vendedores.sort((a, b) => b.total - a.total));
    this.rankTot = {
      propio: this.rankingSedes.reduce((s, x) => s + x.propio, 0),
      global: this.rankingSedes.reduce((s, x) => s + x.global, 0),
      total: this.rankingSedes.reduce((s, x) => s + x.total, 0),
      propioWanxin: this.rankingSedes.reduce((s, x) => s + x.propioWanxin, 0),
      propioSsenda: this.rankingSedes.reduce((s, x) => s + x.propioSsenda, 0),
      globalWanxin: this.rankingSedes.reduce((s, x) => s + x.globalWanxin, 0),
      globalSsenda: this.rankingSedes.reduce((s, x) => s + x.globalSsenda, 0),
    };
  }

  /** Título legible (WANXIN→Wanxin, MOTO CARGUERA→Moto Carguera, MOTOTAXI→Mototaxi). */
  private titulo(s: string): string {
    return (s || '').toString().trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) || '—';
  }

  private construirMargen(rowsAll: { sede: string; linea_real: string; valor_venta: number; margen_total: number; ops: number }[]): void {
    // Excluye sedes no reconocidas ("Otras": oficinas / incautados / La Victoria) de ambos cuadros.
    const rows = rowsAll.filter(r => this.sedeInfo(r.sede).key !== 'otras');
    this.kMargenTotal = rows.reduce((s, r) => s + (r.margen_total || 0), 0);
    // Columnas = líneas reales, ordenadas por monto total desc.
    const totalPorLinea = new Map<string, number>();
    rows.forEach(r => totalPorLinea.set(r.linea_real, (totalPorLinea.get(r.linea_real) || 0) + (r.valor_venta || 0)));
    const lineas = [...totalPorLinea.entries()].sort((a, b) => b[1] - a[1]).map(([l]) => l);
    const cols: ColPivot[] = lineas.map(l => ({ key: l, label: this.tituloLinea(l) }));
    const entradas = rows.map(r => {
      const info = this.sedeInfo(r.sede);
      return { sedeKey: info.key, sede: info.nombre, col: r.linea_real, value: r.valor_venta || 0 };
    });
    this.margenLinea = this.buildPivot(entradas, cols);

    // Margen % por sede = margen_total / valor_venta (cuánto margen deja cada sede).
    const bySede = new Map<string, { sede: string; color: string; ventas: number; margen: number }>();
    for (const r of rows) {
      const info = this.sedeInfo(r.sede);
      let f = bySede.get(info.key);
      if (!f) { f = { sede: info.nombre, color: this.color(info.key), ventas: 0, margen: 0 }; bySede.set(info.key, f); }
      f.ventas += r.valor_venta || 0;
      f.margen += r.margen_total || 0;
    }
    this.margenSede = [...bySede.entries()]
      .map(([k, f]) => ({ sedeKey: k, ...f, pct: f.ventas > 0 ? Math.round((f.margen / f.ventas) * 1000) / 10 : 0 }))
      .sort((a, b) => b.margen - a.margen);
    const tv = this.margenSede.reduce((s, f) => s + f.ventas, 0);
    const tm = this.margenSede.reduce((s, f) => s + f.margen, 0);
    this.totMargenSede = { ventas: tv, margen: tm, pct: tv > 0 ? Math.round((tm / tv) * 1000) / 10 : 0 };
  }

  private tituloLinea(l: string): string {
    const s = (l || '').toString().trim();
    return s.replace(/^LINEA\s+/i, '').replace(/\b\w/g, c => c.toUpperCase()) || 'Sin Línea';
  }

  /** "APELLIDO1 APELLIDO2 NOMBRE1 …" → "Nombre1 Apellido1" (title case) para acortar el ranking. */
  nombreRank(full: string): string {
    const n = (full || '').trim();
    if (!n || n.startsWith('(')) return n;
    const p = n.split(/\s+/).filter(Boolean);
    const cap = (w: string) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : '');
    if (p.length >= 3) return `${cap(p[2])} ${cap(p[0])}`;   // nombre + primer apellido
    if (p.length === 2) return `${cap(p[0])} ${cap(p[1])}`;
    return cap(p[0]);
  }

  soles(n: number): string { return 'S/ ' + (Math.round(n || 0)).toLocaleString('es-PE'); }
  fechaCorta(f: { dia_cv: number; mes_cv: number; anio_cv: number }): string {
    return f.dia_cv && f.mes_cv && f.anio_cv ? `${f.dia_cv}/${f.mes_cv}/${f.anio_cv}` : '—';
  }
  claseMargen(pct: number): string { return pct >= 20 ? 'ok' : pct >= 10 ? 'warn' : 'low'; }

  // ── Export Excel ──
  async exportar(): Promise<void> {
    const wb = new Workbook();
    const { anio, mes } = this.form.value;
    const suf = mes ? `${anio}-${String(mes).padStart(2, '0')}` : `${anio}`;
    if (this.aliadosOps) this.hojaPivot(wb, 'Aliados (ops)', this.aliadosOps, false);
    if (this.aliadosMonto) this.hojaPivot(wb, 'Aliados (monto)', this.aliadosMonto, true);
    if (this.motosOps) this.hojaPivot(wb, 'Motos (ops)', this.motosOps, false);
    if (this.motosMonto) this.hojaPivot(wb, 'Motos (monto)', this.motosMonto, true);
    if (this.motosMarca) this.hojaPivot(wb, 'Motos x Marca', this.motosMarca, false);
    if (this.motosTipo) this.hojaPivot(wb, 'Motos x Tipo', this.motosTipo, false);
    if (this.rankingSedes.length) {
      const ws = wb.addWorksheet('Ranking Motos x Sede');
      const hr = ws.addRow(['Sede', 'Vendedor', 'Propio', 'Propio Wanxin', 'Propio Ssenda', 'Global', 'Global Wanxin', 'Global Ssenda', 'Total']);
      hr.eachCell(cell => { cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A5FAD' } }; });
      for (const s of this.rankingSedes) {
        s.vendedores.forEach(v => ws.addRow([s.sede, v.vendedor, v.propio, v.propioWanxin, v.propioSsenda, v.global, v.globalWanxin, v.globalSsenda, v.total]));
        const sr = ws.addRow([`TOTAL ${s.sede}`, '', s.propio, s.propioWanxin, s.propioSsenda, s.global, s.globalWanxin, s.globalSsenda, s.total]);
        sr.eachCell(cell => { cell.font = { bold: true }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF3FB' } }; });
      }
      ws.columns.forEach((col, i) => { col.width = i <= 1 ? 24 : 12; });
      ws.views = [{ state: 'frozen', ySplit: 1 }];
    }
    if (this.margenLinea) this.hojaPivot(wb, 'Ventas x Linea', this.margenLinea, true);
    if (this.margenSede.length) {
      const ws = wb.addWorksheet('Margen x Sede');
      const hr = ws.addRow(['Sede', 'Ventas', 'Margen', 'Margen %']);
      hr.eachCell(cell => { cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF3949AB' } }; });
      this.margenSede.forEach(f => ws.addRow([f.sede, Math.round(f.ventas), Math.round(f.margen), f.pct]));
      const tr = ws.addRow(['TOTAL', Math.round(this.totMargenSede.ventas), Math.round(this.totMargenSede.margen), this.totMargenSede.pct]);
      tr.eachCell(cell => { cell.font = { bold: true }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF3FB' } }; });
      ws.getColumn(2).numFmt = '#,##0'; ws.getColumn(3).numFmt = '#,##0'; ws.getColumn(4).numFmt = '0.0"%"';
      ws.columns.forEach((col, i) => { col.width = i === 0 ? 22 : 14; });
      ws.views = [{ state: 'frozen', ySplit: 1 }];
    }
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    FileSaver.saveAs(blob, `Reporte_Global_${suf}.xlsx`);
  }

  /** Export del Comparativo (varios periodos lado a lado): KPIs, Motos por Sede ×
   *  Periodo × Tipo de venta (GLOBAL GO / Propio Crédito-Contado / otras entidades) y
   *  Motos por Marca × Periodo — las 3 tablas que se ven en pantalla al comparar. */
  async exportarComparativoExcel(): Promise<void> {
    if (!this.comparando) return;
    const wb = new Workbook();
    const sufArchivo = this.comparativoCols.map(c => c.key).join('_');

    // Hoja 1: KPIs por periodo.
    const wsKpi = wb.addWorksheet('Comparativo KPIs');
    const hrKpi = wsKpi.addRow(['KPI', ...this.comparativoCols.map(c => c.label)]);
    hrKpi.eachCell(cell => { cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A5FAD' } }; });
    for (const k of this.comparativoKpis) {
      wsKpi.addRow([k.label, ...this.comparativoCols.map(c => Math.round(k.valores[c.key] || 0))]);
    }
    wsKpi.columns.forEach((col, i) => { col.width = i === 0 ? 26 : 16; });
    wsKpi.views = [{ state: 'frozen', ySplit: 1 }];

    // Hoja 2: Motos por Sede × Periodo × Tipo de venta — encabezado de 2 filas (mes
    // fusionado arriba, tipo de venta abajo, igual que se ve en pantalla), y al final
    // un bloque más con el TOTAL de todos los periodos juntos.
    const wsMotos = wb.addWorksheet('Motos x Sede x Periodo');
    const nTipos = this.tiposMotoComparativo.length;
    const bloques = [...this.comparativoCols, { key: '__TOTAL__', label: 'TOTAL (todos los periodos)' }];

    const fila1: string[] = ['Sede'];
    const fila2: string[] = [''];
    for (const b of bloques) {
      fila1.push(b.label, ...Array(nTipos * 2 - 1).fill(''));
      for (const t of this.tiposMotoComparativo) fila2.push(`${t.label} (Ops)`, `${t.label} (S/)`);
    }
    const hr1 = wsMotos.addRow(fila1);
    const hr2 = wsMotos.addRow(fila2);
    [hr1, hr2].forEach(hr => hr.eachCell(cell => { cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A5FAD' } }; }));
    wsMotos.mergeCells(1, 1, 2, 1);
    let colCursor = 2;
    for (const _ of bloques) { wsMotos.mergeCells(1, colCursor, 1, colCursor + nTipos * 2 - 1); colCursor += nTipos * 2; }

    // Total de todos los periodos juntos, por sede y por tipo — a partir de totPorTipo
    // (ya viene sumado en construirComparativo()).
    const filaConTotal = (porPeriodo: (c: ColPivot) => Partial<Record<string, MotoTipoCelda>> | undefined, totales: Partial<Record<string, MotoTipoCelda>>) => {
      const row: (string | number)[] = [];
      for (const c of this.comparativoCols) {
        for (const t of this.tiposMotoComparativo) {
          const celda = porPeriodo(c)?.[t.key];
          row.push(celda?.ops || 0, Math.round(celda?.monto || 0));
        }
      }
      for (const t of this.tiposMotoComparativo) {
        const celda = totales[t.key];
        row.push(celda?.ops || 0, Math.round(celda?.monto || 0));
      }
      return row;
    };
    for (const f of this.comparativoMotosDetalle) {
      wsMotos.addRow([f.sede, ...filaConTotal(c => f.porPeriodo[c.key], f.totPorTipo)]);
    }
    if (this.comparativoMotosDetalleTot && this.comparativoMotosDetalle.length) {
      const totGeneralPorTipo: Record<string, MotoTipoCelda> = {};
      for (const t of this.tiposMotoComparativo) totGeneralPorTipo[t.key] = { ops: 0, monto: 0 };
      for (const c of this.comparativoCols) {
        for (const t of this.tiposMotoComparativo) {
          const celda = this.comparativoMotosDetalleTot.porPeriodo[c.key]?.[t.key];
          totGeneralPorTipo[t.key].ops += celda?.ops || 0;
          totGeneralPorTipo[t.key].monto += celda?.monto || 0;
        }
      }
      const rowTot = ['TOTAL', ...filaConTotal(c => this.comparativoMotosDetalleTot!.porPeriodo[c.key], totGeneralPorTipo)];
      const trMotos = wsMotos.addRow(rowTot);
      trMotos.eachCell(cell => { cell.font = { bold: true }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF3FB' } }; });
    }
    wsMotos.columns.forEach((col, i) => { col.width = i === 0 ? 22 : 13; });
    wsMotos.views = [{ state: 'frozen', xSplit: 1, ySplit: 2 }];

    // Hoja: Motos por Entidad × Periodo (Ops y S/ por periodo + total).
    if (this.comparativoAliados) {
      const wsAli = wb.addWorksheet('Motos x Entidad x Periodo');
      const f1: string[] = ['Entidad'], f2: string[] = [''];
      for (const b of [...this.comparativoCols, { key: '__TOTAL__', label: 'TOTAL' }]) { f1.push(b.label, ''); f2.push('Ops', 'S/'); }
      const h1 = wsAli.addRow(f1), h2 = wsAli.addRow(f2);
      [h1, h2].forEach(hr => hr.eachCell(cell => { cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A5FAD' } }; }));
      wsAli.mergeCells(1, 1, 2, 1);
      for (let i = 0; i <= this.comparativoCols.length; i++) wsAli.mergeCells(1, 2 + i * 2, 1, 3 + i * 2);
      const celdas = (por: (c: ColPivot) => MotoTipoCelda | undefined, tot: MotoTipoCelda) => [
        ...this.comparativoCols.flatMap(c => [por(c)?.ops || 0, Math.round(por(c)?.monto || 0)]), tot.ops, Math.round(tot.monto)];
      for (const f of this.comparativoAliados.filas) wsAli.addRow([f.entidad, ...celdas(c => f.porPeriodo[c.key], f.tot)]);
      const trGen = wsAli.addRow(['TOTAL', ...celdas(c => this.comparativoAliados!.totGenPorPeriodo[c.key], this.comparativoAliados.totalGen)]);
      [trGen].forEach(tr => tr.eachCell(cell => { cell.font = { bold: true }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF3FB' } }; }));
      wsAli.columns.forEach((col, i) => { col.width = i === 0 ? 22 : 13; });
      wsAli.views = [{ state: 'frozen', xSplit: 1, ySplit: 2 }];
    }
    // Hoja 3: Motos por Marca × Periodo (compañía completa, # operaciones).
    if (this.comparativoMarca) this.hojaPivot(wb, 'Motos x Marca x Periodo', this.comparativoMarca, false, 'Marca');
    // Hoja 4: Motos por Tipo × Periodo (Moto Lineal / Mototaxi / Moto Carguera).
    if (this.comparativoTipo) this.hojaPivot(wb, 'Motos x Tipo x Periodo', this.comparativoTipo, false, 'Tipo');
    // Hoja 5: Motos por Sede × Periodo (# motos).
    if (this.comparativoSede) this.hojaPivot(wb, 'Motos x Sede x Periodo', this.comparativoSede, false, 'Sede');

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    FileSaver.saveAs(blob, `Reporte_Global_Comparativo_${sufArchivo}.xlsx`);
  }

  private hojaPivot(wb: Workbook, nombre: string, p: Pivot, moneda: boolean, etiquetaFila = 'Sede'): void {
    const ws = wb.addWorksheet(nombre);
    const headers = [etiquetaFila, ...p.cols.map(c => c.label), 'Total'];
    const hr = ws.addRow(headers);
    hr.eachCell(cell => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A5FAD' } };
    });
    for (const f of p.filas) {
      ws.addRow([f.sede, ...p.cols.map(c => Math.round(f.valores[c.key] || 0)), Math.round(f.total)]);
    }
    const totalRow = ws.addRow(['TOTAL', ...p.cols.map(c => Math.round(p.totales[c.key] || 0)), Math.round(p.totalGeneral)]);
    totalRow.eachCell(cell => { cell.font = { bold: true }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF3FB' } }; });
    if (moneda) {
      ws.eachRow((row, i) => { if (i > 1) row.eachCell((cell, col) => { if (col > 1) cell.numFmt = '#,##0'; }); });
    }
    ws.columns.forEach((col, i) => { col.width = i === 0 ? 22 : 15; });
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  }
}
