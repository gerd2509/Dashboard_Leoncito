import { Component, OnInit, inject } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { lastValueFrom } from 'rxjs';
import { custom } from 'devextreme/ui/dialog';
import { Workbook } from 'exceljs';
import * as FileSaver from 'file-saver';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { DX_COMMON_MODULES } from '../dx_common_modules';
import { CargaComponent } from '../../shared/skeleton/carga.component';
import { BonosAliadosComponent } from './bonos-aliados/bonos-aliados.component';
import { CargaVentasService } from '../../services/carga-ventas.service';
import { BonosManualesService, BonoManual } from '../../services/bonos-manuales.service';
import { AuthService } from '../../services/auth.service';
import { CapSedesService } from '../../services/cap-sedes.service';
import { ASESORES_CALL } from '../../shared/asesores';
import { VentaBonoRz, ventaBonoDesdeFila, calcularBonosRealzza, bonoDeFilaRz, proyeccionRealzza } from '../../shared/bonos-realzza';
import { AsesoresPorTienda } from '../../shared/asesores-por-tienda';
import { aniosDisponibles } from '../../shared/anios';

type TiendaRealzza = 'REALZZA' | 'REALZZA PIURA' | 'REALZZA LIMA';
type Canal = 'CALL' | TiendaRealzza;

interface FilaBono {
  codigo: string;       // CC/RZ (Call) o el nombre tal cual (Realzza) — clave para agrupar
  asesor: string;        // nombre completo a mostrar
  ventaPropia: number;   // venta de ESTA sede (Call: toda su venta; Realzza: solo lo vendido en su tienda "dueña")
  otrasSedes: { tienda: string; monto: number }[];   // venta que hizo en OTRA tienda Realzza, nombrada
  totalOtrasSedes: number;
  neto: number;          // ventaPropia + totalOtrasSedes — lo que se usa para proyectar/calcular el bono
  proyeccion: number;
  bonoCalculado: number;
  manuales: BonoManual[];
  totalManual: number;
  totalPagar: number;
  pagaEnCall?: boolean;     // fila CALL CENTER de Realzza: su bono se paga en la sección Call
  esSupervisor?: boolean;   // fila agregada desde el CAP (supervisor sin venta propia) — no vendedor
  esLogistico?: boolean;    // fila agregada a mano (logística, no está en el CAP) — no vendedor
  esPrimerSupervisor?: boolean;   // primera fila del grupo "SUPERVISORES" (para el separador)
  esPrimerLogistico?: boolean;    // primera fila del grupo "LOGÍSTICA" (para el separador)
}
interface SeccionBono {
  canal: Canal;
  titulo: string;
  icono: string;
  color: string;
  filas: FilaBono[];
  totalVentaPropia: number;
  totalOtrasSedes: number;
  /** Realzza: CIERRE de la tienda = todo lo vendido físicamente en ella (neto de NC del
   *  mes), igual que Ventas Realzza. Lo de "otra sede" solo afecta la comisión del
   *  asesor, no el total de la tienda. */
  cierreTienda?: number;
  totalNeto: number;
  totalProyeccion: number;
  totalCalculado: number;
  totalManual: number;
  totalPagar: number;
}

const CANAL_LABEL: Record<Canal, string> = {
  CALL: 'CALL',
  REALZZA: 'REALZZA CHICLAYO',
  'REALZZA PIURA': 'REALZZA PIURA',
  'REALZZA LIMA': 'REALZZA LIMA',
};

