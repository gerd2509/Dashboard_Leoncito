import { Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import * as XLSX from 'xlsx';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { CargaComponent } from '../../shared/skeleton/carga.component';
import {
  ArchivoGeneracion, Candidato, ConfigCall, EstadoAsignacion, EstadoProveedor, FilaBase, Generacion, GeneracionBaseService, LocalFijo,
  MicrozonaFija, ResumenBase, ResumenCandidatos, ResumenGeneracion,
} from '../../services/generacion-base.service';

/** Columnas del Excel de la base (nombres como en la Sheet1 del DniSeleccionador). */
const COLS_EXCEL: [string, string][] = [
  ['dni', 'DNI'], ['origen', 'Origen'], ['tipo_base', 'TipoBase'], ['tipo_cliente', 'TipoCliente'],
  ['recurrencia', 'Recurrencia'], ['nombre', 'NombreCliente'], ['zona', 'Zonas'], ['sede', 'SedeUltimaCompra'],
  ['microzona', 'Microzona'], ['departamento', 'Departamento'], ['provincia', 'Provincia'], ['distrito', 'Distrito'],
  ['centro_poblado', 'CentroPoblado'], ['tipo_via', 'TipoVia'], ['nombre_via', 'NombreVia'], ['numero_via', 'NumeroVia'],
  ['tipo_zona', 'TipoZona'], ['referencia', 'Referencia'], ['numeros', 'Numeros'], ['cel_actual', 'CEL actual'],
  ['telefono', 'Telefono'], ['movil', 'Movil'], ['nextel', 'Nextel'], ['fax', 'Fax'],
  ['proveedor1', 'ProvedorExterno1'], ['proveedor2', 'ProvedorExterno2'], ['proveedor3', 'ProvedorExterno3'],
  ['email', 'Email'], ['aval1', 'Aval1'], ['relacion_aval1', 'RelacionAval1'], ['referidos', 'Referidos'],
  ['condicion_domicilio', 'CondicionDomicilio'], ['cme6', 'CME6'], ['cme12', 'CME12'], ['vendedor', 'Vendedor'],
  ['monto_cuota', 'UltimaCuota'], ['cuotas_adeuda', 'CuotasAdeuda'], ['cuotas_pagadas', 'C.Pagadas'],
  ['ultima_fecha_pago', 'UltimaFechaPago'], ['dias', 'Dias'], ['bancarizado', 'Bancarizado'], ['deuda_sbs', 'DeudaSBS'],
  ['recurrencia_banca', 'Recurrencia filtro banca'], ['edad', 'Edad'], ['detalle_gestion', 'DETALLE GESTION'],
  ['producto_interes', 'Producto Interes'], ['fecha_gestion', 'FechaUltimaGestion'],
];

/**
 * Excel en el MISMO formato que la base mensual entregada (hoja «PISO FINAL» de BD DICIEMBRE 2026):
 * mismas 40 columnas y en el mismo orden. Latitud/Longitud no vienen en AFECTACIONES (van vacías).
 */
const COLS_MENSUAL: [string, (f: FilaBase) => unknown][] = [
  ['Zonas', f => (f['canal'] === 'REALZZA' ? f['zona'] : (f['sede_asignada'] || f['zona'])) ?? ''],
  ['Dni', f => f['dni']], ['NombreCliente', f => f['nombre']], ['CEL actual', f => f['cel_actual']],
  ['Telefono', f => f['telefono']], ['Fax', f => f['fax']], ['Movil', f => f['movil']], ['Nextel', f => f['nextel']],
  ['ProvedorExterno1', f => f['proveedor1']], ['ProvedorExterno2', f => f['proveedor2']], ['ProvedorExterno3', f => f['proveedor3']],
  ['Numeros', f => f['numeros']], ['Microzona', f => f['microzona']], ['Distrito', f => f['distrito']],
  ['C.P', f => f['centro_poblado']], ['TipoVia', f => f['tipo_via']], ['NombreVia', f => f['nombre_via']],
  ['NumeroVia', f => f['numero_via']], ['Tipo de Zona', f => f['tipo_zona']],
  ['Direccion', f => [f['tipo_via'], f['nombre_via'], f['numero_via']].filter(x => x !== null && x !== undefined && String(x).trim() !== '').join(' ')],
  ['Referencia', f => f['referencia']], ['UltimaCuotaPagada', f => f['monto_cuota']], ['Aval1', f => f['aval1']],
  ['CondicionDomicilio', f => f['condicion_domicilio']], ['CME6', f => f['cme6']], ['CME12', f => f['cme12']],
  ['Referidos', f => f['referidos']], ['Latitud', () => ''], ['Longitud', () => ''], ['Vendedor', f => f['vendedor']],
  ['PRODUCTO GESTION', f => f['producto_interes']], ['Bancarizado', f => f['bancarizado']],
  ['DETALLE GESTION', f => f['detalle_gestion']],
  ['Recurrencia', f => f['recurrencia'] || (f['tipo_base'] === 'AFILIACIONES' ? 'AFILIACIONES' : '')],
  ['TipoBase', f => f['tipo_base']], ['TipoCliente', f => f['tipo_cliente']], ['Edad', f => f['edad']],
  ['Canal', f => f['canal']], ['AsignacionPiso', f => f['asignacion_piso']], ['AsignacionFinal', f => f['asignacion_final']],
];

interface EstadoSubida { subiendo: boolean; txt: string; pct: number; error: string; ok: string; }

/**
 * Generación de Base (solo admin): fin de mes y retanqueo quincenal.
 * Paso 1: crear la generación y subir sus archivos — AFILIACIONES y consulta masiva (en fin de mes y en quincena).
 * Paso 2: candidatos (Filtrador del GeneradorBBDD) calculados en el servidor desde ventas +
 * primeras cuotas con la fecha de corte; validado 99,5 % contra el Excel del 30-nov.
 * Paso 3: armado de la base (= DniSeleccionador): datos de la última compra, Proveedor Externo,
 * consulta masiva y última gestión de sedes; validado contra la plantilla del 24-oct.
 * Paso 4: destino de cada zona (sedes que cierran), canal y vendedor con el CAP; descargas
 * en el formato de la base mensual. Se ve un paso a la vez con la barra de pasos fija arriba.
 */
@Component({
  selector: 'app-generacion-base',
  imports: [...SHARED_MATERIAL_IMPORTS, CargaComponent],
  templateUrl: './generacion-base.component.html',
  styleUrl: './generacion-base.component.css',
})
export class GeneracionBaseComponent implements OnInit {
  private srv = inject(GeneracionBaseService);

  readonly pasos = [
    { n: 1, titulo: 'Archivos', desc: 'Afiliaciones + consulta masiva' },
    { n: 2, titulo: 'Candidatos', desc: 'Retanqueo desde afectaciones y cuotas' },
    { n: 3, titulo: 'Armado de la base', desc: 'Datos, teléfonos, proveedor y gestión' },
    { n: 4, titulo: 'Asignación y descargas', desc: 'Piso, Realzza, contact, vendedores' },
  ];
  readonly archivosDef: { tipo: ArchivoGeneracion; titulo: string; icono: string; ayuda: string }[] = [
    { tipo: 'afiliaciones', titulo: 'Afiliaciones', icono: 'how_to_reg',
      ayuda: 'Export del sistema. Entran las APROBADAS con bancarización BOK, BJR, NB o BSD.' },
    { tipo: 'masiva', titulo: 'Consulta masiva', icono: 'manage_search',
      ayuda: 'Archivo REPORTE_FINAL (.xls). Entran todos los DNI.' },
  ];

  /** Fin de mes y quincena piden los dos archivos: afiliaciones y consulta masiva. */
  get archivosVisibles() { return this.archivosDef; }

  generaciones: Generacion[] = [];
  cargando = false;
  errorLista = '';

  // Nueva generación
  nuevoTipo: Generacion['tipo'] = 'FIN_MES';
  nuevoPeriodo = '';
  nuevaFecha = '';
  creando = false;
  errorCrear = '';

  seleccion: Generacion | null = null;
  resumen: ResumenGeneracion | null = null;
  cargandoResumen = false;
  confirmarBorrar = false;
  subidas: Record<ArchivoGeneracion, EstadoSubida> = {
    afiliaciones: { subiendo: false, txt: '', pct: 0, error: '', ok: '' },
    masiva: { subiendo: false, txt: '', pct: 0, error: '', ok: '' },
  };

  // Paso 2
  cand: ResumenCandidatos | null = null;
  cargandoCand = false;
  calculando = false;
  descargando = false;
  errorCand = '';

  // Paso 3
  base: ResumenBase | null = null;
  cargandoBase = false;
  armando = false;
  descargandoBase = false;
  errorBase = '';

  // Proveedor Externo (tabla fija)
  prov: EstadoProveedor | null = null;
  provModo: 'combinar' | 'reemplazar' = 'combinar';
  provSubida: EstadoSubida = { subiendo: false, txt: '', pct: 0, error: '', ok: '' };

  // Paso 4
  asig: EstadoAsignacion | null = null;
  cargandoAsig = false;
  asignando = false;
  errorAsig = '';
  call: ConfigCall = { asesora: '', sedes: [], cantidad: 300 };
  sedeDescarga = '';
  canales: string[] = [];
  pivotSedes: { sede: string; c: Record<string, number>; total: number }[] = [];

  /** Paso que se está viendo (uno a la vez). */
  vista = 1;
  @ViewChild('stepper') stepper?: ElementRef<HTMLElement>;

  // Tablas fijas
  verFijas = false;
  locales: LocalFijo[] = [];
  microzonas: MicrozonaFija[] = [];
  cargandoFijas = false;
  filtroMz = '';
  nuevaMz = '';
  errorFijas = '';

  ngOnInit(): void {
    // Por defecto: la base del mes siguiente, con corte hoy.
    const hoy = new Date();
    const sig = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1);
    this.nuevoPeriodo = `${sig.getFullYear()}-${String(sig.getMonth() + 1).padStart(2, '0')}`;
    this.nuevaFecha = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    this.cargar();
    this.cargarProveedor();
  }

  get ocupado(): boolean {
    return this.subidas.afiliaciones.subiendo || this.subidas.masiva.subiendo || this.calculando
      || this.armando || this.asignando || this.provSubida.subiendo;
  }

  cargar(seleccionarId?: number): void {
    this.cargando = true; this.errorLista = '';
    this.srv.listar().subscribe({
      next: (l) => {
        this.generaciones = l; this.cargando = false;
        const id = seleccionarId ?? this.seleccion?.id;
        const g = l.find(x => x.id === id) ?? null;
        if (g) this.elegir(g, true);
      },
      error: () => { this.cargando = false; this.errorLista = 'No se pudo cargar la lista de generaciones.'; },
    });
  }

  crear(): void {
    if (this.creando) return;
    this.errorCrear = '';
    if (!this.nuevoPeriodo || !this.nuevaFecha) { this.errorCrear = 'Completa el mes de la base y la fecha de corte.'; return; }
    this.creando = true;
    this.srv.crear(this.nuevoTipo, this.nuevoPeriodo, this.nuevaFecha).subscribe({
      next: (r) => { this.creando = false; this.cargar(r.id); },
      error: (e) => { this.creando = false; this.errorCrear = e?.error?.message || 'No se pudo crear la generación.'; },
    });
  }

  elegir(g: Generacion, refrescar = false): void {
    if (this.ocupado) return;
    if (!refrescar && this.seleccion?.id === g.id) return;
    this.seleccion = g;
    this.confirmarBorrar = false;
    for (const k of Object.keys(this.subidas) as ArchivoGeneracion[]) {
      this.subidas[k] = { subiendo: false, txt: '', pct: 0, error: '', ok: refrescar ? this.subidas[k].ok : '' };
    }
    if (!refrescar) { this.vista = this.primerPendiente(g); this.sedeDescarga = ''; }
    this.cargarResumen();
    this.cargarCandidatos();
    this.cargarBase();
    this.cargarAsignacion();
  }

  // ── Navegación por pasos ────────────────────────────────────────────────
  hecho(n: number): boolean {
    const g = this.seleccion;
    if (!g) return false;
    return n === 1 ? g.afiliaciones > 0 : n === 2 ? !!g.candidatos_en : n === 3 ? !!g.base_en : !!g.asignado_en;
  }

  habilitado(n: number): boolean {
    return n <= 2 || this.hecho(n - 1);
  }

  estadoPaso(n: number): string {
    const g = this.seleccion;
    if (!g) return '';
    if (n === 1) return g.afiliaciones ? `${g.afiliaciones_entran.toLocaleString('es-PE')} afiliaciones` : 'Subir archivos';
    if (n === 2) return g.candidatos_en ? `${g.candidatos.toLocaleString('es-PE')} entran` : 'Por calcular';
    if (n === 3) return g.base_en ? `Base de ${g.base.toLocaleString('es-PE')}` : (this.hecho(2) ? 'Por armar' : 'Primero el paso 2');
    return g.asignado_en ? 'Asignada' : (this.hecho(3) ? 'Por asignar' : 'Primero el paso 3');
  }

  /** El primer paso sin hacer (el 4 si ya está todo). */
  private primerPendiente(g: Generacion): number {
    if (!g.afiliaciones) return 1;
    if (!g.candidatos_en) return 2;
    if (!g.base_en) return 3;
    return 4;
  }

  /** Cambia de paso y sube a la barra de pasos (sin tener que desplazarse a mano). */
  irA(n: number, forzar = false): void {
    if (!forzar && !this.habilitado(n)) return;
    this.vista = n;
    setTimeout(() => {
      const el = this.stepper?.nativeElement;
      if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  // ── Paso 4 ──────────────────────────────────────────────────────────────
  cargarAsignacion(): void {
    if (!this.seleccion) return;
    const id = this.seleccion.id;
    this.cargandoAsig = true; this.errorAsig = '';
    this.srv.asignacion(id).subscribe({
      next: (r) => {
        if (this.seleccion?.id !== id) return;
        this.asig = r; this.cargandoAsig = false;
        if (r.cfg?.call) this.call = { asesora: r.cfg.call.asesora || '', sedes: [...(r.cfg.call.sedes || [])], cantidad: r.cfg.call.cantidad ?? 300 };
        else this.call = { asesora: '', sedes: [], cantidad: 300 };
        this.armarPivot();
      },
      error: () => { this.asig = null; this.cargandoAsig = false; this.errorAsig = 'No se pudieron cargar las sedes y zonas.'; },
    });
  }

  private armarPivot(): void {
    const filas = this.asig?.resumen?.por_sede_canal || [];
    const orden = ['PISO', 'CONTACT', 'CALL', 'REALZZA', 'SIN DESTINO', 'NO ASIGNADO'];
    const presentes = new Set(filas.map(f => f.canal));
    this.canales = [...orden.filter(c => presentes.has(c)), ...[...presentes].filter(c => !orden.includes(c))];
    const m = new Map<string, { sede: string; c: Record<string, number>; total: number }>();
    for (const f of filas) {
      const s = m.get(f.sede) || { sede: f.sede, c: {}, total: 0 };
      s.c[f.canal] = (s.c[f.canal] || 0) + f.n; s.total += f.n; m.set(f.sede, s);
    }
    this.pivotSedes = [...m.values()].sort((a, b) => b.total - a.total);
  }

  get sedesPiso() { return (this.asig?.sedes || []).filter(s => !s.sede.startsWith('REALZZA')); }

  get todosVendedores(): string[] {
    return [...new Set((this.asig?.sedes || []).flatMap(s => s.vendedores))].sort();
  }

  destinoEfectivo(z: EstadoAsignacion['zonas'][number]): string | null {
    return z.destino || z.por_defecto;
  }

  cambiarDestino(z: EstadoAsignacion['zonas'][number], destino: string): void {
    const antes = z.destino;
    z.destino = destino || null; this.errorAsig = '';
    this.srv.guardarDestino(z.zona, destino).subscribe({
      error: (e) => { z.destino = antes; this.errorAsig = e?.error?.message || 'No se pudo guardar el destino.'; },
    });
  }

  toggleSedeCall(sede: string): void {
    this.call.sedes = this.call.sedes.includes(sede) ? this.call.sedes.filter(s => s !== sede) : [...this.call.sedes, sede];
  }

  asignarBase(): void {
    if (!this.seleccion || this.ocupado) return;
    const id = this.seleccion.id;
    this.asignando = true; this.errorAsig = '';
    this.srv.asignar(id, { ...this.call, cantidad: Number(this.call.cantidad) || 0 }).subscribe({
      next: () => { this.asignando = false; this.cargar(id); },
      error: (e) => { this.asignando = false; this.errorAsig = e?.error?.message || 'No se pudo asignar la base.'; },
    });
  }

  /** Excel con el formato de la base mensual: toda, sin Realzza, solo Realzza o una sede. */
  descargarMensual(modo: 'todo' | 'piso' | 'realzza' | 'sede'): void {
    if (!this.seleccion || this.descargandoBase) return;
    const g = this.seleccion, sede = this.sedeDescarga;
    this.descargandoBase = true; this.errorBase = ''; this.errorAsig = '';
    this.srv.base(g.id, false).subscribe({
      next: (l: FilaBase[]) => {
        this.descargandoBase = false;
        const sel = l.filter(f => modo === 'todo' ? true
          : modo === 'piso' ? f['canal'] !== 'REALZZA'
          : modo === 'realzza' ? f['canal'] === 'REALZZA'
          : (f['sede_asignada'] || '—') === sede);
        const filas = sel.map(f => {
          const o: Record<string, unknown> = {};
          for (const [t, fn] of COLS_MENSUAL) { const v = fn(f); o[t] = v === null || v === undefined ? '' : v; }
          return o;
        });
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas, { header: COLS_MENSUAL.map(c => c[0]) }),
          modo === 'realzza' ? 'REALZZA' : 'PISO FINAL');
        const suf = modo === 'todo' ? '' : modo === 'piso' ? '_Piso' : modo === 'realzza' ? '_Realzza' : `_${sede.replace(/[^A-Za-z0-9]+/g, '_')}`;
        XLSX.writeFile(wb, `BD_${this.periodoTxt(g.periodo).replace(' ', '_').toUpperCase()}${g.tipo === 'QUINCENA' ? '_QUINCENA' : ''}${suf}.xlsx`);
      },
      error: () => { this.descargandoBase = false; this.errorAsig = this.errorBase = 'No se pudo descargar la base.'; },
    });
  }

  // ── Paso 3 ──────────────────────────────────────────────────────────────
  cargarBase(): void {
    if (!this.seleccion) return;
    this.cargandoBase = true; this.errorBase = '';
    this.srv.resumenBase(this.seleccion.id).subscribe({
      next: (r) => { this.base = r.armado_en ? r : null; this.cargandoBase = false; },
      error: () => { this.base = null; this.cargandoBase = false; },
    });
  }

  armar(): void {
    if (!this.seleccion || this.ocupado) return;
    this.armando = true; this.errorBase = '';
    const id = this.seleccion.id;
    this.srv.armarBase(id).subscribe({
      next: () => { this.armando = false; this.cargar(id); this.irA(4, true); },
      error: (e) => { this.armando = false; this.errorBase = e?.error?.message || 'No se pudo armar la base.'; },
    });
  }

  /** Excel de la base armada (o de todos, con el motivo de descarte). */
  descargarBase(todos: boolean): void {
    if (!this.seleccion || this.descargandoBase) return;
    const g = this.seleccion;
    this.descargandoBase = true; this.errorBase = '';
    this.srv.base(g.id, todos).subscribe({
      next: (l: FilaBase[]) => {
        this.descargandoBase = false;
        const filas = l.map(f => {
          const o: Record<string, unknown> = {};
          for (const [k, t] of COLS_EXCEL) o[t] = f[k] ?? '';
          if (todos) { o['Entra'] = f['entra'] ? 'SI' : 'NO'; o['Motivo'] = f['motivo'] || ''; }
          return o;
        });
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Base');
        XLSX.writeFile(wb, `Base_${g.tipo === 'FIN_MES' ? 'FinDeMes' : 'Quincena'}_${g.periodo}${todos ? '_todos' : ''}.xlsx`);
      },
      error: () => { this.descargandoBase = false; this.errorBase = 'No se pudo descargar la base.'; },
    });
  }

  pct(n: number, total: number): string {
    return total ? `${Math.round((n / total) * 100)}%` : '—';
  }

  // ── Proveedor Externo ───────────────────────────────────────────────────
  cargarProveedor(): void {
    this.srv.proveedor().subscribe({ next: (r) => { this.prov = r; }, error: () => { this.prov = null; } });
  }

  async onProveedor(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const archivo = input.files?.[0];
    input.value = '';
    if (!archivo || this.ocupado) return;
    const s = this.provSubida;
    Object.assign(s, { subiendo: true, txt: '', pct: 0, error: '', ok: '' });
    try {
      const r = await this.srv.subirProveedor(archivo, this.provModo, (txt, pct) => { s.txt = txt; s.pct = pct; });
      s.ok = `${r.filas.toLocaleString('es-PE')} DNIs guardados` + (r.sinDni ? ` · ${r.sinDni} filas sin DNI` : '');
      this.cargarProveedor();
    } catch (e: any) {
      s.error = e?.message || 'No se pudo subir la lista del proveedor.';
    } finally {
      s.subiendo = false;
    }
  }

  cargarResumen(): void {
    if (!this.seleccion) return;
    this.cargandoResumen = true;
    this.srv.resumen(this.seleccion.id).subscribe({
      next: (r) => { this.resumen = r; this.cargandoResumen = false; },
      error: () => { this.resumen = null; this.cargandoResumen = false; },
    });
  }

  cargarCandidatos(): void {
    if (!this.seleccion) return;
    this.cargandoCand = true; this.errorCand = '';
    this.srv.resumenCandidatos(this.seleccion.id).subscribe({
      next: (r) => { this.cand = r.calculado_en ? r : null; this.cargandoCand = false; },
      error: () => { this.cand = null; this.cargandoCand = false; },
    });
  }

  calcular(): void {
    if (!this.seleccion || this.ocupado) return;
    this.calculando = true; this.errorCand = '';
    const id = this.seleccion.id;
    this.srv.calcularCandidatos(id).subscribe({
      next: () => { this.calculando = false; this.cargar(id); this.irA(3, true); },
      error: (e) => { this.calculando = false; this.errorCand = e?.error?.message || 'No se pudo calcular los candidatos.'; },
    });
  }

  /** Excel con los que entran (o todos, con el motivo de descarte). */
  descargar(todos: boolean): void {
    if (!this.seleccion || this.descargando) return;
    const g = this.seleccion;
    this.descargando = true; this.errorCand = '';
    this.srv.candidatos(g.id, todos).subscribe({
      next: (l) => {
        this.descargando = false;
        const si = (b: boolean) => (b ? 'SI' : 'NO');
        const filas = l.map((c: Candidato) => ({
          DNI: c.dni, CuotasAdeuda: c.cuotas_adeuda, CuotasPagadas: c.cuotas_pagadas,
          UltimaFechaPago: c.ultima_fecha_pago, Dias: c.dias, AtrasoMaximo: c.atraso_max,
          UltEstado: c.ult_estado, Vivienda: c.vivienda, Microzona: c.microzona, TipoCliente: c.tipo_cliente,
          VctoProxNoPagado: c.vcto_prox, AtrasoUltimaCompra: c.atraso_ult_cv, RangoAtrasos: c.rango,
          Vigencia: c.vigencia, Retanqueo: si(c.retanqueo), Dormido: si(c.dormido),
          EnBaseDelMes: si(c.en_base), GestionadoContactMes: si(c.en_gestion),
          ...(todos ? { Entra: si(c.entra), Motivo: c.motivo || '' } : {}),
        }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Candidatos');
        XLSX.writeFile(wb, `Candidatos_${g.tipo === 'FIN_MES' ? 'FinDeMes' : 'Quincena'}_${g.periodo}${todos ? '_todos' : ''}.xlsx`);
      },
      error: () => { this.descargando = false; this.errorCand = 'No se pudo descargar el detalle.'; },
    });
  }

  abrirFijas(): void {
    this.verFijas = !this.verFijas;
    if (!this.verFijas || this.locales.length) return;
    this.cargandoFijas = true; this.errorFijas = '';
    this.srv.config().subscribe({
      next: (r) => { this.locales = r.locales; this.microzonas = r.microzonas; this.cargandoFijas = false; },
      error: () => { this.cargandoFijas = false; this.errorFijas = 'No se pudieron cargar las tablas fijas.'; },
    });
  }

  get microzonasFiltradas(): MicrozonaFija[] {
    const f = this.filtroMz.trim().toUpperCase();
    return f ? this.microzonas.filter(m => m.microzona.toUpperCase().includes(f) || (m.zona || '').toUpperCase().includes(f)) : this.microzonas;
  }

  /** Cambia un check y lo guarda al toque; si falla, lo devuelve como estaba. */
  cambiarLocal(l: LocalFijo): void {
    l.filtro_bds = !l.filtro_bds; this.errorFijas = '';
    this.srv.guardarLocal(l).subscribe({ error: () => { l.filtro_bds = !l.filtro_bds; this.errorFijas = 'No se pudo guardar el local.'; } });
  }

  cambiarMz(m: MicrozonaFija, campo: 'atendida' | 'dormidos'): void {
    m[campo] = !m[campo]; this.errorFijas = '';
    this.srv.guardarMicrozona(m).subscribe({ error: () => { m[campo] = !m[campo]; this.errorFijas = 'No se pudo guardar la microzona.'; } });
  }

  agregarMz(): void {
    const nombre = this.nuevaMz.trim().toUpperCase();
    if (!nombre) return;
    if (this.microzonas.some(m => m.microzona.toUpperCase() === nombre)) { this.errorFijas = 'Esa microzona ya existe.'; return; }
    const m: MicrozonaFija = { microzona: nombre, zona: null, atendida: true, dormidos: false };
    this.srv.guardarMicrozona(m).subscribe({
      next: () => { this.microzonas = [...this.microzonas, m].sort((a, b) => a.microzona.localeCompare(b.microzona)); this.nuevaMz = ''; },
      error: () => { this.errorFijas = 'No se pudo agregar la microzona.'; },
    });
  }

  borrar(): void {
    if (!this.seleccion) return;
    const id = this.seleccion.id;
    this.srv.eliminar(id).subscribe({
      next: () => { this.seleccion = null; this.resumen = null; this.cand = null; this.base = null; this.asig = null; this.confirmarBorrar = false; this.cargar(); },
      error: (e) => { this.confirmarBorrar = false; this.errorLista = e?.error?.message || 'No se pudo eliminar.'; },
    });
  }

  async onArchivo(tipo: ArchivoGeneracion, ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const archivo = input.files?.[0];
    input.value = '';
    if (!archivo || !this.seleccion || this.ocupado) return;
    const s = this.subidas[tipo];
    Object.assign(s, { subiendo: true, txt: '', pct: 0, error: '', ok: '' });
    try {
      const r = await this.srv.subir(this.seleccion.id, tipo, archivo, (txt, pct) => { s.txt = txt; s.pct = pct; });
      s.ok = `${r.filas.toLocaleString('es-PE')} filas guardadas` + (r.sinDni ? ` · ${r.sinDni} sin DNI (no se guardaron)` : '');
      this.cargar(this.seleccion.id);
    } catch (e: any) {
      s.error = e?.message || 'No se pudo subir el archivo.';
    } finally {
      s.subiendo = false;
    }
  }

  archivoDe(tipo: ArchivoGeneracion) {
    return this.resumen?.archivos.find(a => a.tipo === tipo) ?? null;
  }

  tipoTxt(t: Generacion['tipo']): string {
    return t === 'FIN_MES' ? 'Fin de mes' : 'Quincena';
  }

  periodoTxt(p: string): string {
    const [a, m] = p.split('-').map(Number);
    const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    return `${meses[(m || 1) - 1]} ${a}`;
  }
}
