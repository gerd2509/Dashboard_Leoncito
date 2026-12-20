import { Component, EnvironmentInjector, HostListener, OnInit, inject, runInInjectionContext } from '@angular/core';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { DX_COMMON_MODULES } from '../dx_common_modules';
import { MatSnackBar } from '@angular/material/snack-bar';
import { lastValueFrom } from 'rxjs';
import * as XLSX from 'xlsx';
import { Workbook } from 'exceljs';
import * as FileSaver from 'file-saver';
import { LoadingOverlayComponent } from '../../shared/loading-overlay/loading-overlay.component';
import { AvanceCarteraComponent, SnapshotCarteraPiso } from '../avance-cartera/avance-cartera.component';
import { CarteraPisoService, CarteraPisoMes } from '../../services/cartera-piso.service';

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
const MESES_LARGO = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
// La gestión en BD arranca en junio-2026 → no tiene sentido cargar carteras anteriores.
const PRIMER_MES = { anio: 2026, mes: 6 };

interface MesOpcion {
  anio: number; mes: number; key: string; label: string;
  guardado: CarteraPisoMes | null; incluir: boolean; subiendo: boolean;
}
interface MesCalculado { key: string; label: string; anio: number; mes: number; enCurso: boolean; snap: SnapshotCarteraPiso; }

/** Fila de una tabla de tendencia: un valor por mes + variación contra el mes anterior. */
interface FilaTendencia {
  label: string; formato: 'n' | 's' | 'p';
  valores: (number | null)[]; deltas: (number | null)[];
  sub?: boolean;   // fila secundaria (más tenue)
}
interface BloqueTendencia { titulo: string; filas: FilaTendencia[]; }

/** Serie elegible para el gráfico comparativo. */
type EjeMulti = 'cartera' | 'ops' | 'monto';
interface SerieMulti {
  id: string; nombre: string; eje: EjeMulti; campo: string;
  valor: (s: SnapshotCarteraPiso) => number | null;
}
interface GrupoSeries { titulo: string; eje: EjeMulti; series: SerieMulti[]; }
type TipoGrafico = 'combo' | 'area' | 'bar' | 'line';
/** Serie lista para dibujar (tipo/color/símbolo según el estilo elegido). */
interface ResumenSerie {
  nombre: string; color: string; soles: boolean;
  desde: string; hasta: string; prev: string;
  ini: number | null; fin: number | null; anterior: number | null;
  delta: number | null;      // primer mes → último
  deltaMes: number | null;   // penúltimo → último
}
interface SerieDibujo { s: SerieMulti; tipo: any; color: string; simbolo: any; key: string; }
const PALETA = ['#1A5FAD', '#E91E63', '#FFB300', '#26A69A', '#7E57C2', '#FB8C00', '#43A047', '#00ACC1', '#8D6E63', '#EC407A', '#5C6BC0', '#9E9D24'];
const SIMBOLOS = ['circle', 'square', 'triangleUp', 'polygon', 'triangleDown', 'cross'];
const EJES: Record<EjeMulti, { titulo: string; soles: boolean }> = {
  cartera: { titulo: 'Clientes en cartera', soles: false },
  ops: { titulo: 'Operaciones', soles: false },
  monto: { titulo: 'Monto (S/)', soles: true },
};

@Component({
  selector: 'app-tendencia-cartera',
  standalone: true,
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, LoadingOverlayComponent],
  templateUrl: './tendencia-cartera.component.html',
  styleUrls: ['./tendencia-cartera.component.css'],
})
export class TendenciaCarteraComponent implements OnInit {
  private srv = inject(CarteraPisoService);
  private injector = inject(EnvironmentInjector);
  private snack = inject(MatSnackBar);

  opciones: MesOpcion[] = [];
  cargando = false;
  calculando = false;
  progreso = '';
  error = '';

  calculados: MesCalculado[] = [];
  /** Check "misma fecha": corta TODOS los meses al día de hoy (p.ej. del 1 al 10). */
  mismoCorte = false;
  /** Día de corte con el que se calculó lo que está en pantalla (0 = meses completos). */
  corteAplicado = 0;
  get diaCorte(): number { return new Date().getDate(); }
  /** Meses ya calculados por "mes|día de corte": alternar el check no vuelve a consultar. */
  private cache = new Map<string, MesCalculado>();
  private olvidarMes(key: string): void {
    for (const k of [...this.cache.keys()]) if (k.startsWith(key + '|')) this.cache.delete(k);
    this.calculados = this.calculados.filter(c => c.key !== key);
  }
  bloqueGlobal: BloqueTendencia | null = null;
  bloquesGrupo: BloqueTendencia[] = [];
  bloqueTipoVenta: BloqueTendencia | null = null;
  bloqueSedeMonto: BloqueTendencia | null = null;
  bloqueSedeVentas: BloqueTendencia | null = null;
  chartMontos: any[] = [];
  chartTasas: any[] = [];
  tiposVenta: string[] = [];

