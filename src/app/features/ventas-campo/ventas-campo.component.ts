import { Component, inject, OnInit, ViewChild } from '@angular/core';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { DX_COMMON_MODULES } from '../dx_common_modules';
import { ExcelExportService } from '../../services/excel/excel.service';
import { CargaVentasService } from '../../services/carga-ventas.service';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { DxDataGridComponent } from 'devextreme-angular/ui/data-grid';
import { formatNumber } from 'devextreme/localization';
import * as XLSX from 'xlsx';
import { LoadingOverlayComponent } from '../../shared/loading-overlay/loading-overlay.component';
import { SkeletonComponent } from '../../shared/skeleton/skeleton.component';
import { BarraCargaComponent } from '../../shared/skeleton/barra-carga.component';
import { AuthService } from '../../services/auth.service';
import { TIENDAS_REALZZA, esGestorTiendaRealzza, esSedeRealzza, tiendaDeSedeRealzza, tiendaFijaRealzza } from '../../shared/canal-usuario';
import { CapSedesService } from '../../services/cap-sedes.service';
import { AsesoresPorTienda, NOMBRE_CORTO_PIURA } from '../../shared/asesores-por-tienda';
import { ASESORES_CALL_CENTER_CARTERA } from '../../shared/asesores';
import { VentaBonoRz, ventaBonoDesdeFila, calcularBonosRealzza, bonoRealzza, bonoDeFilaRz, proyeccionRealzza, esOrfanaRz } from '../../shared/bonos-realzza';
import { forkJoin, of, OperatorFunction } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { sinRepetidas } from '../../shared/cierre-mes';

@Component({
  selector: 'app-ventas-campo',
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, LoadingOverlayComponent, SkeletonComponent, BarraCargaComponent],
  templateUrl: './ventas-campo.component.html',
  styleUrl: './ventas-campo.component.css'
})
export class VentasCampoComponent implements OnInit {
  protected excelService = inject(ExcelExportService);
  private ventasSvc = inject(CargaVentasService);
  private auth = inject(AuthService);
  private cap = inject(CapSedesService);
  private tiendas = new AsesoresPorTienda(this.cap);

  // Tienda: Chiclayo por defecto (sin cambios); Piura / Lima por la etiqueta de sede de la venta;
  // el gerente de Piura o Lima queda fijo a su tienda.
  readonly tiendasOpciones = [...TIENDAS_REALZZA, { value: 'TODAS', viewValue: 'TODAS LAS TIENDAS' }];
  readonly tiendaGestor = esGestorTiendaRealzza(this.auth.getUsuario()) ? tiendaFijaRealzza(this.auth.getUsuario()) : '';
  tiendaVentas: string = this.tiendaGestor || 'REALZZA';

  // La venta cuenta SIEMPRE en la tienda que dice su propia ETIQUETA de sede (el monto del
  // KPI de arriba es por tienda física, no por quién vendió) — el CAP del vendedor es solo
  // informativo, para avisar cuando una venta de esta tienda es de un vendedor que en el CAP
  // pertenece a otra (`detEntranRz`), o cuando un vendedor de esta tienda tiene una venta
  // etiquetada en otra (`detSalenRz`, no suma aquí). Ninguno de los dos mueve el total.
  detEntranRz: { tienda: string; vendedor: string; ops: number; monto: number }[] = [];
  detSalenRz: { tienda: string; vendedor: string; ops: number; monto: number }[] = [];
  // Mismo universo que detSalenRz (ventas de un vendedor de esta tienda etiquetadas en
  // otra Realzza), pero acumulado por el NOMBRE YA RESUELTO (resolverNombreVendedor) para
  // poder sumarlo directo a la fila del vendedor en la tabla de Bonos — no suma al monto
  // global de ventas de la tienda (eso sigue saliendo solo de dataVentas/filtroVentas).
  private otrasTiendasPorAsesor = new Map<string, { ops: number; monto: number }>();
  // Filas crudas (con fecha) de todo el año cargado, SIN filtrar aún por el rango de
  // fechaInicio/fechaFin del formulario — igual que dataVentas vs filtroVentas. Se
  // reconstruyen detEntranRz/detSalenRz/otrasTiendasPorAsesor desde aquí en
  // aplicarFiltros(), así el rango de fechas también acota estos 3 (antes se armaban una
  // sola vez al cargar el año entero y no respetaban el rango seleccionado).
  private crucesRzRaw: { tipo: 'entra' | 'sale'; tienda: string; vendedor: string; monto: number; esNC: boolean; fecha: Date; tipoBase: string }[] = [];
  /** Acumula el detalle cruzado (ops/monto por tienda+vendedor); mismo criterio de "venta
   *  válida" que el resto del módulo (sin NC, monto > 0). */
  private acumularCruceRz(arr: { tienda: string; vendedor: string; ops: number; monto: number }[], tienda: string, vendedor: string, monto: number, esNC: boolean): void {
    if (esNC || monto <= 0 || !vendedor) return;
    let fila = arr.find(x => x.tienda === tienda && x.vendedor === vendedor);
    if (!fila) { fila = { tienda, vendedor, ops: 0, monto: 0 }; arr.push(fila); }
    fila.ops += 1; fila.monto += monto;
  }
  private acumularOtraTienda(nombreResuelto: string, monto: number, esNC: boolean): void {
    if (esNC || monto <= 0 || !nombreResuelto) return;
    const cur = this.otrasTiendasPorAsesor.get(nombreResuelto) || { ops: 0, monto: 0 };
    cur.ops += 1; cur.monto += monto;
    this.otrasTiendasPorAsesor.set(nombreResuelto, cur);
  }
  /** Reconstruye detEntranRz/detSalenRz/otrasTiendasPorAsesor desde crucesRzRaw, filtrando
   *  por el mismo rango [fechaInicio, fechaFin] que usa aplicarFiltros() para filtroVentas. */
  private reconstruirCrucesRz(fechaInicio: Date, fechaFin: Date): void {
    this.detEntranRz = [];
    this.detSalenRz = [];
    this.otrasTiendasPorAsesor = new Map();
    this.crucesRzRaw.forEach(c => {
      if (c.fecha < fechaInicio || c.fecha > fechaFin) return;
      if (c.tipo === 'entra') {
        this.acumularCruceRz(this.detEntranRz, c.tienda, c.vendedor, c.monto, c.esNC);
      } else {
        this.acumularCruceRz(this.detSalenRz, c.tienda, c.vendedor, c.monto, c.esNC);
        this.acumularOtraTienda(this.resolverNombreVendedor(c.vendedor, c.tipoBase, c.fecha), c.monto, c.esNC);
      }
    });
  }
  // Tienda "CAP" del vendedor para el cruce entre tiendas Realzza. Las 6 asesoras de Call
  // Center (Patricia, Dexy, Karen, Maria, Judy, Juana) ya no están ACTIVAS en el CAP de
  // ninguna tienda Realzza (algunas RENUNCIA, otras siguen siendo Call) — sin este caso
  // especial, el fallback de tiendaDeVendedor() devuelve la propia etiqueta de la venta,
  // lo que hace imposible detectarlas como "fuera de su tienda" (su tienda física es
  // Chiclayo), aunque hayan vendido en Piura o Lima.
  private tiendaCapDeVendedor(vendedorNombre: string, etiquetaTienda: string, vistaTodas: boolean): string {
    if (vistaTodas) return etiquetaTienda;
    if (ASESORES_CALL_CENTER_CARTERA.has(vendedorNombre)) return 'REALZZA';
    return this.tiendas.tiendaDeVendedor(vendedorNombre, etiquetaTienda);
  }
  setTiendaVentas(t: string): void {
    if (this.tiendaGestor) return;
    this.tiendaVentas = t || 'REALZZA';
    this.formVentas.patchValue({ Asesores: '' });
    this.refrescarAsesores();
    this.cargarDesdeBD();
    this.buscarMotosFuente();
  }
  importando = false;   // overlay animado mientras se procesa el Excel
  cargandoBD = false;   // se está trayendo la data de ventas_realzza (BD)
  /** Lo que se trae es de otra tienda o rango que lo que se ve: va el skeleton (si no, solo la barra). */
  cargaNueva = true;
  private claveMostrada = '';
  /** Partes que no se pudieron traer en la última carga (se avisa en vez de mostrar S/ 0). */
  fallosCarga: string[] = [];

  formVentas: UntypedFormGroup;
  motosFuenteForm!: UntypedFormGroup;
  cargandoMotosFuente = false;

  dataVentas: any[] = [];
  filtroVentas: any[] = [];
  filtroVentasDetalle: any[] = [];  // filtroVentas SIN las que no cuentan (NC/incautación/...) — grilla de detalle
  filtroVentasAvance: any[] = [];   // filtroVentas SIN orfandad no-CALL (para avance por vendedor)
  ventasSinDerivacion: any[] = [];  // control: ventas sin derivación no-CALL (ago-2026+)

  protected showFilterRow: boolean = true;
  protected currentFilter: string = 'auto';

  // Popups
  popupVisibleAsesor: boolean = false;
  popupVisibleDia: boolean = false;
  popupVisibleNroVentas: boolean = false;
  popupVisibleVentasSemanal: boolean = false;
  popupVisibleVentasPorMes: boolean = false;
  popupVisibleEvolutivo: boolean = false;

  // KPIs
  totalMontoVentas = 0;
  totalVentas = 0;
  ticket = 0;
  proyeccion = 0;
  totalNotasCredito = 0;
  totalMontoRefacturacion = 0;
  montoRealVentas = 0;

  // Notas de Crédito
  dataNotasCredito: any[] = [];
  filtroNotasCredito: any[] = [];

  // Global GO
  dataGlobalGo: any[] = [];
  filtroGlobalGo: any[] = [];
  mesesGlobalGo: { label: string; value: string }[] = [];
  mesSeleccionadoGlobalGo = '';

  // Data Gráficos
  chartData: ChartData[] = [];
  chartPorDia: { Dia: string, [key: string]: any }[] = [];
  chartNumeroVentasPorDia: any[] = [];
  chartMontoSemanal: any[] = [];
  chartMontoMensual: { Mes: string; MontoTotal: number }[] = [];

  // Motos con aliados (Global GO / Alfin / Efectiva) por vendedor: columnas agrupadas por entidad
  motosAliados: any[] = [];
  motosAliadosColumnas: any[] = [];
  motosAliadosResumen: any = {};
  // Motos por marca (todas las entidades, incl. crédito propio): general y por asesor
  motosPorMarca: any[] = [];
  maxMontoMotoMarca = 1;
  motosMarcaAsesor: any[] = [];
  motosMarcaAsesorColumnas: any[] = [];
  motosMarcaAsesorResumen: any = {};

  // Data Tablas
  ventasPorDiaMesActual: any[] = [];
  operacionesPorDiaMesActual: any[] = [];

  semanas: string[] = [];
  seriesMeses: string[] = [];
  columnasDiasMes: string[] = [];

  resumenPorVendedor: any[] = [];
  ventasPorPlazo: any[] = [];   // por vendedor: # ventas por nº de cuotas (0–12) + corto/largo plazo
  ventasPorSemana: any[] = [];
  ventasPorEntidad: any[] = [];
  motosPorEntidad: any[] = [];
  motosPorTipoProducto: any[] = [];
  ventasPorTipoCredito: any[] = [];
  maxMontoTipoCredito = 1;
  maxMontoVendedor = 1;
  maxMontoEntidad = 1;
  maxMontoMotoEntidad = 1;
  maxMontoMotoTipo = 1;
  ventasPorTipoBase: any[] = [];
  maxMontoTipoBase = 1;
  // Motos por mes: KOMMO (incluye BBDD KOMMO) vs Market Place — netas (− NC/incautaciones).
  motosKommoPorMes: { mesLabel: string; ops: number }[] = [];
  motosMarketPlacePorMes: { mesLabel: string; ops: number }[] = [];
  totalMotosKommo = 0;
  totalMotosMarketPlace = 0;
  // Motos por Tipo de Base: GLOBAL GO vs PROPIO (detalle, no por mes) — junto a Motos por Entidad.
  motosPorTipoBase: any[] = [];
  maxMontoMotoTipoBase = 1;
  // Pivot ventas por asesor (vendedor) × tipo de base (neto), como en Call.
  ventasPorAsesorTipoBase: any[] = [];
  tiposBaseUnicos: string[] = [];
  metasPorTipoBase: Record<string, number> = {};
  // Metas de la hoja METAS por mes (mesKey 'yyyy-mm' → { tipoBase → meta }).
  metasPorMes: Record<string, Record<string, number>> = {};
  // Fila "TOTAL" de la hoja METAS = cuota del mes GENERAL (no es un tipo de base).
  metasTotalPorMes: Record<string, number> = {};
  totalCuotaMes = 0;          // cuota del mes total = suma de metas de los tipos
  totalAvanceTipoBase = 0;    // % avance total (ventas / cuota del mes)
  totalPartTipoBase = 0;      // % participación total (100% si hay ventas)
  // Totales reales de la tabla Tipo de Base (incluyen las NC "SIN TIPO" aunque esa fila se oculte).
  totalMontoVentasTipoBase = 0;
  totalNetoTipoBase = 0;
  customizeAvanceTipoBaseTotal = (_: any) => `${this.totalAvanceTipoBase.toFixed(1)}%`;
  customizeCuotaTipoBaseTotal = (_: any) => `S/ ${this.totalCuotaMes.toLocaleString('es-PE')}`;
  customizePartTipoBaseTotal = (_: any) => `${this.totalPartTipoBase.toFixed(1)}%`;
  customizeVentasTipoBaseTotal = (_: any) => `S/ ${Math.round(this.totalMontoVentasTipoBase).toLocaleString('es-PE')}`;
  customizeNetoTipoBaseTotal = (_: any) => `S/ ${Math.round(this.totalNetoTipoBase).toLocaleString('es-PE')}`;
  showDetailGrid = false;
  showNCGrid = false;
  showPlazoGrid = false;
  totalPctMargenCredito = 0;
  customizePctMargenTotal = (_: any) => `${this.totalPctMargenCredito.toFixed(1)}%`;
  dataMargen: any[] = [];
  dataEvolutivo: any[] = [];
  seriesEvolutivo: string[] = [];
  seriesEvolutivoMain: string[] = [];
  seriesEvolutivoTrend: string[] = [];

  // Bonos por vendedor
  tablaBonosAsesor: any[] = [];
  /** Ventas/NC normalizadas para la FÓRMULA ÚNICA de bonos (shared/bonos-realzza.ts),
   *  la misma que usa Pago de Bonos. Todas las tiendas (para el cruce entre tiendas). */
  private ventasBono: VentaBonoRz[] = [];
  /** Cuadre de la tabla de bonos con el KPI (totales exactos, no suma de filas redondeadas). */
  bonosTot = { ventas: 0, nc: 0, otras: 0, neto: 0, bono: 0 };
  bonosCierre = { ventas: 0, nc: 0, neto: 0 };
  bonosSinDeriv = 0;
  totalBonoTexto = (k: 'ventas' | 'nc' | 'otras' | 'neto' | 'bono') => () => 'S/ ' + Math.round(this.bonosTot[k]).toLocaleString('es-PE');

