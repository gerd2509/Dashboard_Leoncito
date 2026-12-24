import { Component, OnInit, OnDestroy, HostListener, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { AgendamientosComponent } from "../features/agendamientos/agendamientos.component";
import { GestionContactXHoraComponent } from "../features/Gestion/gestion-contact-x-hora/gestion-contact-x-hora.component";
import { CierreGestionComponent } from "../features/cierre-gestion/cierre-gestion.component";
import { VentasComponent } from "../features/ventas/ventas.component";
import { ConvertidorExcelCsvComponent } from "../features/convertidor-excel-csv/convertidor-excel-csv.component";
import { VentaXPlazoAvComponent } from "../features/venta-x-plazo-av/venta-x-plazo-av.component";
import { VentasCampoComponent } from "../features/ventas-campo/ventas-campo.component";
import { PagoBonosComponent } from "../features/pago-bonos/pago-bonos.component";
import { VentasSedesComponent } from "../features/ventas-sedes/ventas-sedes.component";
import { GestionCampoRealzzaComponent } from "../features/Gestion/gestion-campo-realzza/gestion-campo-realzza.component";
import { AgendamientosCampoComponent } from "../features/agendamientos/agendamientos-campo/agendamientos-campo.component";
import { AgendamientosSedesComponent } from "../features/agendamientos/agendamientos-sedes/agendamientos-sedes.component";
import { ComparativoVentasComponent } from "../features/comparativo-ventas/comparativo-ventas.component";
import { PostVentaComponent } from "../features/post-venta/post-venta.component";
import { GestionPostVentaComponent } from "../features/Gestion/gestion-post-venta/gestion-post-venta.component";
import { EvolucionTipoClienteComponent } from "../features/evolucion-tipo-cliente/evolucion-tipo-cliente.component";
import { GestionKommoComponent } from "../features/Gestion/gestion-kommo/gestion-kommo.component";
import { AgendamientosKommoComponent } from "../features/agendamientos/agendamientos-kommo/agendamientos-kommo.component";
import { ControlGestionSedeComponent } from "../features/control-gestion-sede/control-gestion-sede.component";
import { CierreGestionSedesComponent } from "../features/cierre-gestion-sedes/cierre-gestion-sedes.component";
import { AvanceMetasComponent } from "../features/avance-metas/avance-metas.component";
import { ReporteGlobalComponent } from "../features/reporte-global/reporte-global.component";
import { VentasLineaComponent } from "../features/ventas-linea/ventas-linea.component";
import { VentasXTipoProductoComponent } from "../features/ventas-x-tipo-producto/ventas-x-tipo-producto.component";
import { EvolutivoAsesorComponent } from "../features/evolutivo-asesor/evolutivo-asesor.component";
import { ListadoKommoRealzzaComponent } from "../features/listado-kommo-realzza/listado-kommo-realzza.component";
import { EmbudoMarketPlaceComponent } from "../features/embudo-market-place/embudo-market-place.component";
import { GestionSedeComponent } from "../features/Gestion/gestion-sede/gestion-sede.component";
import { GestionDerivacionesSedeComponent } from "../features/Gestion/gestion-derivaciones-sede/gestion-derivaciones-sede.component";
import { GestionCallSedesComponent } from "../features/Gestion/gestion-call-sedes/gestion-call-sedes.component";
import { ControlCallSedesComponent } from "../features/control-call-sedes/control-call-sedes.component";
import { EvolucionRegistrosComponent } from "../features/evolucion-registros/evolucion-registros.component";
import { MiPanelComponent } from "../features/mi-panel/mi-panel.component";
import { RegistroAsistenciaComponent } from "../features/registro-asistencia/registro-asistencia.component";
import { SeguridadComponent } from "../features/seguridad/seguridad.component";
import { LimpiezaBbddComponent } from "../features/limpieza-bbdd/limpieza-bbdd.component";
import { GpsRutaComponent } from "../features/gps-ruta/gps-ruta.component";
import { PizarraMetasComponent } from "../features/pizarra-metas/pizarra-metas.component";
import { AvanceCarteraComponent } from "../features/avance-cartera/avance-cartera.component";
import { TendenciaCarteraComponent } from "../features/tendencia-cartera/tendencia-cartera.component";
import { EmbudosGestionComponent } from "../features/embudos-gestion/embudos-gestion.component";
import { Seguimiento135Component } from "../features/seguimiento-135/seguimiento-135.component";
import { AulaVirtualComponent } from "../features/aula-virtual/aula-virtual.component";
import { AulaVirtualAdminComponent } from "../features/aula-virtual-admin/aula-virtual-admin.component";
import { RegistroGestionComponent } from "../features/registro-gestion/registro-gestion.component";
import { RegistroSupervisorComponent } from "../features/control-supervisor/registro-supervisor/registro-supervisor.component";
import { ControlSupervisorComponent } from "../features/control-supervisor/control-supervisor.component";
import { GestionSupervisorComponent } from "../features/control-supervisor/gestion-supervisor/gestion-supervisor.component";
import { ActividadRealzzaComponent } from "../features/actividad-realzza/actividad-realzza.component";
import { HorariosComponent } from "../features/horarios/horarios.component";
import { ComparativoCarteraVentasComponent } from "../features/comparativo-cartera-ventas/comparativo-cartera-ventas.component";
import { ConcrecionCarteraComponent } from "../features/concrecion-cartera/concrecion-cartera.component";
import { MaestroCapComponent } from "../features/maestro-cap/maestro-cap.component";
import { MaestroMetasSedeComponent } from "../features/maestro-metas-sede/maestro-metas-sede.component";
import { RegistroCobranzaComponent } from "../features/registro-cobranza/registro-cobranza.component";
import { RegistroMarketPlaceComponent } from "../features/registro-market-place/registro-market-place.component";
import { LogisticaComponent } from "../features/logistica/logistica.component";
import { RegistroDerivacionesComponent } from "../features/registro-derivaciones/registro-derivaciones.component";
import { MaduracionLeadsComponent } from "../features/maduracion-leads/maduracion-leads.component";
import { RegistroKommoComponent } from "../features/registro-kommo/registro-kommo.component";
import { AtribucionCallComponent } from "../features/atribucion-call/atribucion-call.component";
import { CargaVentasComponent } from "../features/carga-ventas/carga-ventas.component";
import { GeneracionBaseComponent } from "../features/generacion-base/generacion-base.component";
import { AuthService } from '../services/auth.service';
import { NavegacionService } from '../services/navegacion.service';
import { LionIconComponent } from '../shared/lion-icon/lion-icon.component';
import { RecordatorioPulsoComponent } from '../shared/recordatorio-pulso/recordatorio-pulso.component';
import { RecordatorioCronogramaComponent } from '../shared/recordatorio-cronograma/recordatorio-cronograma.component';
import { CierreDiarioRealzzaComponent } from '../features/cierre-diario-realzza/cierre-diario-realzza.component';
import { PanelSupervisorComponent } from '../features/panel-supervisor/panel-supervisor.component';
import { esJefaturaRealzza } from '../shared/canal-usuario';
import { EvaluacionVendedorComponent } from '../features/evaluacion-vendedor/evaluacion-vendedor.component';
import { PermissionsService } from '../services/permissions.service';
import { SedeConfigService } from '../services/sede-config.service';
import { BrandService, Brand } from '../services/brand.service';
import { nombreCorto } from '../shared/asesores';

interface SubItem { label: string; icon: string; modulo: string; }
interface MenuItem {
  icon: string;
  label: string;
  modulo?: string;
  adminOnly?: boolean;
  submenu?: SubItem[];
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule, MatIconModule,
    LionIconComponent,
    RecordatorioPulsoComponent,
    RecordatorioCronogramaComponent,
    CierreDiarioRealzzaComponent,
    EvaluacionVendedorComponent,
    PanelSupervisorComponent,
    AgendamientosComponent,
    GestionContactXHoraComponent,
    CierreGestionComponent,
    VentasComponent,
    ConvertidorExcelCsvComponent,
    VentaXPlazoAvComponent,
    VentasCampoComponent,
    PagoBonosComponent,
    VentasSedesComponent,
    GestionCampoRealzzaComponent,
    AgendamientosCampoComponent,
    ComparativoVentasComponent,
    PostVentaComponent,
    GestionPostVentaComponent,
    EvolucionTipoClienteComponent,
    GestionKommoComponent,
    AgendamientosKommoComponent,
    AgendamientosSedesComponent,
    ControlGestionSedeComponent,
    CierreGestionSedesComponent,
    AvanceMetasComponent,
    ReporteGlobalComponent,
    VentasLineaComponent,
    VentasXTipoProductoComponent,
    EvolutivoAsesorComponent,
    ListadoKommoRealzzaComponent,
    EmbudoMarketPlaceComponent,
    GestionSedeComponent,
    GestionDerivacionesSedeComponent,
    GestionCallSedesComponent,
    ControlCallSedesComponent,
    EvolucionRegistrosComponent,
    MiPanelComponent,
    RegistroAsistenciaComponent,
    SeguridadComponent,
    LimpiezaBbddComponent,
    GpsRutaComponent,
    PizarraMetasComponent,
    AvanceCarteraComponent,
    TendenciaCarteraComponent,
    EmbudosGestionComponent,
    Seguimiento135Component,
    AulaVirtualComponent,
    AulaVirtualAdminComponent,
    RegistroGestionComponent,
    RegistroSupervisorComponent,
    ControlSupervisorComponent,
    GestionSupervisorComponent,
    ActividadRealzzaComponent,
    HorariosComponent,
    ComparativoCarteraVentasComponent,
    ConcrecionCarteraComponent,
    MaestroCapComponent,
    MaestroMetasSedeComponent,
    RegistroCobranzaComponent,
    RegistroMarketPlaceComponent,
    LogisticaComponent,
    RegistroDerivacionesComponent,
    MaduracionLeadsComponent,
    RegistroKommoComponent,
    AtribucionCallComponent,
    CargaVentasComponent,
    GeneracionBaseComponent,
  ],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css']
})
export class DashboardComponent implements OnInit, OnDestroy {
  sidebarVisible = true;
  isMobile = false;
  moduloSeleccionado = '';
  submenuAbierto: string | null = null;
  menuItemsVisibles: MenuItem[] = [];