/**
 * Pago de Bonos — consolida en un solo lugar el bono (calculado automáticamente,
 * misma escala/fórmula que Ventas Call y Ventas Realzza) de los 4 canales: Call
 * Center, Realzza Chiclayo, Piura y Lima. Permite agregar BONOS MANUALES (Bono
 * Logístico, Bono Efectiva, Bono Global Supervisor, o cualquier otro tipo que se
 * cree) para casos puntuales — monto fijo que se ingresa cada mes, no se calcula
 * ni se repite solo. Exportable a Excel (una hoja por canal).
 *
 * Realzza: igual que Ventas Campo — las 6 asesoras de Call Center que a veces
 * cierran venta en tienda (Patricia/Dexy/Karen/Maria/Judy/Juana) se agrupan como
 * una sola fila "CALL CENTER" por tienda (no por su nombre individual: su bono
 * real ya sale de la sección CALL). El resto de vendedores usa su tienda "dueña"
 * según el CAP; si vendió en otra tienda Realzza, esa venta se muestra aparte
 * (columna "Venta otra sede") pero SÍ cuenta para su proyección/bono — mismo
 * crédito cruzado que ya tiene Ventas Campo.
 */
@Component({
  selector: 'app-pago-bonos',
  standalone: true,
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, CargaComponent, BonosAliadosComponent],
  templateUrl: './pago-bonos.component.html',
  styleUrl: './pago-bonos.component.css',
})
export class PagoBonosComponent implements OnInit {
  private ventasSrv = inject(CargaVentasService);
  private bonosSrv = inject(BonosManualesService);
  private auth = inject(AuthService);
  private cap = inject(CapSedesService);

  form: UntypedFormGroup;
  readonly anios = aniosDisponibles();
  readonly meses = [
    { v: 1, t: 'Enero' }, { v: 2, t: 'Febrero' }, { v: 3, t: 'Marzo' },
    { v: 4, t: 'Abril' }, { v: 5, t: 'Mayo' }, { v: 6, t: 'Junio' }, { v: 7, t: 'Julio' },
    { v: 8, t: 'Agosto' }, { v: 9, t: 'Septiembre' }, { v: 10, t: 'Octubre' },
    { v: 11, t: 'Noviembre' }, { v: 12, t: 'Diciembre' },
  ];

  isLoading = false;
  error = '';
  secciones: SeccionBono[] = [];
  totalGeneralPagar = 0;

  private bonosManuales: BonoManual[] = [];

  // ── Tablas de bono (idénticas a Ventas Call / Ventas Realzza) ──
  private readonly tablaBonosCall = [
    { monto: 115000, bono: 1800 }, { monto: 110000, bono: 1700 }, { monto: 105000, bono: 1600 },
    { monto: 100000, bono: 1500 }, { monto:  95000, bono: 1400 }, { monto:  90000, bono: 1300 },
    { monto:  85000, bono: 1200 }, { monto:  80000, bono: 1100 }, { monto:  75000, bono: 1000 },
    { monto:  70000, bono:  900 }, { monto:  65000, bono:  800 }, { monto:  60000, bono:  700 },
    { monto:  55000, bono:  600 }, { monto:  50000, bono:  500 }, { monto:  45000, bono:  400 },
    { monto:  40000, bono:  300 }, { monto:  35000, bono:  200 }, { monto:  30000, bono:  150 },
    { monto:  25000, bono:  100 }, { monto:  20000, bono:   75 }, { monto:  15000, bono:   50 },
  ];

  private calcularBonoCall(proyeccion: number): number {
    if (!proyeccion || proyeccion < 15000) return 0;
    for (const item of this.tablaBonosCall) if (proyeccion >= item.monto) return item.bono;
    return 0;
  }

  constructor(private fb: UntypedFormBuilder) {
    const hoy = new Date();
    this.form = this.fb.group({ anio: [hoy.getFullYear()], mes: [hoy.getMonth() + 1] });
  }

  ngOnInit(): void { this.cargar(); }

  /** ¿El mes elegido es el mes en curso? → bono se PROYECTA (como en Ventas Call/Realzza).
   *  Si es un mes ya cerrado, se usa la venta real tal cual (sin proyectar). */
  private get esMesEnCurso(): boolean {
    const hoy = new Date();
    return this.form.value.anio === hoy.getFullYear() && this.form.value.mes === hoy.getMonth() + 1;
  }

