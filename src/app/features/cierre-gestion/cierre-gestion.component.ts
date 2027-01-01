import { Component, inject, OnInit, ViewChild } from '@angular/core';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { DX_COMMON_MODULES } from '../dx_common_modules';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { lastValueFrom } from 'rxjs';
import { SheetsService } from '../../services/service-google.service';
import { AuthService } from '../../services/auth.service';
import { CargaVentasService, VentaCliente } from '../../services/carga-ventas.service';
import { CapSedesService } from '../../services/cap-sedes.service';
import { manejaKommo, nombreCorto as nombreCortoCompartido } from '../../shared/asesores';
import { AsesoresPorTienda, NOMBRE_CORTO_PIURA } from '../../shared/asesores-por-tienda';
import { TIENDAS_REALZZA, esGestorTiendaRealzza, tiendaFijaRealzza } from '../../shared/canal-usuario';
import { HorariosService, HorarioReglas, HorarioCambio, estadoDiaAsesor } from '../../services/horarios.service';
import * as XLSX from 'xlsx';
import { Workbook } from 'exceljs';
import * as FileSaver from 'file-saver';
import { DxSchedulerComponent } from 'devextreme-angular/ui/scheduler';

import { CargaComponent } from '../../shared/skeleton/carga.component';
import { SkeletonComponent } from '../../shared/skeleton/skeleton.component';
import { BarraCargaComponent } from '../../shared/skeleton/barra-carga.component';
import { MedicionProvisionalComponent, ConteoDiaAsesor } from './medicion-provisional/medicion-provisional.component';
import { detectorAtrasados, clavesCliente } from './medicion-provisional/atrasados';
import { DiaEntrada, METAS_GESTION_MES, PUBLICACIONES_DESDE, calcularGestionMes, laborableSinHorario, realVacio } from '../../shared/gestion-mes';
import { EvalVendedorService, GestionDiaAsesor } from '../../services/eval-vendedor.service';

// Gestión de UNA tienda (Call Center o una de las 3 Realzza) lista para pintar sus 3
// grillas. `customizeTextoPct` va pre-armado (closure con el % ya calculado) porque
// DevExtreme necesita una función estable por columna de resumen.
interface BloqueTienda {
  key: string; nombre: string; icono: string; claseBarra: string;
  campoAsesor: string;
  kommo: any[]; market: any[]; contactabilidad: any[];
  pctTotal: string;
  customizeTextoPct: (arg: any) => string;
  // Cumplimiento de meta diaria por asesor (TOTAL/meta en cada fila, campo META_PCT) —
  // solo Realzza Chiclayo por ahora, el resto de tiendas aún no tiene metas definidas.
  tieneMetaChiclayo: boolean;
  /** Realzza: publicaciones MP del día y gestión del mes por asesor (null = Call o sin dato). */
  pubGestion: any[] | null;
}

// Reporte de cumplimiento de objetivos (solo admin) — tiendas Realzza.
type AmbitoRz = 'llamadas' | 'agenda' | 'kommo' | 'market' | 'publicaciones';
interface MetasRz { llamadas: number; agenda: number; kommo: number; market: number; publicaciones: number; }
interface CeldaObjetivo { real: number; meta: number; pct: number; diasOk: number; cumple: boolean; aplica: boolean; }
interface FilaObjetivo {
  nombre: string; completo: string;
  dias: number;          // días laborables del período
  descansos: number;     // días de descanso (Chiclayo, según Horarios)
  celdas: Record<AmbitoRz, CeldaObjetivo>;
  cumplidos: number;     // ámbitos cumplidos
  aplicables: number;    // ámbitos que le aplican (Ernesto no maneja KOMMO → 3)
}
interface TiendaObjetivo {
  key: string; nombre: string; nota: string;
  filas: FilaObjetivo[];
  cumplieron: Record<AmbitoRz, number>;
  todos: number;         // asesores que cumplieron TODOS sus ámbitos
}

// Atención de agendamientos: cada agendamiento (motivo "CONSULTARÁ - AGENDAR...") se cruza
// con las gestiones POSTERIORES del mismo cliente (DNI o celular), en gestión Realzza y KOMMO.
type EstadoAgenda = 'ATENDIDO' | 'ATENDIDO TARDE' | 'REAGENDADO' | 'NO ATENDIDO' | 'PROGRAMADO';
interface AgendaDetalle {
  tienda: string; asesor: string; asesorCorto: string; origen: string;
  cliente: string; dni: string; celular: string;
  fechaAgendado: string; fechaProgramada: string;
  estado: EstadoAgenda;
  atencionFecha: string; atencionAsesor: string; atencionResultado: string;
  venta: '' | 'VENTA' | 'EN OTRO AGEND.';   // la venta se cuenta en 1 solo agendamiento
  ventaFecha: string; ventaProducto: string; ventaMonto: number | null; ventaVendedor: string; ventaCv: string;
}
interface AgendaFilaAsesor {
  asesor: string; corto: string;
  agendados: number; atendidos: number; tarde: number; reagendados: number; noAtendidos: number; programados: number;
  pct: number;           // (atendidos + tarde + reagendados) / (agendados - programados)
  ventas: number;        // agendamientos que terminaron en venta (≤ 31 días)
  pendientes: number;    // no atendidos + programados, sin clientes que ya compraron (lo que se exporta)
}
interface AgendaTienda { key: string; nombre: string; filas: AgendaFilaAsesor[]; total: AgendaFilaAsesor; }

@Component({
  selector: 'app-cierre-gestion',
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, CargaComponent, SkeletonComponent, BarraCargaComponent, MedicionProvisionalComponent],
  templateUrl: './cierre-gestion.component.html',
  styleUrl: './cierre-gestion.component.css'
})
export class CierreGestionComponent implements OnInit {
  protected service = inject(SheetsService);
  protected auth    = inject(AuthService);
  private cap = inject(CapSedesService);
  private tiendas = new AsesoresPorTienda(this.cap);
  private horariosSvc = inject(HorariosService);
  private evalSrv = inject(EvalVendedorService);
  /** Gestión del mes de los asesores Realzza por día (misma fuente y fórmula que Panel del supervisor y
   *  Evaluación de Vendedores: /ruge/gestion-mes). Trae las publicaciones MP validadas y pendientes. */
  private gestionMesRz: GestionDiaAsesor[] | null = null;
  gestionMesError = false;
  private async cargarGestionMesRz(): Promise<void> {
    const f: Date = this.formCierreGestion?.value?.fechaGestion || new Date();
    try { this.gestionMesRz = await lastValueFrom(this.evalSrv.gestionMes(f.getFullYear(), f.getMonth() + 1)); this.gestionMesError = false; }
    catch (e) { console.error(e); this.gestionMesRz = null; this.gestionMesError = true; }
  }
  private ventasSvc = inject(CargaVentasService);

  // Sede donde Horarios (rotación de día libre) está implementado — hoy solo Realzza
  // Chiclayo. Se usa para no listar, en las 3 tablas de esa tienda, a un asesor que la
  // fecha de `fechaGestion` tiene descanso según Horarios.
  private readonly SEDE_HORARIOS = 'REALZZA CHICLAYO';
  private horariosReglas: HorarioReglas = { slots: [], rotacion: [] };
  private horariosCambios: HorarioCambio[] = [];

  // Tienda: Call Center · Realzza Chiclayo/Piura/Lima (asesores del CAP) · Todas (stackea
  // la gestión de cada una, una debajo de otra). Un gestor Realzza de Piura/Lima no ve el
  // combo (fijo a su tienda); un jefe general de Realzza (soloRealzza) no ve Call Center.
  readonly tiendaGestor = esGestorTiendaRealzza(this.auth.getUsuario()) ? tiendaFijaRealzza(this.auth.getUsuario()) : '';
  tiendaCierre = this.tiendaGestor || 'TODAS';

  get tiendasOpciones() {
    const base = this.soloRealzza
      ? [...TIENDAS_REALZZA]
      : [{ value: 'CALL', viewValue: 'CALL CENTER' }, ...TIENDAS_REALZZA];
    return [...base, { value: 'TODAS', viewValue: 'TODAS LAS TIENDAS' }];
  }

  // true cuando el usuario es gerente/supervisor de Realzza
  get soloRealzza(): boolean {
    const u = this.auth.getUsuario();
    if (!u || u.rol === 'admin') return false;
    return u.sede.toLowerCase().includes('realzza');
  }

  // Contactabilidad calculada solo para Realzza
  get pctContactabilidadRealzza(): number {
    const c = this.dataContactabilidadRealzza.reduce((s, r) => s + (r['CONTACTO'] || 0), 0);
    const t = this.dataContactabilidadRealzza.reduce((s, r) => s + (r['TOTAL']    || 0), 0);
    return t > 0 ? Math.round((c / t) * 100) : 0;
  }

  get totalContactosRz(): number {
    return this.dataContactabilidadRealzza.reduce((s, r) => s + (r['CONTACTO'] || 0), 0);
  }

  get totalGestionesRz(): number {
    return this.dataContactabilidadRealzza.reduce((s, r) => s + (r['TOTAL'] || 0), 0);
  }

  formCierreGestion: UntypedFormGroup;

  dataVentas: any[] = [];
  filtroVentas: any[] = [];

  // DATASOURCES PRINCIPALES
  dataOriginal: any[] = []; // Data Call Center
  dataRealzza: any[] = [];  // Data Campo/Realzza (todas las tiendas, sin filtrar)
  // Postventa: ya no se usa — se deja el dataset (sin cargar) y la lógica comentada
  // más abajo por si se necesita reactivar.
  dataPostVenta: any[] = [];
  dataKOMMO: any[] = [];

  // Gestión por tienda (CALL CENTER / REALZZA CHICLAYO / PIURA / LIMA), una tarjeta por
  // tienda con sus 3 grillas (KOMMO, Market Place, Contactabilidad). El combo decide
  // cuáles se muestran: una sola tienda, o todas apiladas una debajo de otra.
  bloques: BloqueTienda[] = [];

  // VARIABLES PARA LA VISTA SPLIT (CALL CENTER)
  dataContactabilidadCall: any[] = [];
  dataAgendamientosCall: any[] = [];
  dataDerivacionesCall: any[] = [];
  dataContactabilidadKOMMOCall: any[] = [];
  porcentajeMetaCall = 0;
  porcentajeMetaDerivacionCall = 0;

  // VARIABLES PARA LA VISTA SPLIT (REALZZA)
  dataContactabilidadRealzza: any[] = [];
  dataAgendamientosRealzza: any[] = [];
  dataDerivacionesRealzza: any[] = [];
  dataContactabilidadKOMMORealzza: any[] = [];
  porcentajeMetaRealzza = 0;
  porcentajeMetaDerivacionRealzza = 0;

  // KOMMO Market Place (registros con MARKET PLACE = SI)
  dataContactabilidadKOMMOCallMarket: any[] = [];
  dataContactabilidadKOMMORealzzaMarket: any[] = [];

  // Variables globales / Resumen
  dataContactabilidad: any[] = [];
  dataContactabilidadKOMMO: any[] = [];
  dataDerivaciones: any[] = [];
  dataDerivacionesXSEDE: any[] = [];

  dataGestionPorSedeYCliente: any[] = [];
  dataGestionPorAsesorYCliente: any[] = [];

  dataGestionPorAsesorYTipoCliente: any[] = [];
  columnasTiposCliente: string[] = [];

  planeamiento: any[] = [];
  planeamientoTotales: any[] = [];

  // Metas
  agendamientoIndividual = 15;
  derivacionesIndividual = 2;
  metaDerivacionEquipo = 12;
  metaAgendamientoEquipo = 90;

  porcentajeTotalContactabilidad = 0; // Global

  dataGrafico: any[] = [];
  chartData: any[] = [];
  chartPorDia: any[] = [];
  totalContactados = 0;
  totalInteresados = 0;
  totalDerivaciones = 0;

  montoCall = 0;
  montoRealzza = 0;
  ventasCallCount = 0;
  ventasRealzzaCount = 0;
  proyeccionCall = 0;
  proyeccionRealzza = 0;
  ticketCall = 0;
  ticketRealzza = 0;

  intervaloCincoMin: any = null;
  /** Momento de la última carga COMPLETA del mes (las demás actualizaciones traen solo hoy). */
  private ultimaCargaCompleta = 0;
  /** Aviso visible cuando no se pudo traer la información (nunca mostrar ceros como si fueran reales). */
  errorCarga = '';
  /** true = el mes elegido no llegó a cargarse: se ocultan las tablas, que serían de otro mes. */
  sinDatosMes = false;
  protected mesCargado = '';   // 'aaaa-m' del mes que está en memoria (para no re-bajarlo al cambiar de día)
  /** Momento de la última actualización (completa o de hoy). */
  protected ultimaActualizacion = 0;
  private readonly onVisibilidad = () => this.alCambiarVisibilidad();

  semanas: string[] = [];
  semanaMap = new Map<string, string>();

  totalMontoVentas = 0;
  totalVentas = 0;
  ticket = 0;
  proyeccion = 0;

  // KPI propiedades
  totalAgendamientos = 0;
  totalAgendamientosCall = 0;
  totalAgendamientosRealzza = 0;
  porcentajeAgendamientoTotal = 0;
  totalDerivacionesCall = 0;
  totalDerivacionesRealzza = 0;
  porcentajeDerivacionTotal = 0;
  totalGestiones = 0;
  totalContactadosCall = 0;
  totalContactadosRealzza = 0;

  operacionesPorDiaMesActual: any[] = [];
  columnasDiasMes: string[] = [];

  colorMap: { [key: string]: string } = {};
  colorPalette: string[] = [
    '#FFD700', '#1E90FF', '#32CD32', '#FF4500', '#8A2BE2', '#FF1493', '#00CED1', '#DC143C'
  ];

  // Pase Kelly (CC8) / Anita (CC21) / Brenda (CC12): son Call HASTA agosto-2026 y Realzza
  // DESDE septiembre-2026. Se decide según el mes seleccionado (fechaGestion) para no
  // afectar agosto. Aurora (RZ10) salió de Realzza.
  private readonly KELLY = { value: 'CC8', viewValue: 'CHANTA CAMPOS KELLY KARINTIA' };
  private readonly ANITA = { value: 'CC21', viewValue: 'CHANAME SOTO ANITA NOEMI' };
  private readonly BRENDA = { value: 'CC12', viewValue: 'BERNAL BAZAN BRENDA NICOLL' };
  private get TRANSICION() { return [this.KELLY, this.ANITA, this.BRENDA]; }
  private get kellyAnitaRealzza(): boolean {
    const f: Date = this.formCierreGestion?.value?.fechaGestion || new Date();
    const a = f.getFullYear(), m = f.getMonth() + 1;
    return a > 2026 || (a === 2026 && m >= 9);
  }

  // LISTA ASESORES CALL CENTER (base, sin los que pasan a Realzza por fecha). Maria (CC6)
  // y Judy (CC15) están RENUNCIA en el Maestro CAP — ya no cuentan, se sacaron de la lista.
  private asesoresCallBase = [
    { value: 'CC1', viewValue: 'MORETO DELGADO PATRICIA ESTEFANY' },
    { value: 'CC2', viewValue: 'VALDERA PISCOYA DEXY ROSARIO' },
    { value: 'CC5', viewValue: 'QUISPE FONSECA KAREN AIMEE' },
    { value: 'CC19', viewValue: 'SANDOVAL OTINIANO JUANA DEL PILAR' }
  ];