  // ── 🦁 Mascota Leoncito ──
  readonly frases = [
    '¡Vamos, equipo! 🦁',
    '¡A vender! 🚀',
    '¡Tú puedes! 💪',
    'Leoncito contigo 🦁',
    '¡Hoy es un gran día! ☀️',
  ];
  fraseIndex = 0;
  celebrando = false;
  private fraseTimer?: ReturnType<typeof setInterval>;
  private celebrarTimer?: ReturnType<typeof setTimeout>;

  // ── Paleta de acentos por sección (mismos colores que el confeti del
  // leoncito): cada grupo del menú recibe un color fijo e identificable,
  // y el topbar usa el mismo color para el módulo abierto. ──
  readonly paletaMenu: string[] = [
    '240,116,32',   // naranja marca
    '46,204,113',   // verde
    '0,206,201',    // teal
    '232,67,147',   // rosa
    '255,193,69',   // ámbar
    '79,195,247',   // celeste
    '142,111,247',  // morado
    '255,107,107',  // coral
    '92,107,192',   // índigo
    '38,198,218',   // cian
  ];

  readonly menuItems: MenuItem[] = [
    { icon: 'dashboard_customize', label: 'Mi Panel', modulo: 'mi-panel' },
    { icon: 'location_on', label: 'Registro de Asistencia', modulo: 'registro-asistencia' },
    {
      icon: 'event', label: 'Agendamientos',
      submenu: [
        { label: 'CALL CENTER', icon: 'call',      modulo: 'agendamientos' },
        { label: 'REALZZA',     icon: 'storefront', modulo: 'agendamientos-campo' },
        { label: 'KOMMO',       icon: 'public',     modulo: 'agendamientos-kommo' },
        { label: 'SEDES',       icon: 'location_city', modulo: 'agendamientos-sedes' }
      ]
    },
    {
      icon: 'bar_chart', label: 'Gestión',
      submenu: [
        { label: 'CALL CENTER', icon: 'call',      modulo: 'gestion' },
        { label: 'REALZZA',     icon: 'storefront', modulo: 'gestion-campo' },
        { label: 'Post Venta',  icon: 'storefront', modulo: 'gestion-post-venta' },
        { label: 'KOMMO',       icon: 'public',        modulo: 'gestion-kommo' },
        { label: 'REGISTRO KOMMO', icon: 'hub',        modulo: 'registro-kommo' },
        { label: 'SEDES',       icon: 'location_city', modulo: 'gestion-sede' },
        { label: 'DERIVACIONES SEDES', icon: 'call_split', modulo: 'gestion-derivaciones-sede' },
        { label: 'CALL SEDES',  icon: 'call',          modulo: 'gestion-call-sedes' },
        { label: 'REGISTRO GESTIÓN', icon: 'assignment_turned_in', modulo: 'registro-gestion' },
        { label: 'REGISTRO MARKET PLACE', icon: 'storefront', modulo: 'registro-market-place' },
        { label: 'REGISTRO DERIVACIONES', icon: 'call_split', modulo: 'registro-derivaciones' }
      ]
    },
    {
      icon: 'shopping_cart', label: 'Ventas',
      submenu: [
        { label: 'CALL CENTER',  icon: 'call',      modulo: 'ventas' },
        { label: 'ATRIBUCIÓN', icon: 'how_to_reg', modulo: 'atribucion-call' },
        { label: 'REALZZA',      icon: 'storefront', modulo: 'ventas-campo' },
        { label: 'PAGO DE BONOS', icon: 'military_tech', modulo: 'pago-bonos' },
        { label: 'SEDES',        icon: 'location_city', modulo: 'ventas-sedes' },
        { label: 'COMPARATIVO',  icon: 'balance',    modulo: 'ventas-comparativo' },
        { label: 'EVOLUTIVO',    icon: 'balance',    modulo: 'evolucion-tipo-cliente' },
        { label: 'AVANCE DE METAS', icon: 'flag',    modulo: 'avance-metas' },
        { label: 'REPORTE GLOBAL', icon: 'public',  modulo: 'reporte-global' },
        { label: 'VENTAS POR LÍNEA', icon: 'category', modulo: 'ventas-linea' },
        { label: 'VENTAS × TIPO PRODUCTO', icon: 'category', modulo: 'ventas-x-tipo-producto' },
        { label: 'EVOLUTIVO POR ASESOR', icon: 'trending_up', modulo: 'evolutivo-asesor' },
        { label: 'PLAZO AV',     icon: 'storefront', modulo: 'ventas-plazo-av' }
      ]
    },
    {
      icon: 'location_city', label: 'Control & Sedes',
      submenu: [
        { label: 'Control Gestión Sede', icon: 'location_city', modulo: 'control-gestion-sede' },
        { label: 'Cierre Gestión Sedes', icon: 'fact_check',    modulo: 'cierre-gestion-sedes' },
        { label: 'Control Call Sedes',   icon: 'call',          modulo: 'control-call-sedes' },
        { label: 'Evolución de Registros', icon: 'insights',    modulo: 'evolucion-registros' },
        { label: 'Pizarra de Metas',     icon: 'dashboard',     modulo: 'pizarra-metas' }
      ]
    },
    {
      icon: 'fact_check', label: 'Supervisión Realzza',
      submenu: [
        { label: 'Registro Supervisor', icon: 'fact_check',       modulo: 'registro-supervisor' },
        { label: 'Control Supervisor',  icon: 'event_available',  modulo: 'control-supervisor' },
        { label: 'Gestión Supervisor',  icon: 'fact_check',       modulo: 'gestion-supervisor' },
        { label: 'Actividad Realzza',   icon: 'schedule',         modulo: 'actividad-realzza' },
        { label: 'Horarios',            icon: 'calendar_month',   modulo: 'horarios' },
        { label: 'Plantilla de Cierre', icon: 'assignment_turned_in', modulo: 'cierre-diario-realzza' },
        { label: 'Evaluación de Vendedores', icon: 'military_tech', modulo: 'evaluacion-vendedor' }
      ]
    },
    {
      icon: 'analytics', label: 'Análisis',
      submenu: [
        { label: 'Cierre Gestión',        icon: 'done_all',       modulo: 'cierre' },
        { label: 'Avance de Cartera',     icon: 'trending_up',    modulo: 'avance-cartera' },
        { label: 'Tendencia de Cartera',  icon: 'insights',       modulo: 'tendencia-cartera' },
        { label: 'Embudos de Gestión',    icon: 'filter_alt',     modulo: 'embudos-gestion' },
        { label: 'Seguimiento 1-3-5-7',   icon: 'repeat',         modulo: 'seguimiento-135' },
        { label: 'Comparativo Cartera Ventas Piso', icon: 'compare_arrows', modulo: 'comparativo-cartera-ventas' },
        { label: 'Concreción de Cartera por Sede', icon: 'insights',        modulo: 'concrecion-cartera' },
        { label: 'Post Venta — Análisis', icon: 'post_add',       modulo: 'post-venta' },
        { label: 'Maduración de Leads',   icon: 'hub',            modulo: 'maduracion-leads' },
        { label: 'Listado Kommo — Realzza', icon: 'fact_check',   modulo: 'listado-kommo-realzza' },
        { label: 'Embudo Market Place',   icon: 'filter_alt',     modulo: 'embudo-market-place' }
      ]
    },
    {
      icon: 'school', label: 'Capacitación',
      submenu: [
        { label: 'Aula Virtual',              icon: 'auto_stories', modulo: 'aula-virtual' },
        { label: 'Aula Virtual — Contenido',  icon: 'edit_note',    modulo: 'aula-virtual-admin' },
      ]
    },
    {
      icon: 'build', label: 'Herramientas',
      submenu: [
        { label: 'Conversor CSV',        icon: 'sync_alt',           modulo: 'conversor-csv' },
        { label: 'Limpieza BBDD',        icon: 'cleaning_services',  modulo: 'limpieza-bbdd' },
        { label: 'Optimizar Rutas GPS',  icon: 'route',              modulo: 'gps-ruta' },
        { label: 'Carga de Ventas',      icon: 'cloud_upload',       modulo: 'carga-ventas' },
        { label: 'Generación de Base',   icon: 'dataset',            modulo: 'generacion-base' }
      ]
    },
    {
      icon: 'local_shipping', label: 'Logística',
      submenu: [
        { label: 'Registrar Entrega',     icon: 'add_box',        modulo: 'logistica-registrar' },
        { label: 'Control de Entregas',   icon: 'fact_check',     modulo: 'logistica-entregas' },
        { label: 'Calendario de Entregas', icon: 'calendar_month', modulo: 'logistica-calendario' },
        { label: 'Lista de Despacho',      icon: 'local_shipping', modulo: 'logistica-despacho' },
        { label: 'Ruta de Reparto',        icon: 'route',          modulo: 'logistica-rutas' },
        { label: 'Inventario de Productos', icon: 'inventory_2',   modulo: 'logistica-inventario' },
      ]
    },
    { icon: 'badge',                label: 'Maestro CAP',         modulo: 'maestro-cap', adminOnly: true },
    { icon: 'flag',                 label: 'Metas por Sede',      modulo: 'maestro-metas-sede', adminOnly: true },
    { icon: 'request_quote',        label: 'Registro Cobranza',   modulo: 'registro-cobranza', adminOnly: true },
    { icon: 'admin_panel_settings', label: 'Seguridad',           modulo: 'seguridad', adminOnly: true },
    // Primera pantalla del administrador y de las jefaturas de Realzza (va arriba en el menú; se
    // declara al final para no cambiar los colores de los demás grupos).
    { icon: 'space_dashboard', label: 'Panel de Supervisión', modulo: 'panel-supervisor' },
  ];