  // Gráfico comparativo (series a elección).
  gruposSeries: GrupoSeries[] = [];
  seriesSel = new Set<string>();
  seriesMulti: SerieMulti[] = [];
  ejesMulti: { id: EjeMulti; titulo: string; fmt: (a: any) => string; color: string }[] = [];
  chartMulti: any[] = [];
  tipoGrafico: TipoGrafico = 'combo';
  readonly estilos: { id: TipoGrafico; label: string; icon: string }[] = [
    { id: 'combo', label: 'Barras + tendencia', icon: 'insert_chart' },
    { id: 'area', label: 'Áreas', icon: 'area_chart' },
    { id: 'bar', label: 'Barras', icon: 'bar_chart' },
    { id: 'line', label: 'Líneas', icon: 'show_chart' },
  ];
  /** Vistas rápidas: atajos de selección de series. 'principal' es la de inicio. */
  vistas: { id: string; label: string; ids: string[] }[] = [];
  vistaActiva = 'principal';
  seriesDibujo: SerieDibujo[] = [];
  mostrarEtiquetas = true;
  verSeries = false;
  resumenMulti: ResumenSerie[] = [];
  titularMulti: { suben: ResumenSerie[]; bajan: ResumenSerie[]; mes: string; prev: string } | null = null;
  mostrarVariacion = false;
  mesEnCursoExcluido = '';
  tarjetasOcultas = 0;
  /** Gráfico abierto en el popup ampliado. */
  ampliado: 'multi' | 'montos' | 'tasas' | null = null;
  readonly titulosGrafico = {
    multi: 'Crecimiento mes a mes — gráfico comparativo',
    montos: 'Monto vendido por tipo de cliente',
    tasas: 'Avance, contactabilidad y concreción',
  };
  ampliar(g: 'multi' | 'montos' | 'tasas'): void { this.ampliado = g; }
  @HostListener('document:keydown.escape') cerrarAmpliado(): void { this.ampliado = null; }

  async ngOnInit() {
    this.armarOpciones();
    await this.cargarMeses();
  }

  private armarOpciones(): void {
    const hoy = new Date();
    const fin = { anio: hoy.getFullYear(), mes: hoy.getMonth() + 1 };
    const out: MesOpcion[] = [];
    let a = PRIMER_MES.anio, m = PRIMER_MES.mes;
    while (a < fin.anio || (a === fin.anio && m <= fin.mes)) {
      out.push({ anio: a, mes: m, key: `${a}-${String(m).padStart(2, '0')}`, label: `${MESES_LARGO[m - 1]} ${a}`,
        guardado: null, incluir: false, subiendo: false });
      m++; if (m > 12) { m = 1; a++; }
    }
    this.opciones = out.reverse();   // el más reciente arriba
  }

  async cargarMeses(): Promise<void> {
    this.cargando = true;
    try {
      const meses = await lastValueFrom(this.srv.meses());
      for (const o of this.opciones) {
        o.guardado = meses.find(x => x.anio === o.anio && x.mes === o.mes) || null;
        o.incluir = !!o.guardado;
      }
    } catch {
      this.error = 'No se pudo leer las carteras guardadas (revisa la conexión al servidor).';
    } finally { this.cargando = false; }
  }

  get guardados(): number { return this.opciones.filter(o => o.guardado).length; }
  get seleccionados(): MesOpcion[] { return this.opciones.filter(o => o.guardado && o.incluir); }

  /** Instancia SIN vista de Avance de Cartera: así cada mes se calcula con exactamente
   *  la misma lógica (cruce DNI+teléfono, Call Center aparte, ventas, tipos de cliente). */
  private motor(): AvanceCarteraComponent {
    return runInInjectionContext(this.injector, () => new AvanceCarteraComponent());
  }