  // Listas efectivas según el mes seleccionado (Kelly/Anita/Brenda por fecha — esto
  // sigue aplicando SOLO del lado de Call; en el CAP, Realzza ya las tiene como
  // ACTIVAS, así que del lado de Realzza no hace falta ningún corte por fecha).
  get asesoresCall() {
    return this.kellyAnitaRealzza ? this.asesoresCallBase : [...this.asesoresCallBase, ...this.TRANSICION];
  }
  // Lista REALZZA completa (Chiclayo + Piura + Lima) — ya NO depende del combo; se usa
  // para los KPI globales (siempre el equipo entero, independiente de qué tienda se
  // esté viendo en el detalle de abajo). Las 3 tiendas salen del Maestro CAP — ya no
  // hay lista hardcodeada en el código para ninguna (ver AsesoresPorTienda).
  get asesoresRealzza() {
    return [...this.asesoresRealzzaChiclayo, ...this.asesoresDeTienda('REALZZA PIURA'), ...this.asesoresDeTienda('REALZZA LIMA')];
  }
  private get asesoresRealzzaChiclayo() {
    return this.asesoresDeTienda('REALZZA');
  }
  // Excluye solo a Patricia (CC1): su Sede en el CAP es "Realzza Chiclayo" (ahí cubre piso
  // a veces) pero gestiona casi siempre por Call, así que se cuenta solo ahí. El resto de
  // asesoresCallBase (Dexy, Karen Aimee, Juana) sí gestiona volumen real en Realzza además
  // de Call — se muestran en ambos lados, cada tabla reflejando su actividad real de ese
  // canal ese día (0 el día/canal que no trabajaron, dato real el que sí).
  private asesoresDeTienda(t: string): { value: string; viewValue: string }[] {
    const patricia = this.asesoresCallBase[0].viewValue;
    return (this.tiendas.listaDe(t) ?? [])
      .filter(n => n !== patricia)
      .map(n => ({ value: n, viewValue: n }));
  }

  // ── Sublistas KOMMO (mismo corte por fecha) ──
  // Call KOMMO: DEXY, KAREN (+KELLY, BRENDA hasta ago)
  private get kommoCallIds() {
    return this.kellyAnitaRealzza
      ? ['CC2', 'CC5']
      : ['CC2', 'CC5', 'CC8', 'CC12'];
  }
  // Ana Rut y Nataly no participan en Contactabilidad, KOMMO ni Market Place de Realzza
  // Chiclayo — el resto de la tienda sí, en los 3 cuadros. Por nombre completo (ya no
  // código RZ2/RZ8): el roster de Chiclayo ahora sale del CAP, donde `value` es el
  // nombre, no un código — de todos modos hoy ambas están RENUNCIA en el CAP, así que
  // ya ni aparecen en el roster activo; esto queda como red de seguridad si algún día
  // se las reactiva solo para otra función sin contactabilidad.
  private readonly SIN_CONTACTABILIDAD_REALZZA = ['ACOSTA JIMENEZ MARIELA NATALY', 'BUSTAMANTE CHALAN ANA RUT'];
  private get asesoresRealzzaChiclayoContactables() {
    return this.asesoresRealzzaChiclayo.filter(a => !this.SIN_CONTACTABILIDAD_REALZZA.includes(a.value));
  }
  // Mismo roster de arriba, pero sin quienes en Horarios tienen descanso/día libre la
  // fecha de `fechaGestion` — así no aparecen en las 3 tablas de Realzza Chiclayo ese día.
  private get asesoresRealzzaChiclayoHoy() {
    return this.asesoresRealzzaChiclayoContactables.filter(a => !this.asesorDescansaHoy(a.viewValue));
  }
  private asesorDescansaHoy(nombreAsesor: string): boolean {
    const f = this.obtenerFechaSeleccionada();
    if (!f) return false;
    const fecha = new Date(f.anio, f.mes - 1, f.dia);
    return estadoDiaAsesor(nombreAsesor, fecha, this.horariosReglas, this.horariosCambios) !== 'trabaja';
  }

  get asesoresKommoCall() {
    return this.kommoCallIds
      .map(id => this.asesoresCall.find(a => a.value === id))
      .filter((a): a is { value: string; viewValue: string } => !!a);
  }
  // Las 3 tablas de CALL (Contactabilidad, KOMMO, Market Place) muestran SOLO a Patricia
  // (CC1) — fijo, el resto del equipo CALL (Dexy/Karen/Juana) ya no gestiona estos 3
  // cuadros desde CALL (sí desde Realzza Chiclayo, ver asesoresDeTienda). El resto del
  // dashboard (agendamientos, derivaciones, etc.) sigue usando asesoresCall completo.
  private get asesoresCallTablas() {
    return this.asesoresCall.filter(a => a.value === 'CC1');
  }
  private textoPctTotal(d: any[]): string {
    const c = d.reduce((a, r) => a + (r['CONTACTO'] || 0), 0);
    const t = d.reduce((a, r) => a + (r['TOTAL'] || 0), 0);
    return `${t > 0 ? Math.round((c / t) * 100) : 0}%`;
  }

  asesorMap: { [codigo: string]: string } = {
    'CC10': 'Yudith', 'CC6': 'Maria', 'CC1': 'Patricia',
    'CC8': 'Kelly', 'CC3': 'Felicita', 'CC5': 'Karen', 'CC11': 'Ariadne'
  };

  // Nombres cortos para Call Center (sigue siendo por código CC, lista propia del canal).
  // Realzza (Chiclayo/Piura/Lima) ya no usa código — su nombre corto sale del mapa
  // compartido `nombreCortoCompartido` (shared/asesores.ts), que tiene a todo el equipo.
  nombresCortos: Record<string, string> = {
    'CC1':  'PATRICIA', 'CC2':  'DEXY',     'CC3':  'FELICITA', 'CC5':  'KAREN',   'CC6':  'MARIA',
    'CC8':  'KELLY',    'CC11': 'ARIADNE',  'CC12': 'BRENDA',  'CC13': 'FRANCIS',
    'CC15': 'ESMERALDA','CC16': 'ROSMERY',  'CC21': 'ANITA',   'CC22': 'FABRICIO',
    'CC26': 'NOEMI',    'CC19': 'JUANA',
  };

  // Devuelve el nombre corto del asesor: por código (Call), por el mapa de Piura, o por
  // el mapa compartido (Chiclayo/Lima y cualquier otro no mapeado, con heurística).
  private nombreCorto(asesor: { value: string; viewValue: string }): string {
    const nombre = asesor.viewValue.toUpperCase().trim();
    return this.nombresCortos[asesor.value] || NOMBRE_CORTO_PIURA[nombre] || nombreCortoCompartido(nombre);
  }

  dataResumen: any[] = [];
  chartAreas: any[] = [];
  chartEstadoGestion: any[] = [];
  chartSatisfaccion: any[] = [];
  chartConformidad: any[] = [];

  isLoading = false;
  /** Se está trayendo un mes distinto al que se ve: va el skeleton (si es el mismo mes, solo la barra). */
  cargaNueva = false;
  kpiSeleccionado: string | null = null;

  @ViewChild(DxSchedulerComponent, { static: false }) scheduler!: DxSchedulerComponent;

  constructor(private fb: UntypedFormBuilder) {
    const currentDate = new Date();
    this.formCierreGestion = this.fb.group({
      fechaGestion: [currentDate]
    });
  }

  // Rango = mes de la fecha de gestión seleccionada (los cálculos filtran por
  // marca_temporal del día/mes) → se traen solo las gestiones de ese mes, no todo.
  private claveMes(): string {
    const f: Date = this.formCierreGestion?.value?.fechaGestion || new Date();
    return `${f.getFullYear()}-${f.getMonth() + 1}`;
  }

  private rangoMes(): { desde: Date; hasta: Date } {
    const f: Date = this.formCierreGestion?.value?.fechaGestion || new Date();
    return { desde: new Date(f.getFullYear(), f.getMonth(), 1), hasta: new Date(f.getFullYear(), f.getMonth() + 1, 0) };
  }

  // Reglas/cambios de Horarios (Realzza Chiclayo) del mes seleccionado — para excluir de
  // sus 3 tablas a quien esa fecha tiene descanso/día libre. Con fallback silencioso: si
  // falla, simplemente no se excluye a nadie (no debe tumbar el resto de Cierre de Gestión).
  private async cargarHorarios(desdeMes: Date): Promise<void> {
    const anio = desdeMes.getFullYear(), mes = desdeMes.getMonth() + 1;
    const [reglas, cambios] = await Promise.all([
      lastValueFrom(this.horariosSvc.obtenerReglas(this.SEDE_HORARIOS, anio, mes)).catch(() => ({ slots: [], rotacion: [] } as HorarioReglas)),
      lastValueFrom(this.horariosSvc.obtenerCambios(this.SEDE_HORARIOS, anio, mes)).catch(() => [] as HorarioCambio[])
    ]);
    this.horariosReglas = reglas;
    this.horariosCambios = cambios;
  }