  constructor(
    public auth: AuthService,
    private permissions: PermissionsService,
    private sedeConfig: SedeConfigService,
    private brandSvc: BrandService,
  ) {}

  async ngOnInit(): Promise<void> {
    this.aplicarViewport();   // en celular el menú arranca cerrado (drawer)

    // El Panel de Supervisión no depende de la matriz: se abre ya, sin esperar los permisos.
    if (this.vePanelSupervision) this.moduloSeleccionado = 'panel-supervisor';

    // Trae la matriz de permisos desde la BD (Neon) antes de armar el menú.
    await this.permissions.cargarDesdeBackend();
    this.menuItemsVisibles = this.calcularMenuVisible();

    const u = this.auth.getUsuario();
    if (u && !this.vePanelSupervision) {
      // Los vendedores siempre entran a "Mi Panel" como primera vista.
      const vendedorConPanel = u.rol === 'vendedor'
        && this.permissions.canAccess('mi-panel', u.rol, u.sede, u.modulos);
      if (vendedorConPanel) {
        this.moduloSeleccionado = 'mi-panel';
      } else {
        for (const item of this.menuItemsVisibles) {
          if (item.submenu?.length) {
            const primer = item.submenu.find(s => s.modulo);
            if (primer) {
              this.moduloSeleccionado = primer.modulo;
              this.submenuAbierto = item.label;
              break;
            }
          } else if (item.modulo) {
            this.moduloSeleccionado = item.modulo;
            break;
          }
        }
      }
    }

    // "Registro cerrado" (21:00) → Entendido devuelve al usuario a su panel.
    this.subPanel = this.navegacion.irAlPanel$.subscribe(() => this.irAPanel());

    // Frases rotativas del leoncito
    this.fraseTimer = setInterval(() => {
      this.fraseIndex = (this.fraseIndex + 1) % this.frases.length;
    }, 4500);
  }