  // Ventas (Call/Realzza) y roster CAP del período ya cargado — pesado de traer, así
  // que se cachea acá. Agregar/editar/eliminar un bono manual NO necesita volver a
  // traer esto: solo cambia `bonosManuales` y se reconstruyen las secciones con lo
  // que ya está en memoria (ver `recargarBonosManuales`).
  private ventasCallCache: any[] = [];
  private ventasRealzzaCache: any[] = [];
  private tiendasCache: AsesoresPorTienda | null = null;
  private supervisoresCache: Record<TiendaRealzza, Set<string>> | null = null;

  /** Carga TODO (ventas de ambos canales + roster CAP + supervisores + bonos
   *  manuales) — mes/año elegido, al entrar al módulo o al cambiar de período.
   *  Muestra el spinner grande. */
  async cargar(): Promise<void> {
    this.isLoading = true; this.error = '';
    const { anio } = this.form.value;
    try {
      const tiendas = new AsesoresPorTienda(this.cap);
      const [manuales, ventasCall, ventasRealzza, , supervisores] = await Promise.all([
        lastValueFrom(this.bonosSrv.listar(this.form.value.anio, this.form.value.mes)),
        lastValueFrom(this.ventasSrv.obtenerVentasCanal('call', { anio })),
        // El endpoint trae las ventas del año Y las NC afectadas en el año (anio_af), así
        // una NC de enero sobre una venta de diciembre también resta en su mes.
        lastValueFrom(this.ventasSrv.obtenerVentasRealzzaModulo(anio)),
        tiendas.cargar(),
        this.cargarSupervisoresRealzza(),
      ]);
      this.bonosManuales = manuales || [];
      this.ventasCallCache = ventasCall || [];
      this.ventasRealzzaCache = ventasRealzza || [];
      this.tiendasCache = tiendas;
      this.supervisoresCache = supervisores;
      this.reconstruirSecciones();
    } catch (e) {
      console.error('Error al cargar Pago de Bonos:', e);
      this.error = 'No se pudo cargar la información (revisa la conexión al servidor).';
      this.secciones = [];
    } finally {
      this.isLoading = false;
    }
  }

  /** Arma `secciones` con lo que YA está en caché (ventas/CAP) — no pega al servidor.
   *  Se llama tras `cargar()` y tras `recargarBonosManuales()`. */
  private reconstruirSecciones(): void {
    const { anio, mes } = this.form.value;
    this.secciones = [
      this.armarSeccionCall(this.ventasCallCache, anio, mes),
      ...(this.tiendasCache && this.supervisoresCache
        ? this.armarSeccionesRealzza(this.ventasRealzzaCache, anio, mes, this.tiendasCache, this.supervisoresCache)
        : []),
    ];
    this.totalGeneralPagar = this.secciones.reduce((s, sec) => s + sec.totalPagar, 0);
  }

  /** Solo vuelve a traer los BONOS MANUALES del período (tras agregar/editar/eliminar
   *  uno) y reconstruye las secciones con la venta ya cacheada — sin el spinner
   *  grande ni volver a pedir ventas/CAP, que no cambiaron. */
  private async recargarBonosManuales(): Promise<void> {
    const { anio, mes } = this.form.value;
    try {
      this.bonosManuales = await lastValueFrom(this.bonosSrv.listar(anio, mes));
      this.reconstruirSecciones();
    } catch (e) {
      console.error('Error al refrescar los bonos manuales:', e);
      this.error = 'No se pudo refrescar la lista de bonos manuales.';
    }
  }

  /** Proyección del mes a partir del NETO acumulado — misma fórmula que Ventas Call/
   *  Ventas Realzza: mes cerrado → el neto tal cual; mes en curso → se proyecta según
   *  los días ya transcurridos. */
  private proyectar(neto: number, anio: number, mes: number): number {
    if (!this.esMesEnCurso) return Math.max(0, Math.round(neto));
    const hoy = new Date();
    const diasTranscurridos = Math.max(1, hoy.getDate() - 1);
    const diasMes = new Date(anio, mes, 0).getDate();
    const netoParaProyeccion = Math.max(0, neto);
    const ticketDiario = netoParaProyeccion / diasTranscurridos;
    return Math.round(ticketDiario * diasMes);
  }