  // Realzza Chiclayo.
  readonly tablaBonos = [
    { monto: 150000, bono: 2500 }, { monto: 145000, bono: 2400 }, { monto: 140000, bono: 2300 },
    { monto: 135000, bono: 2200 }, { monto: 130000, bono: 2100 }, { monto: 125000, bono: 2000 },
    { monto: 120000, bono: 1900 }, { monto: 115000, bono: 1800 }, { monto: 110000, bono: 1700 },
    { monto: 105000, bono: 1600 }, { monto: 100000, bono: 1500 }, { monto:  95000, bono: 1400 },
    { monto:  90000, bono: 1300 }, { monto:  85000, bono: 1200 }, { monto:  80000, bono: 1000 },
    { monto:  75000, bono:  800 }, { monto:  70000, bono:  650 }, { monto:  65000, bono:  600 },
    { monto:  60000, bono:  550 }, { monto:  55000, bono:  500 }, { monto:  50000, bono:  450 },
    { monto:  45000, bono:  400 }, { monto:  40000, bono:  350 }, { monto:  35000, bono:  300 },
    { monto:  30000, bono:  250 }, { monto:  25000, bono:  200 }, { monto:  20000, bono:  150 },
    { monto:  15000, bono:  100 }, { monto:  10000, bono:   50 }
  ];
  // Realzza Piura (escala propia).
  readonly tablaBonosPiura = [
    { monto: 126000, bono: 1500 }, { monto: 120000, bono: 1400 }, { monto: 114000, bono: 1300 },
    { monto: 108000, bono: 1200 }, { monto: 102000, bono: 1100 }, { monto:  96000, bono: 1000 },
    { monto:  90000, bono:  900 }, { monto:  84000, bono:  700 }, { monto:  78000, bono:  600 },
    { monto:  72000, bono:  550 }, { monto:  66000, bono:  500 }, { monto:  60000, bono:  450 },
    { monto:  54000, bono:  400 }, { monto:  48000, bono:  350 }, { monto:  42000, bono:  300 },
    { monto:  36000, bono:  250 }, { monto:  30000, bono:  200 }, { monto:  24000, bono:  150 },
    { monto:  18000, bono:  100 }, { monto:  12000, bono:   50 },
  ];
  // Realzza Lima (misma escala que Piura, ya definida por el negocio).
  readonly tablaBonosLima = [
    { monto: 126000, bono: 1500 }, { monto: 120000, bono: 1400 }, { monto: 114000, bono: 1300 },
    { monto: 108000, bono: 1200 }, { monto: 102000, bono: 1100 }, { monto:  96000, bono: 1000 },
    { monto:  90000, bono:  900 }, { monto:  84000, bono:  700 }, { monto:  78000, bono:  600 },
    { monto:  72000, bono:  550 }, { monto:  66000, bono:  500 }, { monto:  60000, bono:  450 },
    { monto:  54000, bono:  400 }, { monto:  48000, bono:  350 }, { monto:  42000, bono:  300 },
    { monto:  36000, bono:  250 }, { monto:  30000, bono:  200 }, { monto:  24000, bono:  150 },
    { monto:  18000, bono:  100 }, { monto:  12000, bono:   50 },
  ];

  // Evolutivo raw + ajustes históricos
  private rawEvolutivoMap = new Map<string, number>();
  private ajustesPorMes = new Map<string, number>(); // "YYYY-MM" → monto neto a restar
  ventasPorLineaReal: any[] = [];
  maxValorVentaLineaReal = 1;
  totalPctMargenLineaReal = 0;
  customizePctMargenLineaTotal = (_: any) => `${this.totalPctMargenLineaReal.toFixed(1)}%`;

  // Color distinto por barra (gráfico vendedor)
  customizeVendedorPoint = (pointInfo: any) => {
    const colors = ['#1565C0', '#2E7D32', '#b71c1c', '#E65100', '#6A1B9A',
                    '#00695C', '#4E342E', '#37474F', '#AD1457', '#558B2F', '#0277BD'];
    return { color: colors[pointInfo.index % colors.length] };
  };

  // Tooltip con formato S/ sin decimales
  customizeMontoTooltip = (arg: any) => ({
    text: `${arg.seriesName ? arg.seriesName + '\n' : ''}S/ ${Math.round(arg.value).toLocaleString('es-PE')}`
  });


  private readonly grupoBrilla = new Set([
    'PAIVA ROJAS ANTHONNY RAY AMERICO',
    'SANDOVAL CHAFLOQUE BRISA ALEXANDRA',
    'CASTILLO AGUILAR ANYELA VANESSA'
  ]);



  // Chiclayo/Piura/Lima: las 3 tiendas salen del Maestro CAP (ver AsesoresPorTienda /
  // refrescarAsesores) — ya no hay lista hardcodeada en el código para ninguna.
  asesores: { value: string; viewValue: string }[] = [{ value: '', viewValue: 'SELECCIONE ASESOR' }];

  /** Título del gráfico evolutivo: nombra la tienda cuando se ve una puntual (Piura/Lima/
   *  Chiclayo), genérico en "Todas las tiendas" (mezcla a todas, nombrarla una sería engañoso). */
  get tituloEvolutivo(): string {
    const t = this.tiendasOpciones.find(o => o.value === this.tiendaVentas);
    const nombre = (t && this.tiendaVentas !== 'TODAS') ? t.viewValue : 'Realzza';
    return `Evolutivo de Ventas ${nombre} — Crecimiento Mes a Mes`;
  }
  private refrescarAsesores(): void {
    const deTienda = (t: string) => (this.tiendas.listaDe(t) ?? []).map(n => ({ value: n, viewValue: n }));
    const base = { value: '', viewValue: 'SELECCIONE ASESOR' };
    this.asesores = this.tiendaVentas === 'TODAS'
      ? [base, ...deTienda('REALZZA'), ...deTienda('REALZZA PIURA'), ...deTienda('REALZZA LIMA')]
      : [base, ...deTienda(this.tiendaVentas)];
  }

  nombresCortos: Record<string, string> = {
    'MONTALVO LUYO ERNESTO ADOLFO': 'ERNESTO',
    'PEREZ TINEO MARICIELO TATIANA': 'TATIANA',
    'RIVAS PURISACA KAREN YUDITH': 'YUDITH',
    'ACOSTA JIMENEZ MARIELA NATALY': 'NATALY',
    'BERNAL BAZAN BRENDA NICOLL': 'BRENDA',
    'SERNAQUE DAVILA JUAN ALBERTO': 'JUAN',
    'SANDOVAL OTINIANO JUANA DEL PILAR': 'JUANA',
    'SANTAMARIA GUZMAN MERLY BRIGHITE': 'MERLY',
    'MIÑOPE GONZALES ANYELA ESTHEFANY': 'ANYELA',
    'SAMAME HUAMAN ARIADNE': 'ARIADNE',
    'UCHOFEN VIGO FELICITA': 'FELICITA',
    'BUSTAMANTE CHALAN ANA RUT': 'ANA RUT',
    'LLONTOP DAVILA DENNIS CHRISTIAN': 'DENNIS',
    'PEREZ TINEO WILLIAM HUMBERTO': 'WILLIAM',
    'ORUE LIZARRAGA JESUS AUGUSTO LIZANDRO': 'JESUS',
    'CHANAME SOTO ANITA NOEMI': 'ANITA',
    'CHANTA CAMPOS KELLY KARINTIA': 'KELLY',
    // Desde noviembre-2026 salen con su propio nombre en vez de agruparse en "CALL"
    // (ver resolverNombreVendedor) — necesitan nombre corto para no mostrarse enteras.
    'VALDERA PISCOYA DEXY ROSARIO': 'DEXY',
    'QUISPE FONSECA KAREN AIMEE': 'KAREN',
    'MORALES ÑIQUE MARIA CANDELARIA': 'MARIA',
    'TORRES ALVARADO JUDY ESMERALDA': 'ESMERALDA',
    'BELEN CARRASCO MARYORI JAHAIRA': 'MARYORI',
  };

  @ViewChild('dataGrid', { static: false }) dataGrid!: DxDataGridComponent;
  @ViewChild('gridGlobalGo', { static: false }) gridGlobalGo!: DxDataGridComponent;

  constructor(private fb: UntypedFormBuilder) {
    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);

    this.formVentas = this.fb.group({
      fechaInicio: [firstDay, Validators.required],
      fechaFin: [today, Validators.required],
      Asesores: ['']
    });