  ngOnDestroy(): void {
    clearInterval(this.fraseTimer);
    clearTimeout(this.celebrarTimer);
    this.subPanel?.unsubscribe();
  }

  private readonly navegacion = inject(NavegacionService);
  private subPanel?: { unsubscribe(): void };

  /** Abre el panel del usuario: Panel de Supervisión (jefaturas) o Mi Panel (vendedores). */
  irAPanel(): void {
    const u = this.auth.getUsuario();
    if (this.vePanelSupervision) this.irAModulo('panel-supervisor');
    else if (u && this.permissions.canAccess('mi-panel', u.rol, u.sede, u.modulos)) this.irAModulo('mi-panel');
  }

  /** Frase actual del leoncito. */
  get frase(): string {
    return this.frases[this.fraseIndex];
  }

  /** Inicial del usuario para el badge del leoncito (fallback: L de Leoncito). */
  get inicial(): string {
    const n = this.auth.getUsuario()?.nombre?.trim() ?? '';
    return n ? n.charAt(0).toUpperCase() : 'L';
  }

  /** Marca (Leoncito / Realzza) según la sede del usuario. */
  get brand(): Brand {
    return this.brandSvc.fromUsuario(this.auth.getUsuario());
  }

  /** Dispara la animación de celebración (confeti + festejo) por un instante. */
  celebrar(): void {
    this.celebrando = true;
    clearTimeout(this.celebrarTimer);
    this.celebrarTimer = setTimeout(() => (this.celebrando = false), 1300);
  }