  private manualesDe(canal: Canal, asesor: string): BonoManual[] {
    const label = CANAL_LABEL[canal];
    return this.bonosManuales.filter(b => b.canal === label && this.norm(b.asesor) === this.norm(asesor));
  }
  private norm(s: string): string {
    return (s ?? '').toString().trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  private armarFila(canal: Canal, codigo: string, asesor: string, ventaPropia: number,
                     otrasSedes: { tienda: string; monto: number }[], anio: number, mes: number, bonoCalculado: number,
                     esSupervisor = false, esLogistico = false): FilaBono {
    const manuales = this.manualesDe(canal, asesor);
    const totalManual = manuales.reduce((s, b) => s + (Number(b.monto) || 0), 0);
    const totalOtrasSedes = otrasSedes.reduce((s, o) => s + o.monto, 0);
    const neto = ventaPropia + totalOtrasSedes;
    return {
      codigo, asesor,
      ventaPropia: Math.round(ventaPropia),
      otrasSedes: otrasSedes.map(o => ({ tienda: o.tienda, monto: Math.round(o.monto) })),
      totalOtrasSedes: Math.round(totalOtrasSedes),
      neto: Math.round(neto),
      proyeccion: this.proyectar(neto, anio, mes),
      bonoCalculado, manuales, totalManual,
      totalPagar: bonoCalculado + totalManual,
      esSupervisor, esLogistico,
    };
  }

  /** CALL: mismo filtro que Ventas Call (excluye NC, NAS, montos <=0; Brenda CC12 solo
   *  hasta ago-2026, Dexy/Karen/Esmeralda (CC2/CC5/CC15) solo hasta oct-2026, porque
   *  pasaron a Realzza). Agrupa por AsesorVenta (código CC). */
  private armarSeccionCall(rows: any[], anio: number, mes: number): SeccionBono {
    const mapVentas = new Map<string, number>();
    for (const r of rows) {
      const rMes = r.mes_cv, rAnio = r.anio_cv;
      if (rAnio !== anio || rMes !== mes) continue;
      const codigo = (r.vendedor || '').toString().trim().toUpperCase();
      if (!codigo || codigo === 'NAS') continue;
      if (codigo === 'CC12' && (anio > 2026 || (anio === 2026 && mes >= 9))) continue;   // Brenda → Realzza desde sep-2026
      // Dexy (CC2), Karen (CC5) y Esmeralda (CC15) → Realzza desde nov-2026. Patricia (CC1) se queda.
      if ((codigo === 'CC2' || codigo === 'CC5' || codigo === 'CC15') && (anio > 2026 || (anio === 2026 && mes >= 11))) continue;
      const estado = (r.estado_venta || '').toString().trim().toUpperCase();
      if (estado === 'NOTA DE CRÉDITO' || estado === 'NOTA DE CREDITO') continue;
      const monto = Number(r.monto_consolidado) || 0;
      if (monto <= 0) continue;
      mapVentas.set(codigo, (mapVentas.get(codigo) || 0) + monto);
    }
    const filas = Array.from(mapVentas.entries())
      .map(([codigo, neto]) => {
        const asesor = ASESORES_CALL.find(a => a.value === codigo)?.nombre ?? codigo;
        const proyeccion = this.proyectar(neto, anio, mes);
        return this.armarFila('CALL', codigo, asesor, neto, [], anio, mes, this.calcularBonoCall(proyeccion));
      })
      .sort((a, b) => b.neto - a.neto);
    return this.totalizarSeccion({ canal: 'CALL', titulo: 'CALL CENTER', icono: 'call', color: '#1A5FAD', filas, totalVentaPropia: 0, totalOtrasSedes: 0, totalNeto: 0, totalProyeccion: 0, totalCalculado: 0, totalManual: 0, totalPagar: 0 });
  }

  private readonly infoTienda: Record<TiendaRealzza, { titulo: string; icono: string; color: string }> = {
    REALZZA: { titulo: 'REALZZA CHICLAYO', icono: 'storefront', color: '#2E7D32' },
    'REALZZA PIURA': { titulo: 'REALZZA PIURA', icono: 'store', color: '#6A1B9A' },
    'REALZZA LIMA': { titulo: 'REALZZA LIMA', icono: 'local_mall', color: '#E65100' },
  };

  // Personal de LOGÍSTICA: no está en el CAP de ninguna sede (a diferencia de los
  // supervisores), así que se agrega a mano acá. Mismo trato que un supervisor: fila
  // en S/0, bono 100% manual (p. ej. "Bono Logístico").
  private readonly LOGISTICA_POR_TIENDA: Partial<Record<TiendaRealzza, string[]>> = {
    REALZZA: ['RIOJAS VENTURA ANDERSON JEFRY'],
  };

  /** REALZZA: usa la FÓRMULA ÚNICA (shared/bonos-realzza.ts), la MISMA de la tabla
   *  "Proyección de bonos por vendedor" de Ventas Realzza → los dos módulos dan siempre lo
   *  mismo (venta congelada en su mes, NC en su mes de afectación —también arrastradas y de
   *  otra tienda—, sin derivación fuera del asesor, fila CALL/BRILLA). Se calcula como en
   *  Ventas Realzza con el rango del mes (mes en curso: del 1 a hoy → proyecta).
   *
   *  `supervisores`: SUPERVISORES del CAP de cada tienda (sin venta propia) — fila en 0
   *  para poder asignarles un bono manual (p. ej. "Bono Global Supervisor"). */
  private armarSeccionesRealzza(rows: any[], anio: number, mes: number, tiendas: AsesoresPorTienda,
                                 supervisores: Record<TiendaRealzza, Set<string>>): SeccionBono[] {
    const ventas = (rows || []).map(ventaBonoDesdeFila).filter((x): x is VentaBonoRz => !!x);
    const desde = new Date(anio, mes - 1, 1);
    const finMes = new Date(anio, mes, 0);
    const hoy = new Date();
    const hasta = this.esMesEnCurso ? hoy : finMes;
    const tiendaDe = (v: string, f: string) => tiendas.tiendaDeVendedor(v, f);

    return (['REALZZA', 'REALZZA PIURA', 'REALZZA LIMA'] as TiendaRealzza[]).map(tienda => {
      const res = calcularBonosRealzza(ventas, tienda, desde, hasta, tiendaDe);
      const vendedores = new Set<string>();
      const filas: FilaBono[] = res.filas.map(f => {
        const nombre = f.clave === 'CALL' ? 'CALL CENTER' : f.clave;
        vendedores.add(nombre);
        const proyeccion = proyeccionRealzza(f.neto, desde, hasta, hoy);
        const fila = this.armarFila(tienda, nombre, nombre, f.ventas - f.nc,
          f.otrasDetalle.map(o => ({ tienda: this.infoTienda[o.tienda].titulo, monto: o.monto })),
          anio, mes, bonoDeFilaRz(f.clave, tienda, proyeccion) ?? 0);
        fila.proyeccion = proyeccion;
        fila.pagaEnCall = f.clave === 'CALL';
        return fila;
      });
      // Supervisores del CAP de esta tienda que no tuvieron venta este mes: fila en 0.
      for (const nombre of supervisores[tienda]) {
        if (vendedores.has(nombre)) continue;
        filas.push(this.armarFila(tienda, nombre, nombre, 0, [], anio, mes, 0, true));
      }
      // Personal de LOGÍSTICA (no está en el CAP): fila en 0, bono 100% manual.
      for (const nombre of (this.LOGISTICA_POR_TIENDA[tienda] || [])) {
        if (vendedores.has(nombre)) continue;
        filas.push(this.armarFila(tienda, nombre, nombre, 0, [], anio, mes, 0, false, true));
      }
      filas.sort((a, b) => {
        const grupo = (f: FilaBono) => f.esLogistico ? 2 : f.esSupervisor ? 1 : 0;
        const ga = grupo(a), gb = grupo(b);
        if (ga !== gb) return ga - gb;
        return ga === 0 ? b.neto - a.neto : a.asesor.localeCompare(b.asesor);
      });
      const primerSupervisor = filas.find(f => f.esSupervisor);
      if (primerSupervisor) primerSupervisor.esPrimerSupervisor = true;
      const primerLogistico = filas.find(f => f.esLogistico);
      if (primerLogistico) primerLogistico.esPrimerLogistico = true;
      const sec = this.totalizarSeccion({ canal: tienda, ...this.infoTienda[tienda], filas, totalVentaPropia: 0, totalOtrasSedes: 0, totalNeto: 0, totalProyeccion: 0, totalCalculado: 0, totalManual: 0, totalPagar: 0 });
      // Totales exactos de la fórmula única (no suma de filas redondeadas).
      sec.totalNeto = res.totales.neto;
      sec.totalOtrasSedes = res.totales.otras;
      sec.cierreTienda = res.cierre.neto;
      return sec;
    });
  }

  private readonly SEDE_CAP_DE_TIENDA: Record<TiendaRealzza, string> = {
    REALZZA: 'REALZZA CHICLAYO', 'REALZZA PIURA': 'REALZZA PIURA', 'REALZZA LIMA': 'REALZZA LIMA',
  };

  /** Nombres de los SUPERVISORES (no vendedores) del CAP de cada tienda Realzza —
   *  son el campo `supervisor` de los vendedores de esa sede, no tienen su propia
   *  fila de "vendedor" ahí. */
  private async cargarSupervisoresRealzza(): Promise<Record<TiendaRealzza, Set<string>>> {
    const tiendas: TiendaRealzza[] = ['REALZZA', 'REALZZA PIURA', 'REALZZA LIMA'];
    const entradas = await Promise.all(tiendas.map(async t => {
      const mapa = await this.cap.supervisoresPorVendedor(this.SEDE_CAP_DE_TIENDA[t]);
      const nombres = new Set(Array.from(mapa.values()).map(n => (n || '').trim().toUpperCase()).filter(n => n && n !== 'SIN SUPERVISOR'));
      return [t, nombres] as const;
    }));
    return Object.fromEntries(entradas) as Record<TiendaRealzza, Set<string>>;
  }

  private totalizarSeccion(sec: SeccionBono): SeccionBono {
    sec.totalVentaPropia = sec.filas.reduce((s, f) => s + f.ventaPropia, 0);
    sec.totalOtrasSedes = sec.filas.reduce((s, f) => s + f.totalOtrasSedes, 0);
    sec.totalNeto = sec.filas.reduce((s, f) => s + f.neto, 0);
    sec.totalProyeccion = sec.filas.reduce((s, f) => s + f.proyeccion, 0);
    sec.totalCalculado = sec.filas.reduce((s, f) => s + f.bonoCalculado, 0);
    sec.totalManual = sec.filas.reduce((s, f) => s + f.totalManual, 0);
    sec.totalPagar = sec.filas.reduce((s, f) => s + f.totalPagar, 0);
    return sec;
  }

  // ── Acceso (solo admin/gerente ven/editan este módulo — datos de pago) ──
  get puedeGestionar(): boolean {
    const rol = (this.auth.getUsuario()?.rol || '').toLowerCase();
    return rol === 'admin' || rol === 'gerente';
  }

  // ── Popup: agregar/editar bono manual ──
  popupVisible = false;
  guardando = false;
  editando: BonoManual | null = null;
  // dx-number-box tiene tipos asimétricos ([value]: number, valueChange: number|null) —
  // por eso en el template va [value]+(valueChange) por separado (no [(value)] de dos
  // vías) y acá el modelo se queda en `number` a secas (el handler cubre el null).
  modeloPopup: { canal: Canal; asesor: string; esSupervisor: boolean; tipo: string; monto: number; comentario: string } =
    { canal: 'CALL', asesor: '', esSupervisor: false, tipo: '', monto: 0, comentario: '' };
  readonly tiposSugeridos = ['Bono Logístico', 'Bono Efectiva', 'Bono Global Supervisor'];
  // "Bono por Moto" es SOLO para los supervisores (fila esSupervisor=true) — no debe
  // aparecer como sugerencia en la fila de un vendedor normal.
  readonly tiposSugeridosSupervisor = [...this.tiposSugeridos, 'Bono por Moto'];
  get tiposDisponibles(): string[] {
    return this.modeloPopup.esSupervisor ? this.tiposSugeridosSupervisor : this.tiposSugeridos;
  }

  abrirAgregar(canal: Canal, asesor: string, esSupervisor = false): void {
    this.editando = null;
    this.error = '';
    this.modeloPopup = { canal, asesor, esSupervisor, tipo: '', monto: 0, comentario: '' };
    this.popupVisible = true;
  }
  abrirEditar(canal: Canal, asesor: string, bono: BonoManual, esSupervisor = false): void {
    this.editando = bono;
    this.error = '';
    this.modeloPopup = { canal, asesor, esSupervisor, tipo: bono.tipo, monto: bono.monto, comentario: bono.comentario || '' };
    this.popupVisible = true;
  }
  cerrarPopup(): void { this.popupVisible = false; this.editando = null; }

  get popupValido(): boolean {
    return !!this.modeloPopup.tipo?.trim() && this.modeloPopup.monto >= 0;
  }

  async guardarPopup(): Promise<void> {
    if (!this.popupValido || this.guardando) return;
    this.guardando = true;
    const { anio, mes } = this.form.value;
    try {
      if (this.editando) {
        await lastValueFrom(this.bonosSrv.actualizar(this.editando.id, {
          tipo: this.modeloPopup.tipo.trim(), monto: Number(this.modeloPopup.monto), comentario: this.modeloPopup.comentario.trim(),
        }));
      } else {
        await lastValueFrom(this.bonosSrv.crear({
          asesor: this.modeloPopup.asesor, canal: CANAL_LABEL[this.modeloPopup.canal], anio, mes,
          tipo: this.modeloPopup.tipo.trim(), monto: Number(this.modeloPopup.monto),
          comentario: this.modeloPopup.comentario.trim() || undefined,
          creado_por: this.auth.getUsuario()?.nombre || undefined,
        }));
      }
      this.cerrarPopup();
      await this.recargarBonosManuales();
    } catch (e) {
      console.error('Error al guardar el bono manual:', e);
      this.error = 'No se pudo guardar el bono manual.';
    } finally {
      this.guardando = false;
    }
  }

  async eliminarManual(bono: BonoManual, ev: Event): Promise<void> {
    ev.stopPropagation();
    const esc = (x: any) => (x ?? '').toString().replace(/[&<>"']/g, (c: string) => `&#${c.charCodeAt(0)};`);
    const ok = await custom({
      title: 'Quitar bono',
      messageHtml: `<div style="padding:10px 6px;font-size:15px;color:#1E3A5F;">¿Quitar <b>${esc(bono.tipo)}</b> de S/ ${esc(bono.monto)} a ${esc(bono.asesor)}?<br>Esta acción no se puede deshacer.</div>`,
      buttons: [
        { text: 'Cancelar', type: 'normal', stylingMode: 'outlined', onClick: () => false },
        { text: 'Quitar', type: 'danger', stylingMode: 'contained', onClick: () => true },
      ],
    }).show();
    if (!ok) return;
    this.error = '';
    try {
      await lastValueFrom(this.bonosSrv.eliminar(bono.id));
      await this.recargarBonosManuales();
    } catch (e) {
      console.error('Error al eliminar el bono manual:', e);
      this.error = 'No se pudo quitar el bono manual.';
    }
  }

  // Tinte claro de cabecera de columnas por canal (mismo acento que `sec.color`, para
  // que cada tabla se distinga de las demás de un vistazo dentro de la misma hoja).
  private readonly TINT_COLUMNAS: Record<Canal, string> = {
    CALL: 'FFDCE8F7',
    REALZZA: 'FFDFF2E1',
    'REALZZA PIURA': 'FFEDE1F5',
    'REALZZA LIMA': 'FFFCE4D1',
  };
  private argb(hex: string): string { return 'FF' + hex.replace('#', '').toUpperCase(); }

  // ── Export a Excel: UNA sola hoja, una tabla por canal (sin hoja de resumen aparte),
  // cada una con el color/formato de su sección para distinguirlas entre sí. ──
  async exportar(): Promise<void> {
    if (!this.secciones.length) return;
    const wb = new Workbook();
    const { anio, mes } = this.form.value;
    const periodo = `${this.meses.find(m => m.v === mes)?.t} ${anio}`;
    const ws = wb.addWorksheet('Pago de Bonos');

    ws.addRow([`PAGO DE BONOS — ${periodo}`]).font = { bold: true, size: 14 };
    ws.addRow([`TOTAL A PAGAR (TODOS LOS CANALES): S/ ${this.totalGeneralPagar}`]).font = { bold: true, size: 11, color: { argb: 'FF1E3A5F' } };
    ws.addRow([]);

    for (const sec of this.secciones) {
      const esCall = sec.canal === 'CALL';
      const nCols = esCall ? 6 : 7;
      const colorTitulo = this.argb(sec.color);
      const colorHeader = this.TINT_COLUMNAS[sec.canal];

      // Barra de título de la sección (coloreada, fusionada en todo el ancho de su tabla).
      const filaTitulo = ws.addRow([`${sec.titulo}  —  TOTAL: S/ ${sec.totalPagar}`]);
      ws.mergeCells(filaTitulo.number, 1, filaTitulo.number, nCols);
      filaTitulo.eachCell(cell => {
        cell.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colorTitulo } };
        cell.alignment = { vertical: 'middle' };
      });

      // Cabecera de columnas (propia de este canal — Call no trae "Venta otra sede").
      const encabezados = esCall
        ? ['ASESOR', 'VENTA', 'VENTA NETA', 'BONO COMISIÓN', 'OTROS BONOS (detalle)', 'TOTAL A PAGAR']
        : ['ASESOR', 'VENTA', 'VENTA OTRA SEDE (detalle)', 'VENTA NETA', 'BONO COMISIÓN', 'OTROS BONOS (detalle)', 'TOTAL A PAGAR'];
      const filaHeader = ws.addRow(encabezados);
      filaHeader.eachCell(cell => {
        cell.font = { bold: true, size: 10.5, color: { argb: 'FF1E3A5F' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colorHeader } };
      });

      for (const f of sec.filas) {
        const nombre = f.esSupervisor ? `${f.asesor} (SUPERVISOR)` : f.esLogistico ? `${f.asesor} (LOGÍSTICA)` : f.asesor;
        const otrosBonos = f.manuales.map(b => `${b.tipo}: S/ ${b.monto}`).join(' · ');
        ws.addRow(esCall
          ? [nombre, f.ventaPropia, f.neto, f.bonoCalculado, otrosBonos, f.totalPagar]
          : [nombre, f.ventaPropia, f.otrasSedes.map(o => `${o.tienda}: S/ ${o.monto}`).join(' · '), f.neto, f.pagaEnCall ? 'Se paga en Call' : f.bonoCalculado, otrosBonos, f.totalPagar]);
      }

      const filaTotal = ws.addRow(esCall
        ? ['TOTAL', '', '', sec.totalCalculado, '', sec.totalPagar]
        : ['TOTAL', '', '', '', sec.totalCalculado, '', sec.totalPagar]);
      filaTotal.font = { bold: true };
      filaTotal.eachCell(cell => { cell.border = { top: { style: 'medium', color: { argb: colorTitulo } } }; });

      ws.addRow([]);   // separador entre tablas
    }

    // Columna 3 = "VENTA OTRA SEDE" en Realzza; columna 5 = "OTROS BONOS" en Call (sin
    // esa columna, todo se corre uno a la izquierda) — ambas llevan texto largo (chips).
    ws.getColumn(1).width = 32;
    for (let i = 2; i <= 7; i++) ws.getColumn(i).width = 22;
    ws.getColumn(3).width = 42;
    ws.getColumn(5).width = 42;

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    FileSaver.saveAs(blob, `Pago de Bonos - ${periodo}.xlsx`);
  }
}