  // ───────────── Carga de carteras ─────────────
  subirArchivo(o: MesOpcion, ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (o.guardado && !confirm(`${o.label} ya tiene una cartera guardada (${o.guardado.archivo || 'sin nombre'}). ¿Reemplazarla?`)) return;
    o.subiendo = true;
    const reader = new FileReader();
    reader.onload = async (e: any) => {
      try {
        const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const filas = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '', raw: false });
        const cartera = this.motor().extraerCarteraPiso(filas);
        const r = await lastValueFrom(this.srv.guardar(o.anio, o.mes, file.name, cartera));
        this.snack.open(`✔ ${o.label}: cartera guardada (${r.filas.toLocaleString('es-PE')} clientes).`, 'OK',
          { duration: 3500, horizontalPosition: 'end', verticalPosition: 'top', panelClass: 'toast-ok' });
        await this.cargarMeses();
        o.incluir = true;
        this.olvidarMes(o.key);   // se recalcula con la nueva
      } catch (err: any) {
        this.snack.open(`❌ ${o.label}: ${err?.error?.message || err?.message || 'no se pudo guardar la cartera.'}`, 'OK',
          { duration: 6000, horizontalPosition: 'end', verticalPosition: 'top', panelClass: 'toast-error' });
      } finally { o.subiendo = false; }
    };
    reader.onerror = () => { o.subiendo = false; };
    reader.readAsArrayBuffer(file);
  }

  async quitarMes(o: MesOpcion): Promise<void> {
    if (!o.guardado || !confirm(`¿Quitar la cartera guardada de ${o.label}? Se borra de la base de datos y no se puede deshacer.`)) return;
    try {
      await lastValueFrom(this.srv.quitar(o.anio, o.mes));
    } catch {
      this.error = `No se pudo quitar la cartera de ${o.label}. Revisa la conexión e inténtalo de nuevo.`;
      return;
    }
    this.error = '';
    this.olvidarMes(o.key);
    await this.cargarMeses();
    this.armarTablas();
  }

  // ───────────── Cálculo de la tendencia ─────────────
  async calcular(): Promise<void> {
    const sel = [...this.seleccionados].sort((a, b) => a.key.localeCompare(b.key));
    if (!sel.length) { this.error = 'Selecciona al menos un mes con cartera guardada.'; return; }
    this.error = '';
    this.calculando = true;
    const hoy = new Date();
    const diaCorte = this.mismoCorte ? hoy.getDate() : 0;
    const res: MesCalculado[] = [];
    try {
      for (const [i, o] of sel.entries()) {
        this.progreso = `Calculando ${o.label} (${i + 1} de ${sel.length})…`;
        const claveCache = `${o.key}|${diaCorte}`;
        const ya = this.cache.get(claveCache);
        const enCurso = o.anio === hoy.getFullYear() && o.mes === hoy.getMonth() + 1;
        if (ya && !enCurso) { res.push(ya); continue; }   // meses cerrados no cambian
        const cartera = await lastValueFrom(this.srv.obtener(o.anio, o.mes));
        const ultimoDia = new Date(o.anio, o.mes, 0).getDate();
        const dia = enCurso ? hoy.getDate() : diaCorte ? Math.min(diaCorte, ultimoDia) : ultimoDia;
        const snap = await this.motor().snapshotPiso(cartera, new Date(o.anio, o.mes - 1, dia));
        const sufijo = diaCorte ? ` (1-${dia})` : enCurso ? '*' : '';
        const calc: MesCalculado = { key: o.key, label: `${MESES[o.mes - 1]} ${String(o.anio).slice(2)}${sufijo}`,
          anio: o.anio, mes: o.mes, enCurso, snap };
        this.cache.set(claveCache, calc);
        res.push(calc);
      }
      this.calculados = res;
      this.corteAplicado = diaCorte;
      this.armarTablas();
    } catch (err: any) {
      this.error = err?.message || 'No se pudo calcular la tendencia.';
      if (this.calculados.length) this.mismoCorte = this.corteAplicado > 0;   // el check refleja lo que se ve
    } finally { this.calculando = false; this.progreso = ''; }
  }

  get hayMesEnCurso(): boolean { return this.calculados.some(c => c.enCurso); }

  private fila(label: string, formato: 'n' | 's' | 'p', valor: (s: SnapshotCarteraPiso) => number | null, sub = false): FilaTendencia {
    const valores = this.calculados.map(c => valor(c.snap));
    // Variación vs. mes anterior: % para cantidades/montos, puntos (pp) para porcentajes.
    const deltas = valores.map((v, i) => {
      if (i === 0 || v == null) return null;
      const prev = valores[i - 1];
      if (prev == null) return null;
      if (formato === 'p') return Math.round((v - prev) * 10) / 10;
      return prev > 0 ? Math.round(((v - prev) / prev) * 1000) / 10 : null;
    });
    return { label, formato, valores, deltas, sub };
  }

  private armarTablas(): void {
    const C = this.calculados;
    if (!C.length) {
      this.bloqueGlobal = this.bloqueTipoVenta = this.bloqueSedeMonto = this.bloqueSedeVentas = null;
      this.bloquesGrupo = []; this.chartMontos = []; this.chartTasas = [];
      this.gruposSeries = []; this.seriesMulti = []; this.chartMulti = []; this.resumenMulti = []; return;
    }
    this.bloqueGlobal = {
      titulo: 'Global — cartera de piso',
      filas: [
        this.fila('Clientes asignados', 'n', s => s.asignados),
        this.fila('Gestionados', 'n', s => s.gestionados),
        this.fila('% Avance (gestionados)', 'p', s => s.avance),
        this.fila('Contactados', 'n', s => s.contacto),
        this.fila('% Contactabilidad', 'p', s => s.contactabilidad),
        this.fila('Ventas de la cartera', 'n', s => s.ventasCartera),
        this.fila('Monto de la cartera', 's', s => s.montoCartera),
        this.fila('% Concreción (ventas ÷ contactados)', 'p', s => s.concrecion),
        this.fila('Ventas totales piso (todas las bases)', 'n', s => s.ventasTotal),
        this.fila('Monto total piso', 's', s => s.montoTotal),
        this.fila('Ticket promedio', 's', s => s.ventasTotal ? Math.round(s.montoTotal / s.ventasTotal) : 0),
      ],
    };

    // Por tipo de cliente de la cartera (Afiliaciones / Lover A / Lover B …).
    const grupos = [...new Set(C.flatMap(c => c.snap.porGrupo.map(g => g.grupo)))].sort();
    const g = (s: SnapshotCarteraPiso, nombre: string) => s.porGrupo.find(x => x.grupo === nombre);
    this.bloquesGrupo = grupos.map(nombre => ({
      titulo: nombre,
      filas: [
        this.fila('Asignados', 'n', s => g(s, nombre)?.asignados ?? null),
        this.fila('% Avance', 'p', s => { const x = g(s, nombre); return x && x.asignados ? Math.round(x.gestionados / x.asignados * 1000) / 10 : null; }),
        this.fila('% Contactabilidad', 'p', s => { const x = g(s, nombre); return x && x.gestionados ? Math.round(x.contacto / x.gestionados * 1000) / 10 : null; }),
        this.fila('Ventas', 'n', s => g(s, nombre)?.ventas ?? null),
        this.fila('Monto', 's', s => g(s, nombre)?.monto ?? null),
        this.fila('% Conversión (ventas ÷ asignados)', 'p', s => { const x = g(s, nombre); return x && x.asignados ? Math.round(x.ventas / x.asignados * 1000) / 10 : null; }),
      ],
    }));

    // Ventas por tipo de cliente (incluye NUEVO y R. NO ASIGNADO, que no están en la cartera).
    const tipos = [...new Set(C.flatMap(c => c.snap.porTipoVenta.map(t => t.tipo)))];
    const montoTipo = (t: string) => C.reduce((a, c) => a + (c.snap.porTipoVenta.find(x => x.tipo === t)?.monto || 0), 0);
    tipos.sort((a, b) => montoTipo(b) - montoTipo(a));
    this.tiposVenta = tipos;
    const tv = (s: SnapshotCarteraPiso, t: string) => s.porTipoVenta.find(x => x.tipo === t);
    this.bloqueTipoVenta = {
      titulo: 'Ventas por tipo de cliente',
      filas: tipos.flatMap(t => [
        this.fila(`${t} — ventas`, 'n', s => tv(s, t)?.ventas ?? 0),
        this.fila(`${t} — monto`, 's', s => tv(s, t)?.monto ?? 0, true),
      ]),
    };

    // Por sede.
    const sedes = [...new Set(C.flatMap(c => c.snap.porSede.map(x => x.sede)))];
    const montoSede = (sd: string) => C.reduce((a, c) => a + (c.snap.porSede.find(x => x.sede === sd)?.monto || 0), 0);
    sedes.sort((a, b) => (a === 'Call Center' ? 1 : b === 'Call Center' ? -1 : montoSede(b) - montoSede(a)));
    const ps = (s: SnapshotCarteraPiso, sd: string) => s.porSede.find(x => x.sede === sd);
    this.bloqueSedeMonto = { titulo: 'Monto de la cartera por sede', filas: sedes.map(sd => this.fila(sd, 's', s => ps(s, sd)?.monto ?? null)) };
    this.bloqueSedeVentas = {
      titulo: '% Avance de la cartera por sede',
      filas: sedes.map(sd => this.fila(sd, 'p', s => { const x = ps(s, sd); return x && x.asignados ? Math.round(x.gestionados / x.asignados * 1000) / 10 : null; })),
    };

    // Gráficos.
    this.chartMontos = C.map(c => {
      const o: any = { mes: c.label };
      for (const t of tipos) o[t] = tv(c.snap, t)?.monto || 0;
      o.total = tipos.reduce((a, t) => a + (o[t] || 0), 0);
      return o;
    });
    this.chartTasas = C.map(c => ({ mes: c.label, avance: c.snap.avance, contactabilidad: c.snap.contactabilidad, concrecion: c.snap.concrecion }));

    this.armarCatalogoMulti(grupos, tipos);
  }

  // ───────────── Gráfico comparativo ─────────────
  private armarCatalogoMulti(grupos: string[], tipos: string[]): void {
    let n = 0;
    const mk = (id: string, nombre: string, eje: EjeMulti, valor: SerieMulti['valor']): SerieMulti =>
      ({ id, nombre, eje, campo: 'f' + (n++), valor });
    const g = (s: SnapshotCarteraPiso, nombre: string) => s.porGrupo.find(x => x.grupo === nombre);
    const tv = (s: SnapshotCarteraPiso, t: string) => s.porTipoVenta.find(x => x.tipo === t);
    this.gruposSeries = [
      { titulo: 'Cartera (clientes asignados)', eje: 'cartera', series: [
        mk('cart:total', 'Cartera total', 'cartera', s => s.asignados),
        ...grupos.map(gr => mk('cart:' + gr, `Cartera ${gr}`, 'cartera', s => g(s, gr)?.asignados ?? null)),
      ] },
      { titulo: 'Operaciones por tipo de cliente', eje: 'ops', series: [
        mk('ops:total', 'Operaciones totales', 'ops', s => s.ventasTotal),
        ...tipos.map(t => mk('ops:' + t, `Ops ${t}`, 'ops', s => tv(s, t)?.ventas ?? 0)),
      ] },
      { titulo: 'Monto por tipo de cliente', eje: 'monto', series: [
        mk('monto:total', 'Monto total', 'monto', s => s.montoTotal),
        ...tipos.map(t => mk('monto:' + t, `Monto ${t}`, 'monto', s => tv(s, t)?.monto ?? 0)),
      ] },
    ];
    const ids = new Set(this.gruposSeries.flatMap(x => x.series.map(s => s.id)));
    for (const id of [...this.seriesSel]) if (!ids.has(id)) this.seriesSel.delete(id);
    this.vistas = [
      { id: 'principal', label: 'Principal', ids: ['cart:total', 'ops:total', 'monto:total'] },
      { id: 'ops', label: 'Operaciones por tipo', ids: ['ops:total', ...tipos.map(t => 'ops:' + t)] },
      { id: 'monto', label: 'Monto por tipo', ids: ['monto:total', ...tipos.map(t => 'monto:' + t)] },
      { id: 'cartera', label: 'Cartera por tipo', ids: ['cart:total', ...grupos.map(gr => 'cart:' + gr)] },
      { id: 'cart-ops', label: 'Cartera vs operaciones', ids: ['cart:total', ...tipos.map(t => 'ops:' + t)] },
    ];
    const v = this.vistas.find(x => x.id === this.vistaActiva);
    if (v) this.seriesSel = new Set(v.ids);
    else if (!this.seriesSel.size) { this.vistaActiva = 'principal'; this.seriesSel = new Set(this.vistas[0].ids); }
    this.armarChartMulti();
  }

  aplicarVista(id: string): void {
    const v = this.vistas.find(x => x.id === id);
    if (!v) return;
    this.vistaActiva = id;
    this.seriesSel = new Set(v.ids);
    this.armarChartMulti();
  }
  setEstilo(t: TipoGrafico): void { this.tipoGrafico = t; this.armarDibujo(); }
  trackDibujo = (_: number, d: SerieDibujo) => d.key;

  /** Tipo de cada serie según el estilo:
   *  combo -> las series del eje principal (operaciones > monto > cartera) en barras y el resto como línea de tendencia;
   *           si todo es del mismo eje, el "total" va como línea sobre las barras de cada tipo. */
  private armarDibujo(): void {
    const todas = this.gruposSeries.flatMap(x => x.series);
    const ejes = new Set(this.seriesMulti.map(s => s.eje));
    const ejeBarras = (['ops', 'monto', 'cartera'] as EjeMulti[]).find(e => ejes.has(e));
    const hayTotalYTipos = ejes.size === 1 && this.seriesMulti.length > 1 && this.seriesMulti.some(s => s.id.endsWith(':total'));
    this.seriesDibujo = this.seriesMulti.map((s, i) => {
      let tipo: string;
      switch (this.tipoGrafico) {
        case 'area': tipo = 'splinearea'; break;
        case 'bar': tipo = 'bar'; break;
        case 'line': tipo = 'spline'; break;
        default:
          tipo = hayTotalYTipos ? (s.id.endsWith(':total') ? 'spline' : 'bar')
            : (ejes.size > 1 ? (s.eje === ejeBarras ? 'bar' : 'spline') : 'bar');
      }
      const idx = todas.indexOf(s);
      return { s, tipo, color: PALETA[idx % PALETA.length], simbolo: SIMBOLOS[i % SIMBOLOS.length], key: `${s.id}|${tipo}|${this.mostrarVariacion}|${this.mostrarEtiquetas}` };
    });
    // Eje con una sola serie → se pinta del color de esa serie (se lee a qué línea/barra corresponde).
    for (const ax of this.ejesMulti) {
      const del = this.seriesDibujo.filter(d => d.s.eje === ax.id);
      ax.color = del.length === 1 ? del[0].color : '#6b7a90';
    }
    // En áreas, la serie más grande se dibuja primero para que no tape a las pequeñas.
    if (this.tipoGrafico === 'area') {
      const tot = (d: SerieDibujo) => this.chartMulti.reduce((a, r) => a + (r[d.s.campo] || 0), 0);
      this.seriesDibujo.sort((a, b) => tot(b) - tot(a));
    }
  }

  estaSel(s: SerieMulti): boolean { return this.seriesSel.has(s.id); }
  toggleSerie(s: SerieMulti): void {
    this.seriesSel.has(s.id) ? this.seriesSel.delete(s.id) : this.seriesSel.add(s.id);
    this.vistaActiva = '';
    this.armarChartMulti();
  }
  marcarGrupo(gr: GrupoSeries, on: boolean): void {
    for (const s of gr.series) on ? this.seriesSel.add(s.id) : this.seriesSel.delete(s.id);
    this.vistaActiva = '';
    this.armarChartMulti();
  }

  armarChartMulti(): void {
    const C = this.calculados;
    const todas = this.gruposSeries.flatMap(x => x.series);
    this.seriesMulti = todas.filter(s => this.seriesSel.has(s.id));
    const ejes = (['cartera', 'ops', 'monto'] as EjeMulti[]).filter(e => this.seriesMulti.some(s => s.eje === e));
    this.ejesMulti = ejes.map(e => ({
      id: e, titulo: EJES[e].titulo, color: '#6b7a90',
      fmt: (a: any) => this.abreviar(a.value, EJES[e].soles),
    }));
    this.chartMulti = C.map((c, i) => {
      const o: any = { mes: c.label };
      for (const s of this.seriesMulti) {
        const v = s.valor(c.snap);
        o[s.campo] = v;
        const prev = i > 0 ? s.valor(C[i - 1].snap) : null;
        o[s.campo + '_d'] = v != null && prev ? Math.round(((v - prev) / prev) * 1000) / 10 : null;
      }
      return o;
    });
    // Tarjetas + titular: SOLO meses cerrados. El mes en curso (p.ej. día 1) saldría casi en 0
    // y haría parecer que todo cayó; se ve en el gráfico pero no entra en la comparación.
    // Con el check "misma fecha" todos van del 1 al mismo día → el mes en curso SÍ se compara.
    const pct = (a: number | null, b: number | null) => a && b != null ? Math.round(((b - a) / a) * 1000) / 10 : null;
    const K = this.corteAplicado ? C : C.filter(c => !c.enCurso);
    const n = K.length;
    const largo = (c?: MesCalculado) => c ? MESES_LARGO[c.mes - 1] : '';
    this.mesEnCursoExcluido = !this.corteAplicado && C.some(c => c.enCurso) ? largo(C.find(c => c.enCurso)) : '';
    let res: ResumenSerie[] = this.seriesMulti
      // fuera las series que valen 0 en todos los meses cerrados (no aportan nada)
      .filter(s => K.some(c => (s.valor(c.snap) || 0) !== 0))
      .map(s => {
        const ini = n ? s.valor(K[0].snap) : null;
        const fin = n ? s.valor(K[n - 1].snap) : null;
        const anterior = n > 1 ? s.valor(K[n - 2].snap) : null;
        return { nombre: s.nombre, color: PALETA[todas.indexOf(s) % PALETA.length], soles: EJES[s.eje].soles,
          desde: largo(K[0]), hasta: largo(K[n - 1]), prev: n > 1 ? largo(K[n - 2]) : '',
          ini, fin, anterior, delta: n > 2 ? pct(ini, fin) : null, deltaMes: pct(anterior, fin) };
      });
    // Máximo 6 tarjetas: los totales primero y luego las series de más peso en su eje.
    if (res.length > 6) {
      const peso = (r: ResumenSerie) => (r.nombre.includes('total') ? 1e15 : 0) + (r.fin || 0);
      const top = new Set([...res].sort((a, b) => peso(b) - peso(a)).slice(0, 6));
      this.tarjetasOcultas = res.length - 6;
      res = res.filter(r => top.has(r));
    } else this.tarjetasOcultas = 0;
    this.resumenMulti = res;
    this.titularMulti = n > 1 ? {
      mes: largo(K[n - 1]), prev: largo(K[n - 2]),
      suben: res.filter(r => (r.deltaMes ?? 0) > 0),
      bajan: res.filter(r => (r.deltaMes ?? 0) < 0),
    } : null;
    this.armarDibujo();
  }

  /** 1234 → 1,234 · 12345 → 12.3k · 1234567 → 1.23M (con S/ si es monto). */
  abreviar(v: number | null | undefined, soles = false): string {
    if (v == null || isNaN(v)) return '—';
    const a = Math.abs(v);
    const t = a >= 1e6 ? (v / 1e6).toLocaleString('es-PE', { maximumFractionDigits: 2 }) + 'M'
      : a >= 1e4 ? (v / 1e3).toLocaleString('es-PE', { maximumFractionDigits: 1 }) + 'k'
      : Math.round(v).toLocaleString('es-PE');
    return (soles ? 'S/ ' : '') + t;
  }
  toggleVariacion(): void { this.armarDibujo(); }

  private serieMultiPorNombre(nombre: string): SerieMulti | undefined {
    return this.seriesMulti.find(s => s.nombre === nombre);
  }
  private fmtMulti(s: SerieMulti | undefined, v: number): string {
    return s && EJES[s.eje].soles ? 'S/ ' + Math.round(v).toLocaleString('es-PE') : Math.round(v).toLocaleString('es-PE');
  }
  private deltaMulti(s: SerieMulti | undefined, mes: string): number | null {
    if (!s) return null;
    return this.chartMulti.find(r => r.mes === mes)?.[s.campo + '_d'] ?? null;
  }
  etiquetaMulti = (arg: any) => {
    const s = this.serieMultiPorNombre(arg.seriesName);
    const v = this.abreviar(arg.value, !!s && EJES[s.eje].soles);
    if (!this.mostrarVariacion) return v;
    const d = this.deltaMulti(s, arg.argument);
    return d == null ? v : `${v} ${d > 0 ? '▲' : d < 0 ? '▼' : '='}${Math.abs(d).toFixed(0)}%`;
  };
  /** Tooltip compartido: al pasar por un mes se ven TODAS las series de ese mes con su variación. */
  tooltipMulti = (arg: any) => {
    const pts: any[] = arg.points?.length ? arg.points : [arg];
    const filas = pts.map(p => {
      const s = this.serieMultiPorNombre(p.seriesName);
      const d = this.deltaMulti(s, p.argument);
      const col = d == null ? '#6b7a90' : d > 0 ? '#2E9E5B' : d < 0 ? '#E0603A' : '#6b7a90';
      const dt = d == null ? '' : `${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${Math.abs(d).toFixed(1)}%`;
      const color = p.point?.getColor?.() || p.series?.getColor?.() || '#999';
      return `<tr><td style="padding:2px 6px 2px 0"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${color};margin-right:6px"></span>${p.seriesName}</td>`
        + `<td style="padding:2px 8px;text-align:right;font-weight:700">${this.fmtMulti(s, p.value)}</td>`
        + `<td style="padding:2px 0;text-align:right;font-weight:700;color:${col}">${dt}</td></tr>`;
    }).join('');
    return { html: `<div style="font-size:13px"><div style="font-weight:800;margin-bottom:4px">${arg.argumentText || arg.argument}</div>`
      + `<table style="border-collapse:collapse">${filas}</table>`
      + `<div style="color:#6b7a90;font-size:11px;margin-top:4px">Variación vs mes anterior</div></div>` };
  };
  tooltipMontos = (arg: any) => {
    const pts: any[] = (arg.points || [arg]).filter((p: any) => p.seriesName !== 'Total');
    const total = pts.reduce((a, p) => a + (p.value || 0), 0);
    const filas = pts.slice().reverse().map(p =>
      `<tr><td style="padding:2px 6px 2px 0"><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${p.point?.getColor?.() || '#999'};margin-right:6px"></span>${p.seriesName}</td>`
      + `<td style="padding:2px 6px;text-align:right;font-weight:700">S/ ${Math.round(p.value).toLocaleString('es-PE')}</td>`
      + `<td style="text-align:right;color:#6b7a90">${total ? Math.round(p.value / total * 100) : 0}%</td></tr>`).join('');
    return { html: `<div style="font-size:13px"><div style="font-weight:800;margin-bottom:4px">${arg.argumentText || arg.argument}</div>`
      + `<table style="border-collapse:collapse">${filas}<tr><td style="padding-top:4px;font-weight:800">Total</td>`
      + `<td style="padding:4px 6px 0;text-align:right;font-weight:800">S/ ${Math.round(total).toLocaleString('es-PE')}</td><td></td></tr></table></div>` };
  };
  tooltipTasas = (arg: any) => {
    const pts: any[] = arg.points || [arg];
    const filas = pts.map(p =>
      `<tr><td style="padding:2px 6px 2px 0"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${p.point?.getColor?.() || '#999'};margin-right:6px"></span>${p.seriesName}</td>`
      + `<td style="padding:2px 0;text-align:right;font-weight:700">${Number(p.value).toFixed(1)}%</td></tr>`).join('');
    return { html: `<div style="font-size:13px"><div style="font-weight:800;margin-bottom:4px">${arg.argumentText || arg.argument}</div><table>${filas}</table></div>` };
  };
  etiquetaTotal = (arg: any) => this.abreviar(arg.value, true);
  etiquetaPct = (arg: any) => Number(arg.value).toFixed(1) + '%';
  paletaMontos = PALETA.slice(1);

  // ───────────── Formato ─────────────
  valor(v: number | null, f: 'n' | 's' | 'p'): string {
    if (v == null) return '—';
    if (f === 's') return 'S/ ' + Math.round(v).toLocaleString('es-PE');
    if (f === 'p') return v.toFixed(1) + '%';
    return Math.round(v).toLocaleString('es-PE');
  }
  delta(d: number | null, f: 'n' | 's' | 'p'): string {
    if (d == null) return '';
    const signo = d > 0 ? '▲ ' : d < 0 ? '▼ ' : '';
    return signo + Math.abs(d).toFixed(1) + (f === 'p' ? ' pp' : '%');
  }
  claseDelta(d: number | null): string { return d == null ? '' : d > 0 ? 'sube' : d < 0 ? 'baja' : 'igual'; }
  customizeSoles = (arg: any) => ({ text: `${arg.seriesName}: S/ ${Math.round(arg.value).toLocaleString('es-PE')}` });
  customizePct = (arg: any) => ({ text: `${arg.seriesName}: ${Number(arg.value).toFixed(1)}%` });
  etiquetaSoles = (arg: any) => this.abreviar(arg.value, true);

  // ───────────── Excel ─────────────
  async exportarExcel(): Promise<void> {
    if (!this.calculados.length) return;
    const wb = new Workbook();
    const bloques: BloqueTendencia[] = [this.bloqueGlobal!, ...this.bloquesGrupo, this.bloqueTipoVenta!, this.bloqueSedeMonto!, this.bloqueSedeVentas!].filter(Boolean);
    const ws = wb.addWorksheet('Tendencia');
    const meses = this.calculados.map(c => c.label);
    for (const b of bloques) {
      const t = ws.addRow([b.titulo]); t.font = { bold: true, size: 12, color: { argb: 'FF1A5FAD' } };
      const h = ws.addRow(['Indicador', ...meses.flatMap((m, i) => i === 0 ? [m] : [m, 'Var.'])]);
      h.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A5FAD' } }; });
      for (const f of b.filas) {
        ws.addRow([f.label, ...f.valores.flatMap((v, i) => {
          const val = v == null ? '' : (f.formato === 'p' ? v / 100 : v);
          return i === 0 ? [val] : [val, this.delta(f.deltas[i], f.formato)];
        })]).eachCell((c, col) => {
          if (col > 1 && typeof c.value === 'number') c.numFmt = f.formato === 'p' ? '0.0%' : f.formato === 's' ? '"S/ "#,##0' : '#,##0';
        });
      }
      ws.addRow([]);
    }
    ws.getColumn(1).width = 42;
    for (let i = 2; i <= meses.length * 2; i++) ws.getColumn(i).width = 14;
    const buf = await wb.xlsx.writeBuffer();
    FileSaver.saveAs(new Blob([buf]), `tendencia-cartera-piso${this.corteAplicado ? `-al-dia-${this.corteAplicado}` : ''}.xlsx`);
  }
}