  /** Administrador y jefaturas de Realzza: no necesita asignarse en Seguridad. */
  private get vePanelSupervision(): boolean {
    const u = this.auth.getUsuario();
    return u?.rol === 'admin' || esJefaturaRealzza(u);
  }

  private calcularMenuVisible(): MenuItem[] {
    const u = this.auth.getUsuario();
    if (!u) return [];
    const esPanel = (i: MenuItem) => i.modulo === 'panel-supervisor';
    if (u.rol === 'admin') return [...this.menuItems.filter(esPanel), ...this.menuItems.filter(i => !esPanel(i))];

    const esGlobal = ['todas', 'call'].includes(u.sede.toLowerCase());
    const nombreSede = esGlobal ? 'Sedes' : (this.sedeConfig.getConfig(u.sede)?.nombre ?? u.sede);
    const sedeUpper = nombreSede.toUpperCase();

    const visibles = this.menuItems
      .map(item => {
        if (item.adminOnly) return null;
        if (esPanel(item)) return this.vePanelSupervision ? item : null;
        if (item.submenu) {
          const subs = item.submenu
            .filter(s => this.permissions.canAccess(s.modulo, u.rol, u.sede, u.modulos))
            .map(s => ({
              ...s,
              label:
                s.modulo === 'gestion-sede'         ? `PISO ${sedeUpper}` :
                s.modulo === 'gestion-call-sedes'   ? `CALL ${sedeUpper}` :
                s.modulo === 'ventas-sedes'         ? `SEDE ${sedeUpper}` :
                s.modulo === 'control-gestion-sede' ? `Control Gestión ${nombreSede}` :
                s.modulo === 'cierre-gestion-sedes' ? `Cierre Gestión ${nombreSede}` :
                s.modulo === 'control-call-sedes'   ? `Control Call ${nombreSede}` :
                s.label,
            }));
          return subs.length ? { ...item, submenu: subs } : null;
        }
        if (!item.modulo || !this.permissions.canAccess(item.modulo, u.rol, u.sede, u.modulos)) return null;
        const label =
          item.modulo === 'control-gestion-sede' ? `Control Gestión ${nombreSede}` :
          item.modulo === 'cierre-gestion-sedes' ? `Cierre Gestión ${nombreSede}` :
          item.modulo === 'control-call-sedes'   ? `Control Call ${nombreSede}` :
          item.label;
        return { ...item, label };
      })
      .filter((i): i is MenuItem => i !== null);

    // Orden solicitado al iniciar sesión (por perfil de sede). Los ítems no
    // listados conservan su orden original al final.
    const orden = [
      'panel-supervisor', 'mi-panel', 'Control & Sedes', 'Supervisión Realzza', 'Gestión', 'Ventas',
      'Agendamientos', 'Análisis', 'Herramientas',
    ];
    const pos = (it: MenuItem): number => {
      const id = it.modulo ?? it.label;
      const i = orden.indexOf(id);
      return i === -1 ? orden.length + 1 : i;
    };
    return visibles.sort((a, b) => pos(a) - pos(b));
  }