  async ngOnInit() {
    await this.actualizar({ completo: true });

    this.limpiarTimers();
    this.programarActualizacionCadaCincoMinutos();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibilidad);
  }

  ngOnDestroy() {
    this.limpiarTimers();
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibilidad);
  }

  /** El combo solo decide qué tiendas se muestran — ya no recalcula nada. */
  setTiendaCierre(t: string): void {
    if (this.tiendaGestor) return;
    this.tiendaCierre = t || 'TODAS';
  }

  /** Bloques (tiendas) a pintar según el combo: uno solo, o todos apilados en "Todas". */
  get bloquesVisibles(): BloqueTienda[] {
    if (this.tiendaCierre === 'TODAS') {
      return this.soloRealzza ? this.bloques.filter(b => b.key !== 'CALL') : this.bloques;
    }
    return this.bloques.filter(b => b.key === this.tiendaCierre);
  }

  calcularIndicadoresCompletos() {
    this.construirBloques();
    this.sincronizarCamposLegado();
    this.calcularAgendamientosCall();
    this.calcularAgendamientosRealzza();
    this.calcularDerivacionesCall();
    this.calcularDerivacionesRealzza();
    this.totalGestionesPorSedeYTipoCliente();
    this.totalDerivacionesPorSede();
    this.graficoData();
    // Postventa: ya no se usa — queda comentado para no perder la lógica.
    // this.generarGraficoAreasFiltrado();
    // this.generarGraficoEstadoGestionFiltrado();
    // this.generarGraficoSatisfaccionFiltrado();
    // this.generarGraficoConformidadFiltrado();
    // this.procesarDatosPostVentaFiltrada();
    this.totalGestionesPorAsesorYTipo();
  }

  /**
   * Recarga los datos.
   *  - Completa (botón "Actualizar", cambio de fecha): trae el mes entero.
   *  - soloHoy (automática cada 5 min): trae SOLO las gestiones de hoy y las fusiona con lo
   *    ya cargado. El mes completo pesa varios MB y se descargaba cada 5 min → era casi
   *    todo el ancho de banda de api-unificada en Render.
   */
  async actualizar(opciones: { soloHoy?: boolean; completo?: boolean } = {}) {
    if (opciones.soloHoy) return this.actualizarSoloHoy();
    // Mismo mes ya cargado hace menos de 1 h (p. ej. solo cambió el día): no se vuelve a
    // bajar el mes entero (call + realzza + kommo). Mes actual → solo lo de hoy; mes pasado
    // → solo se recalcula. La carga completa horaria sigue recogiendo correcciones.
    if (!opciones.completo && this.mesCargado === this.claveMes() && Date.now() - this.ultimaCargaCompleta < 60 * 60 * 1000) {
      this.cargaNueva = this.sinDatosMes = false;
      this.errorCarga = '';
      this.isLoading = true;
      try {
        if (this.viendoMesActual()) await this.actualizarSoloHoy();
        else this.calcularIndicadoresCompletos();
      } finally { this.isLoading = false; }
      return;
    }
    const clave = this.claveMes();   // el mes que se está pidiendo, aunque cambien la fecha mientras carga
    this.cargaNueva = this.mesCargado !== clave;
    this.isLoading = true;
    try {
      await this.tiendas.cargar();
      const r = this.rangoMes();
      const horariosPromise = this.cargarHorarios(r.desde);
      const gestionMesPromise = this.cargarGestionMesRz();
      const [dataCall, dataRealzza, dataKOMMO] = await Promise.all([
        lastValueFrom(this.service.getSheetDataCallRango(r)),   // BD gestion_call (mes)
        lastValueFrom(this.service.getSheetDataCampoRango(r)),  // BD gestion_realzza (mes)
        // Postventa: ya no se usa — se deja comentada la carga.
        // lastValueFrom(this.service.getSheetDataPostVenta()),
        lastValueFrom(this.service.getSheetKOMMORango(r))       // BD gestion_kommo (mes)
      ]);
      await horariosPromise;
      await gestionMesPromise;
      this.dataOriginal = dataCall;
      this.dataRealzza = dataRealzza;
      // this.dataPostVenta = dataPost;
      this.dataKOMMO = dataKOMMO;
      this.calcularIndicadoresCompletos();
      this.ultimaCargaCompleta = this.ultimaActualizacion = Date.now();
      this.mesCargado = clave;
      this.errorCarga = ''; this.sinDatosMes = false;
    } catch (error) {
      console.error('Error al actualizar datos:', error);
      this.sinDatosMes = this.mesCargado !== clave;
      this.errorCarga = this.sinDatosMes
        ? 'No se pudo cargar la gestión de este mes. Revisa tu conexión y vuelve a intentar.' : this.textoDesactualizado();
    } finally {
      this.isLoading = false;
    }
  }

  /** Trae solo las gestiones de HOY y reemplaza las de hoy en los arreglos del mes. */
  private async actualizarSoloHoy(): Promise<void> {
    const hoy = new Date();
    const rangoHoy = { desde: hoy, hasta: hoy };
    try {
      const [callHoy, realzzaHoy, kommoHoy] = await Promise.all([
        lastValueFrom(this.service.getSheetDataCallRango(rangoHoy)),
        lastValueFrom(this.service.getSheetDataCampoRango(rangoHoy)),
        lastValueFrom(this.service.getSheetKOMMORango(rangoHoy)),
        this.cargarGestionMesRz(),   // publicaciones validadas en el día y gestión del mes al momento
      ]);
      const d = hoy.getDate(), m = hoy.getMonth() + 1, a = hoy.getFullYear();
      const sinHoy = (arr: any[]) => arr.filter(item => !this.esMismaFecha(item['Marca temporal'], d, m, a));
      this.dataOriginal = [...(callHoy || []), ...sinHoy(this.dataOriginal)];
      this.dataRealzza = [...(realzzaHoy || []), ...sinHoy(this.dataRealzza)];
      this.dataKOMMO = [...(kommoHoy || []), ...sinHoy(this.dataKOMMO)];
      this.calcularIndicadoresCompletos();
      this.ultimaActualizacion = Date.now();
      this.errorCarga = '';
    } catch (error) {
      console.error('Error al actualizar las gestiones de hoy:', error);
      this.calcularIndicadoresCompletos();   // por si cambió el día elegido
      this.errorCarga = this.textoDesactualizado();
    }
  }

  private textoDesactualizado(): string {
    const h = new Date(this.ultimaActualizacion).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
    return `No se pudo actualizar. Estás viendo los datos de las ${h}.`;
  }

  /** ¿La fecha seleccionada cae en el mes actual? (si no, los datos ya no cambian). */
  private viendoMesActual(): boolean {
    const f: Date = this.formCierreGestion?.value?.fechaGestion || new Date();
    const hoy = new Date();
    return f.getFullYear() === hoy.getFullYear() && f.getMonth() === hoy.getMonth();
  }

  /** Actualización automática: solo si la pestaña está visible y se mira el mes actual.
   *  Una vez por hora hace la carga completa para recoger correcciones de días anteriores. */
  private async actualizacionAutomatica(): Promise<void> {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    if (!this.viendoMesActual()) return;
    // Eligieron otro mes y aún no pulsan "Actualizar": no se mezcla lo de hoy con el mes en memoria.
    if (this.mesCargado && this.mesCargado !== this.claveMes() && !this.sinDatosMes) return;
    const unaHora = 60 * 60 * 1000;
    if (this.sinDatosMes || Date.now() - this.ultimaCargaCompleta >= unaHora) await this.actualizar({ completo: true });
    else await this.actualizar({ soloHoy: true });
  }

  /** Al volver a la pestaña, si pasaron más de 5 min desde la última actualización, refresca. */
  private alCambiarVisibilidad(): void {
    if (document.visibilityState === 'visible' && Date.now() - this.ultimaActualizacion > 5 * 60 * 1000) {
      this.actualizacionAutomatica();
    }
  }

  /** Construye la gestión de cada tienda (Call Center + las 3 Realzza) en bloques
   *  independientes del combo — este solo decide cuáles se muestran (ver `bloquesVisibles`). */
  private construirBloques(): void {
    type Def = {
      key: string; nombre: string; icono: string; claseBarra: string;
      campoAsesor: string; campoEstado: string; campoMarket: string;
      dataContactab: any[]; dataKommo: any[];
      asesoresContactab: { value: string; viewValue: string }[];
      asesoresKommo: { value: string; viewValue: string }[];
      // Call Center usa un subconjunto chico de asesores para KOMMO (no market) pero
      // TODOS para Market Place; en Realzza ambos usan la misma lista.
      asesoresMarket?: { value: string; viewValue: string }[];
    };
    const defs: Def[] = [
      {
        key: 'CALL', nombre: 'CALL CENTER', icono: '📞', claseBarra: 'call-bar',
        campoAsesor: 'ASESOR CONTACT', campoEstado: 'ESTADO DE GESTIÓN', campoMarket: 'MARKET PLACE L',
        dataContactab: this.dataOriginal, dataKommo: this.dataKOMMO,
        asesoresContactab: this.asesoresCallTablas, asesoresKommo: this.asesoresCallTablas, asesoresMarket: this.asesoresCallTablas,
      },
      {
        key: 'REALZZA', nombre: 'REALZZA CHICLAYO', icono: '🏢', claseBarra: 'realzza-bar',
        campoAsesor: 'ASESOR REALZZA', campoEstado: 'ESTADO DE GESTIÓN REALZZA', campoMarket: 'MARKET PLACE R',
        dataContactab: this.dataRealzza, dataKommo: this.dataKOMMO,
        asesoresContactab: this.asesoresRealzzaChiclayoHoy, asesoresKommo: this.asesoresRealzzaChiclayoHoy,
      },
      {
        key: 'REALZZA PIURA', nombre: 'REALZZA PIURA', icono: '🏢', claseBarra: 'realzza-bar',
        campoAsesor: 'ASESOR REALZZA', campoEstado: 'ESTADO DE GESTIÓN REALZZA', campoMarket: 'MARKET PLACE R',
        dataContactab: this.dataRealzza, dataKommo: this.dataKOMMO,
        asesoresContactab: this.asesoresDeTienda('REALZZA PIURA'), asesoresKommo: this.asesoresDeTienda('REALZZA PIURA'),
      },
      {
        key: 'REALZZA LIMA', nombre: 'REALZZA LIMA', icono: '🏢', claseBarra: 'realzza-bar',
        campoAsesor: 'ASESOR REALZZA', campoEstado: 'ESTADO DE GESTIÓN REALZZA', campoMarket: 'MARKET PLACE R',
        dataContactab: this.dataRealzza, dataKommo: this.dataKOMMO,
        asesoresContactab: this.asesoresDeTienda('REALZZA LIMA'), asesoresKommo: this.asesoresDeTienda('REALZZA LIMA'),
      },
    ];

    this.bloques = defs.map(d => {
      let contactabilidad = this.procesarContactabilidad(d.dataContactab, d.asesoresContactab, d.campoAsesor, true);
      let kommo  = this.procesarContactabilidadKOMMO(d.dataKommo, d.asesoresKommo, d.campoAsesor, d.campoEstado, d.campoMarket, false);
      let market = this.procesarContactabilidadKOMMO(d.dataKommo, d.asesoresMarket ?? d.asesoresKommo, d.campoAsesor, d.campoEstado, d.campoMarket, true);

      // Metas diarias por asesor — Realzza Chiclayo únicamente por ahora (mismo criterio
      // que Mi Panel): agrega META_PCT (TOTAL/meta) a cada fila para pintarla en semáforo.
      const tieneMetaChiclayo = d.key === 'REALZZA';
      if (tieneMetaChiclayo) {
        contactabilidad = this.conMetaPct(contactabilidad, this.META_RZ_LLAMADAS);
        // Sin meta (null) para quien no maneja KOMMO: dice "No aplica" y no baja el promedio.
        kommo = this.conMetaPct(kommo, this.META_RZ_KOMMO)
          .map((f, i) => manejaKommo(d.asesoresKommo[i].viewValue) ? f : { ...f, 'META_PCT': null });
        market = this.conMetaPct(market, this.META_RZ_MARKET);
      }

      const pctTotal = this.textoPctTotal(contactabilidad);
      return {
        key: d.key, nombre: d.nombre, icono: d.icono, claseBarra: d.claseBarra, campoAsesor: d.campoAsesor,
        contactabilidad, kommo, market, pctTotal, tieneMetaChiclayo,
        pubGestion: d.key === 'CALL' ? null : this.filasPubGestion(d.key, d.asesoresContactab, d.campoAsesor),
        customizeTextoPct: (_arg: any) => pctTotal,
      };
    });
  }

  // ── Publicaciones MP del día + gestión del mes por asesor (tiendas Realzza) ──
  private static normNombre(v: string): string {
    return (v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  }
  private static iso(d: Date): string { const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
  /** Gestión de un asesor por fecha (del mes cargado). */
  private gestionPorFecha(nombre: string): Map<string, GestionDiaAsesor> {
    const k = CierreGestionComponent.normNombre(nombre);
    return new Map((this.gestionMesRz || []).filter(g => CierreGestionComponent.normNombre(g.asesor) === k).map(g => [g.fecha, g]));
  }
  private filasPubGestion(tienda: string, asesores: { value: string; viewValue: string }[], campoAsesor: string): any[] | null {
    if (!this.gestionMesRz) return null;
    const f: Date = this.formCierreGestion?.value?.fechaGestion || new Date();
    const anio = f.getFullYear(), mes = f.getMonth() + 1, fechaSel = CierreGestionComponent.iso(f);
    const hoy = CierreGestionComponent.iso(new Date());
    const conPub = fechaSel >= PUBLICACIONES_DESDE;
    return asesores.map(a => {
      const suyo = this.gestionPorFecha(a.viewValue);
      const delDia = suyo.get(fechaSel);
      // Gestión del mes: del 1 al día elegido (Chiclayo con Horarios; Piura y Lima, lunes a sábado).
      const dias: DiaEntrada[] = [];
      for (let dia = 1; dia <= f.getDate(); dia++) {
        const fecha = `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
        if (fecha > hoy) break;
        const g = suyo.get(fecha);
        const real = g ? { llamadas: g.llamadas || 0, agenda: g.agenda || 0, market: g.market || 0, kommo: g.kommo || 0, publicaciones: g.publicaciones || 0 } : realVacio();
        const laborable = tienda === 'REALZZA'
          ? estadoDiaAsesor(a.viewValue, new Date(anio, mes - 1, dia), this.horariosReglas, this.horariosCambios) === 'trabaja'
          : laborableSinHorario(fecha, real);
        dias.push({ fecha, laborable, real, pendPub: g?.publicacionesPend || 0 });
      }
      const gm = dias.length ? calcularGestionMes(dias, hoy, manejaKommo(a.viewValue)) : null;
      const pub = delDia?.publicaciones || 0;
      return {
        [campoAsesor]: a.viewValue,
        'PUBLICACIONES': pub,
        'PENDIENTES': delDia?.publicacionesPend || 0,
        'META_PCT': conPub ? Math.min(pub / METAS_GESTION_MES.publicaciones, 1) : null,
        'GESTION_MES': gm?.pct ?? null,
        'DIAS_MES': gm?.diasContados || 0,
      };
    });
  }
  /** Publicaciones validadas de cada asesor en un día (tope 2), para el Reporte de objetivos. */
  private publicacionesDia(asesores: { value: string; viewValue: string }[], fecha: Date): number[] {
    const f = CierreGestionComponent.iso(fecha);
    return asesores.map(a => (f < PUBLICACIONES_DESDE ? 0 : this.gestionPorFecha(a.viewValue).get(f)?.publicaciones || 0));
  }

  // Metas diarias por asesor — Realzza Chiclayo (igual que en Mi Panel). Desde enero 2027 son las de
  // Ruge Realzza (30 llamadas, 5 agendamientos, 2 KOMMO, 5 Market Place, shared/gestion-mes.ts);
  // los meses anteriores se siguen viendo con las de entonces (50/5/5/5).
  private metasRzDelMes(): MetasRz {
    const f: Date = this.formCierreGestion?.value?.fechaGestion || new Date();
    return f.getFullYear() >= 2027
      ? { llamadas: METAS_GESTION_MES.llamadas, agenda: METAS_GESTION_MES.agenda, kommo: METAS_GESTION_MES.kommo, market: METAS_GESTION_MES.market, publicaciones: METAS_GESTION_MES.publicaciones }
      : { llamadas: 50, agenda: 5, kommo: 5, market: 5, publicaciones: 0 };
  }
  private get META_RZ_LLAMADAS(): number { return this.metasRzDelMes().llamadas; }
  private get META_RZ_KOMMO(): number { return this.metasRzDelMes().kommo; }
  private get META_RZ_MARKET(): number { return this.metasRzDelMes().market; }
  private get META_RZ_AGENDA(): number { return this.metasRzDelMes().agenda; }

  // ══════════ REPORTE DE OBJETIVOS (solo admin) ══════════
  // Quién cumplió su meta diaria en cada ámbito (Llamadas, Agendamientos, KOMMO, Market
  // Place) en las 3 tiendas Realzza. Usa EXACTAMENTE los mismos conteos que las tablas del
  // cierre (se recalculan día por día con `fechaOverride`).
  //  · Chiclayo: días laborables según Horarios (descansos domingo/semana y cambios).
  //  · Piura / Lima (sin Horarios): lunes a sábado + domingos en que registró gestión.
  // Modo Día = la fecha seleccionada · Modo Mes = del 1 al día seleccionado (si es hoy, el
  // día en curso no entra al acumulado — se ve en modo Día).
  private fechaOverride: { dia: number; mes: number; anio: number } | null = null;
  get esAdmin(): boolean { return this.auth.getUsuario()?.rol === 'admin'; }
  reporteVisible = false;
  reporteModo: 'dia' | 'mes' = 'dia';
  reportePeriodo = '';
  reporte: TiendaObjetivo[] = [];
  readonly ambitosRz: { k: AmbitoRz; t: string }[] = [
    { k: 'llamadas', t: 'Llamadas' }, { k: 'agenda', t: 'Agendamientos' },
    { k: 'kommo', t: 'KOMMO' }, { k: 'market', t: 'Market Place' },
    { k: 'publicaciones', t: 'Publicac. MP' },
  ];
  reporteMetas: Record<string, MetasRz> = this.metasReporte();
  /** Las 3 tiendas con la misma meta (la del mes elegido); se pueden ajustar en el reporte. */
  private metasReporte(): Record<string, MetasRz> {
    const m = () => this.metasRzDelMes();
    return { 'REALZZA': m(), 'REALZZA PIURA': m(), 'REALZZA LIMA': m() };
  }
  private metasReporteMes = '';

  reporteVista: 'objetivos' | 'agenda' = 'objetivos';

  async abrirReporte(): Promise<void> {
    // Cambiaron la fecha a otro mes sin pulsar "Actualizar": primero se trae ese mes (antes salía todo en 0).
    if (this.mesCargado !== this.claveMes()) {
      await this.actualizar({ completo: true });
      if (this.mesCargado !== this.claveMes()) return;   // falló: queda el aviso en pantalla
    }
    // Otro mes: vuelve a las metas de ese mes (las editadas a mano valen mientras se mire el mismo mes).
    if (this.metasReporteMes !== this.claveMes()) { this.reporteMetas = this.metasReporte(); this.metasReporteMes = this.claveMes(); }
    this.reporteVisible = true;
    this.ventasAgenda = null;   // vuelve a traer las ventas al abrir
    this.atencionExtra = null;  // y las gestiones del mes siguiente
    this.generarReporte();
    if (this.reporteVista === 'agenda') this.generarAtencion();
  }

  setReporteModo(m: 'dia' | 'mes'): void {
    this.reporteModo = m;
    this.generarReporte();
    if (this.reporteVista === 'agenda') this.generarAtencion();
  }

  setReporteVista(v: 'objetivos' | 'agenda'): void {
    this.reporteVista = v;
    if (v === 'agenda') this.generarAtencion();
  }

  // ══════════ ATENCIÓN DE AGENDAMIENTOS ══════════
  // Por cada agendamiento creado en el período (gestión Realzza + KOMMO + Market Place de
  // los asesores de cada tienda) busca la PRIMERA gestión posterior del mismo cliente (por
  // DNI o celular, de cualquier asesor y en cualquiera de las 2 fuentes):
  //  · ATENDIDO        → hubo gestión hasta el día programado.
  //  · ATENDIDO TARDE  → hubo gestión, pero después del día programado.
  //  · REAGENDADO      → la siguiente gestión volvió a agendar (sí lo llamó).
  //  · NO ATENDIDO     → ya pasó el día programado y nadie volvió a gestionarlo.
  //  · PROGRAMADO      → aún no llega (o es hoy) el día programado y no se ha gestionado.
  // Una gestión cuenta como seguimiento solo si es de otro día o ≥ 60 min después (para no
  // tomar como "atención" el registro de otro teléfono del mismo cliente en la misma llamada).
  // En meses pasados se traen además las gestiones hasta 31 días después del fin de mes.
  // VENTA: el cliente (DNI) compró en Realzza, a cualquier vendedor, desde el día en que se
  // agendó hasta 31 días después. Cada venta cuenta UNA vez: va al último agendamiento del
  // período anterior a la compra; los demás del mismo cliente quedan "EN OTRO AGEND.".
  private readonly DIAS_VENTA_AGENDA = 31;
  private ventasAgenda: { clave: string; corte: string; rows: VentaCliente[] } | null = null;
  ventasAgendaError = false;
  ventasAgendaCorte = '';
  private atencionTurno = 0;
  atencionCargando = false;
  atencion: AgendaTienda[] = [];
  atencionDetalle: AgendaDetalle[] = [];
  atencionFiltro: { asesor?: string; estado?: string } = {};
  /** No llegaron las gestiones del mes siguiente: sin ellas saldrían falsos "No atendido". */
  atencionError = false;
  private atencionExtra: { clave: string; realzza: any[]; kommo: any[] } | null = null;

  // Lista FIJA para la grilla del popup de detalle (un getter devolvía un arreglo nuevo en
  // cada ciclo de detección y la grilla quedaba en blanco).
  atencionDetalleVista: AgendaDetalle[] = [];
  detalleAtencionVisible = false;

  /** Abre el popup de detalle filtrado por asesor y/o estado (sin filtros = todos). */
  filtrarAtencion(asesor?: string, estado?: string): void {
    this.atencionFiltro = { asesor, estado };
    const f = this.atencionFiltro;
    this.atencionDetalleVista = this.atencionDetalle.filter(d => (!f.asesor || d.asesor === f.asesor) && (!f.estado || (f.estado === 'VENTA' ? d.venta === 'VENTA' : d.estado === f.estado)));
    this.detalleAtencionVisible = true;
  }

  /** Clase de color por estado (mismos colores del módulo de Agendamientos). */
  claseEstadoAgenda(e: string): string {
    return ({ 'ATENDIDO': 'ag-atendido', 'ATENDIDO TARDE': 'ag-tarde', 'REAGENDADO': 'ag-reagendado',
      'NO ATENDIDO': 'ag-noatendido', 'PROGRAMADO': 'ag-programado' } as Record<string, string>)[e] || '';
  }

  textoFiltroAtencion(): string {
    const f = this.atencionFiltro;
    if (!f.asesor && !f.estado) return 'Todos los agendamientos';
    const corto = f.asesor ? (this.atencionDetalle.find(d => d.asesor === f.asesor)?.asesorCorto || f.asesor) : '';
    return [corto, f.estado].filter(Boolean).join(' · ');
  }

  /** Muestra el indicador de carga DESDE el primer momento (traer datos + cruzar) y lo quita
   *  solo cuando la última petición terminó: antes el cruce corría sin ningún aviso. */
  async generarAtencion(): Promise<void> {
    const turno = ++this.atencionTurno;   // si cambian de modo mientras carga, gana la última
    this.atencionCargando = true;
    try {
      await new Promise(r => setTimeout(r, 30));   // deja pintar el indicador antes del cruce
      await this.calcularAtencion(turno);
    } finally {
      if (turno === this.atencionTurno) this.atencionCargando = false;
    }
  }

  private async calcularAtencion(turno: number): Promise<void> {
    const f: Date = this.formCierreGestion?.value?.fechaGestion;
    if (!f) { this.atencion = []; this.atencionDetalle = []; return; }
    this.atencionError = false;
    const anio = f.getFullYear(), mes = f.getMonth() + 1, diaSel = f.getDate();
    const hoy = new Date();
    const hoy0 = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    const esMesActual = hoy.getFullYear() === anio && hoy.getMonth() + 1 === mes;

    // Seguimientos: el mes cargado + (si el mes ya pasó) hasta 31 días después.
    let realzza = this.dataRealzza, kommo = this.dataKOMMO;
    if (!esMesActual) {
      const clave = `${anio}-${mes}`;
      if (this.atencionExtra?.clave !== clave) {
        const desde = new Date(anio, mes, 1);
        const finExtra = new Date(anio, mes, 31);
        const hasta = finExtra > hoy ? hoy : finExtra;
        try {
          const [r, k] = desde <= hasta ? await Promise.all([
            lastValueFrom(this.service.getSheetDataCampoRango({ desde, hasta })),
            lastValueFrom(this.service.getSheetKOMMORango({ desde, hasta })),
          ]) : [[] as any[], [] as any[]];
          this.atencionExtra = { clave, realzza: r || [], kommo: k || [] };
        } catch (e) {
          console.error(e);
          if (turno === this.atencionTurno) { this.atencionError = true; this.atencion = []; this.atencionDetalle = []; }
          return;
        }
      }
      realzza = [...realzza, ...this.atencionExtra!.realzza];
      kommo = [...kommo, ...this.atencionExtra!.kommo];
    }

    // Ventas del mes cargado + 31 días (para saber qué agendamientos terminaron en venta).
    const isoDia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const claveV = `${anio}-${mes}`;
    if (this.ventasAgenda?.clave !== claveV) {
      try {
        const r = await lastValueFrom(this.ventasSvc.obtenerVentasRealzzaCliente(
          isoDia(new Date(anio, mes - 1, 1)), isoDia(new Date(anio, mes, this.DIAS_VENTA_AGENDA))));
        this.ventasAgenda = { clave: claveV, corte: r.corte || '', rows: r.rows || [] };
        this.ventasAgendaError = false;
      } catch { this.ventasAgenda = null; this.ventasAgendaError = true; }
    }
    if (turno !== this.atencionTurno) return;
    const ventasCli: VentaCliente[] = this.ventasAgenda?.rows || [];
    this.ventasAgendaCorte = (this.ventasAgenda?.corte || '').split('-').reverse().join('/');

    const AGENDAR = 'CONSULTARÁ - AGENDAR PARA RESPUESTA (INTERNO)';
    const dig = (v: any) => (v ?? '').toString().replace(/\D/g, '');
    const cel9 = (v: any) => { const d = dig(v); return d.length >= 9 && /[1-9]/.test(d) ? d.slice(-9) : ''; };
    const dniOk = (v: any) => { const d = dig(v); return /[1-9]/.test(d) && d.length >= 6 ? d : ''; };
    const ddmm = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const parse = (s: string): Date | null => {
      if (!s || !s.includes('/')) return null;
      const [fe, ho] = s.trim().split(' ');
      const [d, m, a] = fe.split('/').map(Number);
      const [h, mi, se] = (ho || '0:0:0').split(':').map(Number);
      const dt = new Date(a, (m || 1) - 1, d || 1, h || 0, mi || 0, se || 0);
      return isNaN(dt.getTime()) ? null : dt;
    };

    // Normaliza las 2 fuentes a un registro común.
    type Reg = { ts: Date; asesor: string; dni: string; cel: string; estado: string; resultado: string;
                 motivo: string; programada: Date | null; origen: string; cliente: string };
    const regs: Reg[] = [];
    realzza.forEach(r => {
      const ts = parse(r['Marca temporal']); if (!ts) return;
      regs.push({ ts, asesor: (r['ASESOR REALZZA'] || '').toUpperCase().trim(), dni: dniOk(r['DNI CLIENTE']), cel: cel9(r['CELULAR GESTIONADO']),
        estado: (r['ESTADO DE GESTIÓN'] || '').toUpperCase().trim(), resultado: (r['RESULTADO DE GESTIÓN'] || '').toUpperCase().trim(),
        motivo: (r['MOTIVO INTERÉS'] || '').toUpperCase().trim(), programada: parse(r['FECHA DE INTERÉS AGENDAMIENTO'] || ''),
        origen: 'GESTIÓN', cliente: '' });
    });
    kommo.forEach(r => {
      const ts = parse(r['Marca temporal']); if (!ts) return;
      const asesor = (r['ASESOR REALZZA'] || r['ASESOR CONTACT'] || '').toUpperCase().trim();
      regs.push({ ts, asesor, dni: dniOk(r['DNI CLIENTE REALZZA'] || r['DNI CLIENTE']), cel: cel9(r['CELULAR GESTIONADO REALZZA'] || r['CELULAR GESTIONADO']),
        estado: (r['ESTADO DE GESTIÓN REALZZA'] || r['ESTADO DE GESTIÓN'] || '').toUpperCase().trim(),
        resultado: (r['RESULTADO DE GESTIÓN'] || '').toUpperCase().trim(),
        motivo: (r['MOTIVO INTERÉS'] || '').toUpperCase().trim(), programada: parse(r['FECHA DE INTERÉS AGENDAMIENTO'] || ''),
        origen: this.esMarketPlace(r, 'MARKET PLACE R') || this.esMarketPlace(r, 'MARKET PLACE L') ? 'MARKET PLACE' : 'KOMMO',
        cliente: (r['NOMBRE CLIENTE'] || '').toString().trim() });
    });
    // Índice por cliente (DNI y celular).
    const idx = new Map<string, Reg[]>();
    const add = (k: string, r: Reg) => { if (!idx.has(k)) idx.set(k, []); idx.get(k)!.push(r); };
    regs.forEach(r => { if (r.dni) add('d:' + r.dni, r); if (r.cel) add('c:' + r.cel, r); });

    // Período de creación del agendamiento.
    const desdeP = new Date(anio, mes - 1, this.reporteModo === 'dia' ? diaSel : 1);
    const hastaP = new Date(anio, mes - 1, diaSel, 23, 59, 59);

    const defs = [
      { key: 'REALZZA', nombre: 'REALZZA CHICLAYO', asesores: this.asesoresRealzzaChiclayoContactables },
      { key: 'REALZZA PIURA', nombre: 'REALZZA PIURA', asesores: this.asesoresDeTienda('REALZZA PIURA') },
      { key: 'REALZZA LIMA', nombre: 'REALZZA LIMA', asesores: this.asesoresDeTienda('REALZZA LIMA') },
    ];
    const detalle: AgendaDetalle[] = [];
    // Para el cruce con ventas: cada agendamiento con su día, DNI(s) y fila de asesor.
    const paraVenta: { ts: Date; dia: string; tope: string; dnis: Set<string>; det: AgendaDetalle; fila: AgendaFilaAsesor }[] = [];
    const sinCeros = (d: string) => d.replace(/^0+/, '');
    const vacia = (asesor: string, corto: string): AgendaFilaAsesor =>
      ({ asesor, corto, agendados: 0, atendidos: 0, tarde: 0, reagendados: 0, noAtendidos: 0, programados: 0, pct: 0, ventas: 0, pendientes: 0 });
    const cerrar = (x: AgendaFilaAsesor) => {
      const base = x.agendados - x.programados;
      x.pct = base > 0 ? (x.atendidos + x.tarde + x.reagendados) / base : 0;
    };
    const soloDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

    this.atencion = defs.map(d => {
      const filas = d.asesores.map(a => {
        const nom = a.viewValue.toUpperCase().trim();
        const fila = vacia(nom, this.nombreCorto(a));
        const vistos = new Set<string>();
        regs.filter(r => r.asesor === nom && r.motivo === AGENDAR && r.ts >= desdeP && r.ts <= hastaP)
          .sort((p, q) => p.ts.getTime() - q.ts.getTime())
          .forEach(ag => {
            // Un mismo cliente agendado 2 veces el mismo día (p. ej. 2 teléfonos) = 1 agendamiento.
            const idCli = ag.dni || ag.cel || `${ag.ts.getTime()}`;
            const k = `${idCli}|${ag.ts.toDateString()}`;
            if (vistos.has(k)) return;
            vistos.add(k);

            const cand = new Set<Reg>([...(ag.dni ? idx.get('d:' + ag.dni) || [] : []), ...(ag.cel ? idx.get('c:' + ag.cel) || [] : [])]);
            const minimo = ag.ts.getTime() + 60 * 60 * 1000;
            const siguiente = [...cand]
              .filter(r => r !== ag && r.ts > ag.ts && (r.ts.getTime() >= minimo || r.ts.toDateString() !== ag.ts.toDateString()))
              .sort((p, q) => p.ts.getTime() - q.ts.getTime())[0];
            const prog = ag.programada ? soloDia(ag.programada) : null;
            const limite = prog || soloDia(ag.ts);

            let estado: EstadoAgenda;
            if (siguiente) {
              estado = siguiente.motivo === AGENDAR ? 'REAGENDADO' : soloDia(siguiente.ts) <= limite ? 'ATENDIDO' : 'ATENDIDO TARDE';
            } else {
              estado = limite >= hoy0 ? 'PROGRAMADO' : 'NO ATENDIDO';
            }
            fila.agendados++;
            if (estado === 'ATENDIDO') fila.atendidos++;
            else if (estado === 'ATENDIDO TARDE') fila.tarde++;
            else if (estado === 'REAGENDADO') fila.reagendados++;
            else if (estado === 'NO ATENDIDO') fila.noAtendidos++;
            else fila.programados++;

            const det: AgendaDetalle = {
              tienda: d.nombre, asesor: nom, asesorCorto: fila.corto, origen: ag.origen,
              cliente: ag.cliente || [...cand].find(r => r.cliente)?.cliente || '', dni: ag.dni || 'SIN DNI', celular: ag.cel || 'SIN CELULAR',
              fechaAgendado: `${ddmm(ag.ts)} ${hhmm(ag.ts)}`, fechaProgramada: prog ? ddmm(prog) : '—',
              estado,
              atencionFecha: siguiente ? `${ddmm(siguiente.ts)} ${hhmm(siguiente.ts)}` : '',
              atencionAsesor: siguiente ? nombreCortoCompartido(siguiente.asesor) : '',
              atencionResultado: siguiente ? [siguiente.estado, siguiente.resultado].filter(Boolean).join(' · ') : '',
              venta: '', ventaFecha: '', ventaProducto: '', ventaMonto: null, ventaVendedor: '', ventaCv: '',
            };
            detalle.push(det);
            // Sin DNI en el agendamiento → el DNI de otra gestión con el mismo celular.
            const dnis = new Set((ag.dni ? [ag.dni] : [...cand].map(r => r.dni)).filter(Boolean).map(sinCeros));
            if (dnis.size) {
              const tope = new Date(ag.ts.getFullYear(), ag.ts.getMonth(), ag.ts.getDate() + this.DIAS_VENTA_AGENDA);
              paraVenta.push({ ts: ag.ts, dia: isoDia(ag.ts), tope: isoDia(tope), dnis, det, fila });
            }
          });
        cerrar(fila);
        return fila;
      }).filter(x => x.agendados > 0)
        .sort((p, q) => q.agendados - p.agendados);
      const total = vacia('', 'TOTAL');
      filas.forEach(x => {
        total.agendados += x.agendados; total.atendidos += x.atendidos; total.tarde += x.tarde;
        total.reagendados += x.reagendados; total.noAtendidos += x.noAtendidos; total.programados += x.programados;
      });
      cerrar(total);
      return { key: d.key, nombre: d.nombre, filas, total };
    });

    // Cruce con ventas: cada venta va al último agendamiento previo a la compra.
    paraVenta.sort((p, q) => q.ts.getTime() - p.ts.getTime());
    ventasCli.forEach(v => {
      const dni = sinCeros(v.dni);
      const posibles = paraVenta.filter(x => x.dnis.has(dni) && x.dia <= v.fecha && v.fecha <= x.tope);
      posibles.forEach((x, i) => {
        const y = x.det;
        if (i === 0 && y.venta !== 'VENTA') {
          // Si ya traía los datos de otra venta contada en otro agendamiento, se reemplazan.
          y.venta = 'VENTA'; x.fila.ventas++;
          y.ventaFecha = y.ventaProducto = y.ventaVendedor = y.ventaCv = ''; y.ventaMonto = null;
        } else if (i > 0) {
          if (y.venta === 'VENTA') return;
          y.venta = 'EN OTRO AGEND.';
        }
        const suma = (a: string, b: string) => !b || a.split(' + ').includes(b) ? a : a ? `${a} + ${b}` : b;
        y.ventaFecha = suma(y.ventaFecha, v.fecha.split('-').reverse().join('/'));
        y.ventaProducto = suma(y.ventaProducto, (v.productos || '').trim());
        y.ventaVendedor = suma(y.ventaVendedor, nombreCortoCompartido((v.vendedor || '').toUpperCase().trim()));
        y.ventaCv = suma(y.ventaCv, String(v.codigo_cv));
        y.ventaMonto = (y.ventaMonto || 0) + (v.monto || 0);
        if (!y.cliente) y.cliente = (v.cliente || '').trim();
      });
    });
    this.atencionDetalle = detalle;
    this.atencion.forEach(t => {
      t.filas.forEach(x => x.pendientes = this.pendientesDe(t, x.asesor).length);
      t.total.ventas = t.filas.reduce((s, x) => s + x.ventas, 0);
      t.total.pendientes = t.filas.reduce((s, x) => s + x.pendientes, 0);
    });
    this.atencionFiltro = {};
  }

  filasAtencion(t: AgendaTienda): AgendaFilaAsesor[] {
    return t.filas.length ? [...t.filas, t.total] : [];
  }

  claseAtencion(x: AgendaFilaAsesor): string {
    if (x.agendados - x.programados <= 0) return 'obj-na';
    return x.pct >= 0.9 ? 'obj-ok' : x.pct >= 0.7 ? 'obj-medio' : 'obj-bajo';
  }

  onCellAtencion(e: any): void {
    if (e.rowType !== 'data' || !['estado', 'venta'].includes(e.column?.dataField) || !e.value) return;
    const c: Record<string, [string, string]> = {
      'ATENDIDO': ['#c8e6c9', '#1b5e20'], 'ATENDIDO TARDE': ['#ffe0b2', '#e65100'], 'REAGENDADO': ['#fff9c4', '#7a5a00'],
      'NO ATENDIDO': ['#ffcdd2', '#b71c1c'], 'PROGRAMADO': ['#bbdefb', '#0d47a1'],
      'VENTA': ['#1b5e20', '#ffffff'], 'EN OTRO AGEND.': ['#eceff1', '#455a64'],
    };
    const col = c[e.value];
    if (col) {
      e.cellElement.style.setProperty('background-color', col[0], 'important');
      e.cellElement.style.setProperty('color', col[1], 'important');
    }
    e.cellElement.style.fontWeight = '700';
  }

  /** Agendamientos por trabajar de un asesor: no atendidos + programados, sin los
   *  clientes que ya compraron. */
  private pendientesDe(t: AgendaTienda, asesor: string): AgendaDetalle[] {
    return this.atencionDetalle.filter(d => d.tienda === t.nombre && d.asesor === asesor && !d.venta
      && (d.estado === 'NO ATENDIDO' || d.estado === 'PROGRAMADO'));
  }

  exportandoPendientes = false;

  /** Un Excel por asesor (para enviárselo) con 2 hojas: No atendidos y Programados.
   *  Sin asesor = todos los de la tienda, un archivo por cada uno. */
  async exportarPendientes(t: AgendaTienda, fila?: AgendaFilaAsesor): Promise<void> {
    if (this.exportandoPendientes) return;
    this.exportandoPendientes = true;
    try {
      const hoy = new Date();
      const hoy0 = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime();
      const aFecha = (s: string): number => {
        const [d, m, a] = (s || '').slice(0, 10).split('/').map(Number);
        return a ? new Date(a, m - 1, d).getTime() : 0;
      };
      // Sin día programado, se toma el día en que se agendó (igual que el cálculo del estado).
      const limite = (d: AgendaDetalle) => aFecha(d.fechaProgramada) || aFecha(d.fechaAgendado);
      const sello = `${String(hoy.getDate()).padStart(2, '0')}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${hoy.getFullYear()}`;
      const usados = new Set<string>();

      for (const x of (fila ? [fila] : t.filas).filter(f => f.pendientes > 0)) {
        const datos = this.pendientesDe(t, x.asesor).sort((p, q) => limite(p) - limite(q));
        const wb = new Workbook();
        for (const [titulo, estado, color] of [['No atendidos', 'NO ATENDIDO', 'FFB71C1C'], ['Programados', 'PROGRAMADO', 'FF0D47A1']]) {
          const lista = datos.filter(d => d.estado === estado);
          if (!lista.length) continue;
          const vencido = estado === 'NO ATENDIDO';
          const ws = wb.addWorksheet(titulo, { views: [{ state: 'frozen', ySplit: 1 }] });
          ws.columns = [
            { header: 'Cliente', key: 'cliente', width: 36 }, { header: 'DNI', key: 'dni', width: 13 },
            { header: 'Celular', key: 'celular', width: 14 }, { header: 'Origen', key: 'origen', width: 15 },
            { header: 'Agendado el', key: 'agendado', width: 18 }, { header: 'Día programado', key: 'programado', width: 16 },
            ...(vencido ? [{ header: 'Días de atraso', key: 'atraso', width: 14 }] : []),
          ];
          lista.forEach(d => ws.addRow({
            cliente: d.cliente || '—', dni: d.dni, celular: d.celular, origen: d.origen,
            agendado: d.fechaAgendado, programado: d.fechaProgramada,
            ...(vencido ? { atraso: Math.round((hoy0 - limite(d)) / 86400000) } : {}),
          }));
          const cab = ws.getRow(1);
          cab.font = { bold: true, color: { argb: 'FFFFFFFF' } };
          cab.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
          ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
        }
        const base = `Agendamientos pendientes - ${t.nombre} - ${x.corto} - ${sello}`.replace(/[\\/:*?"<>|]/g, '');
        let nombre = base, i = 2;
        while (usados.has(nombre)) nombre = `${base} (${i++})`;
        usados.add(nombre);
        const buf = await wb.xlsx.writeBuffer();
        FileSaver.saveAs(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${nombre}.xlsx`);
        await new Promise(r => setTimeout(r, 300));   // el navegador bloquea descargas muy seguidas
      }
    } finally { this.exportandoPendientes = false; }
  }

  exportarAtencion(): void {
    const wb = XLSX.utils.book_new();
    const resumen: any[] = [];
    this.atencion.forEach(t => this.filasAtencion(t).forEach(x => resumen.push({
      'TIENDA': t.nombre, 'ASESOR': x === t.total ? 'TOTAL' : x.asesor, 'AGENDADOS': x.agendados,
      'ATENDIDOS': x.atendidos, 'ATENDIDOS TARDE': x.tarde, 'REAGENDADOS': x.reagendados,
      'NO ATENDIDOS': x.noAtendidos, 'PROGRAMADOS': x.programados, '% CON SEGUIMIENTO': Math.round(x.pct * 100),
      'TERMINARON EN VENTA': this.ventasAgendaError ? '' : x.ventas,
      '% EN VENTA': this.ventasAgendaError || !x.agendados ? '' : Math.round(x.ventas / x.agendados * 1000) / 10,
    })));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumen), 'Resumen');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(this.atencionDetalle.map(d => ({
      'TIENDA': d.tienda, 'ASESOR': d.asesor, 'ORIGEN': d.origen, 'CLIENTE': d.cliente, 'DNI': d.dni, 'CELULAR': d.celular,
      'AGENDADO': d.fechaAgendado, 'DÍA PROGRAMADO': d.fechaProgramada, 'ESTADO': d.estado,
      'SIGUIENTE GESTIÓN': d.atencionFecha, 'POR': d.atencionAsesor, 'RESULTADO': d.atencionResultado,
      'TERMINÓ EN VENTA': d.venta, 'FECHA VENTA': d.ventaFecha, 'PRODUCTO': d.ventaProducto,
      'MONTO': d.ventaMonto ?? '', 'VENDEDOR DE LA VENTA': d.ventaVendedor, 'CV': d.ventaCv,
    }))), 'Detalle');
    XLSX.writeFile(wb, `atencion_agendamientos_${this.reportePeriodo.slice(0, 10).replace(/\//g, '-')}.xlsx`);
  }

  generarReporte(): void {
    const f: Date = this.formCierreGestion?.value?.fechaGestion;
    if (!f) { this.reporte = []; return; }
    const anio = f.getFullYear(), mes = f.getMonth() + 1, diaSel = f.getDate();
    const hoy = new Date();
    const esHoy = hoy.getFullYear() === anio && hoy.getMonth() + 1 === mes && hoy.getDate() === diaSel;
    let dias: number[];
    if (this.reporteModo === 'dia') dias = [diaSel];
    else {
      const hasta = esHoy && diaSel > 1 ? diaSel - 1 : diaSel;
      dias = Array.from({ length: hasta }, (_, i) => i + 1);
    }
    const ddmm = (d: number) => `${String(d).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${anio}`;
    this.reportePeriodo = dias.length === 1 ? ddmm(dias[0]) : `${ddmm(dias[0])} al ${ddmm(dias[dias.length - 1])}`
      + (this.reporteModo === 'mes' && esHoy && diaSel > 1 ? ' (hoy en curso no suma; míralo en modo Día)' : '');

    const defs = [
      { key: 'REALZZA', nombre: 'REALZZA CHICLAYO', asesores: this.asesoresRealzzaChiclayoContactables, horario: true,
        nota: 'Días laborables según Horarios (descansos y cambios).' },
      { key: 'REALZZA PIURA', nombre: 'REALZZA PIURA', asesores: this.asesoresDeTienda('REALZZA PIURA'), horario: false,
        nota: 'Sin Horarios: lunes a sábado + domingos con gestión.' },
      { key: 'REALZZA LIMA', nombre: 'REALZZA LIMA', asesores: this.asesoresDeTienda('REALZZA LIMA'), horario: false,
        nota: 'Sin Horarios: lunes a sábado + domingos con gestión.' },
    ];
    const ambs = this.ambitosRz.map(a => a.k);

    try {
      this.reporte = defs.map(d => {
        const metas = this.reporteMetas[d.key];
        const acc = d.asesores.map(() => ({
          dias: 0, descansos: 0,
          real: { llamadas: 0, agenda: 0, kommo: 0, market: 0, publicaciones: 0 } as Record<AmbitoRz, number>,
          diasOk: { llamadas: 0, agenda: 0, kommo: 0, market: 0, publicaciones: 0 } as Record<AmbitoRz, number>,
          diasPub: 0,
        }));
        for (const dia of dias) {
          const fecha = new Date(anio, mes - 1, dia);
          const conteos = this.conteosRealzzaDia(d.asesores, d.nombre, fecha);
          const pubs = this.publicacionesDia(d.asesores, fecha);
          const cuentaPub = CierreGestionComponent.iso(fecha) >= PUBLICACIONES_DESDE;
          d.asesores.forEach((a, i) => {
            const v = { ...conteos[i], publicaciones: pubs[i] };
            const conGestion = ambs.some(k => v[k] > 0);
            const laborable = d.horario
              ? estadoDiaAsesor(a.viewValue, fecha, this.horariosReglas, this.horariosCambios) === 'trabaja'
              : (fecha.getDay() !== 0 || conGestion);
            const x = acc[i];
            ambs.forEach(k => x.real[k] += v[k]);   // lo gestionado siempre suma
            if (!laborable) { if (d.horario) x.descansos++; return; }
            x.dias++;
            if (cuentaPub) x.diasPub++;
            ambs.forEach(k => { if (metas[k] > 0 && v[k] >= metas[k]) x.diasOk[k]++; });
          });
        }
        const filas: FilaObjetivo[] = d.asesores.map((a, i) => {
          const x = acc[i];
          const celdas = {} as Record<AmbitoRz, CeldaObjetivo>;
          ambs.forEach(k => {
            const aplica = this.ambitoAplica(a.viewValue, k) && (k !== 'publicaciones' || (metas[k] > 0 && x.diasPub > 0));
            const meta = aplica ? metas[k] * (k === 'publicaciones' ? x.diasPub : x.dias) : 0;
            celdas[k] = { real: x.real[k], meta, pct: meta > 0 ? x.real[k] / meta : 0, diasOk: aplica ? x.diasOk[k] : 0, cumple: meta > 0 && x.real[k] >= meta, aplica };
          });
          return {
            nombre: this.nombreCorto(a), completo: a.viewValue, dias: x.dias, descansos: x.descansos,
            celdas, cumplidos: ambs.filter(k => celdas[k].cumple).length,
            aplicables: ambs.filter(k => celdas[k].aplica).length,
          };
        }).sort((p, q) => (q.dias > 0 ? 1 : 0) - (p.dias > 0 ? 1 : 0)
          || (q.cumplidos / (q.aplicables || 1)) - (p.cumplidos / (p.aplicables || 1)) || p.nombre.localeCompare(q.nombre));
        const cumplieron = {} as Record<AmbitoRz, number>;
        ambs.forEach(k => cumplieron[k] = filas.filter(r => r.celdas[k].cumple).length);
        return { key: d.key, nombre: d.nombre, nota: d.nota, filas, cumplieron,
          todos: filas.filter(r => r.dias > 0 && r.cumplidos === r.aplicables).length };
      });
    } finally {
      this.fechaOverride = null;
    }
  }

  /** Llamadas, agendamientos, KOMMO y Market Place de cada asesor en UN día, con los mismos
   *  conteos de las tablas del cierre (mismo orden que `asesores`). */
  private conteosRealzzaDia(asesores: { value: string; viewValue: string }[], sede: string, fecha: Date,
    realzza = this.dataRealzza, kommoMp = this.dataKOMMO): Record<Exclude<AmbitoRz, 'publicaciones'>, number>[] {
    const C = 'ASESOR REALZZA', E = 'ESTADO DE GESTIÓN REALZZA', MP = 'MARKET PLACE R';
    const previa = this.fechaOverride;
    this.fechaOverride = { dia: fecha.getDate(), mes: fecha.getMonth() + 1, anio: fecha.getFullYear() };
    try {
      const contact = this.procesarContactabilidad(realzza, asesores, C, true);
      const kommo = this.procesarContactabilidadKOMMO(kommoMp, asesores, C, E, MP, false);
      const market = this.procesarContactabilidadKOMMO(kommoMp, asesores, C, E, MP, true);
      const agenda = this.procesarAgendamientos(realzza, kommoMp, asesores, C, MP, sede).data;
      return asesores.map((_, i) => ({
        llamadas: contact[i]?.['TOTAL'] || 0, agenda: agenda[i]?.['AGENDAMIENTO'] || 0,
        kommo: kommo[i]?.['TOTAL'] || 0, market: market[i]?.['TOTAL'] || 0,
      }));
    } finally { this.fechaOverride = previa; }
  }

  // PROVISIONAL (19 al 31 dic 2026): datos para <app-medicion-provisional>. Se quita con ese componente.
  // No suma la gestión de agendamientos pasados (pedido del usuario): para reconocerlos también
  // se trae noviembre, una sola vez, al abrir la ventana.
  private medicionPrevio: any[] | null = null;
  private medicionDetector: { rz: any[]; km: any[]; previo: any[] | null; es: (r: any) => boolean } | null = null;
  readonly prepararMedicion = async (): Promise<void> => {
    if (this.medicionPrevio) return;
    const rango = { desde: new Date(2026, 10, 1), hasta: new Date(2026, 10, 30) };
    const [r, k] = await Promise.all([
      lastValueFrom(this.service.getSheetDataCampoRango(rango)), lastValueFrom(this.service.getSheetKOMMORango(rango)),
    ]);
    this.medicionPrevio = [...(r || []), ...(k || [])];
  };
  readonly contarDiaChiclayo = (fecha: Date): ConteoDiaAsesor[] => {
    const asesores = this.asesoresRealzzaChiclayoContactables;
    let det = this.medicionDetector;
    if (!det || det.rz !== this.dataRealzza || det.km !== this.dataKOMMO || det.previo !== this.medicionPrevio) {
      det = this.medicionDetector = { rz: this.dataRealzza, km: this.dataKOMMO, previo: this.medicionPrevio,
        es: detectorAtrasados([...(this.medicionPrevio || []), ...this.dataRealzza, ...this.dataKOMMO]) };
    }
    const es = det.es;
    const delDia = (r: any) => this.esMismaFecha(r['Marca temporal'], fecha.getDate(), fecha.getMonth() + 1, fecha.getFullYear());
    const rz = this.dataRealzza.filter(delDia), km = this.dataKOMMO.filter(delDia);
    const conteos = this.conteosRealzzaDia(asesores, 'REALZZA CHICLAYO', fecha, rz.filter(r => !es(r)), km.filter(r => !es(r)));
    const fuera = new Map<string, Set<string>>();   // asesor → clientes de agendamientos pasados
    [...rz, ...km].filter(es).forEach(r => {
      const a = (r['ASESOR REALZZA'] || '').toUpperCase().trim();
      if (!fuera.has(a)) fuera.set(a, new Set());
      fuera.get(a)!.add(clavesCliente(r)[0]);
    });
    return asesores.map((a, i) => ({
      atrasados: fuera.get(a.viewValue.toUpperCase().trim())?.size || 0,
      nombre: this.nombreCorto(a), completo: a.viewValue, real: conteos[i],
      laborable: estadoDiaAsesor(a.viewValue, fecha, this.horariosReglas, this.horariosCambios) === 'trabaja',
      aplica: {
        llamadas: this.ambitoAplica(a.viewValue, 'llamadas'), agenda: this.ambitoAplica(a.viewValue, 'agenda'),
        kommo: this.ambitoAplica(a.viewValue, 'kommo'), market: this.ambitoAplica(a.viewValue, 'market'),
      },
    }));
  };

  // Ámbitos que NO aplican a un asesor (no maneja esa herramienta) — no tienen meta ni
  // cuentan para "cumplió todos". Ernesto (Chiclayo) no maneja KOMMO.
  private ambitoAplica(asesor: string, k: AmbitoRz): boolean {
    return k !== 'kommo' || manejaKommo(asesor);
  }
  /** Asesores con días laborables a los que aplica el ámbito (denominador de los chips). */
  aplicanA(t: TiendaObjetivo, k: AmbitoRz): number {
    return t.filas.filter(r => r.dias > 0 && r.celdas[k].aplica).length;
  }

  claseObjetivo(c: CeldaObjetivo): string {
    if (!c.aplica || c.meta <= 0) return 'obj-na';
    return c.cumple ? 'obj-ok' : c.pct >= 0.7 ? 'obj-medio' : 'obj-bajo';
  }

  conteoActivos(t: TiendaObjetivo): number { return t.filas.filter(r => r.dias > 0).length; }

  exportarReporte(): void {
    const wb = XLSX.utils.book_new();
    this.reporte.forEach(t => {
      const rows = t.filas.map(r => {
        const o: any = { 'ASESOR': r.completo, 'DÍAS LABORABLES': r.dias };
        if (t.key === 'REALZZA') o['DESCANSOS'] = r.descansos;
        this.ambitosRz.forEach(a => {
          const c = r.celdas[a.k];
          o[`${a.t.toUpperCase()} REAL`] = c.real;
          o[`${a.t.toUpperCase()} META`] = c.meta;
          o[`${a.t.toUpperCase()} %`] = Math.round(c.pct * 100);
          o[`${a.t.toUpperCase()} DÍAS OK`] = c.diasOk;
          o[`${a.t.toUpperCase()} CUMPLIÓ`] = !c.aplica ? 'NO APLICA' : c.meta > 0 ? (c.cumple ? 'SI' : 'NO') : '—';
        });
        o['ÁMBITOS CUMPLIDOS'] = `${r.cumplidos}/${r.aplicables}`;
        return o;
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), t.nombre.replace('REALZZA ', 'RZ ').slice(0, 31));
    });
    XLSX.writeFile(wb, `objetivos_realzza_${this.reportePeriodo.slice(0, 10).replace(/\//g, '-')}.xlsx`);
  }

  /** Agrega META_PCT (TOTAL de la fila ÷ meta diaria) a cada fila, para pintarla en semáforo. */
  private conMetaPct(filas: any[], meta: number): any[] {
    return filas.map(f => ({ ...f, 'META_PCT': meta > 0 ? (f['TOTAL'] || 0) / meta : 0 }));
  }

  /** Mapea los bloques a los campos "globales" que usan las tarjetas KPI, el reporte de
   *  y los gráficos — para no tocar esa lógica, que no depende del combo de tienda. */
  private sincronizarCamposLegado(): void {
    const call = this.bloques.find(b => b.key === 'CALL');
    const realzza = this.bloques.filter(b => b.key !== 'CALL');

    this.dataContactabilidadCall = call?.contactabilidad ?? [];
    this.dataContactabilidadRealzza = realzza.flatMap(b => b.contactabilidad);
    this.dataContactabilidadKOMMOCall = call?.kommo ?? [];
    this.dataContactabilidadKOMMOCallMarket = call?.market ?? [];
    this.dataContactabilidadKOMMORealzza = realzza.flatMap(b => b.kommo);
    this.dataContactabilidadKOMMORealzzaMarket = realzza.flatMap(b => b.market);

    this.dataContactabilidad = [...this.dataContactabilidadCall, ...this.dataContactabilidadRealzza];

    // % global final = sobre el total de las 4 tablas KOMMO (igual que antes).
    const totalKommo = [
      ...this.dataContactabilidadKOMMOCall, ...this.dataContactabilidadKOMMOCallMarket,
      ...this.dataContactabilidadKOMMORealzza, ...this.dataContactabilidadKOMMORealzzaMarket,
    ];
    const c = totalKommo.reduce((a, r) => a + (r['CONTACTO'] || 0), 0);
    const t = totalKommo.reduce((a, r) => a + (r['TOTAL'] || 0), 0);
    this.porcentajeTotalContactabilidad = t > 0 ? Math.round((c / t) * 100) : 0;
  }

  private procesarContactabilidad(dataSource: any[], listaAsesores: any[], nombreColumnaAsesor: string, dedupePorDni = false): any[] {
    const fechaSeleccionada = this.obtenerFechaSeleccionada();
    if (!fechaSeleccionada) return [];

    const { dia, mes, anio } = fechaSeleccionada;
    const resultado: any[] = [];

    listaAsesores.forEach(asesor => {
      const registrosAsesor = dataSource.filter(item =>
        item[nombreColumnaAsesor]?.toUpperCase().trim() === asesor.viewValue.toUpperCase().trim() &&
        this.esMismaFecha(item['Marca temporal'], dia, mes, anio)
      );

      let contacto = 0, cortaLlamada = 0, noContacto = 0;

      if (dedupePorDni) {
        // Gestiones REALES: 1 registro por DNI aunque tenga varios teléfonos
        // gestionados. El estado del DNI = mejor resultado entre sus gestiones
        // (CONTACTO > CORTA LLAMADA > NO CONTACTO).
        const porDni = new Map<string, string>();
        registrosAsesor.forEach((r, i) => {
          const cat = this.categoriaContacto(r);
          if (!cat) return;
          const dni = this.soloDigitos(r['DNI CLIENTE']);
          const clave = dni ? `dni:${dni}` : `row:${i}`;   // sin DNI → cuenta individual
          const prev = porDni.get(clave);
          if (!prev || this.rankCategoria(cat) > this.rankCategoria(prev)) porDni.set(clave, cat);
        });
        porDni.forEach(cat => {
          if (cat === 'CONTACTO') contacto++;
          else if (cat === 'CORTA') cortaLlamada++;
          else noContacto++;
        });
      } else {
        const registrosContacto = registrosAsesor.filter(r => r['ESTADO DE GESTIÓN'] === 'CONTACTO');
        cortaLlamada = registrosContacto.filter(r => r['MOTIVO NO INTERÉS'] === 'CORTA LLAMADA').length;
        contacto = registrosContacto.length - cortaLlamada;
        noContacto = registrosAsesor.filter(r => r['ESTADO DE GESTIÓN'] === 'NO CONTACTO').length;
      }

      const total = contacto + cortaLlamada + noContacto;

      resultado.push({
        'ASESOR ID': asesor.value,
        [nombreColumnaAsesor]: this.nombreCorto(asesor),
        'CONTACTO': contacto,
        'CORTA LLAMADA': cortaLlamada,
        'NO CONTACTO': noContacto,
        'TOTAL': total,
        'PORCENTAJE': total > 0 ? (contacto / total) : 0
      });
    });

    return resultado;
  }

  // Categoría de contactabilidad de una fila (para contar por DNI):
  // 'CONTACTO' (contacto real), 'CORTA' (corta llamada), 'NOCONTACTO', o null (no cuenta).
  private categoriaContacto(r: any): 'CONTACTO' | 'CORTA' | 'NOCONTACTO' | null {
    const estado = r['ESTADO DE GESTIÓN'];
    if (estado === 'CONTACTO') {
      return r['MOTIVO NO INTERÉS'] === 'CORTA LLAMADA' ? 'CORTA' : 'CONTACTO';
    }
    if (estado === 'NO CONTACTO') return 'NOCONTACTO';
    return null;
  }
  // Prioridad para elegir el mejor resultado de un DNI: contacto > corta > no contacto.
  private rankCategoria(cat: string): number {
    return cat === 'CONTACTO' ? 3 : cat === 'CORTA' ? 2 : 1;
  }

  // Devuelve true si la celda de Market Place (L o R) marca SI
  private esMarketPlace(item: any, columna: string): boolean {
    const v = (item?.[columna] ?? '').toString().toUpperCase().trim();
    return v === 'SI' || v === 'SÍ';
  }

  private procesarContactabilidadKOMMO(
    dataSource: any[],
    listaAsesores: any[],
    nombreColumnaAsesor: string, // 'ASESOR CONTACT' o 'ASESOR REALZZA'
    nombreColumnaEstado: string, // 'ESTADO DE GESTIÓN' o 'ESTADO DE GESTIÓN REALZZA'
    columnaMarketPlace?: string, // 'MARKET PLACE L' o 'MARKET PLACE R' (opcional)
    soloMarketPlace: boolean = false // true => solo SI ; false => NO/vacío
  ): any[] {
    const fechaSeleccionada = this.obtenerFechaSeleccionada();
    if (!fechaSeleccionada || !dataSource) return [];

    const { dia, mes, anio } = fechaSeleccionada;
    const resultado: any[] = [];

    listaAsesores.forEach(asesor => {
      // 1. Filtrar usando las columnas específicas de este grupo
      const registrosAsesor = dataSource.filter(item => {
        const esAsesor = item[nombreColumnaAsesor]?.toUpperCase().trim() === asesor.viewValue.toUpperCase().trim();
        const esFecha = this.esMismaFecha(item['Marca temporal'], dia, mes, anio);
        if (!esAsesor || !esFecha) return false;

        // Separación KOMMO vs MARKET PLACE: SI => market; NO/vacío => kommo
        if (columnaMarketPlace) {
          const esMp = this.esMarketPlace(item, columnaMarketPlace);
          return soloMarketPlace ? esMp : !esMp;
        }
        return true;
      });

      // 2. Cálculos usando la columna de estado correspondiente (Normal o REALZZA)
      const registrosContacto = registrosAsesor.filter(r => r[nombreColumnaEstado] === 'CONTACTO');

      // El motivo de no interés parece ser el mismo para ambos según tu lista de columnas
      const cortaLlamada = registrosContacto.filter(r => r['MOTIVO NO INTERÉS'] === 'CORTA LLAMADA').length;

      const contactoEfectivo = registrosContacto.length - cortaLlamada;
      const noContacto = registrosAsesor.filter(r => r[nombreColumnaEstado] === 'NO CONTACTO').length;

      const totalGestiones = contactoEfectivo + noContacto + cortaLlamada;
      // Market Place: de esos registros (MARKET PLACE = SI), cuántos son de presupuesto
      // (MK - PRESUPUESTO = SI). Solo informativo: ya están sumados en el TOTAL.
      const presupuesto = soloMarketPlace
        ? registrosAsesor.filter(r => this.esMarketPlace(r, 'MK - PRESUPUESTO')).length : 0;

      // 3. Mapeo para el Grid
      resultado.push({
        'ASESOR ID': asesor.value,
        [nombreColumnaAsesor]: this.nombreCorto(asesor),
        'CONTACTO': contactoEfectivo,
        'NO CONTACTO': noContacto,
        'CORTA LLAMADA': cortaLlamada,
        'TOTAL': totalGestiones,
        'PRESUPUESTO': presupuesto,
      });
    });

    return resultado;
  }

  // LOGICA AGENDAMIENTOS
  // Suma agendamientos de la gestión normal + gestión KOMMO + gestión Market Place
  // (KOMMO y Market Place viven en la MISMA tabla dataKOMMO, separadas solo por la
  // columna MARKET PLACE L/R), desglosando por origen y — en Realzza — por sede/tienda.
  calcularAgendamientosCall() {
    const res = this.procesarAgendamientos(
      this.dataOriginal, this.dataKOMMO, this.asesoresCall,
      'ASESOR CONTACT', 'MARKET PLACE L', 'CALL CENTER'
    );
    this.dataAgendamientosCall = res.data;
    this.porcentajeMetaCall = res.porcentajeMeta;
  }

  calcularAgendamientosRealzza() {
    const bloques: { sede: string; asesores: { value: string; viewValue: string }[] }[] = [
      { sede: 'REALZZA CHICLAYO', asesores: this.asesoresRealzzaChiclayo },
      { sede: 'REALZZA PIURA', asesores: this.asesoresDeTienda('REALZZA PIURA') },
      { sede: 'REALZZA LIMA', asesores: this.asesoresDeTienda('REALZZA LIMA') },
    ];
    const data: any[] = [];
    bloques.forEach(b => {
      const r = this.procesarAgendamientos(
        this.dataRealzza, this.dataKOMMO, b.asesores,
        'ASESOR REALZZA', 'MARKET PLACE R', b.sede
      );
      data.push(...r.data);
    });
    this.dataAgendamientosRealzza = data;

    const total = data.reduce((acc, item) => acc + (item.AGENDAMIENTO || 0), 0);
    this.porcentajeMetaRealzza = this.metaAgendamientoEquipo > 0
      ? Math.min(Math.round((total / this.metaAgendamientoEquipo) * 100), 100) : 0;
  }

  private procesarAgendamientos(
    dataSource: any[], dataKommo: any[], listaAsesores: any[],
    nombreColumnaAsesor: string, columnaMarketPlace: string, sede: string
  ): { data: any[], porcentajeMeta: number } {
    const fechaSeleccionada = this.obtenerFechaSeleccionada();
    if (!fechaSeleccionada) return { data: [], porcentajeMeta: 0 };

    const { dia, mes, anio } = fechaSeleccionada;
    const resultado: any[] = [];

    const esAgendamiento = (item: any) =>
      this.esMismaFecha(item['Marca temporal'], dia, mes, anio) &&
      item['MOTIVO INTERÉS']?.trim() === 'CONSULTARÁ - AGENDAR PARA RESPUESTA (INTERNO)';

    listaAsesores.forEach(asesor => {
      const nombre = asesor.viewValue.toUpperCase().trim();
      const esDelAsesor = (item: any) => item[nombreColumnaAsesor]?.toUpperCase().trim() === nombre;

      const normal = (dataSource ?? []).filter(item => esDelAsesor(item) && esAgendamiento(item)).length;
      const deKommo = (dataKommo ?? []).filter(item => esDelAsesor(item) && esAgendamiento(item));
      const kommo = deKommo.filter(item => !this.esMarketPlace(item, columnaMarketPlace)).length;
      const market = deKommo.filter(item => this.esMarketPlace(item, columnaMarketPlace)).length;

      const totalAgendamientos = normal + kommo + market;
      // Realzza Chiclayo ya tiene su propia meta de agendamientos (5/día); el resto de
      // sedes (Call, Piura, Lima) sigue con la meta individual genérica hasta que se
      // les defina la suya.
      const metaIndividual = sede === 'REALZZA CHICLAYO' ? this.META_RZ_AGENDA : this.agendamientoIndividual;
      const porcentajeMeta = metaIndividual > 0
        ? Math.min((totalAgendamientos / metaIndividual), 1) : 0;

      resultado.push({
        'ASESOR ID': asesor.value,
        'ASESOR CONTACT': asesor.viewValue,
        'SEDE': sede,
        'AGENDAMIENTO': totalAgendamientos,
        'AGEND_NORMAL': normal,
        'AGEND_KOMMO': kommo,
        'AGEND_MARKET': market,
        'META': porcentajeMeta
      });
    });

    const total = resultado.reduce((acc, item) => acc + (item.AGENDAMIENTO || 0), 0);
    const porcentajeMeta = this.metaAgendamientoEquipo > 0
      ? Math.min(Math.round((total / this.metaAgendamientoEquipo) * 100), 100) : 0;

    return { data: resultado, porcentajeMeta };
  }

  // LOGICA DERIVACIONES
  calcularDerivacionesCall() {
    const res = this.procesarDerivaciones(this.dataOriginal, this.asesoresCall, 'ASESOR CONTACT');
    this.dataDerivacionesCall = res.data;
    this.porcentajeMetaDerivacionCall = res.porcentajeMeta;
    this.combinarDerivacionesGlobales();
  }

  calcularDerivacionesRealzza() {
    const res = this.procesarDerivaciones(this.dataRealzza, this.asesoresRealzza, 'ASESOR REALZZA');
    this.dataDerivacionesRealzza = res.data;
    this.porcentajeMetaDerivacionRealzza = res.porcentajeMeta;
    this.combinarDerivacionesGlobales();
  }

  combinarDerivacionesGlobales() {
    this.dataDerivaciones = [...this.dataDerivacionesCall, ...this.dataDerivacionesRealzza];
  }

  private procesarDerivaciones(dataSource: any[], listaAsesores: any[], nombreColumnaAsesor: string): { data: any[], porcentajeMeta: number } {
    const fechaSeleccionada = this.obtenerFechaSeleccionada();
    if (!fechaSeleccionada) return { data: [], porcentajeMeta: 0 };

    const { dia, mes, anio } = fechaSeleccionada;
    const motivosValidos = [
      'VENTA DERIVADA PARA CIERRE A SEDE',
      'VISITARÁ TIENDA',
      'SE ENVIÓ A ASESOR VISITA A DOMICILIO'
    ];

    const resultado: any[] = [];

    listaAsesores.forEach(asesor => {
      const registrosAsesor = dataSource.filter(item => {
        const esAsesor = item[nombreColumnaAsesor]?.toUpperCase().trim() === asesor.viewValue.toUpperCase().trim();
        const esFecha = this.esMismaFecha(item['Marca temporal'], dia, mes, anio);
        const motivoItem = item['MOTIVO INTERÉS']?.toUpperCase().trim();
        const esMotivoValido = motivosValidos.includes(motivoItem);

        return esAsesor && esFecha && esMotivoValido;
      });

      const totalDerivaciones = registrosAsesor.length;
      const porcentajeMeta = this.derivacionesIndividual > 0
        ? Math.min((totalDerivaciones / this.derivacionesIndividual), 1) : 0;

      resultado.push({
        'ASESOR ID': asesor.value,
        'ASESOR CONTACT': asesor.viewValue,
        'DERIVACION': totalDerivaciones,
        'META': porcentajeMeta
      });
    });

    const total = resultado.reduce((acc, item) => acc + (item.DERIVACION || 0), 0);
    const porcentajeMeta = this.metaDerivacionEquipo > 0
      ? Math.min(Math.round((total / this.metaDerivacionEquipo) * 100), 100) : 0;

    return { data: resultado, porcentajeMeta };
  }

  private soloDigitos(v: any): string {
    return (v ?? '').toString().replace(/\D/g, '');
  }

  // TIMERS
  limpiarTimers() {
    if (this.intervaloCincoMin) clearInterval(this.intervaloCincoMin);
    this.intervaloCincoMin = null;
  }

  programarActualizacionCadaCincoMinutos() {
    if (this.intervaloCincoMin) clearInterval(this.intervaloCincoMin);
    this.intervaloCincoMin = setInterval(() => this.actualizacionAutomatica(), 5 * 60 * 1000);
  }

  /** Nombre corto del asesor para mostrar en la tabla (p. ej. "Yudith"). */
  protected getNombreCorto(nombreCompleto: string): string {
    const normalizado = nombreCompleto.trim().toUpperCase();
    if (normalizado === "RIVAS PURISACA KAREN YUDITH") return "Yudith";
    if (normalizado === "BONILLA CHUMACERO VILMA ROSSMERY") return "Rosmery";
    const partes = normalizado.split(" ");
    if (partes.length > 1) return this.capitalize(partes[2] ?? partes[0]);
    return this.capitalize(partes[0]);
  }

  private capitalize(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
  }

  private obtenerFechaSeleccionada(): { dia: number; mes: number; anio: number } | null {
    if (this.fechaOverride) return this.fechaOverride;
    const fecha: Date = this.formCierreGestion.value.fechaGestion;
    if (!fecha) return null;
    return { dia: fecha.getDate(), mes: fecha.getMonth() + 1, anio: fecha.getFullYear() };
  }

  private esMismaFecha(marcaTemporal: string, dia: number, mes: number, anio: number): boolean {
    if (!marcaTemporal || !marcaTemporal.includes('/')) return false;
    const [diaStr, mesStr, anioStr] = marcaTemporal.split(' ')[0].split('/');
    return parseInt(diaStr, 10) === dia && parseInt(mesStr, 10) === mes && parseInt(anioStr, 10) === anio;
  }

  esMismaFecha2(timestamp: string, dia: number, mes: number, anio: number): boolean {
    if (!timestamp) return false;
    const [fechaStr] = timestamp.split(' ');
    const [m, d, y] = fechaStr.split('/').map(Number);
    return d === dia && m === mes && y === anio;
  }

  // GRAFICOS Y HELPERS
  generarGraficoAreasFiltrado() {
    const fecha = this.obtenerFechaSeleccionada();
    if (!fecha) { this.chartAreas = []; return; }
    const areasMap = new Map<string, number>();
    this.dataPostVenta
      .filter(item => this.esMismaFecha2(item['Timestamp'], fecha.dia, fecha.mes, fecha.anio))
      .forEach(item => {
        const area = (item["AREA CORRESPONDIENTE"] || "").toString().trim();
        if (area) areasMap.set(area, (areasMap.get(area) || 0) + 1);
      });
    this.chartAreas = Array.from(areasMap, ([area, cantidad]) => ({ area, cantidad }));
  }

  generarGraficoEstadoGestionFiltrado() {
    const f = this.obtenerFechaSeleccionada();
    if (!f) { this.chartEstadoGestion = []; return; }
    let contacto = 0, noContacto = 0;
    this.dataPostVenta
      .filter(item => this.esMismaFecha2(item['Timestamp'], f.dia, f.mes, f.anio))
      .forEach(item => {
        const estado = (item["ESTADO DE GESTIÓN"] || "").toString().trim().toUpperCase();
        if (estado === "CONTACTO") contacto++; else if (estado === "NO CONTACTO") noContacto++;
      });
    this.chartEstadoGestion = [{ tipo: "CONTACTO", cantidad: contacto }, { tipo: "NO CONTACTO", cantidad: noContacto }];
  }

  generarGraficoConformidadFiltrado() {
    const f = this.obtenerFechaSeleccionada();
    if (!f) { this.chartConformidad = []; return; }
    let conforme = 0, noConforme = 0;
    this.dataPostVenta
      .filter(item => this.esMismaFecha2(item['Timestamp'], f.dia, f.mes, f.anio))
      .forEach(item => {
        const c = (item["CONFORMIDAD CLIENTE"] || "").toString().trim().toUpperCase();
        if (c === "CONFORME") conforme++; else if (c === "NO CONFORME") noConforme++;
      });
    this.chartConformidad = [{ tipo: "CONFORME", cantidad: conforme }, { tipo: "NO CONFORME", cantidad: noConforme }];
  }

  generarGraficoSatisfaccionFiltrado() {
    const f = this.obtenerFechaSeleccionada();
    if (!f) { this.chartSatisfaccion = []; return; }
    const datos: any[] = [];
    this.dataPostVenta
      .filter(item => this.esMismaFecha2(item['Timestamp'], f.dia, f.mes, f.anio))
      .forEach((item, index) => {
        const nivel = parseFloat(item["NIVEL SATISFACCIÓN"]);
        if (!isNaN(nivel)) datos.push({ indice: index + 1, nivel });
      });
    this.chartSatisfaccion = datos;
  }

  procesarDatosPostVentaFiltrada(): void {
    const f = this.obtenerFechaSeleccionada();
    if (!f) { this.dataResumen = []; return; }
    let contacto = 0, noContacto = 0, conforme = 0, noConforme = 0;
    const areasMap = new Map<string, number>();
    const satisfacciones: number[] = [];
    this.dataPostVenta.filter(item => this.esMismaFecha2(item['Timestamp'], f.dia, f.mes, f.anio)).forEach(item => {
      const estado = (item["ESTADO DE GESTIÓN"] || "").toString().trim().toUpperCase();
      if (estado === "CONTACTO") contacto++; else if (estado === "NO CONTACTO") noContacto++;
      const conf = (item["CONFORMIDAD CLIENTE"] || "").toString().trim().toUpperCase();
      if (conf === "CONFORME") conforme++; else if (conf === "NO CONFORME") noConforme++;
      const area = (item["AREA CORRESPONDIENTE"] || "").toString().trim();
      if (area) areasMap.set(area, (areasMap.get(area) || 0) + 1);
      const sat = parseFloat(item["NIVEL SATISFACCIÓN"]);
      if (!isNaN(sat)) satisfacciones.push(sat);
    });
    const promedioSatisf = satisfacciones.length > 0 ? (satisfacciones.reduce((a, b) => a + b, 0) / satisfacciones.length).toFixed(1) : "0";
    const totalAreasValidas = Array.from(areasMap.values()).reduce((a, b) => a + b, 0);
    const areaPrincipal = Array.from(areasMap.entries()).sort((a, b) => b[1] - a[1])[0] || ["-", 0];
    this.dataResumen = [{ contacto, noContacto, conforme, noConforme, area: areaPrincipal[0], porcentajeArea: totalAreasValidas > 0 ? ((areaPrincipal[1] / totalAreasValidas) * 100).toFixed(0) : "0", satisfaccion: promedioSatisf }];
  }

  totalGestionesPorSedeYTipoCliente() {
    const f = this.obtenerFechaSeleccionada();
    if (!f) { this.dataGestionPorSedeYCliente = []; return; }
    const resultado: any[] = [];
    const sedesUnicas = Array.from(new Set(this.dataOriginal.map(item => item['SEDE']?.toUpperCase().trim()))).filter(s => s);
    sedesUnicas.forEach(sede => {
      const registrosSede = this.dataOriginal.filter(item => item['SEDE']?.toUpperCase().trim() === sede && this.esMismaFecha(item['Marca temporal'], f.dia, f.mes, f.anio));
      if (registrosSede.length > 0) {
        const fila: any = { SEDE: sede, VIGENTE: 0, "NO VIGENTE": 0, BRILLA: 0, EFECTIVA: 0, DORMIDO: 0, NUEVO: 0, CANCELADO: 0, "LOVER A": 0, "LOVER B": 0, REENGANCHE: 0, TOTAL: 0 };
        registrosSede.forEach(item => {
          const tipo = item['TIPO DE CLIENTE']?.toUpperCase().trim();
          if (fila.hasOwnProperty(tipo)) fila[tipo]++;
          fila.TOTAL++;
        });
        resultado.push(fila);
      }
    });
    this.dataGestionPorSedeYCliente = resultado;
  }

  totalGestionesPorAsesorYTipoCliente() { /* Omitido por ahora */ }

  graficoData() {
    this.totalContactados = this.dataContactabilidad.reduce((acc, val) => acc + (val.CONTACTO || 0), 0);
    this.totalGestiones = this.dataContactabilidad.reduce((acc, val) => acc + (val.TOTAL || 0), 0);
    this.totalContactadosCall = this.dataContactabilidadCall.reduce((acc, val) => acc + (val.CONTACTO || 0), 0);
    this.totalContactadosRealzza = this.dataContactabilidadRealzza.reduce((acc, val) => acc + (val.CONTACTO || 0), 0);

    const agendCall = this.dataAgendamientosCall.reduce((acc, val) => acc + (val.AGENDAMIENTO || 0), 0);
    const agendRealzza = this.dataAgendamientosRealzza.reduce((acc, val) => acc + (val.AGENDAMIENTO || 0), 0);
    const totalAgend = agendCall + agendRealzza;
    this.totalAgendamientosCall = agendCall;
    this.totalAgendamientosRealzza = agendRealzza;
    this.totalAgendamientos = totalAgend;
    this.porcentajeAgendamientoTotal = this.metaAgendamientoEquipo > 0
      ? Math.min(Math.round((totalAgend / this.metaAgendamientoEquipo) * 100), 100) : 0;

    const totalDeriv = this.dataDerivaciones.reduce((acc, val) => acc + (val.DERIVACION || 0), 0);
    this.totalDerivaciones = totalDeriv;
    this.totalDerivacionesCall = this.dataDerivacionesCall.reduce((acc, val) => acc + (val.DERIVACION || 0), 0);
    this.totalDerivacionesRealzza = this.dataDerivacionesRealzza.reduce((acc, val) => acc + (val.DERIVACION || 0), 0);
    this.porcentajeDerivacionTotal = this.metaDerivacionEquipo > 0
      ? Math.min(Math.round((totalDeriv / this.metaDerivacionEquipo) * 100), 100) : 0;

    this.totalInteresados = totalAgend + totalDeriv;

    this.dataGrafico = [
      { categoria: 'CONTACTADOS', valor: this.totalContactados, color: '#76d945' },
      { categoria: 'INTERESADOS', valor: this.totalInteresados, color: '#c6ce00' },
      { categoria: 'DERIVADOS', valor: this.totalDerivaciones, color: '#734222' }
    ];
  }

  onChartInit(e: any) {
    const chartInstance = e.component;
    chartInstance.option('customizePoint', (pointInfo: any) => ({ color: pointInfo.data.color }));
    chartInstance.refresh();
  }

  get tituloGrafico(): string { return `GESTIÓN DIARIA - ${this.formCierreGestion.controls['fechaGestion'].value.toLocaleDateString()}`; }
  get tituloGraficoVentasDiarias(): string { return `VENTA DIARIA - SEMANAL`; }

  // 🔹🔹🔹 LÓGICA DE IMPORTACIÓN Y FILTRADO (AQUÍ ESTÁ EL CAMBIO SOLICITADO) 🔹🔹🔹
  importar(event: any): void {
    const file = event.target.files[0];
    if (!file) return;

    const fechaFiltro = this.formCierreGestion.get('fechaGestion')?.value;
    if (!fechaFiltro) {
      alert("Por favor selecciona una fecha de gestión primero.");
      return;
    }
    const mesFiltro = fechaFiltro.getMonth(); // 0-11
    const anioFiltro = fechaFiltro.getFullYear();

    const reader = new FileReader();
    reader.onload = (e: any) => {
      const data = new Uint8Array(e.target.result);
      const workbook: XLSX.WorkBook = XLSX.read(data, { type: 'array' });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const jsonData = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

      const ventasTotales = jsonData.map((row: any) => {
        const fechaVenta = this.getFechaJS(row['FECHAVENTA']);
        const monto = this.parseNumber(row['MontoConsolidado']);

        // Identificar Equipo y Sede
        const codigoAsesor = (row['AsesorVenta'] || '').toString().trim();
        const vendedorNombre = (row['Vendedor'] || '').toString().trim().toUpperCase(); // Columna Realzza
        const sede = (row['Sede'] || '').toString().trim().toUpperCase(); // 🔹 Capturamos la Sede

        let equipo = 'DESCONOCIDO';
        let nombreMostrar = 'Desconocido';

        // A) Validar Call Center
        const foundCall = this.asesoresCall.find(a => a.value === codigoAsesor);
        if (foundCall) {
          equipo = 'CALL';
          nombreMostrar = foundCall.viewValue;
        }
        // B) Validar Realzza
        else {
          const foundRealzza = this.asesoresRealzza.find(a => a.viewValue.toUpperCase() === vendedorNombre);
          if (foundRealzza) {
            equipo = 'REALZZA';
            nombreMostrar = foundRealzza.viewValue;
          }
        }

        return {
          IDVENTA: row['IDVENTA'],
          FECHAVENTA: fechaVenta,
          MontoConsolidado: monto,
          Equipo: equipo,
          Sede: sede, // 🔹 Guardamos la sede para el filtro posterior
          AsesorVenta: nombreMostrar
        };
      });

      // 3. FILTRADO: MES + EQUIPO + (REALZZA SOLO TIENDA)
      this.filtroVentas = ventasTotales.filter(v => {
        const esMesCorrecto = v.FECHAVENTA.getMonth() === mesFiltro && v.FECHAVENTA.getFullYear() === anioFiltro;

        if (!esMesCorrecto) return false;

        // 🔹 Lógica específica para Realzza: Solo "SEDE REALZZA STORE"
        if (v.Equipo === 'REALZZA') {
          return v.Sede === 'SEDE REALZZA STORE';
        }

        // Para Call Center o cualquier otro, pasa normal si es CALL
        return v.Equipo === 'CALL';
      });

      // 4. EJECUTAR CALCULOS
      this.generarChartData();
      this.calculosProyeccion();
      this.generarChartMontoPorDia();
      this.generarTablaOperacionesPorDiaMesActual();
    };

    reader.readAsArrayBuffer(file);
  }

  calculosProyeccion(): void {
    const fechaFiltro = this.formCierreGestion.get('fechaGestion')?.value || new Date();
    const hoy = new Date();
    const diasMesActual = new Date(fechaFiltro.getFullYear(), fechaFiltro.getMonth() + 1, 0).getDate();

    const esMesActual = (fechaFiltro.getMonth() === hoy.getMonth() && fechaFiltro.getFullYear() === hoy.getFullYear());
    const diasTranscurridos = esMesActual ? Math.max(hoy.getDate() - 1, 1) : diasMesActual;

    const ventasCall = this.filtroVentas.filter(v => v.Equipo === 'CALL');
    const ventasRealzza = this.filtroVentas.filter(v => v.Equipo === 'REALZZA');

    this.ventasCallCount = ventasCall.length;
    this.montoCall = Math.round(ventasCall.reduce((sum, v) => sum + v.MontoConsolidado, 0));
    const diarioCall = diasTranscurridos > 0 ? this.montoCall / diasTranscurridos : 0;
    this.proyeccionCall = Math.round(diarioCall * diasMesActual);

    this.ticketCall = this.ventasCallCount > 0 ? Math.round(this.montoCall / this.ventasCallCount) : 0;

    this.ventasRealzzaCount = ventasRealzza.length;
    this.montoRealzza = Math.round(ventasRealzza.reduce((sum, v) => sum + v.MontoConsolidado, 0));
    const diarioRealzza = diasTranscurridos > 0 ? this.montoRealzza / diasTranscurridos : 0;
    this.proyeccionRealzza = Math.round(diarioRealzza * diasMesActual);

    this.ticketRealzza = this.ventasRealzzaCount > 0 ? Math.round(this.montoRealzza / this.ventasRealzzaCount) : 0;

    this.totalVentas = this.ventasCallCount + this.ventasRealzzaCount;
    this.totalMontoVentas = this.montoCall + this.montoRealzza;

    this.ticket = this.totalVentas ? Math.round(this.totalMontoVentas / this.totalVentas) : 0;
    this.proyeccion = this.proyeccionCall + this.proyeccionRealzza;
  }

  generarChartData(): void {
    const agrupado = new Map<string, { monto: number, equipo: string }>();

    for (const venta of this.filtroVentas) {
      const asesor = venta.AsesorVenta;
      const monto = venta.MontoConsolidado;
      const equipo = venta.Equipo;

      if (agrupado.has(asesor)) {
        const current = agrupado.get(asesor)!;
        current.monto += monto;
      } else {
        agrupado.set(asesor, { monto, equipo });
      }
    }

    // 🔹 FILTRO PARA EL GRÁFICO: Solo mostrar si MontoTotal > 0
    this.chartData = Array.from(agrupado, ([AsesorVenta, data]) => ({
      AsesorVenta,
      MontoTotal: Math.round(data.monto),
      Color: data.equipo === 'CALL' ? '#1e3a8a' : '#f59e0b'
    }))
      .filter(item => item.MontoTotal > 0) // <--- ESTO OCULTA LOS CEROS
      .sort((a, b) => b.MontoTotal - a.MontoTotal);
  }

  generarChartMontoPorDia(): void {
    const diasSemana = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    const mapaDias = new Map<string, { call: number, realzza: number }>();

    diasSemana.forEach(d => mapaDias.set(d, { call: 0, realzza: 0 }));

    for (const venta of this.filtroVentas) {
      const fecha = new Date(venta.FECHAVENTA);
      const diaTexto = diasSemana[fecha.getDay()];
      const monto = venta.MontoConsolidado;

      const current = mapaDias.get(diaTexto)!;
      if (venta.Equipo === 'CALL') current.call += monto;
      if (venta.Equipo === 'REALZZA') current.realzza += monto;
    }

    this.chartPorDia = diasSemana.map(dia => ({
      Dia: dia,
      MontoCall: Math.round(mapaDias.get(dia)!.call),
      MontoRealzza: Math.round(mapaDias.get(dia)!.realzza)
    }));
  }

  customizeTooltipVentas(arg: any) {
    return {
      text: `${arg.seriesName}: S/. ${arg.valueText}`
    };
  }

  getFechaJS(excelDate: any): Date {
    if (typeof excelDate === 'number') {
      const utc_days = Math.floor(excelDate - 25569);
      const utc_value = utc_days * 86400 * 1000;
      const date_info = new Date(utc_value);
      return new Date(date_info.getUTCFullYear(), date_info.getUTCMonth(), date_info.getUTCDate());
    }
    const parsed = new Date(excelDate);
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }

  parseNumber(value: any): number {
    return typeof value === 'string' ? Number(value.replace(',', '').replace(/[^0-9.]/g, '')) || 0 : value || 0;
  }

  generarTablaOperacionesPorDiaMesActual(): void {
    if (!this.filtroVentas || this.filtroVentas.length === 0) {
      this.operacionesPorDiaMesActual = [];
      this.columnasDiasMes = [];
      return;
    }

    const fechas = this.filtroVentas.map(v => new Date(v.FECHAVENTA));
    const fechaInicio = new Date(Math.min(...fechas.map(f => f.getTime())));
    const fechaFin = new Date(Math.max(...fechas.map(f => f.getTime())));

    fechaInicio.setHours(0, 0, 0, 0);
    fechaFin.setHours(23, 59, 59, 999);

    const dias: string[] = [];
    let cursor = new Date(fechaInicio);
    while (cursor <= fechaFin) {
      const diaNumero = cursor.getDate().toString();
      dias.push(diaNumero);
      cursor.setDate(cursor.getDate() + 1);
    }
    this.columnasDiasMes = dias;

    const codigosAsesores = [...new Set(this.filtroVentas.map(v => v.AsesorVenta))];

    const tabla: any[] = codigosAsesores.map(codigo => {
      const asesorObj = this.asesoresCall.find(a => a.value === codigo) || this.asesoresRealzza.find(a => a.value === codigo);
      const nombreAsesor = asesorObj ? asesorObj.viewValue : codigo;
      const fila: any = { Asesor: nombreAsesor };

      dias.forEach(dia => {
        const count = this.filtroVentas.filter(v => {
          const f = new Date(v.FECHAVENTA);
          // Ojo: Aquí comparamos contra el nombre 'AsesorVenta' que ya procesamos en el filtro, no el código original
          return v.AsesorVenta === nombreAsesor &&
            f.getDate().toString() === dia &&
            f.getMonth() === fechaInicio.getMonth() &&
            f.getFullYear() === fechaInicio.getFullYear();
        }).length;
        fila[dia] = count;
      });
      return fila;
    });
    this.operacionesPorDiaMesActual = tabla;
  }

  totalDerivacionesPorSede(): void {
    const fechaSeleccionada = this.obtenerFechaSeleccionada();
    if (!fechaSeleccionada) { this.dataDerivacionesXSEDE = []; return; }
    const { dia, mes, anio } = fechaSeleccionada;
    const motivosValidos = ['venta derivada para cierre a sede', 'visitará tienda', 'se envió a asesor visita a domicilio'];
    const resultado: any[] = [];
    const sedesUnicas = Array.from(new Set(this.dataOriginal.map(item => item['SEDE']?.toUpperCase().trim()))).filter(s => s);

    sedesUnicas.forEach(sede => {
      const registrosSede = this.dataOriginal.filter(item => {
        const motivo = (item['MOTIVO INTERÉS'] || "").toString().trim().toLowerCase();
        return (
          item['SEDE']?.toUpperCase().trim() === sede &&
          this.esMismaFecha(item['Marca temporal'], dia, mes, anio) &&
          motivosValidos.includes(motivo)
        );
      });
      const totalDerivaciones = registrosSede.length;
      if (totalDerivaciones > 0) {
        resultado.push({ SEDE: sede, DERIVACIONES: totalDerivaciones });
      }
    });
    this.dataDerivacionesXSEDE = resultado;
  }

  totalGestionesPorAsesorYTipo() {
    const f = this.obtenerFechaSeleccionada();
    if (!f) {
      this.dataGestionPorAsesorYTipoCliente = [];
      return;
    }

    // 1. Combinar fuentes (usamos ambas porque un asesor de Call podría aparecer en dataRealzza por error o cruce)
    const dataCombinada = [...this.dataOriginal, ...this.dataRealzza];

    // 2. Filtrar por la fecha seleccionada
    const registrosDelDia = dataCombinada.filter(item =>
      this.esMismaFecha(item['Marca temporal'], f.dia, f.mes, f.anio)
    );

    // 3. Crear un Set de nombres de asesores de Call Center para búsqueda rápida
    const nombresAsesoresCall = new Set(this.asesoresCall.map(a => a.viewValue.toUpperCase().trim()));

    // 4. Identificar Tipos de Cliente únicos (solo de los registros que pertenecen a Call Center)
    const tiposSet = new Set<string>();
    registrosDelDia.forEach(item => {
      const nombreAsesor = (item['ASESOR CONTACT'] || item['ASESOR REALZZA'] || '').toUpperCase().trim();
      if (nombresAsesoresCall.has(nombreAsesor)) {
        const tipo = item['TIPO DE CLIENTE']?.toUpperCase().trim();
        if (tipo) tiposSet.add(tipo);
      }
    });
    this.columnasTiposCliente = Array.from(tiposSet).sort();

    // 5. Agrupar por Asesor (Solo Leoncito)
    const agrupadoPorAsesor = new Map<string, any>();

    registrosDelDia.forEach(item => {
      const nombreAsesor = (item['ASESOR CONTACT'] || item['ASESOR REALZZA'] || '').toUpperCase().trim();

      // 🔹 FILTRO CLAVE: Solo si el asesor está en la lista de Call Center
      if (nombresAsesoresCall.has(nombreAsesor)) {
        const tipoCliente = item['TIPO DE CLIENTE']?.toUpperCase().trim();

        if (!agrupadoPorAsesor.has(nombreAsesor)) {
          const nuevaFila: any = { Asesor: nombreAsesor, TOTAL_GENERAL: 0 };
          this.columnasTiposCliente.forEach(tipo => nuevaFila[tipo] = 0);
          agrupadoPorAsesor.set(nombreAsesor, nuevaFila);
        }

        const fila = agrupadoPorAsesor.get(nombreAsesor);
        if (tipoCliente && this.columnasTiposCliente.includes(tipoCliente)) {
          fila[tipoCliente]++;
          fila.TOTAL_GENERAL++;
        }
      }
    });

    this.dataGestionPorAsesorYTipoCliente = Array.from(agrupadoPorAsesor.values())
      .sort((a, b) => b.TOTAL_GENERAL - a.TOTAL_GENERAL);
  }

  getSemanaISO(date: Date): string { return ''; }
  generarOperacionesScheduler(): void { }
  generarTotalesScheduler(): void { }
  getAsesorColor(asesor: string): string { return '#000'; }
  onMouseLeave(e?: MouseEvent) { this.scheduler.instance.hideAppointmentTooltip(); }
  onMouseEnter(e: any, model: any) { }

  // El tema global (styles.css) pinta las celdas de grilla con `!important`
  // (fondo blanco / F4F9FF en filas alternadas), así que un simple
  // `style.backgroundColor = ...` nunca se ve: queda tapado por ese !important.
  // Hay que fijar el color con la MISMA prioridad para que gane.
  private pintarCelda(el: HTMLElement, bg: string, fg: string): void {
    el.style.setProperty('background-color', bg, 'important');
    el.style.setProperty('color', fg, 'important');
  }

  onCellPrepared(e: any) {
    if (e.rowType === 'header') {
      e.cellElement.style.padding = '8px';
      e.cellElement.style.backgroundColor = '#293964';
      e.cellElement.style.color = 'white';
      e.cellElement.style.textAlign = 'center';
      e.cellElement.style.fontWeight = 'bold';
      e.cellElement.style.whiteSpace = 'normal';
      e.cellElement.style.height = 'auto';
      e.cellElement.style.border = '1.5px solid black';
    }
    if (e.rowType === 'data') {
      e.cellElement.style.border = '1px solid #ccc';
      e.cellElement.style.textAlign = 'center';
      e.cellElement.style.fontWeight = 'bold';
      if (e.column?.dataField === 'PORCENTAJE') {
        const valor = e.value * 100
        if (valor > 85) { this.pintarCelda(e.cellElement, '#4CAF50', 'black'); }
        else if (valor >= 50 && valor <= 85) { this.pintarCelda(e.cellElement, '#FFEB3B', 'black'); }
        else if (valor < 50) { this.pintarCelda(e.cellElement, '#d68e3bff', 'black'); }
      }
      // Cumplimiento de meta diaria (Realzza Chiclayo): verde cumplido, naranja intermedio, rojo falta.
      if (e.column?.dataField === 'META_PCT' && e.value === null) {
        e.cellElement.textContent = 'No aplica';
        e.cellElement.style.color = '#64748B';
      } else if (e.column?.dataField === 'GESTION_MES') {
        // Gestión del mes (llave 90 %): mismo corte que Evaluación de Vendedores.
        if (e.value == null) { e.cellElement.textContent = '—'; e.cellElement.style.color = '#64748B'; }
        else {
          e.cellElement.textContent = `${Math.floor(e.value * 100 + 1e-6)}%`;
          if (e.value >= 0.9 - 1e-9) this.pintarCelda(e.cellElement, '#4CAF50', 'black');
          else if (e.value >= 0.7) this.pintarCelda(e.cellElement, '#FFEB3B', 'black');
          else this.pintarCelda(e.cellElement, '#d68e3bff', 'black');
        }
      } else if (e.column?.dataField === 'META_PCT') {
        const valor = (e.value ?? 0) * 100;
        if (valor >= 100) { this.pintarCelda(e.cellElement, '#4CAF50', 'white'); }
        else if (valor >= 50) { this.pintarCelda(e.cellElement, '#FFA726', 'black'); }
        else { this.pintarCelda(e.cellElement, '#E53935', 'white'); }
      }
    }
    // Mismo semáforo en la fila de TOTAL (promedio del equipo) de % META.
    if (e.rowType === 'totalFooter' && e.column?.dataField === 'META_PCT') {
      const item = e.summaryItems?.find((s: any) => s.summaryType === 'avg');
      const valor = item ? (item.value ?? 0) * 100 : null;
      if (valor !== null) {
        e.cellElement.style.textAlign = 'center';
        e.cellElement.style.fontWeight = 'bold';
        if (valor >= 100) { this.pintarCelda(e.cellElement, '#4CAF50', 'white'); }
        else if (valor >= 50) { this.pintarCelda(e.cellElement, '#FFA726', 'black'); }
        else { this.pintarCelda(e.cellElement, '#E53935', 'white'); }
      }
    }
    if (e.column?.dataField === 'META') {
      const valor = e.value * 100;
      if (valor > 85) { e.cellElement.style.backgroundColor = '#4CAF50'; e.cellElement.style.color = 'black'; }
      else if (valor >= 50 && valor <= 85) { e.cellElement.style.backgroundColor = '#FFEB3B'; e.cellElement.style.color = 'black'; }
      else if (valor < 50) { e.cellElement.style.backgroundColor = '#d68e3bff'; e.cellElement.style.color = 'black'; }
    }
  }

  onCellPreparedVA(e: any) {
    if (e.rowType === 'header') {
      e.cellElement.style.padding = "8px";
      e.cellElement.style.backgroundColor = "#293964";
      e.cellElement.style.color = "white";
      e.cellElement.style.textAlign = "center";
      e.cellElement.style.fontWeight = "bold";
      e.cellElement.style.height = "auto";
      e.cellElement.style.borderWidth = "1.5px";
      e.cellElement.style.borderColor = "black";
    }
    if (e.rowType === 'data') {
      e.cellElement.style.border = '1px solid #ccc';
      e.cellElement.style.textAlign = 'center';
      e.cellElement.style.fontWeight = 'bold';
      if (e.column?.dataField !== 'Asesor') {
        const valor = e.value;
        if (valor && valor > 0) { e.cellElement.style.backgroundColor = '#7dd17fff'; e.cellElement.style.color = 'black'; }
        else { e.cellElement.style.backgroundColor = '#e66a6aff'; e.cellElement.style.color = 'black'; }
      }
    }
  }

  toggleKpi(tipo: string): void {
    this.kpiSeleccionado = this.kpiSeleccionado === tipo ? null : tipo;
  }

  get detalleKpiActual(): any[] {
    switch (this.kpiSeleccionado) {
      case 'agend-call':    return this.dataAgendamientosCall;
      case 'agend-realzza': return this.dataAgendamientosRealzza;
      case 'deriv-call':    return this.dataDerivacionesCall;
      case 'deriv-realzza': return this.dataDerivacionesRealzza;
      default: return [];
    }
  }

  // Agrupa el detalle del KPI por SEDE (si la fila la trae, p. ej. agend-realzza con
  // Chiclayo/Piura/Lima); cuando no hay SEDE (derivaciones, agend-call) queda un solo
  // grupo sin banner visible.
  get detalleKpiActualPorSede(): { sede: string; filas: any[] }[] {
    const grupos: { sede: string; filas: any[] }[] = [];
    this.detalleKpiActual.forEach(item => {
      const sede = item['SEDE'] || '';
      let g = grupos.find(x => x.sede === sede);
      if (!g) { g = { sede, filas: [] }; grupos.push(g); }
      g.filas.push(item);
    });
    return grupos;
  }

  get campoValorKpi(): string {
    if (this.kpiSeleccionado?.startsWith('agend')) return 'AGENDAMIENTO';
    if (this.kpiSeleccionado?.startsWith('deriv')) return 'DERIVACION';
    return '';
  }

  get tituloDetalleKpi(): string {
    const titulos: Record<string, string> = {
      'agend-call':    '📅 Agendamientos · Call Center',
      'agend-realzza': '📅 Agendamientos · Realzza',
      'deriv-call':    '🔄 Derivaciones · Call Center',
      'deriv-realzza': '🔄 Derivaciones · Realzza',
    };
    return this.kpiSeleccionado ? (titulos[this.kpiSeleccionado] ?? '') : '';
  }

  onAppointmentClick(e: any): void { e.cancel = true; }
  onAppointmentDblClick(e: any): void { e.cancel = true; }
  customizeTooltip = (arg: any) => ({ text: `${arg.argumentText}: (${arg.percentText})` });

  onChartRankingInit(e: any) {
    const chart = e.component;
    chart.option('customizePoint', (pointInfo: any) => {
      return { color: pointInfo.data.Color };
    });
  }

  customizeTooltipRanking(arg: any) {
    return {
      text: `<b>${arg.argumentText}</b><br/>Venta: S/. ${arg.valueText}`
    };
  }

  // Función para ocultar ceros en las barras apiladas
  customizeLabelVentas(arg: any) {
    if (arg.value === 0) {
      return ''; // Si el valor es 0, no muestra nada
    }
    return arg.valueText; // Si tiene venta, muestra el número
  }
}