    // Buscador de mes a mes dedicado para "Motos por mes" (independiente del filtro
    // de fecha del resto del módulo, que es por día). Por defecto: últimos 3 meses.
    this.motosFuenteForm = this.fb.group({
      desde: [new Date(today.getFullYear(), today.getMonth() - 2, 1)],
      hasta: [today],
    });
  }

  async ngOnInit() {
    this.cargandoBD = true;
    await this.tiendas.cargar();   // el CAP debe estar listo ANTES de procesar (atribuye por vendedor)
    this.refrescarAsesores();
    this.cargarDesdeBD();   // carga la data real de ventas_realzza al abrir el módulo
    this.buscarMotosFuente();   // carga "Motos por mes" con su propio rango por defecto
  }

  /**
   * Carga Ventas Realzza directo de la BD (tabla `ventas_realzza`, consolidada desde
   * la Atribución) + el margen (`margen_ventas`), sin depender del Excel. Alimenta
   * KPIs, tablas y gráficos igual que el import. Metas/Evolutivo (que no están en BD)
   * quedan vacíos; se pueden traer con "Importar Excel" si se necesitan.
   */
  cargarDesdeBD(): void {
    if (!this.formVentas.valid) { this.cargandoBD = false; return; }
    const ini = new Date(this.formVentas.value.fechaInicio);
    const fin = new Date(this.formVentas.value.fechaFin);
    const clave = `${this.tiendaVentas}|${ini.toDateString()}|${fin.toDateString()}`;
    this.cargaNueva = clave !== this.claveMostrada;
    const anios = new Set<number>();
    if (!isNaN(ini.getTime())) anios.add(ini.getFullYear());
    if (!isNaN(fin.getTime())) anios.add(fin.getFullYear());
    if (!anios.size) anios.add(new Date().getFullYear());
    const yrs = Array.from(anios);

    this.cargandoBD = true;
    this.fallosCarga = [];
    // Si una parte falla se sigue mostrando el resto, pero se AVISA (antes quedaba en S/ 0 sin explicación).
    const avisar = (parte: string): OperatorFunction<any, any> => catchError(() => { if (!this.fallosCarga.includes(parte)) this.fallosCarga.push(parte); return of([] as any[]); });
    // Reconstruye los 2 movimientos (venta en su mes CV + NC en su mes de AF), respetando
    // el TipoBase de ventas_realzza (Realzza tal cual; CALL solo si se puso a mano).
    const ventasReq = yrs.map(a => this.ventasSvc.obtenerVentasRealzzaModulo(a).pipe(avisar('ventas')));
    const margenReq = yrs.map(a => this.ventasSvc.obtenerMargen(a, { realzza: true }).pipe(avisar('margen')));
    const evoReq = this.ventasSvc.obtenerVentasRealzzaEvolutivo(this.tiendaVentas).pipe(avisar('evolutivo'));
    // Metas por tipo de base (BD, editables en el maestro) → para la columna Meta/%avance.
    const metasReq = yrs.map(a => this.ventasSvc.getMetaTipoBaseAnio(a).pipe(avisar('metas')));
    forkJoin({ ventas: forkJoin(ventasReq), margen: forkJoin(margenReq), evo: evoReq, metas: forkJoin(metasReq) }).subscribe({
      next: ({ ventas, margen, evo, metas }) => {
        // Rango que cruza de año: la venta de diciembre anulada en enero llega dos veces.
        this.procesarBD(sinRepetidas(([] as any[]).concat(...ventas)), ([] as any[]).concat(...margen));
        this.setMetasTipoBase(([] as any[]).concat(...metas));   // pobla metasPorMes desde la BD
        this.setEvolutivo(evo);        // gráfico evolutivo (neto por mes) desde ventas_realzza
        this.generarMesesGlobalGo();   // arma el selector de Mes + filtroGlobalGo (Detalle Global GO)
        this.claveMostrada = clave;
        this.cargandoBD = false;
        this.actualizarFiltros();
      },
      error: () => { this.claveMostrada = ''; this.cargandoBD = false; this.fallosCarga = ['ventas']; this.actualizarFiltros(); },
    });
  }

  private readonly MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

  /** Arma las 2 tablas "Motos por mes" (KOMMO / Market Place) desde /ventas-realzza/motos-fuente. */
  private setMotosFuente(rows: { anio: number; mes: number; grupo: 'KOMMO' | 'MARKETPLACE'; ops: number }[]): void {
    if (!rows?.length) { this.motosKommoPorMes = []; this.motosMarketPlacePorMes = []; this.totalMotosKommo = 0; this.totalMotosMarketPlace = 0; return; }
    const claves = Array.from(new Set(rows.map(r => `${r.anio}-${String(r.mes).padStart(2, '0')}`))).sort();
    const porClave = new Map<string, { kommo: number; mp: number }>();
    rows.forEach(r => {
      const k = `${r.anio}-${String(r.mes).padStart(2, '0')}`;
      const cur = porClave.get(k) || { kommo: 0, mp: 0 };
      if (r.grupo === 'KOMMO') cur.kommo += r.ops; else cur.mp += r.ops;
      porClave.set(k, cur);
    });
    this.motosKommoPorMes = claves.map(k => {
      const [a, m] = k.split('-').map(Number);
      return { mesLabel: `${this.MESES_CORTOS[m - 1]}-${String(a).slice(2)}`, ops: porClave.get(k)?.kommo || 0 };
    });
    this.motosMarketPlacePorMes = claves.map(k => {
      const [a, m] = k.split('-').map(Number);
      return { mesLabel: `${this.MESES_CORTOS[m - 1]}-${String(a).slice(2)}`, ops: porClave.get(k)?.mp || 0 };
    });
    this.totalMotosKommo = this.motosKommoPorMes.reduce((s, r) => s + r.ops, 0);
    this.totalMotosMarketPlace = this.motosMarketPlacePorMes.reduce((s, r) => s + r.ops, 0);
  }

  /** Busca "Motos por mes" (KOMMO / Market Place) por su propio rango mes-a-mes,
   *  independiente del filtro de fecha (por día) del resto del módulo. */
  buscarMotosFuente(): void {
    if (!this.motosFuenteForm?.valid) return;
    const desde = new Date(this.motosFuenteForm.value.desde);
    const hasta = new Date(this.motosFuenteForm.value.hasta);
    if (isNaN(desde.getTime()) || isNaN(hasta.getTime())) return;
    this.cargandoMotosFuente = true;
    this.ventasSvc.obtenerVentasRealzzaMotosFuente({
      anioDesde: desde.getFullYear(), mesDesde: desde.getMonth() + 1,
      anioHasta: hasta.getFullYear(), mesHasta: hasta.getMonth() + 1,
    }, this.tiendaVentas).pipe(catchError(() => of([] as any[]))).subscribe(rows => {
      this.setMotosFuente(rows);
      this.cargandoMotosFuente = false;
    });
  }

  /** Pobla metasPorMes ('yyyy-mm' → {tipoBase → meta}) desde la BD (tabla meta_tipo_base). */
  private setMetasTipoBase(rows: any[]): void {
    this.metasPorMes = {};
    this.metasTotalPorMes = {};
    (rows || []).forEach(r => {
      const tb = (r.tipo_base || '').toString().trim().toUpperCase();
      if (!tb || !r.anio || !r.mes) return;
      const mesKey = `${r.anio}-${String(r.mes).padStart(2, '0')}`;
      (this.metasPorMes[mesKey] ??= {})[tb] = +r.meta || 0;
    });
  }

  /**
   * ¿La fila es una afectación que RESTA del monto real (va a dataNotasCredito, resta
   * en su mes de afectación)? Solo NOTA DE CRÉDITO / INCAUTACIÓN — la lógica de
   * siempre (igual que el resto de la app: Reporte Global, Mi Panel, etc.). PRONTO
   * PAGO NO resta (es una venta válida, no una afectación) — CANCELADO/ACTIVO/
   * CLASIFICADO A PÉRDIDA-LEGAL tampoco (CANCELADO en Realzza = "pagado al contado").
   */
  private esVentaReductora(estadoVentaUpper: string): boolean {
    const e = (estadoVentaUpper || '').toString().trim().toUpperCase();
    return e === 'NOTA DE CRÉDITO' || e === 'NOTA DE CREDITO' || e.includes('INCAUTAC');
  }

  /**
   * ¿La venta NO cuenta como operación (conteo "al cierre del mes", nunca cambia un mes
   * cerrado)? Solo si quedó anulada (NC/INCAUTACIÓN/ERROR DEL SISTEMA/MORAS MAL COBRADAS/
   * ANULADO) con afectación en el MISMO mes de la venta. Una NC de un mes posterior no
   * toca el mes de la venta. Los montos no cambian.
   */
  private esVentaNoCuenta(estado: string, anioCv: number, mesCv: number, anioAf: any, mesAf: any): boolean {
    const e = (estado || '').toString().trim().toUpperCase();
    const anulada = e.includes('NOTA DE') || e.includes('INCAUTAC') || e.includes('ERROR DEL SISTEMA')
      || e.includes('MORAS MAL COBRADAS') || e.includes('ANULAD');
    return anulada && +anioAf === +anioCv && +mesAf === +mesCv;
  }

  /** Arma dataVentas / dataNotasCredito / dataGlobalGo / dataMargen desde filas de la BD. */
  private procesarBD(vrows: any[], mrows: any[]): void {
    // Margen: mapa por CodigoCV (líneas), cliente, y totales (valor/margen) por venta.
    const margenMap = new Map<string, { linea: string; valorVenta: number }[]>();
    const margenCliente = new Map<string, string>();
    const margenTot = new Map<string, { vv: number; mt: number }>();
    this.dataMargen = [];
    for (const mr of mrows) {
      const codigo = (mr.codigo_cv ?? '').toString().trim();
      const linea = (mr.linea_real || 'SIN LÍNEA').toString().trim().toUpperCase();
      const vv = this.parseNumber(mr.valor_venta);
      const mt = this.parseNumber(mr.margen_total);
      if (!codigo) continue;
      let arr = margenMap.get(codigo); if (!arr) { arr = []; margenMap.set(codigo, arr); }
      arr.push({ linea, valorVenta: vv });
      if (mr.cliente && !margenCliente.has(codigo)) margenCliente.set(codigo, mr.cliente);
      const t = margenTot.get(codigo) || { vv: 0, mt: 0 }; t.vv += vv; t.mt += mt; margenTot.set(codigo, t);
      // La sede del margen ya no es siempre 'REALZZA' a secas (ahora puede venir como
      // 'REALZZA CIX', 'REALZZA PIURA' o 'REALZZA LIMA' según la tienda física) — se
      // clasifica con el mismo helper que el resto del módulo y se filtra por la
      // tienda que se está viendo (o todas, si tiendaVentas === 'TODAS').
      if (esSedeRealzza(mr.sede) &&
          (this.tiendaVentas === 'TODAS' || tiendaDeSedeRealzza(mr.sede) === this.tiendaVentas)) {
        this.dataMargen.push({ Codigo: codigo, LineaReal: linea, ValorVenta: vv, MargenTotal: mt, FECHAVENTA: this.fechaLocal(mr.fecha) });
      }
    }

    this.dataVentas = [];
    this.dataNotasCredito = [];
    this.dataGlobalGo = [];
    this.crucesRzRaw = [];
    this.ventasBono = (vrows || []).map(ventaBonoDesdeFila).filter((x): x is VentaBonoRz => !!x);

    for (const r of vrows) {
      const sede = (r.sede || '').toString().trim().toUpperCase();
      if (!esSedeRealzza(sede)) continue;
      const estadoVenta = (r.estado_venta || '').toString().trim().toUpperCase();
      const entidad = (r.entidad || '').toString().trim().toUpperCase();
      const monto = this.parseNumber(r.monto_consolidado);
      const esNC = this.esVentaReductora(estadoVenta);
      const id = (r.codigo_cv ?? '').toString().trim();
      const fechaCv = new Date(r.anio_cv, (r.mes_cv || 1) - 1, r.dia_cv || 1);
      const vendedorNombre = (r.vendedor || 'SIN VENDEDOR').toString().trim().toUpperCase();
      const tipoBaseVenta = (r.tipo_base || '').toString().trim().toUpperCase();
      const etiquetaTienda = tiendaDeSedeRealzza(sede);
      const vistaTodas = this.tiendaVentas === 'TODAS';
      const tiendaCapVendedor = this.tiendaCapDeVendedor(vendedorNombre, etiquetaTienda, vistaTodas);

      if (!vistaTodas && etiquetaTienda !== this.tiendaVentas) {
        // No es de esta tienda por ETIQUETA: si el vendedor sí pertenece (por CAP) a esta
        // tienda, es informativo (su venta quedó registrada/suma en la otra tienda) y,
        // además, suma al NETO de su fila en la tabla de Bonos (no al total de la tienda).
        // Se guarda cruda (con fecha); reconstruirCrucesRz() la filtra por el rango
        // seleccionado al armar detSalenRz/otrasTiendasPorAsesor.
        if (tiendaCapVendedor === this.tiendaVentas) {
          this.crucesRzRaw.push({ tipo: 'sale', tienda: etiquetaTienda, vendedor: vendedorNombre, monto, esNC, fecha: fechaCv, tipoBase: tipoBaseVenta });
        }
        continue;
      }
      // Es de esta tienda por ETIQUETA (o vista "TODAS"): cuenta en el monto/comisión.
      if (!vistaTodas && tiendaCapVendedor !== this.tiendaVentas) {
        this.crucesRzRaw.push({ tipo: 'entra', tienda: tiendaCapVendedor, vendedor: vendedorNombre, monto, esNC, fecha: fechaCv, tipoBase: tipoBaseVenta });
      }

      // dataVentas: SIEMPRE por su mes de VENTA (fechaCv), "congelado" — se agrega aunque
      // el estado ACTUAL de la fila ya sea Nota de Crédito/Incautación (una venta que se
      // anuló después no debe desaparecer retroactivamente del mes en que se hizo). La
      // resta, si corresponde, la aplica dataNotasCredito en SU PROPIO mes de afectación
      // (mismo mes → netea a 0 automáticamente; mes posterior → resta aparte, sin tocar
      // el mes de la venta).
      if (monto > 0) {
        const items = margenMap.get(id) || [];
        const primaryLinea = items.length ? items.reduce((mx, i) => i.valorVenta > mx.valorVenta ? i : mx, items[0]).linea : 'SIN LÍNEA';
        const tot = margenTot.get(id);
        this.dataVentas.push({
          IDVENTA: r.codigo_cv, FECHAVENTA: fechaCv, Sede: r.sede, MontoConsolidado: monto,
          CuotaInicial: this.parseNumber(r.cuota_inicial), Productos: r.productos, Cuotas: r.cuotas,
          DocIdentidad: (r.doc_identidad || '').toString().trim(), ClienteVenta: margenCliente.get(id) || r.cliente_venta || '',
          Vendedor: (r.vendedor || 'SIN VENDEDOR').toString().trim().toUpperCase(),
          EstadoVenta: r.estado_venta, Entidad: r.entidad, AsesorVenta: r.asesor_venta,
          TipoCredito: r.tipo_credito, TipoProducto: r.tipo_producto,
          TipoBase: (r.tipo_base || '').toString().trim().toUpperCase(),
          SinDerivacion: !!r.sin_derivacion, Extranjero: !!r.extranjero, AtribManual: !!r.asesor_manual,
          Margen: tot ? tot.mt : 0, ValorVenta: tot ? tot.vv : 0, LineaReal: primaryLinea,
          // Re-venta al mismo cliente tras una NC: NO cuenta como operación nueva (la
          // operación es la venta original) — misma regla que el Reporte Global.
          NoCuenta: !!r.es_anulada || !!r.es_refacturacion,
        });
      }
      if (esNC) {
        const items = margenMap.get(id) || [];
        const totVV = items.reduce((s, i) => s + i.valorVenta, 0);
        const lineaRealItems = items.length
          ? items.map(i => ({ linea: i.linea, proporcion: totVV > 0 ? i.valorVenta / totVV : 1 / items.length }))
          : [{ linea: 'SIN LÍNEA', proporcion: 1 }];
        this.dataNotasCredito.push({
          IDVENTA: r.codigo_cv, FECHAVENTA: fechaCv, MontoConsolidado: Math.abs(monto), Productos: r.productos,
          ClienteVenta: margenCliente.get(id) || r.cliente_venta || '', DocIdentidad: (r.doc_identidad || '').toString().trim(),
          Vendedor: (r.vendedor || 'SIN VENDEDOR').toString().trim().toUpperCase(), EstadoVenta: r.estado_venta,
          AsesorVenta: r.asesor_venta, Entidad: r.entidad, TipoCredito: r.tipo_credito, TipoProducto: r.tipo_producto,
          TipoBase: (r.tipo_base || '').toString().trim().toUpperCase(), LineaRealItems: lineaRealItems, Cuotas: r.cuotas,
          SinDerivacion: !!r.sin_derivacion, Extranjero: !!r.extranjero, AtribManual: !!r.asesor_manual,
          DiaAF: this.parseNumber(r.dia_af), MesAF: this.parseNumber(r.mes_af), AñoAF: this.parseNumber(r.anio_af),
        });
      }

      if (monto > 0 && entidad === 'GLOBAL GO') {
        this.dataGlobalGo.push({
          ClienteVenta: margenCliente.get(id) || r.cliente_venta || '', DocIdentidad: r.doc_identidad, FECHAVENTA: fechaCv,
          MontoConsolidado: monto, Productos: r.productos,
          TipoProducto: (r.tipo_producto || 'SIN TIPO').toString().trim().toUpperCase(),
          Vendedor: (r.vendedor || 'SIN VENDEDOR').toString().trim().toUpperCase(),
          AsesorVenta: (r.asesor_venta || '').toString().trim(),
          TipoBase: (r.tipo_base || '').toString().trim().toUpperCase(),
          SinDerivacion: !!r.sin_derivacion, Extranjero: !!r.extranjero, AtribManual: !!r.asesor_manual,
          NoCuenta: !!r.es_anulada || !!r.es_refacturacion,
        });
      }
    }

    // Metas no están en BD (vienen del Excel): quedan vacías en carga directa.
    this.metasPorMes = {}; this.metasTotalPorMes = {};
    // El evolutivo se arma aparte (setEvolutivo) desde ventas_realzza. rawEvolutivoMap
    // vacío para que aplicarAjustesEvolutivo no lo pise.
    this.rawEvolutivoMap.clear();
  }

  /** Arma el gráfico evolutivo (neto por mes) desde el endpoint de ventas_realzza. */
  private setEvolutivo(evo: { anio: number; mes: number; neto: number }[]): void {
    this.dataEvolutivo = (evo || []).map(e => ({
      Periodo: `${this.getNombreMes(e.mes).substring(0, 3).toUpperCase()} ${e.anio}`,
      Ventas: e.neto,
    }));
    this.seriesEvolutivoMain = ['Ventas'];
    this.agregarLineaTendencia();
  }

  /**
   * Agrega a `dataEvolutivo` una columna `Tendencia` con la recta de crecimiento
   * (regresión lineal por mínimos cuadrados sobre el neto mensual) y la activa
   * como serie punteada. Necesita ≥2 puntos; si no, no dibuja línea.
   */
  private agregarLineaTendencia(): void {
    const ys = this.dataEvolutivo.map(d => Number(d.Ventas) || 0);
    const n = ys.length;
    if (n < 2) { this.seriesEvolutivoTrend = []; return; }
    let sx = 0, sy = 0, sxy = 0, sxx = 0;
    ys.forEach((y, x) => { sx += x; sy += y; sxy += x * y; sxx += x * x; });
    const denom = n * sxx - sx * sx;
    if (denom === 0) { this.seriesEvolutivoTrend = []; return; }
    const pendiente = (n * sxy - sx * sy) / denom;
    const intercepto = (sy - pendiente * sx) / n;
    this.dataEvolutivo.forEach((d, x) => { d.Tendencia = intercepto + pendiente * x; });
    this.seriesEvolutivoTrend = ['Tendencia'];
  }

  async importar(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    const file = input.files[0];
    const reader = new FileReader();

    reader.onload = async (e: any) => {
      const data = new Uint8Array(e.target.result);
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheet = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheet];
      const jsonData = XLSX.utils.sheet_to_json(worksheet, { raw: false });

      // Leer hoja MARGEN: mapa Codigo→[{linea,valorVenta}] (puede haber varios productos por venta)
      const margenMap = new Map<string, { linea: string; valorVenta: number }[]>();
      this.dataMargen = [];
      const mSheetName = workbook.SheetNames.find(n => n.trim().toUpperCase() === 'MARGEN');
      if (mSheetName) {
        (XLSX.utils.sheet_to_json(workbook.Sheets[mSheetName], { raw: true }) as any[])
          .forEach((mr: any) => {
            const codigo = (mr['Codigo'] || '').toString().trim();
            const sede = (mr['SEDE'] || '').toString().trim().toUpperCase();
            const linea = (mr['LINEA REAL'] || 'SIN LÍNEA').toString().trim().toUpperCase();
            const valorVenta = this.parseNumber(mr['VALOR VENTA']);
            const margenTotal = this.parseNumber(mr['MARGEN TOTAL']);
            if (codigo) {
              const existing = margenMap.get(codigo) || [];
              existing.push({ linea, valorVenta });
              margenMap.set(codigo, existing);
            }
            // Mismo criterio que procesarBD(): clasificar por tienda real (CIX/Piura/
            // Lima), no por igualdad exacta a 'REALZZA'.
            if (esSedeRealzza(sede) &&
                (this.tiendaVentas === 'TODAS' || tiendaDeSedeRealzza(sede) === this.tiendaVentas)) {
              this.dataMargen.push({
                Codigo: codigo,
                LineaReal: linea,
                ValorVenta: valorVenta,
                MargenTotal: margenTotal,
                FECHAVENTA: this.getFechaJS(mr['Fecha'])
              });
            }
          });
      }

      this.dataVentas = [];
      this.dataNotasCredito = [];
      this.dataGlobalGo = [];
      this.crucesRzRaw = [];

      this.ventasBono = [];
      jsonData.forEach((row: any) => {
        const sede = (row['Sede'] || '').toString().trim().toUpperCase();
        if (!esSedeRealzza(sede)) return;
        {
          const bruto = this.parseNumber(row['MontoConsolidado']);
          const af = this.parseNumber(row['AñoAF']) && this.parseNumber(row['MesAF'])
            ? new Date(this.parseNumber(row['AñoAF']), this.parseNumber(row['MesAF']) - 1, this.parseNumber(row['DiaAF']) || 1) : null;
          const tb = (row['TipoBase'] || '').toString().trim().toUpperCase();
          if (bruto) this.ventasBono.push({
            vendedor: (row['Vendedor'] || 'SIN VENDEDOR').toString().trim().toUpperCase(), tipoBase: tb,
            tienda: tiendaDeSedeRealzza(sede), monto: Math.abs(bruto), esVenta: bruto > 0,
            esNC: this.esVentaReductora((row['EstadoVenta'] || '').toString()), fechaCv: this.getFechaJS(row['FECHAVENTA']),
            fechaAf: af, orfana: esOrfanaRz(false, false, false, tb),
          });
        }
        const estadoVenta = (row['EstadoVenta'] || '').toString().trim().toUpperCase();
        const entidad = (row['Entidad'] || '').toString().trim().toUpperCase();
        const monto = this.parseNumber(row['MontoConsolidado']);
        const esNC = this.esVentaReductora(estadoVenta);
        const idventa = (row['IDVENTA'] || '').toString().trim();
        const fechaCv = this.getFechaJS(row['FECHAVENTA']);
        const vendedorNombre = (row['Vendedor'] || 'SIN VENDEDOR').toString().trim().toUpperCase();
        const tipoBaseVenta = (row['TipoBase'] || '').toString().trim().toUpperCase();
        const etiquetaTienda = tiendaDeSedeRealzza(sede);
        // Mismo criterio que procesarBD(): la venta cuenta por su propia ETIQUETA; el CAP
        // del vendedor solo alimenta los recuadros informativos (no mueve el total). Se
        // guarda cruda (con fecha); reconstruirCrucesRz() la filtra por el rango
        // seleccionado al armar detSalenRz/detEntranRz/otrasTiendasPorAsesor.
        const vistaTodas = this.tiendaVentas === 'TODAS';
        const tiendaCapVendedor = this.tiendaCapDeVendedor(vendedorNombre, etiquetaTienda, vistaTodas);

        if (!vistaTodas && etiquetaTienda !== this.tiendaVentas) {
          if (tiendaCapVendedor === this.tiendaVentas) {
            this.crucesRzRaw.push({ tipo: 'sale', tienda: etiquetaTienda, vendedor: vendedorNombre, monto, esNC, fecha: fechaCv, tipoBase: tipoBaseVenta });
          }
          return;
        }
        if (!vistaTodas && tiendaCapVendedor !== this.tiendaVentas) {
          this.crucesRzRaw.push({ tipo: 'entra', tienda: tiendaCapVendedor, vendedor: vendedorNombre, monto, esNC, fecha: fechaCv, tipoBase: tipoBaseVenta });
        }
        const esRz = true;

        // dataVentas: siempre por su mes de venta (congelado), igual que procesarBD().
        if (esRz && monto > 0) {
          // Línea principal: la de mayor ValorVenta en MARGEN para este IDVENTA
          const margenItems = margenMap.get(idventa) || [];
          const primaryLinea = margenItems.length > 0
            ? margenItems.reduce((max, i) => i.valorVenta > max.valorVenta ? i : max, margenItems[0]).linea
            : 'SIN LÍNEA';
          this.dataVentas.push({
            IDVENTA: row['IDVENTA'],
            FECHAVENTA: this.getFechaJS(row['FECHAVENTA']),
            Sede: row['Sede'],
            MontoConsolidado: monto,
            CuotaInicial: this.parseNumber(row['CuotaInicial']),
            Productos: row['Productos'],
            Cuotas: row['Cuotas'],
            DocIdentidad: (row['DocIdentidad'] || '').toString().trim(),
            ClienteVenta: row['ClienteVenta'],
            Vendedor: (row['Vendedor'] || 'SIN VENDEDOR').toString().trim().toUpperCase(),
            EstadoVenta: row['EstadoVenta'],
            Entidad: row['Entidad'],
            AsesorVenta: row['AsesorVenta'],
            TipoCredito: row['TipoCredito'],
            TipoProducto: row['TipoProducto'],
            TipoBase: (row['TipoBase'] || '').toString().trim().toUpperCase(),
            Margen: this.parseNumber(row['MargenTotal']),
            ValorVenta: this.parseNumber(row['ValorVenta']),
            LineaReal: primaryLinea,
            NoCuenta: this.esVentaNoCuenta(estadoVenta, fechaCv.getFullYear(), fechaCv.getMonth() + 1, row['AñoAF'], row['MesAF'])
          });
        }

        // Capturar Notas de Crédito con las 3 columnas AF
        if (esRz && esNC) {
          // Distribución proporcional del NC entre las líneas reales del IDVENTA
          const ncItems = margenMap.get(idventa) || [];
          const ncTotalVV = ncItems.reduce((s, i) => s + i.valorVenta, 0);
          const lineaRealItems = ncItems.length > 0
            ? ncItems.map(i => ({
                linea: i.linea,
                proporcion: ncTotalVV > 0 ? i.valorVenta / ncTotalVV : 1 / ncItems.length
              }))
            : [{ linea: 'SIN LÍNEA', proporcion: 1 }];
          this.dataNotasCredito.push({
            IDVENTA: row['IDVENTA'],
            FECHAVENTA: this.getFechaJS(row['FECHAVENTA']),
            MontoConsolidado: Math.abs(monto),
            Productos: row['Productos'],
            ClienteVenta: row['ClienteVenta'],
            DocIdentidad: (row['DocIdentidad'] || '').toString().trim(),
            Vendedor: (row['Vendedor'] || 'SIN VENDEDOR').toString().trim().toUpperCase(),
            EstadoVenta: row['EstadoVenta'],
            AsesorVenta: row['AsesorVenta'],
            Entidad: row['Entidad'],
            TipoCredito: row['TipoCredito'],
            TipoProducto: row['TipoProducto'],
            TipoBase: (row['TipoBase'] || '').toString().trim().toUpperCase(),
            LineaRealItems: lineaRealItems,
            DiaAF: this.parseNumber(row['DiaAF']),
            MesAF: this.parseNumber(row['MesAF']),
            AñoAF: this.parseNumber(row['AñoAF'])
          });
        }

        // Capturar ventas Global GO solo de SEDE REALZZA STORE
        if (esRz && entidad === 'GLOBAL GO' && monto > 0) {
          this.dataGlobalGo.push({
            ClienteVenta: row['ClienteVenta'],
            DocIdentidad: row['DocIdentidad'],
            FECHAVENTA: this.getFechaJS(row['FECHAVENTA']),
            MontoConsolidado: monto,
            Productos: row['Productos'],
            TipoProducto: (row['TipoProducto'] || 'SIN TIPO').toString().trim().toUpperCase(),
            Vendedor: (row['Vendedor'] || 'SIN VENDEDOR').toString().trim().toUpperCase(),
            AsesorVenta: (row['AsesorVenta'] || '').toString().trim(),
            NoCuenta: this.esVentaNoCuenta(estadoVenta, fechaCv.getFullYear(), fechaCv.getMonth() + 1, row['AñoAF'], row['MesAF'])
          });
        }
      });
      // Leer hoja METAS por TipoBase, guardando TODOS los meses (columnas 'yyyy-mm').
      // Así la tabla puede mostrar la meta/cuota del mes que se esté filtrando.
      this.metasPorMes = {};
      this.metasTotalPorMes = {};
      const metasSheetName = workbook.SheetNames.find(n => n.trim().toUpperCase() === 'METAS');
      if (metasSheetName) {
        const metasSheet = workbook.Sheets[metasSheetName];
        const metasData = XLSX.utils.sheet_to_json(metasSheet, { raw: false }) as any[];
        metasData.forEach((metaRow: any) => {
          const keys = Object.keys(metaRow);
          if (keys.length === 0) return;
          const tipoBase = (metaRow[keys[0]] || '').toString().trim().toUpperCase();
          if (!tipoBase) return;
          // La fila TOTAL no es un tipo de base: es la cuota del mes general.
          const esTotal = tipoBase === 'TOTAL' || tipoBase === 'TOTAL GENERAL' || tipoBase.startsWith('CUOTA');
          keys.forEach(k => {
            const mesKey = k.trim();
            if (!/^\d{4}-\d{2}$/.test(mesKey)) return; // solo columnas de mes
            const meta = this.parseNumber(metaRow[k] || '0');
            if (esTotal) this.metasTotalPorMes[mesKey] = meta;
            else (this.metasPorMes[mesKey] ??= {})[tipoBase] = meta;
          });
        });
      }
      // Leer hoja EVOLUTIVO: FECHAVENTA + MontoConsolidado → guardar mapa crudo por mes
      this.rawEvolutivoMap.clear();
      this.dataEvolutivo = [];
      this.seriesEvolutivoMain = ['Ventas'];
      this.seriesEvolutivoTrend = [];
      const evoSheetName = workbook.SheetNames.find(n => n.trim().toUpperCase() === 'EVOLUTIVO');
      if (evoSheetName) {
        const evoRows = XLSX.utils.sheet_to_json(workbook.Sheets[evoSheetName], { raw: true }) as any[];
        evoRows.forEach((r: any) => {
          const keys = Object.keys(r);
          const fechaKey = keys.find(k => k.trim().toUpperCase().replace(/\s+/g, '') === 'FECHAVENTA') || 'FECHAVENTA';
          const montoKey = keys.find(k => k.trim().toUpperCase().replace(/\s+/g, '') === 'MONTOCONSOLIDADO') || 'MontoConsolidado';
          const fecha = this.getFechaJS(r[fechaKey] ?? '');
          const monto = this.parseNumber(r[montoKey] ?? 0);
          if (!fecha || isNaN(fecha.getTime()) || monto <= 0) return;
          const key = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}`;
          this.rawEvolutivoMap.set(key, (this.rawEvolutivoMap.get(key) || 0) + monto);
        });
      }

      // Leer hoja AJUSTES: ajustes históricos de NCs por mes (Año | Mes | NotasCredito | Refacturacion)
      this.ajustesPorMes.clear();
      const ajustesSheetName = workbook.SheetNames.find(n => n.trim().toUpperCase() === 'AJUSTES');
      if (ajustesSheetName) {
        const ajustesRows = XLSX.utils.sheet_to_json(workbook.Sheets[ajustesSheetName], { raw: true }) as any[];
        ajustesRows.forEach((r: any) => {
          const anio = this.parseNumber(r['Año'] || r['AÑO'] || r['ANO'] || r['año'] || 0);
          const mes  = this.parseNumber(r['Mes'] || r['MES'] || r['mes'] || 0);
          const nc   = this.parseNumber(r['NotasCredito'] || r['NC'] || r['NOTASCREDITO'] || 0);
          const ref  = this.parseNumber(r['Refacturacion'] || r['REFACT'] || r['REFACTURACION'] || 0);
          if (anio > 0 && mes > 0) {
            const key = `${anio}-${String(mes).padStart(2, '0')}`;
            this.ajustesPorMes.set(key, Math.max(0, nc - ref));
          }
        });
      }

      this.generarMesesGlobalGo();
      this.actualizarFiltros();
      this.importando = false;
    };
    reader.onerror = () => { this.importando = false; };
    this.importando = true;
    reader.readAsArrayBuffer(file);
    input.value = '';
  }

  actualizarFiltros(): void {
    if (this.formVentas.valid) {
      this.aplicarFiltros();
    }
  }


  aplicarFiltros(): void {
    const fechaInicio = new Date(this.formVentas.value.fechaInicio);
    const fechaFin = new Date(this.formVentas.value.fechaFin);
    fechaInicio.setHours(0, 0, 0, 0);
    fechaFin.setHours(23, 59, 59, 999);

    const asesorSeleccionadoCode = this.formVentas.value.Asesores;
    const asesorObj = this.asesores.find(a => a.value === asesorSeleccionadoCode);
    const nombreFiltro = asesorObj && asesorObj.viewValue !== 'SELECCIONE ASESOR' ? asesorObj.viewValue.toUpperCase() : '';

    this.filtroVentas = this.dataVentas.filter(venta => {
      const fechaVenta = new Date(venta.FECHAVENTA);
      if (fechaVenta < fechaInicio || fechaVenta > fechaFin) return false;
      if (nombreFiltro) {
        return venta.Vendedor.includes(nombreFiltro);
      }
      return true;
    });

    this.filtroVentasDetalle = this.filtroVentas.filter(v => !v.NoCuenta);
    this.reconstruirCrucesRz(fechaInicio, fechaFin);

    this.filtrarNotasCredito();

    // Ventas SIN derivación (ago-2026+) que NO son CALL: cuentan en el global pero se
    // excluyen del avance por vendedor. Las CALL (TipoBase='CALL') SÍ suman al avance CALL.
    this.filtroVentasAvance = this.filtroVentas.filter(v => !this.esVentaOrfana(v));
    this.generarVentasSinDerivacion();

    this.calcularKPIs();
    this.aplicarAjustesEvolutivo();
    this.generarChartData();
    this.generarResumenPorVendedor();
    this.generarVentasPorPlazo();
    this.generarVentasPorSemana();
    this.generarVentasPorEntidad();
    this.generarMotosPorEntidad();
    this.generarMotosPorTipoProducto();
    this.generarMotosPorTipoBase();
    this.generarMotosAliados();
    this.generarMotosPorMarca();
    this.generarVentasPorTipoCredito();
    this.generarVentasPorTipoBase();
    this.generarVentasPorAsesorTipoBase();
    this.generarVentasPorLineaReal();
    this.generarChartMontoPorDia();
    this.generarChartNroVentasPorDia();
    this.generarChartMontoSemanal();
    this.generarChartMontoMensual();
    this.generarTablaVentasPorDiaMesActual();
    this.generarTablaOperacionesPorDiaMesActual();
    this.generarResumenBonosAsesor();
  }

  filtrarNotasCredito(): void {
    const fechaInicio = new Date(this.formVentas.value.fechaInicio);
    const fechaFin    = new Date(this.formVentas.value.fechaFin);
    fechaInicio.setHours(0, 0, 0, 0);
    fechaFin.setHours(23, 59, 59, 999);

    // Mes/año del rango seleccionado (no el mes actual del sistema)
    const anioSeleccionado = fechaFin.getFullYear();
    const mesSeleccionado  = fechaFin.getMonth() + 1;

    const asesorSeleccionadoCode = this.formVentas.value.Asesores;
    const asesorObj = this.asesores.find(a => a.value === asesorSeleccionadoCode);
    const nombreFiltro = asesorObj && asesorObj.viewValue !== 'SELECCIONE ASESOR'
      ? asesorObj.viewValue.toUpperCase() : '';

    this.filtroNotasCredito = this.dataNotasCredito
      .filter(nc => {
        const cumpleAsesor = !nombreFiltro || nc.Vendedor.includes(nombreFiltro);
        if (!cumpleAsesor) return false;

        const tieneAF = nc.AñoAF > 0 && nc.MesAF > 0;
        if (tieneAF) {
          // Ruta principal: la NC resta en su fecha de AFECTACIÓN si cae dentro del rango
          // (sirve para un rango de varios meses o de algunos días del mes).
          const fAF = new Date(nc.AñoAF, nc.MesAF - 1, nc.DiaAF > 0 ? nc.DiaAF : 1);
          return fAF >= fechaInicio && fAF <= fechaFin;
        }
        // Fallback: sin AF → usar FECHAVENTA contra el rango seleccionado
        const fechaNC = nc.FECHAVENTA as Date;
        return fechaNC >= fechaInicio && fechaNC <= fechaFin;
      })
      .map(nc => {
        const fNC = nc.FECHAVENTA as Date;
        // ventaDelMes: la VENTA (CV) de la NC es del mes seleccionado. Base del NETO: la NC
        // del mismo mes NETEA a 0 (se suma al Monto total y su NC la resta). Solo restan las
        // "arrastradas" (venta de un mes anterior anulada este mes).
        const ventaDelMes = fNC.getFullYear() === anioSeleccionado && (fNC.getMonth() + 1) === mesSeleccionado;
        // esRefacturacion (SOLO para el ícono de la columna del detalle, NO afecta el neto):
        // NC del mes con una RE-VENTA del mismo cliente ese mes (IDVENTA distinto, fecha ≥).
        const esRefacturacion = ventaDelMes && !!nc.DocIdentidad && this.dataVentas.some(v => {
          if (v.DocIdentidad !== nc.DocIdentidad) return false;
          if (v.IDVENTA === nc.IDVENTA) return false;
          if (v.FECHAVENTA < nc.FECHAVENTA) return false;
          const f = v.FECHAVENTA as Date;
          return f.getFullYear() === anioSeleccionado && (f.getMonth() + 1) === mesSeleccionado;
        });
        return { ...nc, ventaDelMes, esRefacturacion, MontoRefacturacion: esRefacturacion ? nc.MontoConsolidado : 0 };
      });
  }

  /** TODAS las NC del filtro (por su mes de afectación) por clave → se RESTAN del neto. */
  private agruparNCTodas(keyFn: (nc: any) => string, soloAvance = false): Map<string, number> {
    const map = new Map<string, number>();
    this.filtroNotasCredito.forEach(nc => {
      if (soloAvance && this.esVentaOrfana(nc)) return;   // orfandad no-CALL no toca el avance
      const key = keyFn(nc);
      map.set(key, (map.get(key) || 0) + (nc.MontoConsolidado || 0));
    });
    return map;
  }
  /** Ventas del filtro que NO cuentan (estado NC/incautación/error/moras/anulado) por clave
   *  → se restan del N° de operaciones. N° de operaciones = ventas del periodo que siguen
   *  vigentes (la refacturación sí cuenta: la original anulada ya no). Mismo criterio que el
   *  Reporte Global. Los montos no se tocan aquí. */
  private agruparNoCuentaOps(keyFn: (v: any) => string, soloAvance = false): Map<string, number> {
    const map = new Map<string, number>();
    (soloAvance ? this.filtroVentasAvance : this.filtroVentas).forEach(v => {
      if (!v.NoCuenta) return;
      const key = keyFn(v);
      map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }

  calcularKPIs(): void {
    // Monto total: SIEMPRE por mes de venta (congelado) — filtroVentas ya incluye toda
    // venta del mes, así se le haya aplicado una NC/incautación después.
    this.totalMontoVentas = Math.round(this.filtroVentas.reduce((sum, v) => sum + v.MontoConsolidado, 0));
    // NC/incautaciones del mes por su mes de AFECTACIÓN (ya filtradas en filtrarNotasCredito).
    this.totalNotasCredito = Math.round(this.filtroNotasCredito.reduce((sum, nc) => sum + nc.MontoConsolidado, 0));
    // Refacturación (informativa, para el ícono del detalle) = solo las que tuvieron re-venta.
    this.totalMontoRefacturacion = Math.round(this.filtroNotasCredito.reduce((sum, nc) => sum + (nc.MontoRefacturacion || 0), 0));
    // Monto neto = Monto total − NC de su propio mes de afectación. Las del mismo mes de la
    // venta netean a 0 (ya están sumadas en Monto total); las de meses posteriores restan
    // aparte, sin tocar el mes en que se hizo la venta.
    this.montoRealVentas = this.totalMontoVentas - this.totalNotasCredito;
    // Total Ventas (#): ventas del periodo SIN las de estado NC/incautación/error/moras/
    // anulado — mismo número que el detalle de ventas y el Reporte Global.
    this.totalVentas = this.filtroVentas.filter(v => !v.NoCuenta).length;
    this.ticket = this.totalVentas > 0 ? Math.round(this.montoRealVentas / this.totalVentas) : 0;

    // 2. Lógica de Proyección
    const hoy = new Date();
    const fechaFinFiltro = new Date(this.formVentas.value.fechaFin);

    // Extraemos año y mes para comparar periodos, no milisegundos
    const anioActual = hoy.getFullYear();
    const mesActual = hoy.getMonth();
    const anioFiltro = fechaFinFiltro.getFullYear();
    const mesFiltro = fechaFinFiltro.getMonth();

    // Verificamos si el mes seleccionado ya terminó
    const esMesPasado = anioFiltro < anioActual || (anioFiltro === anioActual && mesFiltro < mesActual);

    if (esMesPasado) {
      this.proyeccion = this.montoRealVentas;
    } else {
      const ultimoDiaMes = new Date(anioActual, mesActual + 1, 0).getDate();
      const diasTranscurridos = Math.max(1, hoy.getDate());
      const promedioDiario = this.montoRealVentas / diasTranscurridos;
      this.proyeccion = Math.round(promedioDiario * ultimoDiaMes);
    }
  }

  aplicarAjustesEvolutivo(): void {
    if (this.rawEvolutivoMap.size === 0) return;
    const hoy = new Date();
    const mesActualKey = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
    const ncNetaActual = Math.max(0, this.totalNotasCredito - this.totalMontoRefacturacion);

    this.dataEvolutivo = Array.from(this.rawEvolutivoMap.keys()).sort().map(k => {
      let monto = this.rawEvolutivoMap.get(k) || 0;
      // Mes actual: ajuste calculado automáticamente desde las NCs del Excel
      if (k === mesActualKey && ncNetaActual > 0) {
        monto = Math.max(0, monto - ncNetaActual);
      }
      // Meses pasados: ajuste histórico desde la hoja AJUSTES
      const ajusteHistorico = this.ajustesPorMes.get(k) || 0;
      if (k !== mesActualKey && ajusteHistorico > 0) {
        monto = Math.max(0, monto - ajusteHistorico);
      }
      const [anio, mes] = k.split('-');
      return {
        Periodo: `${this.getNombreMes(+mes).substring(0, 3).toUpperCase()} ${anio}`,
        Ventas: Math.round(monto)
      };
    });
    this.agregarLineaTendencia();
  }

  /**
   * ¿Es una venta "sin derivación" que NO debe sumar al avance del vendedor?
   * Las que traen CC (TipoBase='CALL') SÍ cuentan (avance CALL), así que se excluyen
   * de esta condición. Solo la orfandad real (Realzza sin derivación) no cuenta.
   */
  private esVentaOrfana(v: any): boolean {
    if (v.Extranjero) return false;   // marcada extranjero (no cruza por DNI) → sí cuenta al vendedor
    // Atribución MANUAL (asesor_manual): el usuario asignó a mano el vendedor (p.ej. Brenda con
    // CC12/BBDD, o una venta puesta en BRILLA). Aunque figure "sin derivación", SÍ debe contar
    // al vendedor asignado y NO listarse en la tabla de control. Aplica con o sin DNI.
    if (v.AtribManual) return false;
    return !!v.SinDerivacion && (v.TipoBase || '').toString().trim().toUpperCase() !== 'CALL';
  }

  /** Tabla de control: ventas sin derivación (no-CALL). Suman al global, no al avance. */
  private generarVentasSinDerivacion(): void {
    this.ventasSinDerivacion = this.filtroVentas
      .filter(v => this.esVentaOrfana(v))
      .map(v => ({
        IDVENTA:          v.IDVENTA,
        FECHAVENTA:       v.FECHAVENTA,
        MontoConsolidado: Math.round(v.MontoConsolidado || 0),
        DocIdentidad:     v.DocIdentidad,
        Productos:        v.Productos,
        Vendedor:         this.resolverNombreVendedor(v.Vendedor, v.TipoBase, v.FECHAVENTA),
        TipoBase:         v.TipoBase,
        EstadoVenta:      v.EstadoVenta,
      }))
      .sort((a, b) => (b.MontoConsolidado || 0) - (a.MontoConsolidado || 0));
  }

  private resolverNombreVendedor(vendedorOriginal: string, tipoBase: string = '', fecha?: Date): string {
    const nombreUp = (vendedorOriginal || '').toString().trim().toUpperCase();
    // Hasta octubre-2026, las 6 asesoras de Call Center (Patricia, Dexy, Karen, Maria,
    // Judy/Esmeralda, Juana) seguían siendo CALL en el CAP aunque cerraran una venta en
    // tienda (TipoBase='TIENDA' en vez de 'CALL') — toda su venta sumaba a la fila
    // "CALL", nunca a su nombre individual. Desde noviembre-2026 SOLO Patricia se sigue
    // agrupando así; el resto pasa a salir con su propio nombre (como cualquier otro
    // vendedor de tienda). Sin fecha (algún caller antiguo que no la pase), se mantiene
    // el criterio nuevo por seguridad.
    const antesDelCorteCall = !!fecha && (fecha.getFullYear() < 2026 || (fecha.getFullYear() === 2026 && fecha.getMonth() + 1 < 11));
    if (nombreUp === 'MORETO DELGADO PATRICIA ESTEFANY') return 'CALL';
    if (antesDelCorteCall && ASESORES_CALL_CENTER_CARTERA.has(nombreUp)) return 'CALL';
    // Para el resto: la fila "CALL" agrupa SOLO las ventas cuyo TipoBase es CALL. Una
    // venta de un vendedor Realzza que traiga un código CC en AsesorVenta pero sin
    // TipoBase CALL es Realzza y suma a su asesor Realzza real (no se separa a "CALL").
    if ((tipoBase || '').toString().trim().toUpperCase() === 'CALL') return 'CALL';
    if (this.grupoBrilla.has(vendedorOriginal)) return 'BRILLA';
    return this.nombresCortos[vendedorOriginal] || NOMBRE_CORTO_PIURA[vendedorOriginal] || vendedorOriginal;
  }

  generarChartData(): void {
    const map = new Map<string, number>();

    this.filtroVentasAvance.forEach(v => {
      const nombre = this.resolverNombreVendedor(v.Vendedor, v.TipoBase, v.FECHAVENTA);
      map.set(nombre, (map.get(nombre) || 0) + (v.MontoConsolidado || 0));
    });

    // Neto por vendedor: filtroVentasAvance ya incluye toda venta del mes (congelada); solo
    // resta las NC/incautaciones de su propio mes de afectación (AF).
    this.agruparNCTodas(nc => this.resolverNombreVendedor(nc.Vendedor, nc.TipoBase, nc.FECHAVENTA), true)
      .forEach((monto, nombre) => map.set(nombre, (map.get(nombre) || 0) - monto));

    this.chartData = Array.from(map, ([name, total]) => ({
      Vendedor: name,
      MontoTotal: Math.max(0, Math.round(total))
    })).sort((a, b) => b.MontoTotal - a.MontoTotal);
  }

  // 5. Formateador para las etiquetas del gráfico
  customizeMontoTexto = (arg: any) => {
    return arg.value ? `S/ ${Math.round(arg.value).toLocaleString('es-PE')}` : '';
  }

  generarChartMontoPorDia(): void {
    const dias = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    const mapSemana = new Map<string, Map<string, number>>();
    const allSemanas = new Set<string>();

    this.filtroVentas.forEach(v => {
      const f = v.FECHAVENTA;
      const diaNom = dias[f.getDay()];
      const semana = this.getSemanaISO(f);
      allSemanas.add(semana);
      if (!mapSemana.has(diaNom)) mapSemana.set(diaNom, new Map());
      const inner = mapSemana.get(diaNom)!;
      inner.set(semana, (inner.get(semana) || 0) + v.MontoConsolidado);
    });

    const semanasOrdenadas = Array.from(allSemanas).sort();
    this.semanas = semanasOrdenadas.map((s, i) => `Semana ${i + 1}`);
    const mapAlias = new Map<string, string>();
    semanasOrdenadas.forEach((s, i) => mapAlias.set(s, `Semana ${i + 1}`));

    this.chartPorDia = dias.map(dia => {
      const item: any = { Dia: dia };
      const inner = mapSemana.get(dia);
      if (inner) {
        inner.forEach((val, keySemana) => {
          item[mapAlias.get(keySemana)!] = Math.round(val);
        });
      }
      return item;
    });
  }

  generarChartNroVentasPorDia(): void {
    const dias = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sabado'];
    const mapSemana = new Map<string, Map<string, number>>();
    const allSemanas = new Set<string>();

    this.filtroVentas.forEach(v => {
      const f = v.FECHAVENTA;
      const diaNom = dias[f.getDay()];
      const semana = this.getSemanaISO(f);
      allSemanas.add(semana);
      if (!mapSemana.has(diaNom)) mapSemana.set(diaNom, new Map());
      const inner = mapSemana.get(diaNom)!;
      inner.set(semana, (inner.get(semana) || 0) + (v.NoCuenta ? 0 : 1));   // # ventas (sin las anuladas)
    });

    const semanasOrdenadas = Array.from(allSemanas).sort();
    this.semanas = semanasOrdenadas.map((s, i) => `Semana ${i + 1}`);
    const mapAlias = new Map<string, string>();
    semanasOrdenadas.forEach((s, i) => mapAlias.set(s, `Semana ${i + 1}`));

    this.chartNumeroVentasPorDia = dias.map(dia => {
      const item: any = { Dia: dia };
      const inner = mapSemana.get(dia);
      if (inner) {
        inner.forEach((val, keySemana) => {
          item[mapAlias.get(keySemana)!] = val;
        });
      }
      return item;
    });
  }

  generarChartMontoSemanal(): void {
    const map = new Map<string, Map<string, number>>();
    const allMeses = new Set<string>();
    const allSemanas = new Set<string>();

    this.filtroVentas.forEach(v => {
      const f = v.FECHAVENTA;
      const mes = this.getNombreMes(f.getMonth() + 1) + ' ' + f.getFullYear();
      const semana = `Semana ${this.getSemanaDelMes(f)}`;
      allMeses.add(mes);
      allSemanas.add(semana);
      if (!map.has(semana)) map.set(semana, new Map());
      const inner = map.get(semana)!;
      inner.set(mes, (inner.get(mes) || 0) + v.MontoConsolidado);
    });

    this.seriesMeses = Array.from(allMeses);
    const semanasOrd = Array.from(allSemanas).sort((a, b) => +a.split(' ')[1] - +b.split(' ')[1]);

    this.chartMontoSemanal = semanasOrd.map(sem => {
      const item: any = { Semana: sem };
      this.seriesMeses.forEach(m => {
        item[m] = Math.round(map.get(sem)?.get(m) || 0);
      });
      return item;
    });
  }

  generarChartMontoMensual(): void {
    const map = new Map<string, number>();
    this.filtroVentas.forEach(v => {
      const f = v.FECHAVENTA;
      const key = `${f.getFullYear()}-${(f.getMonth() + 1).toString().padStart(2, '0')}`;
      map.set(key, (map.get(key) || 0) + v.MontoConsolidado);
    });

    // Ajuste neto del mes en curso: restar solo las NCs puras (sin refacturación).
    const ncNeta = this.totalNotasCredito - this.totalMontoRefacturacion;
    if (ncNeta > 0) {
      const hoy = new Date();
      const mesActualKey = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
      if (map.has(mesActualKey)) {
        map.set(mesActualKey, Math.max(0, (map.get(mesActualKey) || 0) - ncNeta));
      }
    }

    const keysOrd = Array.from(map.keys()).sort();
    this.chartMontoMensual = keysOrd.map(k => {
      const [anio, mes] = k.split('-');
      return { Mes: `${this.getNombreMes(+mes)} ${anio}`, MontoTotal: Math.round(map.get(k) || 0) };
    });
  }

  generarTablaVentasPorDiaMesActual(): void {
    const inicio = new Date(this.formVentas.value.fechaInicio);
    const fin = new Date(this.formVentas.value.fechaFin);
    this.columnasDiasMes = [];
    for (let d = new Date(inicio); d <= fin; d.setDate(d.getDate() + 1)) {
      this.columnasDiasMes.push(d.getDate().toString());
    }
    const map = new Map<string, Map<string, number>>();
    this.filtroVentas.forEach(v => {
      const dStr = v.FECHAVENTA.getDate().toString();
      const vendedor = v.Vendedor;
      if (!map.has(vendedor)) map.set(vendedor, new Map());
      const inner = map.get(vendedor)!;
      inner.set(dStr, (inner.get(dStr) || 0) + v.MontoConsolidado);
    });
    this.ventasPorDiaMesActual = Array.from(map.keys()).map(vend => {
      const row: any = { Asesor: vend };
      this.columnasDiasMes.forEach(dia => { row[dia] = map.get(vend)?.get(dia) || 0; });
      return row;
    });
  }

  generarTablaOperacionesPorDiaMesActual(): void {
    const map = new Map<string, Map<string, number>>();
    this.filtroVentas.forEach(v => {
      const dStr = v.FECHAVENTA.getDate().toString();
      const vendedor = v.Vendedor;
      if (!map.has(vendedor)) map.set(vendedor, new Map());
      const inner = map.get(vendedor)!;
      inner.set(dStr, (inner.get(dStr) || 0) + (v.NoCuenta ? 0 : 1));   // # operaciones (sin las anuladas)
    });
    this.operacionesPorDiaMesActual = Array.from(map.keys()).map(vend => {
      const row: any = { Asesor: vend };
      this.columnasDiasMes.forEach(dia => { row[dia] = map.get(vend)?.get(dia) || 0; });
      return row;
    });
  }

  generarResumenPorVendedor(): void {
    const mapVentas = new Map<string, { monto: number; ops: number }>();
    this.filtroVentasAvance.forEach(v => {
      const nombre = this.resolverNombreVendedor(v.Vendedor, v.TipoBase, v.FECHAVENTA);
      const cur = mapVentas.get(nombre) || { monto: 0, ops: 0 };
      mapVentas.set(nombre, { monto: cur.monto + (v.MontoConsolidado || 0), ops: cur.ops + 1 });
    });

    // mapVentas ya viene de filtroVentasAvance, que incluye toda venta del mes (congelada).
    // Solo resta las NC/incautaciones de su propio mes de afectación.
    const mapNCTodas = this.agruparNCTodas(nc => this.resolverNombreVendedor(nc.Vendedor, nc.TipoBase, nc.FECHAVENTA), true);
    const mapNoCuentaOps = this.agruparNoCuentaOps(nc => this.resolverNombreVendedor(nc.Vendedor, nc.TipoBase, nc.FECHAVENTA), true);

    const rows: any[] = [];
    new Set<string>([...mapVentas.keys(), ...mapNCTodas.keys()]).forEach(nombre => {
      const data = mapVentas.get(nombre) || { monto: 0, ops: 0 };
      const montoNC = mapNCTodas.get(nombre) || 0;
      const montoNeto = data.monto - montoNC;
      rows.push({
        Vendedor: nombre,
        MontoVentas: Math.round(data.monto),
        MontoNC: Math.round(montoNC),
        MontoNeto: Math.round(montoNeto),
        NroOps: data.ops - (mapNoCuentaOps.get(nombre) || 0),
        TicketPromedio: data.ops > 0 ? Math.round(data.monto / data.ops) : 0,
        Participacion: 0
      });
    });

    const totalNeto = rows.reduce((sum, r) => sum + r.MontoNeto, 0);
    rows.forEach(r => {
      r.Participacion = totalNeto > 0 ? Math.round((r.MontoNeto / totalNeto) * 1000) / 10 : 0;
    });

    this.resumenPorVendedor = rows.sort((a, b) => b.MontoNeto - a.MontoNeto);
    this.maxMontoVendedor = this.resumenPorVendedor.length > 0 ? this.resumenPorVendedor[0].MontoVentas : 1;
  }

  /** Ventas por PLAZO (nº de cuotas 0–12) por vendedor. Contado = 0, Corto plazo = 1–6,
   *  Largo plazo = 7–12. El CONTEO son # de ventas (no-NC); el MONTO es NETO (bruto +
   *  NC del mismo mes − todas las NC por su mes de afectación), igual que el resumen por
   *  vendedor → el mTotal por vendedor cuadra con su Monto Neto y el gran total con el neto global. */
  generarVentasPorPlazo(): void {
    const map = new Map<string, any>();
    const cuotaDe = (x: any) => { let c = Number(x.Cuotas); if (isNaN(c) || c < 0) c = 0; if (c > 12) c = 12; return c; };
    const fila = (nombre: string) => {
      let r = map.get(nombre);
      if (!r) {
        r = { Vendedor: nombre, Contado: 0, Corto: 0, Largo: 0, Total: 0, mContado: 0, mCorto: 0, mLargo: 0, mTotal: 0 };
        for (let i = 0; i <= 12; i++) { r['c' + i] = 0; r['mc' + i] = 0; }
        map.set(nombre, r);
      }
      return r;
    };
    // Suma ops y/o monto al bucket de cuota correspondiente.
    const sumar = (r: any, cuota: number, ops: number, monto: number) => {
      r['c' + cuota] += ops; r['mc' + cuota] += monto;
      r.Total += ops; r.mTotal += monto;
      if (cuota === 0) { r.Contado += ops; r.mContado += monto; }
      else if (cuota <= 6) { r.Corto += ops; r.mCorto += monto; }
      else { r.Largo += ops; r.mLargo += monto; }
    };
    // Ventas (no-NC): 1 operación + su monto bruto.
    for (const v of this.filtroVentasAvance) {
      sumar(fila(this.resolverNombreVendedor(v.Vendedor, v.TipoBase, v.FECHAVENTA)), cuotaDe(v), 1, Number(v.MontoConsolidado) || 0);
    }
    // filtroVentasAvance ya incluye toda venta del mes (congelada); las NC/incautaciones
    // (por avance, excluye orfandad) solo restan en su propio mes de afectación (AF).
    // No tocan el conteo de operaciones.
    for (const nc of this.filtroNotasCredito) {
      if (this.esVentaOrfana(nc)) continue;
      const r = fila(this.resolverNombreVendedor(nc.Vendedor, nc.TipoBase, nc.FECHAVENTA));
      const cuota = cuotaDe(nc), m = nc.MontoConsolidado || 0;
      sumar(r, cuota, 0, -m);
    }
    this.ventasPorPlazo = [...map.values()].sort((a, b) => b.Total - a.Total);
  }

  private entidadDisplay(e: string): string {
    const u = (e || '').toString().trim().toUpperCase();
    if (u === 'LEONCITO') return 'REALZZA';
    return e || 'SIN ENTIDAD';
  }

  generarVentasPorSemana(): void {
    const config = [
      { label: 'Semana 1 (1-7)',   min: 1,  max: 7  },
      { label: 'Semana 2 (8-14)',  min: 8,  max: 14 },
      { label: 'Semana 3 (15-21)', min: 15, max: 21 },
      { label: 'Semana 4 (22-28)', min: 22, max: 28 },
      { label: 'Semana 5 (29-31)', min: 29, max: 31 },
    ];
    // Usar DiaAF (día del mes en curso en que se aplica la NC) para asignar semana.
    // Así evitamos que NCs de ventas antiguas caigan en semanas futuras.
    const semanaDeNCAF = (diaAF: number): string => {
      if (diaAF <= 7)  return 'Semana 1 (1-7)';
      if (diaAF <= 14) return 'Semana 2 (8-14)';
      if (diaAF <= 21) return 'Semana 3 (15-21)';
      if (diaAF <= 28) return 'Semana 4 (22-28)';
      return 'Semana 5 (29-31)';
    };
    // filtroVentas ya incluye toda venta del mes en su semana de VENTA (CV), congelada.
    // Las NC/incautaciones restan aparte en su semana de AFECTACIÓN (AF).
    const ncTodasPorSemanaAF = this.agruparNCTodas(nc => semanaDeNCAF(nc.DiaAF || 0));
    this.ventasPorSemana = config.map(s => {
      const ventas = this.filtroVentas.filter(v => {
        const dia = (v.FECHAVENTA as Date).getDate();
        return dia >= s.min && dia <= s.max;
      });
      const montoVentas = Math.round(ventas.reduce((sum, v) => sum + (v.MontoConsolidado || 0), 0));
      const montoNC = Math.round(ncTodasPorSemanaAF.get(s.label) || 0);
      const ops = ventas.length;
      return {
        Semana: s.label,
        MontoVentas: montoVentas,
        MontoNC: montoNC,
        // Sin recortar en 0 (igual que las demás tablas): si no, la suma de netos por
        // semana no cuadraría con el Monto Real global cuando una semana tiene más NC
        // arrastrada que ventas propias.
        MontoNeto: montoVentas - montoNC,
        NroOps: ventas.filter(v => !v.NoCuenta).length,
        TicketPromedio: ops > 0 ? Math.round(montoVentas / ops) : 0
      };
    });
  }

  generarVentasPorEntidad(): void {
    const mapVentas = new Map<string, { monto: number; ops: number }>();
    this.filtroVentas.forEach(v => {
      const ent = this.entidadDisplay(v.Entidad);
      const cur = mapVentas.get(ent) || { monto: 0, ops: 0 };
      mapVentas.set(ent, { monto: cur.monto + (v.MontoConsolidado || 0), ops: cur.ops + 1 });
    });
    const mapNCTodas = this.agruparNCTodas(nc => this.entidadDisplay(nc.Entidad));
    const mapNoCuentaOps = this.agruparNoCuentaOps(nc => this.entidadDisplay(nc.Entidad));
    const rows: any[] = [];
    new Set<string>([...mapVentas.keys(), ...mapNCTodas.keys()]).forEach(ent => {
      const data = mapVentas.get(ent) || { monto: 0, ops: 0 };
      const montoVentas = Math.round(data.monto);
      const montoNC = Math.round(mapNCTodas.get(ent) || 0);
      const montoNeto = montoVentas - montoNC;
      rows.push({ Entidad: ent, MontoVentas: montoVentas, MontoNC: montoNC,
        MontoNeto: montoNeto, NroOps: data.ops - (mapNoCuentaOps.get(ent) || 0),
        TicketPromedio: data.ops > 0 ? Math.round(data.monto / data.ops) : 0, Participacion: 0 });
    });
    const totalNeto = rows.reduce((sum, r) => sum + r.MontoNeto, 0);
    rows.forEach(r => { r.Participacion = totalNeto > 0 ? Math.round((r.MontoNeto / totalNeto) * 1000) / 10 : 0; });
    this.ventasPorEntidad = rows.sort((a, b) => b.MontoNeto - a.MontoNeto);
    this.maxMontoEntidad = this.ventasPorEntidad.length > 0 ? this.ventasPorEntidad[0].MontoVentas : 1;
  }

  /** ¿El producto de la venta (o de la NC) es una moto? Mismo criterio en las 3 tablas. */
  private esProductoMoto(tipoProducto: any): boolean {
    return (tipoProducto || '').toString().toUpperCase().includes('MOTO');
  }

  generarMotosPorEntidad(): void {
    const motos = this.filtroVentas.filter(v => this.esProductoMoto(v.TipoProducto));
    const allEnts = new Set(this.filtroVentas.map(v => this.entidadDisplay(v.Entidad)));
    const map = new Map<string, { monto: number; ops: number }>();
    allEnts.forEach(e => map.set(e, { monto: 0, ops: 0 }));
    motos.forEach(v => {
      const ent = this.entidadDisplay(v.Entidad);
      const cur = map.get(ent) || { monto: 0, ops: 0 };
      map.set(ent, { monto: cur.monto + (v.MontoConsolidado || 0), ops: cur.ops + 1 });
    });
    // NC/incautaciones de motos restan en su propio mes de afectación — mismo criterio
    // que Ventas por Entidad/Tipo de Crédito (agruparNCTodas). Las NC que NO son de moto
    // caen en una clave aparte y no tocan este cuadro.
    const mapNC = this.agruparNCTodas(nc => this.esProductoMoto(nc.TipoProducto) ? this.entidadDisplay(nc.Entidad) : '');
    const mapNoCuentaOps = this.agruparNoCuentaOps(nc => this.esProductoMoto(nc.TipoProducto) ? this.entidadDisplay(nc.Entidad) : '');
    this.motosPorEntidad = Array.from(map, ([Entidad, d]) => ({
      Entidad, Monto: Math.round(d.monto - (mapNC.get(Entidad) || 0)), NroOps: d.ops - (mapNoCuentaOps.get(Entidad) || 0)
    })).sort((a, b) => b.Monto - a.Monto);
    this.maxMontoMotoEntidad = this.motosPorEntidad.length > 0 ? this.motosPorEntidad[0].Monto : 1;
  }

  generarMotosPorTipoProducto(): void {
    const motos = this.filtroVentas.filter(v => this.esProductoMoto(v.TipoProducto));
    const map = new Map<string, { monto: number; ops: number }>();
    motos.forEach(v => {
      const tipo = v.TipoProducto || 'SIN TIPO';
      const cur = map.get(tipo) || { monto: 0, ops: 0 };
      map.set(tipo, { monto: cur.monto + (v.MontoConsolidado || 0), ops: cur.ops + 1 });
    });
    const mapNC = this.agruparNCTodas(nc => this.esProductoMoto(nc.TipoProducto) ? (nc.TipoProducto || 'SIN TIPO') : '');
    const mapNoCuentaOps = this.agruparNoCuentaOps(nc => this.esProductoMoto(nc.TipoProducto) ? (nc.TipoProducto || 'SIN TIPO') : '');
    this.motosPorTipoProducto = Array.from(map, ([TipoProducto, d]) => ({
      TipoProducto, Monto: Math.round(d.monto - (mapNC.get(TipoProducto) || 0)), NroOps: d.ops - (mapNoCuentaOps.get(TipoProducto) || 0)
    })).sort((a, b) => b.Monto - a.Monto);
    this.maxMontoMotoTipo = this.motosPorTipoProducto.length > 0 ? this.motosPorTipoProducto[0].Monto : 1;
  }

  /** Motos por TIPO DE BASE (fuente: Referidos, Tienda, BBDD, KOMMO, Market Place, etc.),
   *  no por entidad/financiadora — es la clasificación TipoBase de ventas_realzza. Se
   *  muestran TODAS las motos (incl. "SIN TIPO DE BASE") para que el total cuadre con
   *  Motos por Entidad y Motos por Tipo Producto, que están al lado. */
  generarMotosPorTipoBase(): void {
    const motos = this.filtroVentas.filter(v => this.esProductoMoto(v.TipoProducto));
    const map = new Map<string, { monto: number; ops: number }>();
    motos.forEach(v => {
      const tipo = (v.TipoBase || '').toString().trim().toUpperCase() || 'SIN TIPO DE BASE';
      const cur = map.get(tipo) || { monto: 0, ops: 0 };
      map.set(tipo, { monto: cur.monto + (v.MontoConsolidado || 0), ops: cur.ops + 1 });
    });
    const claveNC = (nc: any) => this.esProductoMoto(nc.TipoProducto)
      ? ((nc.TipoBase || '').toString().trim().toUpperCase() || 'SIN TIPO DE BASE')
      : '';
    const mapNC = this.agruparNCTodas(claveNC);
    const mapNoCuentaOps = this.agruparNoCuentaOps(claveNC);
    this.motosPorTipoBase = Array.from(map, ([TipoBase, d]) => ({
      TipoBase, Monto: Math.round(d.monto - (mapNC.get(TipoBase) || 0)), NroOps: d.ops - (mapNoCuentaOps.get(TipoBase) || 0)
    })).sort((a, b) => b.Monto - a.Monto);
    this.maxMontoMotoTipoBase = this.motosPorTipoBase.length > 0 ? this.motosPorTipoBase[0].Monto : 1;
  }

  generarVentasPorTipoCredito(): void {
    const tipoKey = (v: any): string => {
      const entidad = (v.Entidad || '').toString().trim().toUpperCase();
      return entidad === 'GLOBAL GO'
        ? 'CONTADO'
        : (v.TipoCredito || 'SIN TIPO').toString().trim().toUpperCase();
    };

    const mapVentas = new Map<string, { monto: number; ops: number }>();
    this.filtroVentas.forEach(v => {
      const tipo = tipoKey(v);
      const cur = mapVentas.get(tipo) || { monto: 0, ops: 0 };
      mapVentas.set(tipo, { monto: cur.monto + (v.MontoConsolidado || 0), ops: cur.ops + 1 });
    });

    const mapNCTodas = this.agruparNCTodas(tipoKey);
    const mapNoCuentaOps = this.agruparNoCuentaOps(tipoKey);

    const rows: any[] = [];
    new Set<string>([...mapVentas.keys(), ...mapNCTodas.keys()]).forEach(tipo => {
      const data = mapVentas.get(tipo) || { monto: 0, ops: 0 };
      const montoVentas = Math.round(data.monto);
      const montoNC = Math.round(mapNCTodas.get(tipo) || 0);
      rows.push({
        TipoCredito: tipo,
        MontoVentas: montoVentas,
        MontoNC: montoNC,
        MontoNeto: montoVentas - montoNC,
        NroOps: data.ops - (mapNoCuentaOps.get(tipo) || 0),
        TicketPromedio: data.ops > 0 ? Math.round(data.monto / data.ops) : 0,
        Participacion: 0
      });
    });

    const totalMonto = rows.reduce((sum, r) => sum + r.MontoVentas, 0);
    rows.forEach(r => {
      r.Participacion = totalMonto > 0 ? Math.round((r.MontoVentas / totalMonto) * 1000) / 10 : 0;
    });
    rows.sort((a, b) => b.MontoVentas - a.MontoVentas);
    this.maxMontoTipoCredito = rows.length > 0 ? rows[0].MontoVentas : 1;
    this.ventasPorTipoCredito = rows;
  }

  /** Pivot: vendedor (asesor) × TipoBase, con el monto NETO (ventas − NC sin refacturación). */
  generarVentasPorAsesorTipoBase(): void {
    const tiposSet = new Set<string>();
    this.filtroVentasAvance.forEach(v => tiposSet.add((v.TipoBase || 'SIN TIPO').toString().trim().toUpperCase()));
    this.filtroNotasCredito.forEach(nc => { if (!this.esVentaOrfana(nc)) tiposSet.add((nc.TipoBase || 'SIN TIPO').toString().trim().toUpperCase()); });
    this.tiposBaseUnicos = Array.from(tiposSet).sort();

    const map = new Map<string, Map<string, number>>();   // asesor → tipoBase → monto
    const acum = (nombre: string, tipo: string, monto: number) => {
      if (!map.has(nombre)) map.set(nombre, new Map());
      const inner = map.get(nombre)!;
      inner.set(tipo, (inner.get(tipo) || 0) + monto);
    };
    this.filtroVentasAvance.forEach(v => {
      acum(this.resolverNombreVendedor(v.Vendedor, v.TipoBase, v.FECHAVENTA), (v.TipoBase || 'SIN TIPO').toString().trim().toUpperCase(), v.MontoConsolidado || 0);
    });
    this.filtroNotasCredito.forEach(nc => {
      // filtroVentasAvance ya incluye toda venta del mes (congelada, aunque luego se haya
      // anulado); la NC/incautación resta aparte en su propio mes de afectación.
      if (this.esVentaOrfana(nc)) return;
      acum(this.resolverNombreVendedor(nc.Vendedor, nc.TipoBase, nc.FECHAVENTA), (nc.TipoBase || 'SIN TIPO').toString().trim().toUpperCase(), -(nc.MontoConsolidado || 0));
    });

    const rows: any[] = [];
    map.forEach((tiposMap, nombre) => {
      const row: any = { Asesor: nombre };
      let total = 0;
      this.tiposBaseUnicos.forEach(tipo => { const raw = Math.round(tiposMap.get(tipo) || 0); row[tipo] = raw; total += raw; });
      row['Total'] = total;
      rows.push(row);
    });
    rows.sort((a, b) => b.Total - a.Total);
    this.ventasPorAsesorTipoBase = rows;
  }

  generarVentasPorTipoBase(): void {
    const mapVentas = new Map<string, { monto: number; ops: number }>();
    this.filtroVentas.forEach(v => {
      const tipo = (v.TipoBase || 'SIN TIPO').toString().trim().toUpperCase();
      const cur = mapVentas.get(tipo) || { monto: 0, ops: 0 };
      mapVentas.set(tipo, { monto: cur.monto + (v.MontoConsolidado || 0), ops: cur.ops + 1 });
    });

    const claveTipoBaseNC = (nc: any) => (nc.TipoBase || 'SIN TIPO').toString().trim().toUpperCase();
    const mapNCTodas = this.agruparNCTodas(claveTipoBaseNC);
    const mapNoCuentaOps = this.agruparNoCuentaOps(claveTipoBaseNC);

    // Metas del MES filtrado (según fechaFin del filtro).
    const fechaFin = new Date(this.formVentas.value.fechaFin);
    const mesKey = `${fechaFin.getFullYear()}-${String(fechaFin.getMonth() + 1).padStart(2, '0')}`;
    const metasMes = this.metasPorMes[mesKey] || {};

    // Todos los tipos con ventas, con NC (aunque no tengan ventas ese mes) o con meta.
    // Incluir los de solo-NC es clave para que la suma de netos cuadre con el Monto Real.
    const tipos = new Set<string>([...mapVentas.keys(), ...mapNCTodas.keys(), ...Object.keys(metasMes)]);

    const rows: any[] = [];
    tipos.forEach(tipo => {
      const data = mapVentas.get(tipo) || { monto: 0, ops: 0 };
      const montoVentas = Math.round(data.monto);
      const montoNC = Math.round(mapNCTodas.get(tipo) || 0);
      // Sin clamp a 0: el neto puede ser negativo (más NC arrastradas que ventas ese mes)
      // para que la suma de netos cuadre con el Monto Real global.
      const montoNeto = montoVentas - montoNC;
      const meta = metasMes[tipo] || 0;
      rows.push({
        TipoBase: tipo,
        MontoVentas: montoVentas,
        MontoNeto: montoNeto,
        NroOps: data.ops - (mapNoCuentaOps.get(tipo) || 0),
        TicketPromedio: data.ops > 0 ? Math.round(data.monto / data.ops) : 0,
        Participacion: 0,
        Meta: meta,
        PorcentajeAvance: meta > 0 ? Math.round((montoVentas / meta) * 1000) / 10 : 0
      });
    });

    const totalMonto = rows.reduce((sum, r) => sum + r.MontoVentas, 0);
    rows.forEach(r => {
      r.Participacion = totalMonto > 0 ? Math.round((r.MontoVentas / totalMonto) * 1000) / 10 : 0;
    });

    rows.sort((a, b) => b.MontoVentas - a.MontoVentas);
    this.maxMontoTipoBase = Math.max(rows[0]?.MontoVentas || 0, 1);
    // Totales reales calculados sobre TODOS los tipos (incl. SIN TIPO) para el pie de tabla.
    this.totalMontoVentasTipoBase = totalMonto;
    this.totalNetoTipoBase = rows.reduce((s, r) => s + r.MontoNeto, 0);
    // La fila "SIN TIPO" (normalmente solo NC) NO se muestra, pero su neto sigue en el total.
    this.ventasPorTipoBase = rows.filter(r => (r.TipoBase || '').toString().trim().toUpperCase() !== 'SIN TIPO');

    // Cuota del mes general = suma de las metas de todos los tipos de base.
    this.totalCuotaMes = rows.reduce((s, r) => s + (r.Meta || 0), 0);
    this.totalAvanceTipoBase = this.totalCuotaMes > 0
      ? Math.round((totalMonto / this.totalCuotaMes) * 1000) / 10 : 0;
    // Participación total = 100% por definición cuando hay ventas.
    this.totalPartTipoBase = totalMonto > 0 ? 100 : 0;
  }

  generarChartEvolutivo(): void {
    const map = new Map<string, number>();
    this.dataVentas.forEach(v => {
      const f = v.FECHAVENTA as Date;
      const key = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}`;
      map.set(key, (map.get(key) || 0) + (v.MontoConsolidado || 0));
    });
    const keysOrd = Array.from(map.keys()).sort();
    this.dataEvolutivo = keysOrd.map(k => {
      const [anio, mes] = k.split('-');
      return {
        Periodo: `${this.getNombreMes(+mes).substring(0, 3).toUpperCase()} ${anio}`,
        Ventas: Math.round(map.get(k) || 0)
      };
    });
    this.seriesEvolutivoMain = ['Ventas'];
    this.agregarLineaTendencia();
  }

  generarVentasPorLineaReal(): void {
    const fechaInicio = new Date(this.formVentas.value.fechaInicio);
    const fechaFin = new Date(this.formVentas.value.fechaFin);
    fechaInicio.setHours(0, 0, 0, 0);
    fechaFin.setHours(23, 59, 59, 999);

    const map = new Map<string, { valorVenta: number; margen: number; ops: number }>();

    this.dataMargen.forEach(mr => {
      const fecha = mr.FECHAVENTA as Date;
      if (fecha < fechaInicio || fecha > fechaFin) return;
      const linea = mr.LineaReal;
      const cur = map.get(linea) || { valorVenta: 0, margen: 0, ops: 0 };
      map.set(linea, {
        valorVenta: cur.valorVenta + (mr.ValorVenta || 0),
        margen: cur.margen + (mr.MargenTotal || 0),
        ops: cur.ops + 1
      });
    });

    const rows: any[] = [];
    map.forEach((data, linea) => {
      rows.push({
        LineaReal: linea,
        ValorVenta: Math.round(data.valorVenta),
        NroOps: data.ops,
        MargenTotal: Math.round(data.margen),
        PorcentajeMargen: data.valorVenta > 0
          ? Math.round((data.margen / data.valorVenta) * 1000) / 10 : 0,
        TicketPromedio: data.ops > 0 ? Math.round(data.valorVenta / data.ops) : 0,
        Participacion: 0
      });
    });

    const totalVV = rows.reduce((s, r) => s + r.ValorVenta, 0);
    const totalMg = rows.reduce((s, r) => s + r.MargenTotal, 0);
    rows.forEach(r => {
      r.Participacion = totalVV > 0 ? Math.round((r.ValorVenta / totalVV) * 1000) / 10 : 0;
    });

    rows.sort((a, b) => b.ValorVenta - a.ValorVenta);
    this.maxValorVentaLineaReal = rows.length > 0 ? rows[0].ValorVenta : 1;
    this.ventasPorLineaReal = rows;
    this.totalPctMargenLineaReal = totalVV > 0
      ? Math.round((totalMg / totalVV) * 1000) / 10 : 0;
  }

  onCellPreparedTipoBase(e: any): void {
    if (e.rowType === 'header') {
      const esMetaCol = e.column.dataField === 'Meta' || e.column.dataField === 'PorcentajeAvance';
      e.cellElement.style.backgroundColor = esMetaCol ? '#1565C0' : '#293964';
      e.cellElement.style.color = 'white';
      e.cellElement.style.fontWeight = 'bold';
      e.cellElement.style.textAlign = 'center';
    }
    if (e.rowType === 'data') {
      if (e.column.dataField === 'Meta' || e.column.dataField === 'PorcentajeAvance') {
        e.cellElement.style.backgroundColor = '#e3f2fd';
      }
      if (e.column.dataField === 'PorcentajeAvance') {
        const pct = e.data.PorcentajeAvance || 0;
        if (pct >= 80) e.cellElement.style.color = '#2E7D32';
        else if (pct >= 50) e.cellElement.style.color = '#E65100';
        else e.cellElement.style.color = '#b71c1c';
        e.cellElement.style.fontWeight = '700';
      }
    }
    if (e.rowType === 'totalFooter') {
      e.cellElement.style.fontWeight = 'bold';
      e.cellElement.style.backgroundColor = '#f0f3fa';
    }
  }

  /** Clase de moto. Las trimotos de carga vienen en la BD como 'MOTO TAXI': se separan
   *  por el nombre del producto (p. ej. "TRIMOTO DE CARGA SS250ZH…"). */
  private claseMoto(v: any): 'LINEAL' | 'TAXI' | 'CARGA' {
    if (/\bCARG(A|UER[AO]S?)\b/.test((v.Productos || '').toString().toUpperCase())) return 'CARGA';
    return (v.TipoProducto || '').toString().toUpperCase().includes('TAXI') ? 'TAXI' : 'LINEAL';
  }

  /** Marca = última palabra del producto ("… NEGRO SSENDA SSENDA" → SSENDA). */
  private marcaMoto(v: any): string {
    const palabras = (v.Productos || '').toString().toUpperCase().split(/[^A-ZÑ0-9]+/).filter(Boolean);
    return palabras.length ? palabras[palabras.length - 1] : 'SIN MARCA';
  }

  private readonly textoSoles = (c: any) => c.value ? 'S/ ' + formatNumber(Math.round(c.value), '#,##0') : '–';
  private readonly textoUnidades = (c: any) => c.value ? String(c.value) : '–';

  /** Motos vendidas con aliados y con crédito propio (entidad LEONCITO) por vendedor. Incluye las no derivadas. Monto NETO
   *  (− NC/incautaciones en su mes de afectación) y N° sin anuladas ni refacturaciones:
   *  mismo criterio que "Motos por Entidad", con la que debe cuadrar. */
  generarMotosAliados(): void {
    const ENTIDADES = ['GLOBAL GO', 'ALFIN', 'EFECTIVA', 'LEONCITO'];
    const TITULOS: Record<string, string> = { LEONCITO: 'CRÉDITO PROPIO' };
    const CLASES = [
      { id: 'LINEAL', caption: 'MOTO LINEAL' },
      { id: 'TAXI',   caption: 'MOTOTAXI' },
      { id: 'CARGA',  caption: 'MOTO CARGUERA' },
    ];
    const filas = new Map<string, any>();
    const sumar = (v: any, signo: 1 | -1) => {
      const ent = ENTIDADES.indexOf((v.Entidad || '').toString().trim().toUpperCase());
      if (ent < 0 || !this.esProductoMoto(v.TipoProducto)) return;
      const nombre = this.resolverNombreVendedor(v.Vendedor, v.TipoBase, v.FECHAVENTA);
      let fila = filas.get(nombre);
      if (!fila) {
        fila = { Vendedor: nombre, Total: 0, TotalOps: 0 };
        ENTIDADES.forEach((_, e) => { fila[`ops${e}`] = 0; CLASES.forEach(c => fila[`m${e}${c.id}`] = 0); });
        filas.set(nombre, fila);
      }
      const monto = signo * (v.MontoConsolidado || 0), op = signo > 0 && !v.NoCuenta ? 1 : 0;
      fila[`m${ent}${this.claseMoto(v)}`] += monto; fila.Total += monto;
      fila[`ops${ent}`] += op; fila.TotalOps += op;
    };
    this.filtroVentas.forEach(v => sumar(v, 1));
    this.filtroNotasCredito.forEach(nc => sumar(nc, -1));
    this.motosAliados = Array.from(filas.values())
      .filter(f => f.TotalOps || Math.round(f.Total))
      .sort((a, b) => b.Total - a.Total);
    const usadas = new Set<string>();
    ENTIDADES.forEach((_, e) => CLASES.forEach(c => {
      if (this.motosAliados.some(f => Math.round(f[`m${e}${c.id}`]))) usadas.add(`m${e}${c.id}`);
    }));

    const soles = (dataField: string, caption: string, extra: any = {}) => ({
      dataField, caption, alignment: 'center', dataType: 'number', customizeText: this.textoSoles, ...extra });
    const unidades = (dataField: string, caption: string, extra: any = {}) => ({
      dataField, caption, alignment: 'center', dataType: 'number', width: 75, customizeText: this.textoUnidades, ...extra });

    // Solo las clases que se vendieron con cada entidad, para no llenar la tabla de vacíos.
    this.motosAliadosColumnas = [
      { dataField: 'Vendedor', caption: 'VENDEDOR', alignment: 'left', minWidth: 110 },
      ...ENTIDADES.map((entidad, e) => ({
        caption: TITULOS[entidad] || entidad, alignment: 'center', name: `ent${e}`,
        columns: [
          ...CLASES.filter(c => usadas.has(`m${e}${c.id}`)).map(c => soles(`m${e}${c.id}`, c.caption)),
          unidades(`ops${e}`, 'N° OPS', { cssClass: 'moto-ops' }),
        ],
      })),
      { caption: 'TOTAL', alignment: 'center', name: 'entTotal', columns: [
        unidades('TotalOps', 'N° OPS', { cssClass: 'moto-ops' }),
        soles('Total', 'MONTO NETO', { cssClass: 'moto-total' }),
      ] },
    ];
    this.motosAliadosResumen = { totalItems: [
      { column: 'Vendedor', displayFormat: 'TOTAL', alignment: 'left' },
      ...[...usadas, 'Total'].map(column => ({ column, summaryType: 'sum', customizeText: this.textoSoles })),
      ...[...ENTIDADES.map((_, e) => `ops${e}`), 'TotalOps'].map(column => ({ column, summaryType: 'sum', customizeText: this.textoUnidades })),
    ] };
  }

  /** Motos por MARCA (todas las entidades). Monto neto y N° con el mismo criterio que
   *  "Motos por Entidad", para que los totales cuadren entre sí. */
  generarMotosPorMarca(): void {
    const marcas = new Map<string, any>();
    const asesores = new Map<string, any>();
    const marcaDe = (m: string) => {
      if (!marcas.has(m)) marcas.set(m, { Marca: m, Lineal: 0, Taxi: 0, Carga: 0, NroOps: 0, Monto: 0, Participacion: 0 });
      return marcas.get(m);
    };
    this.filtroVentas.filter(v => this.esProductoMoto(v.TipoProducto)).forEach(v => {
      const marca = this.marcaMoto(v);
      const fila = marcaDe(marca);
      fila.Monto += v.MontoConsolidado || 0;
      if (v.NoCuenta) return;
      fila.NroOps++;
      const clase = this.claseMoto(v);
      fila[clase === 'LINEAL' ? 'Lineal' : clase === 'TAXI' ? 'Taxi' : 'Carga']++;
      const nombre = this.resolverNombreVendedor(v.Vendedor, v.TipoBase, v.FECHAVENTA);
      const a = asesores.get(nombre) || { Vendedor: nombre, Total: 0, porMarca: new Map<string, number>() };
      a.Total++;
      a.porMarca.set(marca, (a.porMarca.get(marca) || 0) + 1);
      asesores.set(nombre, a);
    });
    this.filtroNotasCredito.filter(nc => this.esProductoMoto(nc.TipoProducto))
      .forEach(nc => marcaDe(this.marcaMoto(nc)).Monto -= nc.MontoConsolidado || 0);

    const totalOps = Array.from(marcas.values()).reduce((s, m) => s + m.NroOps, 0);
    this.motosPorMarca = Array.from(marcas.values())
      .map(m => ({ ...m, Monto: Math.round(m.Monto), Participacion: totalOps ? m.NroOps / totalOps * 100 : 0 }))
      .filter(m => m.NroOps || m.Monto)
      .sort((a, b) => b.NroOps - a.NroOps || b.Monto - a.Monto);
    this.maxMontoMotoMarca = Math.max(1, ...this.motosPorMarca.map(m => m.Monto));

    const conVentas = this.motosPorMarca.filter(m => m.NroOps).map(m => m.Marca as string);
    this.motosMarcaAsesorColumnas = [
      { dataField: 'Vendedor', caption: 'ASESOR', alignment: 'left', minWidth: 110 },
      ...conVentas.map((marca, i) => ({
        dataField: `marca${i}`, caption: marca, alignment: 'center', dataType: 'number', customizeText: this.textoUnidades })),
      { dataField: 'Total', caption: 'TOTAL', alignment: 'center', dataType: 'number', width: 80, cssClass: 'moto-total' },
    ];
    this.motosMarcaAsesorResumen = { totalItems: [
      { column: 'Vendedor', displayFormat: 'TOTAL', alignment: 'left' },
      ...[...conVentas.map((_, i) => `marca${i}`), 'Total'].map(column => ({ column, summaryType: 'sum', displayFormat: '{0}' })),
    ] };
    this.motosMarcaAsesor = Array.from(asesores.values()).map(a => {
      const fila: any = { Vendedor: a.Vendedor, Total: a.Total };
      conVentas.forEach((marca, i) => fila[`marca${i}`] = a.porMarca.get(marca) || 0);
      return fila;
    }).sort((a, b) => b.Total - a.Total);
  }

  /** Cabecera de Motos con aliados: cada entidad con su color para ubicarla de un vistazo. */
  onCellPreparedAliados(e: any) {
    this.onCellPreparedResumen(e);
    if (e.rowType !== 'header') return;
    const COLORES: Record<string, string> = { ent0: '#1A5FAD', ent1: '#C2560C', ent2: '#2F7D32', ent3: '#6A3FB5', entTotal: '#293964' };
    const campo = (e.column?.dataField || '').toString();
    const m = /^(?:m|ops)(\d)/.exec(campo);
    const color = COLORES[e.column?.name] || (m ? COLORES[`ent${m[1]}`] : COLORES['entTotal']);
    e.cellElement.style.setProperty('background-color', color, 'important');
    e.cellElement.style.setProperty('color', '#fff', 'important');
  }

  generarMesesGlobalGo(): void {
    const mesesSet = new Set<string>();
    this.dataGlobalGo.forEach(v => {
      const f: Date = v.FECHAVENTA;
      const key = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}`;
      mesesSet.add(key);
    });
    const mesesOrdenados = Array.from(mesesSet).sort().map(k => {
      const [y, m] = k.split('-');
      return { value: k, label: `${this.getNombreMes(+m)} ${y}` };
    });
    // Opción inicial "Seleccionar" (value vacío) → muestra la data general de todos los meses.
    this.mesesGlobalGo = [{ value: '', label: 'Seleccionar (Todos)' }, ...mesesOrdenados];
    // Por defecto arranca en "Seleccionar" para listar toda la data al cargar.
    this.mesSeleccionadoGlobalGo = '';
    this.filtrarGlobalGo();
  }

  filtrarGlobalGo(): void {
    if (!this.mesSeleccionadoGlobalGo) {
      this.filtroGlobalGo = this.dataGlobalGo.filter(v => !v.NoCuenta);   // sin anuladas (NC/incautación/...)
      return;
    }
    this.filtroGlobalGo = this.dataGlobalGo.filter(v => {
      if (v.NoCuenta) return false;
      const f: Date = v.FECHAVENTA;
      const key = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}`;
      return key === this.mesSeleccionadoGlobalGo;
    });
  }

  onAsesorChanged(e: any) { this.actualizarFiltros(); }

  getFechaJS(excelDate: any): Date {
    if (typeof excelDate === 'number' && excelDate > 0) {
      const utc_days = Math.floor(excelDate - 25569);
      const utc_value = utc_days * 86400 * 1000;
      const date_info = new Date(utc_value);
      return new Date(date_info.getUTCFullYear(), date_info.getUTCMonth(), date_info.getUTCDate());
    }
    const str = (excelDate || '').toString().trim();
    // Handle Peruvian DD/MM/YYYY format (not parseable by native Date constructor)
    const dmy = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dmy) return new Date(+dmy[3], +dmy[2] - 1, +dmy[1]);
    const parsed = new Date(str);
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }

  parseNumber(value: any): number {
    if (typeof value === 'number') return value;
    if (typeof value === 'string') {
      return Number(value.replace(/,/g, '').replace(/[^0-9.-]+/g, '')) || 0;
    }
    return 0;
  }

  /**
   * Convierte la `fecha` de margen_ventas (llega como ISO UTC, p. ej.
   * "2026-08-14T00:00:00.000Z") a un Date en fecha LOCAL sin desfase de zona horaria.
   * `new Date(iso)` interpretaría la medianoche UTC como el día ANTERIOR 19:00 en Lima
   * (UTC-5) y corría cada venta un día hacia atrás → totales por mes/línea equivocados.
   */
  private fechaLocal(f: any): Date | null {
    if (!f) return null;
    const s = String(f).slice(0, 10);            // "YYYY-MM-DD"
    const [y, m, d] = s.split('-').map(Number);
    if (!y || !m || !d) { const dt = new Date(f); return isNaN(dt.getTime()) ? null : dt; }
    return new Date(y, m - 1, d);                 // medianoche local, sin correr el día
  }

  getNombreMes(mes: number): string {
    const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    return meses[mes - 1] || '';
  }

  getSemanaDelMes(date: Date): number {
    const firstDay = new Date(date.getFullYear(), date.getMonth(), 1);
    const dayOfMonth = date.getDate();
    return Math.ceil((dayOfMonth + firstDay.getDay()) / 7);
  }

  getSemanaISO(date: Date): string {
    const tmp = new Date(date.getTime());
    tmp.setHours(0, 0, 0, 0);
    tmp.setDate(tmp.getDate() + 3 - ((tmp.getDay() + 6) % 7));
    const firstThursday = new Date(tmp.getFullYear(), 0, 4);
    firstThursday.setDate(firstThursday.getDate() + 3 - ((firstThursday.getDay() + 6) % 7));
    const weekNumber = 1 + Math.round(((tmp.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getDay() + 6) % 7)) / 7);
    return `${tmp.getFullYear()}-W${weekNumber.toString().padStart(2, '0')}`;
  }

  exportar(): void {
    if (this.dataGrid) this.excelService.exportarDesdeGrid("ReporteVentasRealzza", this.dataGrid);
  }

  exportarGlobalGo(): void {
    if (this.gridGlobalGo) this.excelService.exportarDesdeGrid("DetalleGlobalGO", this.gridGlobalGo);
  }

  abrirPopup(tipo: string) {
    if (tipo === 'asesor') this.popupVisibleAsesor = true;
    if (tipo === 'dia') this.popupVisibleDia = true;
    if (tipo === 'nroVentas') this.popupVisibleNroVentas = true;
    if (tipo === 'ventasSemanal') this.popupVisibleVentasSemanal = true;
    if (tipo === 'ventasPorMes') this.popupVisibleVentasPorMes = true;
  }

  customizeCurrencyText(cellInfo: any) {
    return `S/. ${(cellInfo.value || 0).toLocaleString('es-PE', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  }

  // customizeMontoTexto = (pointInfo: any): string => {
  //   if (!pointInfo.value) return '';
  //   return Math.round(pointInfo.value).toLocaleString('en-US');
  // };

  onCellPrepared(e: any) {
    if (e.rowType === 'header') {
      e.cellElement.style.backgroundColor = "#293964";
      e.cellElement.style.color = "white";
      e.cellElement.style.fontWeight = "bold";
    }
  }

  onCellPreparedResumen(e: any) {
    if (e.rowType === 'header') {
      e.cellElement.style.backgroundColor = '#293964';
      e.cellElement.style.color = 'white';
      e.cellElement.style.fontWeight = 'bold';
      e.cellElement.style.textAlign = 'center';
    }
    if (e.rowType === 'data') {
      if (e.column.dataField === 'MontoNC' && e.data.MontoNC > 0) {
        e.cellElement.style.color = '#b71c1c';
        e.cellElement.style.fontWeight = '600';
      }
      if (e.column.dataField === 'MontoNeto') {
        e.cellElement.style.color = '#2E7D32';
        e.cellElement.style.fontWeight = '700';
      }
    }
    if (e.rowType === 'totalFooter') {
      e.cellElement.style.fontWeight = 'bold';
      e.cellElement.style.backgroundColor = '#f0f3fa';
    }
  }

  onCellPreparedMoto(e: any) {
    if (e.rowType === 'header') {
      e.cellElement.style.backgroundColor = '#E65100';
      e.cellElement.style.color = 'white';
      e.cellElement.style.fontWeight = 'bold';
      e.cellElement.style.textAlign = 'center';
    }
    if (e.rowType === 'totalFooter') {
      e.cellElement.style.fontWeight = 'bold';
      e.cellElement.style.backgroundColor = '#fff3e0';
    }
  }

  onCellPreparedNC(e: any) {
    if (e.rowType === 'header') {
      e.cellElement.style.backgroundColor = "#b71c1c";
      e.cellElement.style.color = "white";
      e.cellElement.style.fontWeight = "bold";
      e.cellElement.style.textAlign = "center";
    }
    if (e.rowType === 'totalFooter') {
      e.cellElement.style.backgroundColor = "#ffebee";
      e.cellElement.style.fontWeight = "bold";
      e.cellElement.style.color = "#b71c1c";
    }
  }



  // ─── BONOS ───────────────────────────────────────────────────────────────────

  /** Escala de bono Realzza: la ÚNICA, en shared/bonos-realzza.ts (misma que Pago de Bonos). */
  calcularBonoVentasCampo(proyeccion: number): number { return bonoRealzza(this.tiendaVentas, proyeccion); }

  /**
   * Tabla "Proyección de bonos por vendedor": usa la FÓRMULA ÚNICA (shared/bonos-realzza.ts),
   * la misma de Pago de Bonos → los dos módulos dan exactamente lo mismo. Los totales se
   * calculan exactos (no sumando filas redondeadas) y cuadran con el KPI "Monto real ventas":
   *   cierre tienda = neto asesores − ventas en otras tiendas + ventas sin derivación.
   */
  generarResumenBonosAsesor(): void {
    const hoy = new Date();
    const fechaInicio = new Date(this.formVentas.value.fechaInicio);
    const fechaFin = new Date(this.formVentas.value.fechaFin);
    const asesorObj = this.asesores.find(a => a.value === this.formVentas.value.Asesores);
    const nombreFiltro = asesorObj && asesorObj.viewValue !== 'SELECCIONE ASESOR' ? asesorObj.viewValue.toUpperCase() : '';
    const base = nombreFiltro ? this.ventasBono.filter(v => v.vendedor.includes(nombreFiltro)) : this.ventasBono;
    const tienda = (this.tiendaVentas || 'REALZZA') as any;
    const res = calcularBonosRealzza(base, tienda, fechaInicio, fechaFin, (v, f) => this.tiendas.tiendaDeVendedor(v, f));

    const esPasado = fechaFin.getFullYear() < hoy.getFullYear() ||
      (fechaFin.getFullYear() === hoy.getFullYear() && fechaFin.getMonth() < hoy.getMonth());
    const diasMesSel = new Date(fechaFin.getFullYear(), fechaFin.getMonth() + 1, 0).getDate();
    const mesCompleto = fechaInicio.getDate() === 1 && fechaFin.getDate() === diasMesSel
      && fechaInicio.getMonth() === fechaFin.getMonth() && fechaInicio.getFullYear() === fechaFin.getFullYear();
    const diasTranscurridos = Math.max(1, hoy.getDate() - 1);

    this.tablaBonosAsesor = res.filas.map(f => {
      const proyeccion = proyeccionRealzza(f.neto, fechaInicio, fechaFin, hoy);
      const netoPos = Math.max(0, f.neto);
      return {
        ASESOR: f.clave === 'CALL' || f.clave === 'BRILLA' ? f.clave
          : (this.nombresCortos[f.clave] || NOMBRE_CORTO_PIURA[f.clave] || f.clave),
        VENTAS: f.ventas,
        NC: f.nc,
        OTRASTIENDAS: f.otras,
        NETO: f.neto,
        TICKET: f.ops > 0 ? Math.round(f.ventas / f.ops) : 0,
        TICKETDIARIO: (esPasado || mesCompleto) ? netoPos / diasMesSel : netoPos / diasTranscurridos,
        PROYECCION: proyeccion,
        BONO: bonoDeFilaRz(f.clave, tienda, proyeccion),
      };
    });
    this.bonosTot = { ...res.totales, bono: this.tablaBonosAsesor.reduce((s, r) => s + (r.BONO || 0), 0) };
    this.bonosCierre = res.cierre;
    this.bonosSinDeriv = res.sinDerivacion;
  }

  /** Fila CALL: su venta se ve aquí, pero el bono se paga en la sección Call. */
  textoBono = (c: any): string => c.value === null ? 'Se paga en Call' : c.valueText;

  onCellPreparedBonos(e: any) {
    if (e.rowType === 'header') {
      e.cellElement.style.padding = '8px';
      e.cellElement.style.backgroundColor = '#293964';
      e.cellElement.style.color = 'white';
      e.cellElement.style.textAlign = 'center';
      e.cellElement.style.fontWeight = 'bold';
    }
    if (e.rowType === 'data') {
      e.cellElement.style.border = '1px solid #ccc';
      e.cellElement.style.textAlign = 'center';
      e.cellElement.style.fontWeight = 'bold';
      if (e.column?.dataField === 'NC' && e.value > 0) {
        e.cellElement.style.setProperty('color', '#b71c1c', 'important');
      }
      if (e.column?.dataField === 'NETO') {
        e.cellElement.style.setProperty('color', '#2E7D32', 'important');
      }
      if (e.column?.dataField === 'BONO') {
        const valor = e.value;
        if (valor >= 700) {
          e.cellElement.style.setProperty('background-color', '#4CAF50', 'important');
          e.cellElement.style.color = 'black';
        } else if (valor >= 300) {
          e.cellElement.style.setProperty('background-color', '#63C967', 'important');
          e.cellElement.style.color = 'black';
        } else if (valor > 0) {
          e.cellElement.style.setProperty('background-color', '#7BD17F', 'important');
          e.cellElement.style.color = 'black';
        }
      }
    }
  }
}

interface ChartData {
  Vendedor: string;
  MontoTotal: number;
}