  get usuario() { return this.auth.getUsuario(); }

  // ── Menú/popup del usuario en el topbar ──
  userMenuOpen = false;
  toggleUserMenu(): void { this.userMenuOpen = !this.userMenuOpen; }

  /** Nombre corto del usuario (para mostrar en el trigger, popup y splash). */
  get nombreCortoUsuario(): string {
    return nombreCorto(this.usuario?.nombre || '') || (this.usuario?.nombre || '');
  }

  /** Muestra el canal solo si NO coincide con la sede (evita el "REALZZA/realzza" duplicado). */
  get mostrarCanal(): boolean {
    const u = this.usuario;
    if (!u?.canal) return false;
    return this.sedeConfig.normalizar(u.canal) !== this.sedeConfig.normalizar(u.sede || '');
  }

  /** Rol con formato bonito (primera mayúscula). */
  get rolTexto(): string {
    const r = (this.usuario?.rol || '').toString();
    return r ? r.charAt(0).toUpperCase() + r.slice(1).toLowerCase() : '—';
  }

  /** Texto de la(s) sede(s) del usuario (nombres bonitos). */
  get sedesTexto(): string {
    const u = this.usuario;
    if (!u) return '—';
    const tokens = this.auth.sedesUsuario();
    if (this.sedeConfig.incluyeTodas(tokens) || u.rol === 'admin') return 'Todas las sedes';
    const nombres = tokens.map(t => {
      const nt = this.sedeConfig.normalizar(t);
      if (['centro', 'norte', 'sur', 'expansion'].includes(nt)) return 'Zona ' + nt.charAt(0).toUpperCase() + nt.slice(1);
      return this.sedeConfig.getConfig(t)?.nombre ?? t;
    });
    return nombres.length ? nombres.join(', ') : (u.sede || '—');
  }

  // Ajusta el layout a celular/tablet (≤1024px): el sidebar pasa a ser un cajón (drawer)
  // que arranca cerrado; en escritorio queda visible.
  @HostListener('window:resize')
  onResize(): void { this.aplicarViewport(); }

  private aplicarViewport(): void {
    const mobile = window.innerWidth <= 1024;
    if (mobile !== this.isMobile) {
      this.isMobile = mobile;
      this.sidebarVisible = !mobile;
    }
  }

  // Botón "subir" (celular/tablet): aparece al bajar una pantalla completa
  mostrarSubir = false;
  onScrollContenido(el: HTMLElement): void { this.mostrarSubir = this.isMobile && el.scrollTop > el.clientHeight; }

  toggleSidebar() { this.sidebarVisible = !this.sidebarVisible; }

  toggleSubmenu(label: string): void {
    const item = this.menuItemsVisibles.find(m => m.label === label);

    // Si el submenú visible tiene solo 1 ítem: seleccionarlo siempre
    // y mantener el submenú abierto (nunca cerrar con toggle)
    if (item?.submenu?.length === 1 && item.submenu[0].modulo) {
      this.moduloSeleccionado = item.submenu[0].modulo;
      this.submenuAbierto = label;
      return;
    }

    // Comportamiento normal de toggle para submenús con múltiples ítems
    this.submenuAbierto = this.submenuAbierto === label ? null : label;
  }

  selectModule(modulo?: string) {
    this.moduloSeleccionado = modulo ?? '';
    this.mostrarSubir = false;
    this.celebrar();
    if (this.isMobile) this.sidebarVisible = false;   // cierra el drawer al elegir
  }

  // Para ítems de nivel superior SIN submenú: además de seleccionar,
  // cierra cualquier submenú que haya quedado abierto.
  selectModuleRaiz(modulo?: string) {
    this.submenuAbierto = null;
    this.selectModule(modulo);
  }

  /** Abre un módulo desde fuera del menú (p.ej. el recordatorio del cronograma). */
  irAModulo(modulo: string): void {
    const grupo = this.menuItemsVisibles.find(m => m.submenu?.some(s => s.modulo === modulo));
    if (grupo) this.submenuAbierto = grupo.label;
    this.selectModule(modulo);
  }

  logout() { this.auth.logout(); }

  getTituloModulo(): string {
    const found = this.flatMenuItems(this.menuItems).find(i => i.modulo === this.moduloSeleccionado);
    return found?.label ?? 'Seleccione un módulo';
  }

  /** Icono del módulo actualmente abierto (para el chip del topbar). */
  getIconoModulo(): string {
    const found = this.flatMenuItems(this.menuItems).find(i => i.modulo === this.moduloSeleccionado);
    return found?.icon ?? 'dashboard';
  }

  private flatMenuItems(items: MenuItem[]): Array<{ label: string; icon: string; modulo?: string }> {
    return items.flatMap(m => m.submenu ? m.submenu : [{ label: m.label, icon: m.icon, modulo: m.modulo }]);
  }

  /** Índice del grupo de nivel superior al que pertenece un ítem (identidad
   * estable: por `label` si es un grupo con submenú, por `modulo` si es un
   * ítem simple — así el color no cambia aunque el texto se adapte por sede). */
  private indiceGrupo(item: MenuItem): number {
    const i = this.menuItems.findIndex(m => item.submenu ? m.label === item.label : m.modulo === item.modulo);
    return i < 0 ? 0 : i;
  }

  /** Color de acento (rgb "r,g,b") de un ítem de menú, para el chip de icono. */
  colorDe(item: MenuItem): string {
    return this.paletaMenu[this.indiceGrupo(item) % this.paletaMenu.length];
  }

  /** Color de acento del módulo actualmente abierto (topbar). */
  getAccentModulo(): string {
    const i = this.menuItems.findIndex(m => m.modulo === this.moduloSeleccionado || m.submenu?.some(s => s.modulo === this.moduloSeleccionado));
    return this.paletaMenu[(i < 0 ? 0 : i) % this.paletaMenu.length];
  }

  /** true si el módulo activo está dentro del submenú de este grupo (resalta el header del grupo). */
  grupoTieneActivo(item: MenuItem): boolean {
    return !!item.submenu?.some(s => s.modulo === this.moduloSeleccionado);
  }
}
