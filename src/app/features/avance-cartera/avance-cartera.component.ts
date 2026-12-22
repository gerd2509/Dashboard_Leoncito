import { AfterViewChecked, Component, ElementRef, OnDestroy, ViewChild, inject, OnInit } from '@angular/core';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { DX_COMMON_MODULES } from '../dx_common_modules';
import { lastValueFrom } from 'rxjs';
import * as XLSX from 'xlsx';
import { Workbook } from 'exceljs';
import * as FileSaver from 'file-saver';
import { SheetsService } from '../../services/service-google.service';
import { SedeConfigService } from '../../services/sede-config.service';
import { CapSedesService } from '../../services/cap-sedes.service';
import { AuthService } from '../../services/auth.service';
import { CargaVentasService } from '../../services/carga-ventas.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { cuentaOperacion } from '../../shared/cierre-mes';

/** Columnas de teléfono a considerar de la cartera importada. */
const COLUMNAS_TELEFONO = [
  'CEL actual', 'Telefono', 'Fax', 'Movil', 'Nextel',
  'ProvedorExterno1', 'ProvedorExterno2', 'ProvedorExterno3',
];

// Candidatos de cabecera para DNI, asesor y sede/zona en el Excel de cartera.
const CANDIDATOS_DNI = [
  'DNI', 'Dni', 'DNI CLIENTE', 'DNICLIENTE', 'DNI_CLIENTE', 'NRO DNI', 'N° DNI', 'NUM DNI',
  'DOCUMENTO', 'NRO DOCUMENTO', 'N° DOCUMENTO', 'DOC', 'DOC IDENTIDAD', 'DOCUMENTO IDENTIDAD',
  'DOCUMENTO DE IDENTIDAD', 'DOCIDENTIDAD', 'NRO DOC',
];
const CANDIDATOS_ASESOR = [
  'ASIGNACION FINAL', 'ASIGNACIONFINAL', 'ASESOR FINAL', 'ASESORFINAL',
  'ASESOR CONTACT', 'ASESORCONTACT', 'ASESOR CONTACTO', 'ASESORCONTACTO',
  'ASIGNACION CONTACT', 'ASIGNACIONCONTACT', 'ASIGNACION CONTACTO', 'ASIGNACIONCONTACTO',
  'ASESOR REALZZA', 'ASIGNACION REALZZA',
];
const CANDIDATOS_ZONA = ['ZONA', 'ZONAS', 'SEDE', 'TIENDA', 'TIENDA SEDE'];

// ASESORES_CALL_EN_CARTERA_PISO / ASESORES_CALL_CENTER_CARTERA: fuente única en
// shared/asesores.ts (también la usa Comparativo Cartera Ventas Piso). Aplica solo en
// modo 'piso': el avance de PISO excluye a las 6 asesoras de Call Center; el cuadro
// "Call Center" las agrupa a todas aparte (Patricia, Dexy, Karen, Maria, Judy, Juana).
const CANDIDATOS_TIPO_CLIENTE = [
  'TIPO CLIENTE', 'TIPO DE CLIENTE', 'TIPOCLIENTE', 'TIPO_CLIENTE', 'TIPO DE CLIENTES',
  'CLIENTE TIPO', 'TIPO CLIENTES', 'SEGMENTO', 'SEGMENTO CLIENTE',
];

// Columnas de la gestión Call / Realzza (form).
const G_DNI = 'DNI CLIENTE';
const G_CELULAR = 'CELULAR GESTIONADO';
const G_ESTADO = 'ESTADO DE GESTIÓN';
const G_FECHA = 'Marca temporal';

// Columnas de la gestión SEDES (tabla `gestion` de BD vía getGestionSedesDB; mismas cabeceras que la hoja).
const GS_SEDE = 'TIENDA SEDE';
const GS_DNI = 'DNI CLIENTE';
// "Celular Gestionado" (obligatorio en TODA gestión) es el número REAL que se marcó;
// "N° CELULAR ACTUALIZADO" solo se llena en una rama puntual del formulario (motivo de
// contacto "detalle") — se usa como respaldo para gestiones viejas que no tengan el nuevo.
const GS_CELULAR_GESTIONADO = 'CELULAR GESTIONADO';
const GS_CELULAR = 'N° CELULAR ACTUALIZADO';
const GS_ESTADO = 'RESULTADO DE GESTION';
const GS_FECHA = 'Marca temporal';

type Modo = 'call' | 'realzza' | 'piso';
type EstadoCliente = 'CONTACTO' | 'NO CONTACTO' | 'PENDIENTE';

interface ClienteCartera {
  dni: string;
  asesor: string;
  telefonos: string[];
  estado: EstadoCliente;
  fechaGestion: Date | null;
  fechaPrimera: Date | null;   // PRIMERA gestión del cliente en el mes (cuándo se le llamó por 1ª vez)
  diaGestion: number | null;
  sedeKey: string;
  sedeNombre: string;
  tipoCliente: string;   // Piso: tipo de cliente (columna del Excel) para separar el consolidado
  raw: Record<string, any>;
}

interface ResumenAsesor {
  asesor: string;
  asignados: number; gestionados: number;
  contacto: number; noContacto: number; pendientes: number; avance: number;
  // Barrido de la base: 1ª gestión del primer cliente (inicio) y, si ya no le faltan
  // clientes, 1ª gestión del ÚLTIMO cliente que le faltaba (fin = terminó su base).
  inicio: Date | null; fin: Date | null; ultimoAvance: Date | null;
  // Solo Realzza: ¿están volviendo a llamar a su base?
  gestionesTotal: number;   // gestiones (con repeticiones) a los clientes de su base
  intensidad: number;       // gestionesTotal ÷ clientes gestionados
  rellamados: number;       // clientes con 2 o más gestiones
}

/** Desglose de un asesor por tipo de cliente (Afiliaciones / Lover A / Lover B):
 *  cuántos tiene asignados de ese tipo, cuántos vendió y su % de concreción. */
interface ConcrecionTipo { tipo: string; asignados: number; vendidos: number; pct: number; }

/** Participación del monto vendido por tipo de cliente (grupoTipo del DNI comprador en
 *  la cartera/Call Center importada) — toma TODAS las ventas efectivas del mes/sede;
 *  los DNIs que compraron pero no están en ninguna base subida caen en "No asignado". */
interface ParticipacionTipo { tipo: string; monto: number; pct: number; }

/** Quién cerró cada venta, comparado contra el asesor asignado al DNI en la base
 *  importada: "Vendido por el asesor asignado" / "Vendido por otro asesor" / "Sin
 *  base asignada" (mismo DNI que cae en "No asignado" arriba). */
interface NaturalezaVenta { label: string; monto: number; pct: number; }

/** Una fila del detalle (una venta) detrás de Participación/Naturaleza — mismas
 *  columnas que el reporte de referencia (Asesor Asignado, Naturaleza, BASE, Sede,
 *  Grupo Días). */
interface DetalleVentaTipo {
  dni: string; asesorAsignado: string; vendedor: string; naturaleza: string;
  grupo: string; sedeNombre: string; monto: number; fecha: string; grupoDias: string;
  cv: string; cliente: string;
  compraAnterior: string;   // último registro de venta antes del mes ('' = cliente nuevo)
}

/** Tipo de vendedor según el CANAL del CAP: CAMPAÑA… → CAMPAÑA; receptivo/mixto/etc. → PISO. */
type TipoVendedor = 'PISO' | 'CAMPAÑA' | 'SIN CAP';

/** Ranking por sede de un tipo de cliente (NUEVO / R. NO ASIGNADO) — sale del mismo
 *  detalle de Participación, así que suma igual que el donut. */
interface RankingSedeTipo {
  tipo: string; totVentas: number; totMonto: number;
  filas: { sede: string; ventas: number; monto: number; pct: number }[];
}

interface ResumenSede {
  sedeKey: string; sede: string;
  asignados: number; gestionados: number;
  contacto: number; noContacto: number; pendientes: number; avance: number;
  // Consolidado "Gestión de Base de Datos" (Piso): ventas (BD) + metas + derivados.
  gestionesTotal: number;   // # de gestiones registradas (con repeticiones) de la sede
  intensidad: number;       // gestiones ÷ clientes gestionados
  rellamados: number;       // clientes con 2 o más gestiones (los que sí se volvieron a llamar)
  nVentas: number;          // # de ventas (por codigo_cv) CERRADAS en la sede (de clientes de alguna base)
  monto: number;            // monto vendido CERRADO en la sede
  ticket: number;           // monto ÷ nVentas
  concrecion: number;       // nVentas ÷ contactados (CONTACTO), en %
  ventasEntran: number;     // ventas cerradas aquí cuyo cliente pertenecía a la base de OTRA sede
  ventasSalen: number;      // ventas de clientes de ESTA base que se cerraron en OTRA sede
  meta: number;             // meta editable por sede (y grupo de tipo)
  proyeccion: number;       // monto proyectado a fin de mes
  avanceMeta: number;       // % monto ÷ meta
  metaKey: string;          // clave de persistencia de la meta (cartera:[grupo:]<sede>)
  detEntran: DetalleVenta[];  // ventas cerradas aquí de clientes de otra base (↙)
  detSalen: DetalleVenta[];   // ventas de clientes de esta base cerradas en otra sede (↗)
  // Seguimiento No Contacto → Carta: de los clientes cuya ÚLTIMA llamada fue NO
  // CONTACTO, cuántos ya tienen una carta posterior (protocolo cumplido) vs. cuántos
  // siguen sin ella. segBase = clientes en esa situación; segOk = con carta después.
  segBase: number; segOk: number; segPct: number;
}

interface DetalleVenta { dni: string; cv: string; asesorBase: string; sedeBase: string; sedeVenta: string; monto: number; fecha: string; }
interface VentaLista { cv: string; sedeKey: string; sedeNombre: string; monto: number; fecha: string; vendedor: string; tipoCliente: string; cliente: string; }
/** Un registro de gestión real (fecha/resultado) para el detalle de un cliente —
 *  detrás del número de "N° Gestiones" de la Intensidad. */
interface RegistroGestionDetalle { fecha: Date; tipo: string; estado: string; celular: string; motivo: string; }

/** Las gestiones de UN cliente agrupadas por el número REAL que se marcó en cada
 *  una (celular_gestionado) — así se ve, número por número, cuántas veces se llamó
 *  a cada uno. numero==='' agrupa las gestiones viejas que no capturaban el campo
 *  (anteriores al rollout) y que antes no tenían ningún número registrado. */
interface TelefonoGestionado {
  numero: string; label: string; gestiones: number;
  estado: string | null; fecha: Date | null; registros: RegistroGestionDetalle[];
}

/** Fila del detalle de Intensidad: cuántas veces se gestionó CADA cliente (no el
 *  promedio de la sede) — para ver quién recibe muchas llamadas y quién casi ninguna. */
interface DetalleIntensidad {
  sedeKey: string; sede: string; grupo: string; asesor: string;
  dni: string; telefonos: string[]; estado: EstadoCliente;
  gestiones: number; gestionesDetalle: RegistroGestionDetalle[];
  telefonosGestionados: TelefonoGestionado[]; ultimaGestionFecha: Date | null;
}

interface RegGestion { fecha: Date; estado: EstadoCliente; }
interface IndiceGestion {
  porDni: Map<string, RegGestion>; porTel: Map<string, RegGestion>;
  primDni: Map<string, Date>; primTel: Map<string, Date>;   // PRIMERA gestión por DNI / teléfono
}

/** Fila del detalle de Seguimiento No Contacto → Carta: UN cliente que está en estado
 *  NO CONTACTO (misma definición que el KPI general — última gestión de CUALQUIER
 *  tipo, llamada o carta; si una carta posterior logra contacto, el cliente deja de
 *  estar aquí solo). Se muestra su última gestión real (fecha/tipo) y si tiene una
 *  carta en su historial o sigue pendiente de ese paso. */
interface DetalleSeguimiento {
  sedeKey: string; sede: string; grupo: string; asesor: string; dni: string;
  fechaUltima: Date; tipoUltima: string; tieneCarta: boolean; fechaCarta: Date | null;
}

/** Fila mínima de una cartera de piso guardada en BD (Tendencia de Cartera). */
export interface CarteraPisoFila { dni: string; asesor: string; sede: string; tipoCliente: string; telefonos: string; }

/** Métricas de UN mes calculadas con la MISMA lógica que Avance de Cartera (Piso global). */
export interface SnapshotCarteraPiso {
  asignados: number; gestionados: number; contacto: number; noContacto: number; pendientes: number;
  avance: number;           // % gestionados / asignados
  contactabilidad: number;  // % contacto / gestionados
  ventasCartera: number; montoCartera: number;   // ventas de clientes de la cartera (Asignados Totales)
  concrecion: number;       // % ventasCartera / contacto
  ventasTotal: number; montoTotal: number;       // TODAS las ventas piso del mes (Participación)
  porGrupo: { grupo: string; asignados: number; gestionados: number; contacto: number; ventas: number; monto: number }[];
  porTipoVenta: { tipo: string; ventas: number; monto: number }[];
  porSede: { sede: string; asignados: number; gestionados: number; contacto: number; ventas: number; monto: number }[];
}

import { LoadingOverlayComponent } from '../../shared/loading-overlay/loading-overlay.component';
import { ASESORES_CALL, ASESORES_CALL_CENTER_CARTERA, ASESORES_CALL_EN_CARTERA_PISO } from '../../shared/asesores';

@Component({
  selector: 'app-avance-cartera',
  standalone: true,
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, LoadingOverlayComponent],
  templateUrl: './avance-cartera.component.html',
  styleUrls: ['./avance-cartera.component.css'],
})
export class AvanceCarteraComponent implements OnInit, AfterViewChecked, OnDestroy {
  private sheets = inject(SheetsService);
  private sedeCfg = inject(SedeConfigService);
  private auth = inject(AuthService);
  private ventasSrv = inject(CargaVentasService);
  private snack = inject(MatSnackBar);
  private cap = inject(CapSedesService);

  // Consolidado Piso: ventas de la BASE (por DNI del cliente en la cartera) + metas.
  // dni → (sedeKey donde se CERRÓ la venta → { ops, monto })
  private ventasPorDni = new Map<string, Map<string, { ops: number; monto: number }>>();
  // Ventas de Call atribuidas a cada asesora (por nombre) y DNI — para la concreción de Call Center.
  private ventasLista = new Map<string, VentaLista[]>();   // dni → ventas (cerradas) con su sede
  detVentas: { sede: string; tipo: 'in' | 'out'; lista: DetalleVenta[]; tabla: ResumenSede[] } | null = null;
  private ventasCallPorAsesor = new Map<string, Map<string, { ops: number; monto: number }>>();
  participacionVenta: ParticipacionTipo[] = [];
  naturalezaVenta: NaturalezaVenta[] = [];
  detalleParticipacionVenta: DetalleVentaTipo[] = [];
  mostrarDetalleParticipacion = false;
  toggleDetalleParticipacion(): void { this.mostrarDetalleParticipacion = !this.mostrarDetalleParticipacion; }
  // Ranking por sede de los tipos que no tienen tabla propia abajo (los clientes NUEVO y
  // R. NO ASIGNADO no están en ninguna base subida). Solo en Piso global.
  readonly TIPOS_RANKING_SEDE = ['NUEVO', 'R. NO ASIGNADO'];
  rankingSedeTipo: RankingSedeTipo[] = [];
  rankingSel: { tipo: string; sede: string } | null = null;
  verDetalleRanking(tipo: string, sede: string): void {
    this.filtroDetalle = '';
    this.rankingSel = this.rankingSel?.tipo === tipo && this.rankingSel?.sede === sede ? null : { tipo, sede };
  }
  get detalleRankingSel(): DetalleVentaTipo[] {
    const sel = this.rankingSel;
    return sel ? this.detalleParticipacionVenta.filter(d => d.grupo === sel.tipo && d.sedeNombre === sel.sede && this.pasaFiltroVendedor(d)) : [];
  }

  // Filtro Piso / Campaña del ranking (y de su detalle), por el canal del vendedor en el CAP.
  filtroVendedor: '' | TipoVendedor = '';
  resumenVendedor: { tipo: '' | TipoVendedor; label: string; ventas: number; monto: number }[] = [];
  capError = false;
  private tipoPorVendedor = new Map<string, TipoVendedor>();
  private normNombre(n: string): string { return (n || '').toUpperCase().trim().replace(/\s+/g, ' '); }
  tipoVendedor(nombre: string): TipoVendedor { return this.tipoPorVendedor.get(this.normNombre(nombre)) || 'SIN CAP'; }
  etiquetaVendedor(t: '' | TipoVendedor): string {
    return t === 'PISO' ? 'Piso' : t === 'CAMPAÑA' ? 'Campaña' : t === 'SIN CAP' ? 'No está en el CAP' : 'Todos';
  }
  private pasaFiltroVendedor(d: DetalleVentaTipo): boolean {
    return !this.filtroVendedor || this.tipoVendedor(d.vendedor) === this.filtroVendedor;
  }
  private async cargarTiposVendedor(): Promise<void> {
    const filas = await this.cap.cargar();
    this.capError = !filas.length;
    // Los ACTIVO al final, para que manden si el vendedor tiene además una fila de RENUNCIA.
    for (const r of [...filas].sort((a, b) => +(a.estado === 'ACTIVO') - +(b.estado === 'ACTIVO'))) {
      if (r.canal) this.tipoPorVendedor.set(this.normNombre(r.vendedor), r.canal.includes('CAMPA') ? 'CAMPAÑA' : 'PISO');
    }
    this.refrescarRanking();   // por si la cartera se procesó antes de que llegara el CAP
  }
  // Dentro del detalle de una sede: cuántas ventas son de Piso / Campaña (clic = ver solo esas).
  filtroDetalle: '' | TipoVendedor = '';
  get conteoDetalle(): { tipo: TipoVendedor; label: string; ventas: number; monto: number }[] {
    const det = this.detalleRankingSel;
    return (['PISO', 'CAMPAÑA', 'SIN CAP'] as TipoVendedor[]).map(tipo => {
      const ds = det.filter(d => this.tipoVendedor(d.vendedor) === tipo);
      return { tipo, label: this.etiquetaVendedor(tipo), ventas: ds.length, monto: this.totalMontoTipo(ds) };
    }).filter(r => r.ventas > 0 || (r.tipo !== 'SIN CAP' && !this.filtroVendedor));
  }
  get detalleRankingVista(): DetalleVentaTipo[] {
    const det = this.detalleRankingSel;
    return this.filtroDetalle ? det.filter(d => this.tipoVendedor(d.vendedor) === this.filtroDetalle) : det;
  }
  setFiltroVendedor(t: '' | TipoVendedor): void {
    this.filtroVendedor = t;
    this.filtroDetalle = '';
    this.refrescarRanking();
    if (this.rankingSel && !this.detalleRankingSel.length) this.rankingSel = null;
  }
  /** Recalcula las tablas del ranking y los totales por tipo de vendedor. */
  private refrescarRanking(): void {
    if (!this.esPiso || this.sedeDetalle) { this.rankingSedeTipo = []; this.resumenVendedor = []; return; }
    const base = this.detalleParticipacionVenta.filter(d => this.TIPOS_RANKING_SEDE.includes(d.grupo));
    const tipos: ('' | TipoVendedor)[] = ['', 'PISO', 'CAMPAÑA', 'SIN CAP'];
    this.resumenVendedor = base.length ? tipos.map(tipo => {
      const ds = tipo ? base.filter(d => this.tipoVendedor(d.vendedor) === tipo) : base;
      return { tipo, label: this.etiquetaVendedor(tipo), ventas: ds.length, monto: ds.reduce((a, d) => a + d.monto, 0) };
    }).filter(r => !r.tipo || r.ventas > 0 || r.tipo === this.filtroVendedor) : [];
    this.rankingSedeTipo = this.calcularRankingSedeTipo(base.filter(d => this.pasaFiltroVendedor(d)));
  }
  private calcularRankingSedeTipo(detalle: DetalleVentaTipo[]): RankingSedeTipo[] {
    return this.TIPOS_RANKING_SEDE.map(tipo => {
      const porSede = new Map<string, { ventas: number; monto: number }>();
      for (const d of detalle) {
        if (d.grupo !== tipo) continue;
        const r = porSede.get(d.sedeNombre) || { ventas: 0, monto: 0 };
        r.ventas++; r.monto += d.monto;
        porSede.set(d.sedeNombre, r);
      }
      const totVentas = [...porSede.values()].reduce((a, r) => a + r.ventas, 0);
      const totMonto = [...porSede.values()].reduce((a, r) => a + r.monto, 0);
      const filas = [...porSede.entries()]
        .map(([sede, r]) => ({ sede, ...r, pct: totMonto > 0 ? Math.round((r.monto / totMonto) * 1000) / 10 : 0 }))
        .sort((a, b) => b.monto - a.monto || b.ventas - a.ventas);
      return { tipo, totVentas, totMonto, filas };
    }).filter(r => r.filas.length);
  }
  // sedeKey → dni → registros de gestión reales ese mes (para Intensidad, acotado al
  // grupo/cuadro que se esté mostrando — no el total de la sede completa). El # de
  // gestiones = registros.length; se guarda el detalle para poder verlo caso por caso.
  private gestionesPorSedeDni = new Map<string, Map<string, RegistroGestionDetalle[]>>();
  // dni → registros de gestión reales de Call Center (Patricia/Maria/Juana) ese mes —
  // igual que gestionesPorSedeDni, pero sin sede (gestion_call es una tabla única, no
  // por sede) para que "Call Center" también pueda abrir el detalle de Intensidad.
  private gestionesCallCenterPorDni = new Map<string, RegistroGestionDetalle[]>();
  // Realzza: todas las gestiones del mes por DNI y por teléfono. Van las dos porque el
  // avance da por gestionado a un cliente por cualquiera de ellos, y la intensidad debe
  // contar lo mismo (si no, saldrían gestionados con 0 gestiones).
  private gestionesRzPorDni = new Map<string, RegistroGestionDetalle[]>();
  private gestionesRzPorTel = new Map<string, RegistroGestionDetalle[]>();
  private metasCartera: Record<string, number> = {};
  // Consolidado (Todos) + un cuadro separado por cada grupo de tipo de cliente.
  consolidado: ResumenSede[] = [];
  consolidadoGrupos: { grupo: string; filas: ResumenSede[] }[] = [];
  // Detalle de Intensidad: 1 fila por cliente con su # de gestiones real (con repeticiones).
  // Se abre como ventana (modal) al hacer clic en una sede del cuadro consolidado.
  detalleIntensidad: DetalleIntensidad[] = [];
  detIntensidad: { sedeKey: string; sede: string; grupo: string | null; asesor?: string } | null = null;
  filtroIntensidad = '';
  colapsadasIntensidad = new Set<string>();
  // DNIs expandidos (despliegan el desglose por teléfono real gestionado) — todos
  // arrancan colapsados, solo se ve el resumen del cliente hasta que se abre.
  expandidasIntensidad = new Set<string>();
  // Sub-ventana: el detalle de gestiones (fecha/resultado) de UN cliente (o de UN
  // teléfono puntual suyo, si viene de un desglose), al hacer clic en "N° Gestiones".
  detGestionCliente: { dni: string; asesor: string; telefono?: string; registros: RegistroGestionDetalle[] } | null = null;

  // Detalle de Seguimiento No Contacto → Carta: 1 fila por cliente cuya ÚLTIMA llamada
  // fue NO CONTACTO, con si ya tiene carta posterior o sigue pendiente. Misma tabla a
  // mano con agrupado por asesor (colapsable) que usa Intensidad — más liviana que el
  // dx-data-grid (sin virtual scroll, sin demora al bajar).
  detalleSeguimiento: DetalleSeguimiento[] = [];
  detSeguimiento: { sedeKey: string; sede: string; grupo: string | null } | null = null;
  filtroSeguimiento = '';
  colapsadasSeguimiento = new Set<string>();
  filasSeguimientoActual: DetalleSeguimiento[] = [];
  gruposSeguimientoActual: { asesor: string; filas: DetalleSeguimiento[]; conCarta: number; pendientes: number; total: number }[] = [];

  verDetalleSeguimiento(r: ResumenSede, grupo: string | null): void {
    this.detSeguimiento = { sedeKey: r.sedeKey, sede: r.sede, grupo };
    this.filtroSeguimiento = '';
    this.recalcularSeguimientoActual();
    this.colapsadasSeguimiento = new Set(this.filasSeguimientoActual.map(f => f.asesor));
  }
  cerrarSeguimiento(): void { this.detSeguimiento = null; }
  toggleAsesorSeguimiento(asesor: string): void {
    this.colapsadasSeguimiento.has(asesor) ? this.colapsadasSeguimiento.delete(asesor) : this.colapsadasSeguimiento.add(asesor);
  }
  onFiltroSeguimientoChange(): void { this.recalcularSeguimientoActual(); }
  trackByDniSeguimiento(_i: number, f: DetalleSeguimiento): string { return f.dni; }

  /** Recalcula filasSeguimientoActual (sede/grupo/búsqueda) y el agrupado por asesor,
   *  con los pendientes primero (lo que un supervisor necesita resolver hoy). */
  private recalcularSeguimientoActual(): void {
    const d = this.detSeguimiento;
    if (!d) { this.filasSeguimientoActual = []; this.gruposSeguimientoActual = []; return; }
    let filas = this.detalleSeguimiento.filter(x => x.sedeKey === d.sedeKey && (!d.grupo || x.grupo === d.grupo));
    const q = this.filtroSeguimiento.trim().toLowerCase();
    if (q) filas = filas.filter(f => f.dni.includes(q) || f.asesor.toLowerCase().includes(q));
    this.filasSeguimientoActual = filas;

    const map = new Map<string, DetalleSeguimiento[]>();
    for (const f of filas) { const arr = map.get(f.asesor) ?? []; arr.push(f); map.set(f.asesor, arr); }
    this.gruposSeguimientoActual = [...map.entries()]
      .map(([asesor, fs]) => {
        const pendientes = fs.filter(f => !f.tieneCarta).length;
        return { asesor, filas: fs, conCarta: fs.length - pendientes, pendientes, total: fs.length };
      })
      .sort((a, b) => b.pendientes - a.pendientes || b.total - a.total);
  }

  /** Excel del detalle de Seguimiento que se está viendo (la sede/grupo abiertos).
   *  Además del detalle del seguimiento en sí, agrega — por DNI — los datos propios
   *  del cliente tal como están en la cartera importada (nombre, dirección, etc.),
   *  para no tener que cruzar el DNI a mano contra el Excel original. */
  async exportarSeguimiento(): Promise<void> {
    const lista = this.filasSeguimientoActual;
    if (!lista.length || !this.detSeguimiento) return;
    const wb = new Workbook();
    const ws = wb.addWorksheet('Seguimiento');
    const rawPorDni = new Map<string, Record<string, any>>();
    for (const c of this.clientes) if (c.dni && !rawPorDni.has(c.dni)) rawPorDni.set(c.dni, c.raw);
    const headers = ['Sede', 'Grupo', 'Asesor', 'DNI', 'Última Gestión', 'Tipo', 'Seguimiento', 'Fecha Carta', ...this.headersOriginales];
    const hr = ws.addRow(headers);
    hr.eachCell(cell => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A5FAD' } };
    });
    for (const f of lista) {
      const raw = rawPorDni.get(f.dni) || {};
      const datosCartera = this.headersOriginales.map(h => raw[h] ?? '');
      ws.addRow([
        f.sede, f.grupo, f.asesor, f.dni, f.fechaUltima.toLocaleString('es-PE'), f.tipoUltima,
        f.tieneCarta ? 'Con carta' : 'Sin carta', f.fechaCarta ? f.fechaCarta.toLocaleString('es-PE') : '',
        ...datosCartera,
      ]);
    }
    ws.columns.forEach((col, i) => { col.width = (i === 4 || i === 7) ? 22 : 16; });
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const nombre = this.nombreArchivo.replace(/\.[^/.]+$/, '') || 'cartera';
    const sufGrupo = this.detSeguimiento.grupo ? `_${this.detSeguimiento.grupo}` : '';
    FileSaver.saveAs(blob, `${nombre}_SEGUIMIENTO_${this.detSeguimiento.sede}${sufGrupo}.xlsx`.replace(/\s+/g, '_'));
  }

  // Resultado cacheado (NO getters): un getter devolvería arrays/objetos nuevos en cada
  // ciclo de detección de cambios → *ngFor sin trackBy destruye y reconstruye TODO en
  // cada clic, y el desplegable "pierde" el propio clic que lo abre. Se recalculan solo
  // cuando de verdad cambian (abrir, buscar, togglear un asesor no los toca).
  filasIntensidadActual: DetalleIntensidad[] = [];
  gruposIntensidadActual: { asesor: string; filas: DetalleIntensidad[]; clientes: number; gestionesTotal: number }[] = [];

  verDetalleIntensidad(r: ResumenSede, grupo: string | null): void {
    this.detIntensidad = { sedeKey: r.sedeKey, sede: r.sede, grupo };
    this.filtroIntensidad = '';
    this.recalcularIntensidadActual();
    // Todos los asesores arrancan colapsados (solo se ve el resumen por asesor).
    this.colapsadasIntensidad = new Set(this.filasIntensidadActual.map(f => f.asesor));
    this.expandidasIntensidad = new Set();
  }
  /** Realzza: abre el mismo detalle, acotado a los clientes de UN asesor. */
  verIntensidadAsesor(r: ResumenAsesor): void {
    this.detIntensidad = { sedeKey: 'sin-sede', sede: r.asesor, grupo: null, asesor: r.asesor };
    this.filtroIntensidad = '';
    this.recalcularIntensidadActual();
    this.colapsadasIntensidad = new Set();   // es un solo asesor: se muestra abierto
    this.expandidasIntensidad = new Set();
  }
  cerrarIntensidad(): void { this.detIntensidad = null; this.detGestionCliente = null; }
  toggleAsesorIntensidad(asesor: string): void {
    this.colapsadasIntensidad.has(asesor) ? this.colapsadasIntensidad.delete(asesor) : this.colapsadasIntensidad.add(asesor);
  }
  /** Despliega/colapsa el desglose por teléfono de UN cliente (DNI). */
  toggleClienteIntensidad(dni: string): void {
    this.expandidasIntensidad.has(dni) ? this.expandidasIntensidad.delete(dni) : this.expandidasIntensidad.add(dni);
  }
  /** Abre el sub-modal con TODAS las gestiones del cliente (sin importar el número). */
  verDetalleGestionesCliente(c: DetalleIntensidad): void {
    this.detGestionCliente = { dni: c.dni, asesor: c.asesor, registros: c.gestionesDetalle };
  }
  /** Abre el sub-modal solo con las gestiones hechas a UN número puntual del cliente. */
  verDetalleGestionesTelefono(c: DetalleIntensidad, t: TelefonoGestionado): void {
    this.detGestionCliente = { dni: c.dni, asesor: c.asesor, telefono: t.label, registros: t.registros };
  }
  /** Se llama al escribir en el buscador del modal de Intensidad. */
  onFiltroIntensidadChange(): void { this.recalcularIntensidadActual(); }
  trackByAsesor(_i: number, g: { asesor: string }): string { return g.asesor; }
  trackByDni(_i: number, c: DetalleIntensidad): string { return c.dni; }
  trackByTelefono(_i: number, t: TelefonoGestionado): string { return t.numero; }

  /** Resumen de los números REALMENTE gestionados de un cliente, para la fila colapsada
   *  (antes de desplegar el desglose). Ej: "987654321" · "3 números" · "2 números + 1 sin registrar". */
  compendioTelefonos(c: DetalleIntensidad): string {
    const reales = c.telefonosGestionados.filter(t => t.numero);
    const sinNumero = c.telefonosGestionados.some(t => !t.numero);
    if (!c.telefonosGestionados.length) return 'Sin gestiones';
    let base: string;
    if (reales.length === 0) base = '';
    else if (reales.length === 1) base = reales[0].numero;
    else base = `${reales.length} números`;
    const extra = sinNumero ? (base ? ' + sin registrar' : 'Sin número registrado') : '';
    return base + extra;
  }

  /** Recalcula filasIntensidadActual (sede/grupo/búsqueda) y el agrupado por asesor. */
  private recalcularIntensidadActual(): void {
    const d = this.detIntensidad;
    if (!d) { this.filasIntensidadActual = []; this.gruposIntensidadActual = []; return; }
    let filas = this.detalleIntensidad.filter(x => x.sedeKey === d.sedeKey && (!d.grupo || x.grupo === d.grupo)
      && (!d.asesor || x.asesor === d.asesor));
    const q = this.filtroIntensidad.trim().toLowerCase();
    if (q) filas = filas.filter(f => f.dni.includes(q) || f.asesor.toLowerCase().includes(q)
      || f.telefonos.some(t => t.includes(q)) || f.telefonosGestionados.some(t => t.numero.includes(q)));
    this.filasIntensidadActual = filas;

    const map = new Map<string, DetalleIntensidad[]>();
    for (const f of filas) { const arr = map.get(f.asesor) ?? []; arr.push(f); map.set(f.asesor, arr); }
    this.gruposIntensidadActual = [...map.entries()]
      .map(([asesor, fs]) => ({ asesor, filas: fs, clientes: fs.length, gestionesTotal: fs.reduce((s, f) => s + f.gestiones, 0) }))
      .sort((a, b) => b.gestionesTotal - a.gestionesTotal);
  }
  // Clientes de la cartera asignados a Call Center (Patricia/Maria/Juana), deduplicados —
  // se usan para agregar la fila "Call Center" en cada tabla por sede (no entran al avance
  // de piso). Se filtran por grupo/tipo igual que `this.clientes` para cada cuadro.
  private clientesCallCenter: ClienteCartera[] = [];

  // ── Modo / estado UI ──
  modo: Modo | null = null;
  modosPermitidos: Modo[] = ['call', 'realzza', 'piso'];
  modoFijo = false;  // true cuando el usuario tiene un único modo permitido

  ngOnInit(): void {
    this.cargarTiposVendedor();
    const u = this.auth.getUsuario();
    const sede = this.sedeCfg.normalizar(u?.sede ?? '');
    const esAdmin = !u || u.rol === 'admin' || sede === 'todas' || sede === 'call';

    if (esAdmin) {
      this.modosPermitidos = ['call', 'realzza', 'piso'];
      return;
    }
    // Realzza → solo su cartera; cualquier otra sede (Call sedes) → solo Piso.
    this.modosPermitidos = sede.startsWith('realzza') ? ['realzza'] : ['piso'];
    if (this.modosPermitidos.length === 1) {
      this.modoFijo = true;
      this.seleccionarModo(this.modosPermitidos[0]);
    }
  }

  puedeVer(m: Modo): boolean { return this.modosPermitidos.includes(m); }
  arrastrando = false;
  procesando = false;
  error = '';
  nombreArchivo = '';
  listo = false;

  fecha: Date = new Date();
  readonly hoyMax: Date = new Date();   // no se puede elegir un día futuro

  // ── Panel flotante de "Ver avance hasta" (aparece al scrollear más allá del encabezado) ──
  @ViewChild('headerSentinel') private headerSentinel?: ElementRef<HTMLElement>;
  floatVisible = false;
  private floatCerrado = false;          // cerrado con la X: no vuelve a salir hasta que subas y bajes de nuevo
  private floatObserver?: IntersectionObserver;
  private floatObserverEl?: HTMLElement;

  /** Engancha el observer al "centinela" del encabezado en cuanto existe en el DOM (tras cargar el Excel). */
  ngAfterViewChecked(): void {
    const el = this.headerSentinel?.nativeElement;
    if (el && el !== this.floatObserverEl) {
      this.floatObserver?.disconnect();
      this.floatObserverEl = el;
      this.floatObserver = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) { this.floatCerrado = false; this.floatVisible = false; }
        else { this.floatVisible = !this.floatCerrado; }
      });
      this.floatObserver.observe(el);
    } else if (!el && this.floatObserverEl) {
      this.floatObserver?.disconnect();
      this.floatObserver = undefined;
      this.floatObserverEl = undefined;
      this.floatVisible = false;
      this.floatCerrado = false;
    }
  }

  cerrarFloat(): void { this.floatVisible = false; this.floatCerrado = true; }

  ngOnDestroy(): void { this.floatObserver?.disconnect(); }

  // ── Datos calculados ──
  private headersOriginales: string[] = [];
  // Filas crudas del último Excel leído — permiten recalcular con otra fecha de corte
  // (p.ej. "ver hasta ayer") sin tener que volver a subir el archivo.
  private ultimasFilas: Record<string, any>[] = [];
  clientes: ClienteCartera[] = [];
  resumenAsesores: ResumenAsesor[] = [];      // modo call/realzza
  resumenSedes: ResumenSede[] = [];           // modo piso
  porDia: { dia: string; Contacto: number; 'No Contacto': number; Total: number }[] = [];
  distribucion: { tipo: string; valor: number; color: string }[] = [];

  // Piso: selector de sede para enfocar toda la vista en una sede
  sedeDetalle = '';
  sedesDisponiblesDetalle: { key: string; nombre: string }[] = [];

  // KPIs globales
  totalCartera = 0;
  totalGestionados = 0;
  totalContacto = 0;
  totalNoContacto = 0;
  totalPendientes = 0;
  avanceGlobal = 0;
  gestionesMes = 0;

  diasTranscurridos = 0;
  diasMes = 0;
  ritmoDiario = 0;
  diasParaTerminar = 0;

  get nombreCartera(): string {
    return this.modo === 'realzza' ? 'Realzza' : this.modo === 'piso' ? 'Piso' : 'Call';
  }
  get esPiso(): boolean { return this.modo === 'piso'; }
  get esRealzza(): boolean { return this.modo === 'realzza'; }

  // ── Selección de modo ──
  seleccionarModo(m: Modo): void { this.modo = m; this.reiniciar(); }
  volverModos(): void { this.modo = null; this.reiniciar(); }

  // ── Carga de archivo ──
  onDragOver(e: DragEvent): void { e.preventDefault(); this.arrastrando = true; }
  onDragLeave(e: DragEvent): void { e.preventDefault(); this.arrastrando = false; }
  onDrop(e: DragEvent): void {
    e.preventDefault(); this.arrastrando = false;
    const file = e.dataTransfer?.files?.[0];
    if (file) this.procesarArchivo(file);
  }
  onFileChange(e: Event): void {
    const t = e.target as HTMLInputElement;
    const file = t.files?.[0];
    if (file) this.procesarArchivo(file);
    t.value = '';
  }

  reiniciar(): void {
    this.listo = false; this.error = ''; this.nombreArchivo = '';
    this.headersOriginales = []; this.ultimasFilas = [];
    this.clientes = []; this.resumenAsesores = []; this.resumenSedes = []; this.clientesCallCenter = [];
    this.gestionesCallCenterPorDni = new Map();
    this.gestionesRzPorDni = new Map(); this.gestionesRzPorTel = new Map();
    this.detalleIntensidad = []; this.detIntensidad = null; this.detGestionCliente = null;
    this.detalleSeguimiento = []; this.detSeguimiento = null;
    this.porDia = []; this.distribucion = []; this.participacionVenta = []; this.naturalezaVenta = [];
    this.detalleParticipacionVenta = []; this.mostrarDetalleParticipacion = false;
    this.rankingSedeTipo = []; this.rankingSel = null; this.filtroVendedor = ''; this.resumenVendedor = [];
    this.sedeDetalle = ''; this.sedesDisponiblesDetalle = [];
    this.totalCartera = this.totalGestionados = this.totalContacto = 0;
    this.totalNoContacto = this.totalPendientes = this.avanceGlobal = this.gestionesMes = 0;
    this.diasTranscurridos = this.diasMes = this.ritmoDiario = this.diasParaTerminar = 0;
  }

  private procesarArchivo(file: File): void {
    this.reiniciar();
    this.nombreArchivo = file.name;
    this.procesando = true;

    const reader = new FileReader();
    reader.onload = async (e: any) => {
      try {
        const data = new Uint8Array(e.target.result);
        const wb = XLSX.read(data, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const filas = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '', raw: false });
        if (!filas.length) throw new Error('El archivo no contiene filas de datos.');
        this.ultimasFilas = filas;
        await this.calcularAvance(filas);
        this.listo = true;
      } catch (err: any) {
        this.error = err?.message ?? 'No se pudo procesar el archivo.';
      } finally {
        this.procesando = false;
      }
    };
    reader.onerror = () => { this.error = 'Error al leer el archivo.'; this.procesando = false; };
    reader.readAsArrayBuffer(file);
  }

  /** Recalcula con la fecha de corte elegida, sin volver a subir el Excel (usa las
   *  mismas filas ya leídas). Pensado para "ver el avance hasta [día]". */
  async actualizarCorte(): Promise<void> {
    if (!this.ultimasFilas.length || this.procesando) return;
    this.procesando = true;
    this.error = '';
    try {
      await this.calcularAvance(this.ultimasFilas);
    } catch (err: any) {
      this.error = err?.message ?? 'No se pudo recalcular con esa fecha.';
    } finally {
      this.procesando = false;
    }
  }

  // ── Núcleo: cruzar cartera con la gestión ──
  private async calcularAvance(filas: Record<string, any>[]): Promise<void> {
    this.headersOriginales = Object.keys(filas[0]);
    const dniHeader = this.buscarHeader(this.headersOriginales, CANDIDATOS_DNI)
      ?? this.buscarHeaderIncluye(this.headersOriginales, ['dni', 'documento', 'docidentidad']);
    const asesorHeader = this.buscarHeader(this.headersOriginales, CANDIDATOS_ASESOR)
      ?? this.buscarHeaderIncluye(this.headersOriginales, ['asesorcontact', 'asignacioncontact', 'asesorrealzza', 'asesor', 'asignacion']);
    const telHeaders = COLUMNAS_TELEFONO
      .map(c => this.buscarHeaderExacto(this.headersOriginales, c))
      .filter((h): h is string => !!h);

    if (!dniHeader) throw new Error('No se encontró la columna de DNI en el archivo.');

    // Modo Piso: la columna ZONA/SEDE indica a qué sede pertenece cada cartera.
    let zonaHeader: string | undefined;
    let tipoHeader: string | undefined;
    if (this.modo === 'piso') {
      zonaHeader = this.buscarHeader(this.headersOriginales, CANDIDATOS_ZONA)
        ?? this.buscarHeaderIncluye(this.headersOriginales, ['zona', 'sede', 'tienda']);
      if (!zonaHeader) throw new Error('No se encontró la columna ZONA/SEDE en el archivo (necesaria para separar por sede).');
      // Opcional: columna de tipo de cliente para separar el consolidado (si no existe, todo = "SIN TIPO").
      tipoHeader = this.buscarHeader(this.headersOriginales, CANDIDATOS_TIPO_CLIENTE)
        ?? this.buscarHeaderIncluye(this.headersOriginales, ['tipocliente', 'tipodecliente', 'segmento']);
    }

    // Índices de gestión del mes seleccionado.
    this.gestionesRzPorDni = new Map(); this.gestionesRzPorTel = new Map();
    const idxGlobal = this.modo === 'piso' ? null
      : this.esRealzza ? await this.cargarGestion(this.gestionesRzPorDni, this.gestionesRzPorTel)
      : await this.cargarGestion();
    const idxPorSede = this.modo === 'piso' ? await this.cargarGestionSedes() : null;
    // Call Center (Patricia/Maria/Juana) gestiona en gestion_call, no en la gestión de sedes.
    // Se pide también el detalle completo (no solo la última) para que su fila "Call
    // Center" pueda abrir el mismo detalle de Intensidad que las demás sedes.
    const gestMesPrev = this.gestionesMes;
    this.gestionesCallCenterPorDni = new Map();
    const idxCallCenter = this.modo === 'piso' ? await this.cargarGestion(this.gestionesCallCenterPorDni) : null;
    if (this.modo === 'piso') this.gestionesMes = gestMesPrev;
    // Piso: ventas (BD) + metas por sede para el cuadro consolidado.
    if (this.modo === 'piso') await this.cargarVentasYMetasSede();

    const clientes: ClienteCartera[] = filas.map(fila => {
      const dni = this.soloDigitos(String(fila[dniHeader] ?? ''));
      const asesor = (fila[asesorHeader ?? ''] || 'SIN ASESOR').toString().trim().toUpperCase();
      const telefonos = telHeaders
        .flatMap(h => this.extraerNumeros(fila[h]))
        .filter((v, i, arr) => arr.indexOf(v) === i);

      let sedeKey = '', sedeNombre = '';
      let idx: IndiceGestion | null = idxGlobal;
      if (this.modo === 'piso') {
        const raw = (fila[zonaHeader!] || '').toString().trim();
        sedeKey = this.sedeCfg.normalizar(raw);
        sedeNombre = this.sedeCfg.getConfig(sedeKey)?.nombre ?? (raw || 'SIN SEDE');
        idx = idxPorSede!.get(sedeKey) ?? null;
        if (ASESORES_CALL_CENTER_CARTERA.has(asesor)) idx = idxCallCenter;
      }

      const candidatos: RegGestion[] = [];
      const primeras: Date[] = [];
      if (idx) {
        const p = idx.primDni.get(dni); if (p) primeras.push(p);
        telefonos.forEach(t => { const pt = idx!.primTel.get(t.slice(-9)); if (pt) primeras.push(pt); });
        const g = idx.porDni.get(dni); if (g) candidatos.push(g);
        telefonos.forEach(t => {
          const gt = idx!.porTel.get(t.slice(-9));
          if (gt) candidatos.push(gt);
        });
      }

      let estado: EstadoCliente = 'PENDIENTE';
      let fechaGestion: Date | null = null;
      if (candidatos.length) {
        const ultima = candidatos.reduce((a, b) => (b.fecha > a.fecha ? b : a));
        estado = ultima.estado;
        fechaGestion = ultima.fecha;
      }

      const tipoCliente = tipoHeader
        ? ((fila[tipoHeader] ?? '').toString().trim().toUpperCase() || 'SIN TIPO')
        : 'SIN TIPO';
      return {
        dni, asesor, telefonos, estado, fechaGestion,
        fechaPrimera: primeras.length ? primeras.reduce((a, b) => (b < a ? b : a)) : null,
        diaGestion: fechaGestion ? fechaGestion.getDate() : null,
        sedeKey, sedeNombre, tipoCliente, raw: fila,
      };
    });

    // Piso: descarta la cartera asignada a asesoras de Call Center (no son vendedoras
    // de piso; si quedan en el Excel, no deben inflar el avance de la sede).
    const clientesFiltrados = this.modo === 'piso'
      ? clientes.filter(c => !ASESORES_CALL_EN_CARTERA_PISO.has(c.asesor))
      : clientes;

    // Deduplicar por DNI (un cliente cuenta una sola vez, igual que Embudos).
    const unicos = this.dedupPorDni(clientesFiltrados);
    this.clientes = unicos;
    // Lo que gestionó Call Center (Patricia/Maria/Juana) sobre la cartera: se guarda
    // aparte (no entra al avance de cada sede) para agregarse como 1 fila más "Call Center"
    // en cada tabla por sede (Avance por sede, Asignados Totales, cada grupo).
    this.clientesCallCenter = this.modo === 'piso'
      ? this.dedupPorDni(clientes.filter(c => ASESORES_CALL_CENTER_CARTERA.has(c.asesor)))
      : [];
    const universo = this.universoGlobal(unicos);
    this.calcularGlobales(universo);
    if (this.modo === 'piso') {
      this.construirResumenSedes(unicos);
      this.resumenAsesores = [];
    } else {
      this.resumenAsesores = this.agregarPorAsesor(unicos);
      this.resumenSedes = [];
      this.cerrarIntensidad();   // lo abierto ya no es válido tras recalcular
      // Menos gestionados primero: arriba queda a quién falta volver a llamar.
      this.detalleIntensidad = this.esRealzza
        ? unicos.map(c => this.armarDetalleIntensidadCliente(c, this.gestionesRealzzaDe(c)))
            .sort((a, b) => a.gestiones - b.gestiones
              || (a.ultimaGestionFecha?.getTime() ?? 0) - (b.ultimaGestionFecha?.getTime() ?? 0))
        : [];
    }
    this.construirPorDia(universo);
    this.construirDistribucion();
    this.construirProyeccion();
  }

  /** Clientes que cuentan en los KPIs y gráficos: en la vista global de Piso (sin sede
   *  elegida) es toda la cartera del Excel, o sea piso + lo asignado a Call Center, para
   *  que calce con el "Total general" de la tabla por sede. */
  private universoGlobal(subset: ClienteCartera[]): ClienteCartera[] {
    return (this.modo === 'piso' && !this.sedeDetalle) ? [...subset, ...this.clientesCallCenter] : subset;
  }

  /** Deduplica la cartera por DNI (por sede+DNI en modo Piso). Si un DNI repetido
   *  quedó gestionado en alguna fila, se conserva esa (gana el "gestionado"). Las
   *  filas sin DNI se mantienen individuales. */
  private dedupPorDni(clientes: ClienteCartera[]): ClienteCartera[] {
    const map = new Map<string, ClienteCartera>();
    const sinDni: ClienteCartera[] = [];
    for (const c of clientes) {
      if (!c.dni) { sinDni.push(c); continue; }
      const key = this.modo === 'piso' ? `${c.sedeKey}|${c.dni}` : c.dni;
      const prev = map.get(key);
      if (!prev) map.set(key, c);
      else if (prev.estado === 'PENDIENTE' && c.estado !== 'PENDIENTE') map.set(key, c);
    }
    return [...map.values(), ...sinDni];
  }

  /** Gestión Call/Realzza → índice por DNI y por teléfono del mes seleccionado. Si se
   *  pasa `colectarDetalle`, además junta ahí TODOS los registros (no solo el último)
   *  por DNI — lo que necesita Call Center para su propio detalle de Intensidad.
   *  `colectarPorTel` junta los mismos registros por teléfono (Realzza). */
  private async cargarGestion(
    colectarDetalle?: Map<string, RegistroGestionDetalle[]>,
    colectarPorTel?: Map<string, RegistroGestionDetalle[]>,
  ): Promise<IndiceGestion> {
    const mes = this.fecha.getMonth(), anio = this.fecha.getFullYear();
    // Solo hasta la fecha de corte elegida (nunca más allá del mes) → payload mínimo.
    const desde = new Date(anio, mes, 1);
    const finMes = new Date(anio, mes + 1, 0);
    const corte = this.finDeCorte();
    const hasta = corte < finMes ? corte : finMes;
    let data: any[] = [];
    try {
      data = this.modo === 'realzza'
        ? await lastValueFrom(this.sheets.getSheetDataCampoRango({ desde, hasta }))   // BD gestion_realzza (mes)
        : await lastValueFrom(this.sheets.getSheetDataCallRango({ desde, hasta }));    // BD gestion_call (mes)
    } catch {
      throw new Error('No se pudo cargar la gestión (revisa la conexión al servidor).');
    }

    const porDni = new Map<string, RegGestion>();
    const porTel = new Map<string, RegGestion>();
    const primDni = new Map<string, Date>(), primTel = new Map<string, Date>();
    let count = 0;
    for (const item of data) {
      const fecha = this.parseMarcaTemporal(item[G_FECHA]);
      if (!fecha || fecha.getMonth() !== mes || fecha.getFullYear() !== anio || fecha > corte) continue;
      const estado = this.mapEstado(item[G_ESTADO]);
      count++;
      const dni = this.soloDigitos(String(item[G_DNI] ?? ''));
      const tel = this.soloDigitos(String(item[G_CELULAR] ?? '')).slice(-9);
      if (dni) {
        this.guardarUltima(porDni, dni, { fecha, estado });
        this.guardarPrimera(primDni, dni, fecha);
      }
      if (colectarDetalle) {
        // OJO: cargarGestion() lee Call/Realzza (gestion_call / gestion_realzza), que NO
        // tienen "TIPO DE GESTION" ni los campos "MOTIVOS ..." de Sedes — es un formulario
        // bien distinto, con un motivo separado por cada rama (interés, no interés, no
        // contacto, no cierre, etc.). Se toma el primero que venga lleno, en el orden en
        // que se recorren esas ramas en el propio formulario.
        const motivo = [
          item['MOTIVO INTERÉS'], item['MOTIVO NO INTERÉS'], item['MOTIVO AGENDAMIENTO'],
          item['MOTIVO NO ATENDIBLE'], item['MOTIVOS TERCERO RELACIONADO'],
          item['MOTIVO NO CONTACTO'], item['MOTIVO DE NO CIERRE'],
        ].find(v => (v || '').toString().trim()) || '';
        const reg: RegistroGestionDetalle = {
          fecha,
          tipo: (item['MEDIO DE PRIMER CONTACTO'] || '').toString().trim(),
          estado: (item[G_ESTADO] || '').toString().trim(),
          celular: this.soloDigitos(String(item[G_CELULAR] || '')),
          motivo: motivo.toString().trim(),
        };
        if (dni) { const arr = colectarDetalle.get(dni); if (arr) arr.push(reg); else colectarDetalle.set(dni, [reg]); }
        if (colectarPorTel && tel.length >= 9) {
          const arr = colectarPorTel.get(tel); if (arr) arr.push(reg); else colectarPorTel.set(tel, [reg]);
        }
      }
      if (tel.length >= 9) { this.guardarUltima(porTel, tel, { fecha, estado }); this.guardarPrimera(primTel, tel, fecha); }
    }
    this.gestionesMes = count;
    return { porDni, porTel, primDni, primTel };
  }

  /** Gestión SEDES → un índice (DNI/teléfono) POR CADA sede (TIENDA SEDE).
   *  Fuente = tabla `gestion` de BD (lo migrado al "Sincronizar" en Control Gestión Sede
   *  + lo registrado directo por plataforma), NO el Google Sheet. */
  private async cargarGestionSedes(): Promise<Map<string, IndiceGestion>> {
    const mes = this.fecha.getMonth(), anio = this.fecha.getFullYear();
    // Solo hasta la fecha de corte elegida (nunca más allá del mes) → payload mínimo.
    const desde = new Date(anio, mes, 1);
    const finMes = new Date(anio, mes + 1, 0);
    const corte = this.finDeCorte();
    const hasta = corte < finMes ? corte : finMes;
    let data: any[] = [];
    try {
      data = await lastValueFrom(this.sheets.getGestionSedesDB({ desde, hasta }));
    } catch {
      throw new Error('No se pudo cargar la gestión SEDES (revisa la conexión al servidor).');
    }

    const porSede = new Map<string, IndiceGestion>();
    this.gestionesPorSedeDni = new Map();
    let count = 0;
    for (const item of data) {
      const fecha = this.parseMarcaTemporal(item[GS_FECHA]);
      if (!fecha || fecha.getMonth() !== mes || fecha.getFullYear() !== anio || fecha > corte) continue;
      const sedeKey = this.sedeCfg.normalizar(item[GS_SEDE] ?? '');
      if (!sedeKey) continue;
      const estado = this.mapEstado(item[GS_ESTADO]);
      count++;
      if (!porSede.has(sedeKey)) porSede.set(sedeKey, { porDni: new Map(), porTel: new Map(), primDni: new Map(), primTel: new Map() });
      const idx = porSede.get(sedeKey)!;
      // Para el DETALLE de gestiones (lo que ve el supervisor en el popup): SOLO el
      // celular gestionado real de ESA gestión puntual. Si es un registro viejo que no
      // lo tiene (el campo recién se agregó), se deja VACÍO — no se rellena con "celular
      // actualizado", que es un dato distinto (el número confirmado del cliente, no
      // necesariamente el que se marcó en esa llamada) y mostrarlo ahí sería engañoso.
      const celularGestionadoReal = this.soloDigitos(String(item[GS_CELULAR_GESTIONADO] || ''));
      // Para el CRUCE por teléfono (decidir si un cliente de la cartera fue gestionado,
      // cuando el DNI no calza) sí se mantiene el respaldo a "celular actualizado": es
      // para no perder cobertura en todo el histórico que aún no tiene el campo nuevo.
      const telParaCruce = this.soloDigitos(String(item[GS_CELULAR_GESTIONADO] || item[GS_CELULAR] || ''));
      const dni = this.soloDigitos(String(item[GS_DNI] ?? ''));
      if (dni) {
        this.guardarUltima(idx.porDni, dni, { fecha, estado });
        this.guardarPrimera(idx.primDni, dni, fecha);
        if (!this.gestionesPorSedeDni.has(sedeKey)) this.gestionesPorSedeDni.set(sedeKey, new Map());
        const porDniSede = this.gestionesPorSedeDni.get(sedeKey)!;
        const reg: RegistroGestionDetalle = {
          fecha,
          tipo: (item['TIPO DE GESTION'] || '').toString().trim(),
          estado: (item[GS_ESTADO] || '').toString().trim(),
          celular: celularGestionadoReal,
          motivo: (item['MOTIVOS "CONTACTO EN LA GESTION"'] || item['MOTIVOS "NO CONTACTO EN LA GESTION"'] || '').toString().trim(),
        };
        const arr = porDniSede.get(dni); if (arr) arr.push(reg); else porDniSede.set(dni, [reg]);
      }
      const tel = telParaCruce.slice(-9);
      if (tel.length >= 9) { this.guardarUltima(idx.porTel, tel, { fecha, estado }); this.guardarPrimera(idx.primTel, tel, fecha); }
    }
    this.gestionesMes = count;
    return porSede;
  }

  /** Piso: ventas de la BASE = ventas (tabla `ventas`) de los DNIs de la cartera HECHAS en
   *  el mes (hasta la fecha de corte). La venta cuenta en su mes aunque después se anule; no
   *  cuenta si se anuló en el mismo mes ni si es refacturación (cuentaOperacion). Se indexa por DNI y, dentro de cada DNI, por la SEDE
   *  DONDE SE CERRÓ la venta (no la de la base) — así la venta cuenta donde se cerró. Cada
   *  venta se cuenta 1 vez por `codigo_cv` (si el cliente compró 2 → cuentan 2). */
  private async cargarVentasYMetasSede(): Promise<void> {
    const anio = this.fecha.getFullYear(), mes = this.fecha.getMonth() + 1;
    const corte = this.finDeCorte();   // usado en ambos cruces de ventas de abajo
    this.ventasPorDni = new Map();
    this.ventasLista = new Map();
    this.comprasPrevias = null;
    const previas = lastValueFrom(this.ventasSrv.obtenerComprasPrevias(anio, mes))
      .then(r => new Map((r || []).map(x => [x.dni, x.ultima] as [string, string]))).catch(() => null);
    const vistos = new Set<string>();   // codigo_cv ya contados (evita duplicados)
    // Si algo falla se lanza el error: la pantalla muestra el aviso con "Reintentar" en vez
    // de un cuadro en 0 que parecería real.
    try {
      const rows = await lastValueFrom(this.ventasSrv.obtenerVentas(anio, { mes, refact: true }));
      for (const r of (rows || [])) {
        if (+r.anio_cv !== anio || +r.mes_cv !== mes) continue;   // /ventas?mes= trae también NC de otros meses
        const fv = new Date(Number(r.anio_cv) || 0, (Number(r.mes_cv) || 1) - 1, Number(r.dia_cv) || 1);
        if (fv > corte) continue;   // respeta la fecha de corte elegida
        if (!cuentaOperacion(r)) continue;   // anulada en el mismo mes o refacturación
        const monto = Number(r.monto_consolidado) || 0;
        if (monto <= 0) continue;
        const dni = this.soloDigitos(String(r.doc_identidad ?? ''));
        if (!dni) continue;
        const cv = String(r.codigo_cv ?? '');
        if (cv && vistos.has(cv)) continue;            // 1 vez por codigo_cv
        if (cv) vistos.add(cv);
        const sedeVenta = this.sedeKeyVenta(String(r.sede ?? ''));   // sede donde se cerró
        const porSede = this.ventasPorDni.get(dni) ?? new Map<string, { ops: number; monto: number }>();
        const cur = porSede.get(sedeVenta) ?? { ops: 0, monto: 0 };
        cur.ops += 1; cur.monto += monto;
        porSede.set(sedeVenta, cur);
        this.ventasPorDni.set(dni, porSede);
        const listaDni = this.ventasLista.get(dni) ?? [];
        listaDni.push({
          cv, sedeKey: sedeVenta, sedeNombre: this.sedeCfg.getConfig(sedeVenta)?.nombre ?? String(r.sede ?? ''),
          monto, fecha: String(r.fecha_cv ?? '').slice(0, 10), vendedor: (r.vendedor || '').toString().trim().toUpperCase(),
          tipoCliente: (r.tipo_cliente || '').toString().trim().toUpperCase(),
          cliente: (r.cliente_venta || '').toString().trim().toUpperCase(),
        });
        this.ventasLista.set(dni, listaDni);
      }
    } catch (e) {
      console.error('❌ ventas de piso (avance de cartera):', e);
      throw new Error('No se pudieron traer las ventas del mes (revisa la conexión).');
    }
    this.comprasPrevias = await previas;
    this.ventasCallPorAsesor = new Map();
    try {
      const rowsCall = await lastValueFrom(this.ventasSrv.obtenerVentasCanal('call', { anio, mes }));
      const vistosCall = new Set<string>();
      for (const r of (rowsCall || [])) {
        if (+r.anio_cv !== anio || +r.mes_cv !== mes) continue;
        const fv = new Date(Number(r.anio_cv) || 0, (Number(r.mes_cv) || 1) - 1, Number(r.dia_cv) || 1);
        if (fv > corte) continue;
        if (!cuentaOperacion(r)) continue;
        const monto = Number(r.monto_consolidado) || 0;
        if (monto <= 0) continue;
        const cv = String(r.codigo_cv ?? '');
        if (cv && vistosCall.has(cv)) continue;
        if (cv) vistosCall.add(cv);
        const dni = this.soloDigitos(String(r.doc_identidad ?? ''));
        const vend = String(r.vendedor ?? '').trim().toUpperCase();
        const nombre = ASESORES_CALL.find(a => a.value === vend || a.nombre === vend)?.nombre;
        if (!dni || !nombre) continue;
        const porDni = this.ventasCallPorAsesor.get(nombre) ?? new Map<string, { ops: number; monto: number }>();
        const cur = porDni.get(dni) ?? { ops: 0, monto: 0 };
        cur.ops += 1; cur.monto += monto;
        porDni.set(dni, cur);
        this.ventasCallPorAsesor.set(nombre, porDni);
      }
    } catch (e) {
      console.error('❌ ventas de Call (avance de cartera):', e);
      throw new Error('No se pudieron traer las ventas de Call del mes (revisa la conexión).');
    }
    try {
      this.metasCartera = (await lastValueFrom(this.ventasSrv.obtenerMetasAvance())) || {};
    } catch (e) {
      console.error('❌ metas (avance de cartera):', e);
      throw new Error('No se pudieron traer las metas por sede (revisa la conexión).');
    }
  }

  /** Normaliza la sede de una venta al mismo esquema de clave que la cartera (quita el
   *  prefijo 'SEDE RELENOR'). Las sedes no-piso (Realzza store / oficina) quedan con una
   *  clave propia que NO coincide con ninguna sede piso → no se atribuyen al consolidado. */
  /** Fin del día de corte elegido (fecha), 23:59:59.999 — todo lo posterior se descarta. */
  private finDeCorte(): Date {
    const c = new Date(this.fecha);
    c.setHours(23, 59, 59, 999);
    return c;
  }

  private sedeKeyVenta(raw: string): string {
    return this.sedeCfg.normalizar(raw || '').replace(/^sederelenor/, '');
  }

  private mapEstado(raw: any): EstadoCliente {
    return (raw || '').toString().trim().toUpperCase() === 'CONTACTO' ? 'CONTACTO' : 'NO CONTACTO';
  }

  /** Días calendario entre el inicio y el fin del barrido (mismo día = 1). */
  diasBarrido(r: ResumenAsesor): number | null {
    if (!r.inicio || !r.fin) return null;
    const d0 = new Date(r.inicio.getFullYear(), r.inicio.getMonth(), r.inicio.getDate());
    const d1 = new Date(r.fin.getFullYear(), r.fin.getMonth(), r.fin.getDate());
    return Math.round((d1.getTime() - d0.getTime()) / 86400000) + 1;
  }

  private guardarPrimera(map: Map<string, Date>, key: string, fecha: Date): void {
    const actual = map.get(key);
    if (!actual || fecha < actual) map.set(key, fecha);
  }

  private guardarUltima(map: Map<string, RegGestion>, key: string, reg: RegGestion): void {
    const actual = map.get(key);
    if (!actual || reg.fecha > actual.fecha) map.set(key, reg);
  }

  /** Realzza: gestiones del mes de un cliente de la cartera, por su DNI o cualquiera de
   *  sus teléfonos (cada gestión una sola vez) — mismo cruce que decide si fue gestionado. */
  private gestionesRealzzaDe(c: ClienteCartera): RegistroGestionDetalle[] {
    const regs = new Set<RegistroGestionDetalle>(this.gestionesRzPorDni.get(c.dni) ?? []);
    for (const t of c.telefonos) (this.gestionesRzPorTel.get(t.slice(-9)) ?? []).forEach(g => regs.add(g));
    return [...regs];
  }

  // ── Agregados ──
  private agregarPorAsesor(clientes: ClienteCartera[]): ResumenAsesor[] {
    const map = new Map<string, ResumenAsesor>();
    for (const c of clientes) {
      let r = map.get(c.asesor);
      if (!r) { r = { asesor: c.asesor, asignados: 0, gestionados: 0, contacto: 0, noContacto: 0, pendientes: 0, avance: 0, inicio: null, fin: null, ultimoAvance: null, gestionesTotal: 0, intensidad: 0, rellamados: 0 }; map.set(c.asesor, r); }
      r.asignados++;
      if (this.esRealzza) {
        const n = this.gestionesRealzzaDe(c).length;
        r.gestionesTotal += n;
        if (n >= 2) r.rellamados++;
      }
      if (c.estado === 'PENDIENTE') r.pendientes++;
      else { r.gestionados++; if (c.estado === 'CONTACTO') r.contacto++; else r.noContacto++; }
      const f = c.fechaPrimera;
      if (f) {
        if (!r.inicio || f < r.inicio) r.inicio = f;
        if (!r.ultimoAvance || f > r.ultimoAvance) r.ultimoAvance = f;
      }
    }
    map.forEach(r => {
      r.avance = r.asignados > 0 ? Math.round((r.gestionados / r.asignados) * 100) : 0;
      r.intensidad = r.gestionados > 0 ? Math.round((r.gestionesTotal / r.gestionados) * 100) / 100 : 0;
      // Terminó su base = no le falta ningún cliente: el fin es la 1ª gestión del último.
      r.fin = r.pendientes === 0 && r.asignados > 0 ? r.ultimoAvance : null;
    });
    return Array.from(map.values()).sort((a, b) => b.avance - a.avance || b.asignados - a.asignados);
  }

  /** Arma el resumen por sede (asignados/gestionados + ventas de la base + metas/derivados).
   *  `metaPrefix` = prefijo de la clave de meta (por mes y grupo); `legacyPrefix` = clave
   *  anterior (sin mes) usada como respaldo para no perder lo ya cargado. */
  private buildSedes(clientes: ClienteCartera[], metaPrefix: string, legacyPrefix: string): ResumenSede[] {
    const map = new Map<string, ResumenSede>();
    const nuevaFila = (sedeKey: string, nombre: string): ResumenSede => ({
      sedeKey, sede: nombre || 'SIN SEDE', asignados: 0, gestionados: 0, contacto: 0, noContacto: 0,
      pendientes: 0, avance: 0, gestionesTotal: 0, intensidad: 0, rellamados: 0, nVentas: 0, monto: 0, ticket: 0, concrecion: 0, detEntran: [], detSalen: [],
      ventasEntran: 0, ventasSalen: 0, meta: 0, proyeccion: 0, avanceMeta: 0, metaKey: '',
      segBase: 0, segOk: 0, segPct: 0,
    });
    // ── Base (cartera): asignados/gestionados por sede + DNIs únicos con su sede de base ──
    const baseSedeDeDni = new Map<string, string>();   // dni → sedeKey de su base (1ª aparición → dedupe)
    for (const c of clientes) {
      const key = c.sedeKey || 'sin-sede';
      let r = map.get(key);
      if (!r) { r = nuevaFila(c.sedeKey, c.sedeNombre || 'SIN SEDE'); map.set(key, r); }
      r.asignados++;
      if (c.estado === 'PENDIENTE') r.pendientes++;
      else { r.gestionados++; if (c.estado === 'CONTACTO') r.contacto++; else r.noContacto++; }
      if (c.dni && !baseSedeDeDni.has(c.dni)) baseSedeDeDni.set(c.dni, key);   // DNI repetido → una sola vez
    }
    const asesorDeDni = new Map<string, string>();
    for (const c of clientes) if (c.dni && !asesorDeDni.has(c.dni)) asesorDeDni.set(c.dni, c.asesor);
    // ── Ventas: cada DNI (único) cuenta sus ventas EN LA SEDE DONDE SE CERRARON ──
    for (const [dni, baseKey] of baseSedeDeDni) {
      const porSede = this.ventasPorDni.get(dni);
      if (!porSede) continue;
      for (const [ventaKey, agg] of porSede) {
        const cfgNombre = this.sedeCfg.getConfig(ventaKey)?.nombre;
        if (!cfgNombre) continue;                        // solo sedes piso reconocidas (excluye Realzza/oficina)
        let r = map.get(ventaKey);
        if (!r) { r = nuevaFila(ventaKey, cfgNombre); map.set(ventaKey, r); }
        r.nVentas += agg.ops; r.monto += agg.monto;
        if (ventaKey !== baseKey) {
          r.ventasEntran += agg.ops;                     // entró de la base de otra sede
          const base = map.get(baseKey);
          if (base) base.ventasSalen += agg.ops;         // salió: su base cerró en otra sede
          const asesorBase = asesorDeDni.get(dni) ?? '';
          const sedeBase = base?.sede ?? '';
          for (const v of (this.ventasLista.get(dni) ?? []).filter(x => x.sedeKey === ventaKey)) {
            const det: DetalleVenta = { dni, cv: v.cv, asesorBase, sedeBase, sedeVenta: v.sedeNombre, monto: v.monto, fecha: v.fecha };
            r.detEntran.push(det);
            base?.detSalen.push(det);
          }
        }
      }
    }
    // ── Intensidad: gestiones de SOLO los DNIs de este cuadro (no el total de la sede
    // completa) — si no, un grupo chico (ej. "Lover B") queda dividido entre TODA la
    // actividad de la sede y el número sale inflado sin representar nada real. ──
    for (const [dni, baseKey] of baseSedeDeDni) {
      const r = map.get(baseKey);
      if (!r) continue;
      const n = this.gestionesPorSedeDni.get(baseKey)?.get(dni)?.length || 0;
      r.gestionesTotal += n;
      if (n >= 2) r.rellamados++;
    }
    // ── Seguimiento No Contacto → Carta: MISMA población que "Sin Gestionar"/No
    // Contacto de arriba (c.estado, última gestión de CUALQUIER tipo) — así el número
    // siempre calza con el que ya se ve ahí y se autoajusta si el cliente cambia de
    // estado (ej. una carta posterior logra contacto → deja de contar aquí). De esos,
    // cuántos ya tienen una carta en su historial. ──
    for (const c of clientes) {
      if (c.estado !== 'NO CONTACTO') continue;
      const key = c.sedeKey || 'sin-sede';
      const r = map.get(key);
      if (!r) continue;
      const registros = this.gestionesPorSedeDni.get(key)?.get(c.dni) || [];
      r.segBase++;
      if (this.armarSeguimientoCliente(c, registros).tieneCarta) r.segOk++;
    }
    map.forEach(r => {
      r.avance = r.asignados > 0 ? Math.round((r.gestionados / r.asignados) * 100) : 0;
      r.intensidad = r.gestionados > 0 ? Math.round((r.gestionesTotal / r.gestionados) * 100) / 100 : 0;
      r.ticket = r.nVentas > 0 ? Math.round(r.monto / r.nVentas) : 0;
      r.concrecion = r.contacto > 0 ? Math.round((r.nVentas / r.contacto) * 100) : 0;
      const sk = r.sedeKey || 'sin-sede';
      r.metaKey = metaPrefix + sk;   // se guarda por mes
      r.meta = this.metasCartera[r.metaKey] || (legacyPrefix ? this.metasCartera[legacyPrefix + sk] : 0) || 0;   // respaldo: clave anterior
      r.proyeccion = this.proyectar(r.monto);
      r.avanceMeta = r.meta > 0 ? Math.round((r.monto / r.meta) * 100) : 0;
      r.segPct = r.segBase > 0 ? Math.round((r.segOk / r.segBase) * 100) : 0;
    });
    return Array.from(map.values()).sort((a, b) => b.avance - a.avance || b.asignados - a.asignados);
  }

  private construirResumenSedes(clientes: ClienteCartera[]): void {
    this.detIntensidad = null; this.detGestionCliente = null;   // cierra lo abierto: ya no es válido
    this.detSeguimiento = null;
    // Prefijo por MES seleccionado → las metas se guardan por mes y arrancan en 0 cada
    // mes nuevo (son metas sobre la base de ESE mes, no un número global fijo — ese es
    // el de Avance de Metas, que es otra cosa). Antes había un "respaldo" a la clave sin
    // mes que, al evaluarse de nuevo cada vez que ese mes pasaba a ser "el actual", en la
    // práctica nunca dejaba resetear nada — se quita.
    const ym = `${this.fecha.getFullYear()}-${String(this.fecha.getMonth() + 1).padStart(2, '0')}`;
    this.resumenSedes = this.buildSedes(clientes, `cartera:${ym}:`, '');
    this.sedesDisponiblesDetalle = this.resumenSedes.map(s => ({ key: s.sedeKey || 'sin-sede', nombre: s.sede }));
    // Cuadro consolidado general (Todos) + un cuadro separado por cada grupo de tipo de cliente.
    // Ordenados de mayor a menor MONTO vendido (Call Center se agrega aparte, al final).
    const porMonto = (a: ResumenSede, b: ResumenSede) => b.monto - a.monto || b.asignados - a.asignados;
    this.consolidado = this.buildSedes(this.clientes, `cartera:${ym}:`, '').sort(porMonto);
    const grupos = [...new Set(this.clientes.map(c => this.grupoTipo(c.tipoCliente)))].sort();
    this.consolidadoGrupos = (grupos.length > 1 || (grupos.length === 1 && grupos[0] !== 'SIN TIPO'))
      ? grupos.map(g => ({
          grupo: g,
          filas: this.buildSedes(this.clientes.filter(c => this.grupoTipo(c.tipoCliente) === g), `cartera:${ym}:${g}:`, '').sort(porMonto),
        }))
      : [];   // si no hay tipos reales, no muestra cuadros por grupo

    // Incluye también a Call Center (su gestión vive aparte, en gestionesCallCenterPorDni,
    // sin sede) para que su fila pueda abrir el mismo detalle de Intensidad que las demás.
    this.construirDetalleIntensidad(this.clientes);
    // Seguimiento No Contacto → Carta: SOLO sedes (Call Center no gestiona con cartas,
    // no aplica el protocolo de llamada+carta de piso).
    this.construirDetalleSeguimiento(this.clientes);

    // Fila "Call Center" (Patricia/Maria/Juana) al final de cada tabla por sede — aparte
    // del avance de piso (no se cuenta arriba), pero visible como 1 fila más ahí mismo.
    if (this.clientesCallCenter.length) {
      this.sedesDisponiblesDetalle = [...this.sedesDisponiblesDetalle, { key: 'call-center', nombre: 'Call Center' }];
      const filaCC = this.construirFilaCallCenter(this.clientesCallCenter, `cartera:${ym}:call-center`);
      this.resumenSedes = [...this.resumenSedes, filaCC];
      this.consolidado = [...this.consolidado, filaCC];
      this.consolidadoGrupos = this.consolidadoGrupos.map(cg => ({
        grupo: cg.grupo,
        filas: [...cg.filas, this.construirFilaCallCenter(
          this.clientesCallCenter.filter(c => this.grupoTipo(c.tipoCliente) === cg.grupo),
          `cartera:${ym}:${cg.grupo}:call-center`)],
      }));
    }
    // "Asignados Totales": la meta por sede ya no se edita aparte — es la SUMA de lo
    // puesto en cada tabla de tipo de base (Afiliaciones, Lover A, Lover B, ...) para esa
    // misma sede. Se recalcula sola cada vez que cambia una meta de esas tablas.
    if (this.consolidadoGrupos.length) {
      const metaPorSede = new Map<string, number>();
      this.consolidadoGrupos.forEach(cg => cg.filas.forEach(f => {
        const sk = f.sedeKey || 'sin-sede';
        metaPorSede.set(sk, (metaPorSede.get(sk) || 0) + (f.meta || 0));
      }));
      this.consolidado = this.consolidado.map(r => {
        const meta = metaPorSede.get(r.sedeKey || 'sin-sede') || 0;
        return { ...r, meta, avanceMeta: meta > 0 ? Math.round((r.monto / meta) * 100) : 0 };
      });
    }
    const detalleVenta = this.calcularDetalleParticipacionVenta();
    this.detalleParticipacionVenta = detalleVenta;
    this.participacionVenta = this.calcularParticipacionVenta(detalleVenta);
    this.naturalezaVenta = this.calcularNaturalezaVenta(detalleVenta);
    this.rankingSel = null;
    this.refrescarRanking();
  }

  /** Detalle de Intensidad: 1 fila por cliente (DNI) con su # real de gestiones (con
   *  repeticiones) — a diferencia del promedio por sede, acá se ve caso por caso quién
   *  recibió muchas llamadas y quién casi ninguna. Mismo criterio de grupo (Lover A/B,
   *  Afiliaciones) que los cuadros consolidados. */
  private construirDetalleIntensidad(clientes: ClienteCartera[]): void {
    const deSede = clientes.map(c =>
      this.armarDetalleIntensidadCliente(c, this.gestionesPorSedeDni.get(c.sedeKey)?.get(c.dni) || []));
    // Call Center (Patricia/Maria/Juana): su gestión es por DNI sin sede (gestion_call es
    // una tabla única) — se les asigna la sede "call-center" para que calcen con esa fila.
    const deCallCenter = this.clientesCallCenter.map(c =>
      this.armarDetalleIntensidadCliente(
        { ...c, sedeKey: 'call-center', sedeNombre: 'Call Center' },
        this.gestionesCallCenterPorDni.get(c.dni) || []));
    this.detalleIntensidad = [...deSede, ...deCallCenter].sort((a, b) => {
      // Más reciente primero; los clientes sin ninguna gestión quedan al final.
      if (!a.ultimaGestionFecha && !b.ultimaGestionFecha) return 0;
      if (!a.ultimaGestionFecha) return 1;
      if (!b.ultimaGestionFecha) return -1;
      return b.ultimaGestionFecha.getTime() - a.ultimaGestionFecha.getTime();
    });
  }

  private armarDetalleIntensidadCliente(c: ClienteCartera, detalle: RegistroGestionDetalle[]): DetalleIntensidad {
    const gestionesDetalle = [...detalle].sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
    return {
      sedeKey: c.sedeKey || 'sin-sede',
      sede: c.sedeNombre || 'SIN SEDE',
      grupo: this.grupoTipo(c.tipoCliente),
      asesor: c.asesor,
      dni: c.dni,
      telefonos: (c.telefonos || []).filter(Boolean),
      estado: c.estado,
      gestiones: detalle.length,
      gestionesDetalle,
      telefonosGestionados: this.agruparPorTelefonoGestionado(gestionesDetalle),
      ultimaGestionFecha: gestionesDetalle[0]?.fecha ?? null,
    };
  }

  /** Detalle de Seguimiento No Contacto → Carta: 1 fila por cliente (DNI) que está en
   *  estado NO CONTACTO (misma población que el KPI general de arriba), con su última
   *  gestión real (fecha/tipo) y si tiene una carta en su historial o sigue pendiente.
   *  Solo sedes (Call Center no gestiona con cartas). */
  private construirDetalleSeguimiento(clientes: ClienteCartera[]): void {
    const filas: DetalleSeguimiento[] = [];
    for (const c of clientes) {
      if (c.estado !== 'NO CONTACTO') continue;
      const registros = this.gestionesPorSedeDni.get(c.sedeKey)?.get(c.dni) || [];
      const seg = this.armarSeguimientoCliente(c, registros);
      filas.push({
        sedeKey: c.sedeKey || 'sin-sede', sede: c.sedeNombre || 'SIN SEDE',
        grupo: this.grupoTipo(c.tipoCliente), asesor: c.asesor, dni: c.dni,
        fechaUltima: seg.fechaUltima, tipoUltima: seg.tipoUltima,
        tieneCarta: seg.tieneCarta, fechaCarta: seg.fechaCarta,
      });
    }
    // Pendientes primero (lo accionable hoy); dentro de cada grupo, la gestión más reciente primero.
    filas.sort((a, b) => (a.tieneCarta !== b.tieneCarta)
      ? (a.tieneCarta ? 1 : -1)
      : b.fechaUltima.getTime() - a.fechaUltima.getTime());
    this.detalleSeguimiento = filas;
  }

  private esCartaTipo(tipo: string): boolean { return (tipo || '').toUpperCase().includes('CARTA'); }

  /** Arma el detalle de seguimiento de UN cliente ya sabido NO CONTACTO: su última
   *  gestión real (fecha/tipo — puede ser la propia llamada o una carta que tampoco
   *  logró contacto) y si en algún momento de su historial hubo una carta, para
   *  distinguir "nunca se le mandó carta" de "se le mandó carta y aun así sigue sin
   *  contacto". Si por algún motivo no hay registros propios (desajuste de datos:
   *  el estado vino de un cruce por teléfono con otro DNI), usa fechaGestion de la
   *  cartera como respaldo — así el detalle nunca queda más corto que segBase. */
  private armarSeguimientoCliente(c: ClienteCartera, registros: RegistroGestionDetalle[]): { fechaUltima: Date; tipoUltima: string; tieneCarta: boolean; fechaCarta: Date | null } {
    const ultima = registros.length ? registros.reduce((a, b) => (b.fecha > a.fecha ? b : a)) : null;
    const cartas = registros.filter(r => this.esCartaTipo(r.tipo)).sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
    return {
      fechaUltima: ultima?.fecha ?? c.fechaGestion ?? new Date(0),
      tipoUltima: ultima?.tipo ?? '',
      tieneCarta: cartas.length > 0,
      fechaCarta: cartas[0]?.fecha ?? null,
    };
  }

  /** Agrupa las gestiones REALES de un cliente por el número que de verdad se marcó en
   *  cada una (celular_gestionado) — no por los teléfonos de la cartera. Las gestiones
   *  sin número capturado (anteriores al campo nuevo) van en un bucket aparte, visible,
   *  para no perder de vista que antes "no se tenía número registrado" en esas llamadas. */
  private agruparPorTelefonoGestionado(gestionesDetalle: RegistroGestionDetalle[]): TelefonoGestionado[] {
    const map = new Map<string, RegistroGestionDetalle[]>();
    for (const g of gestionesDetalle) {
      const key = g.celular || '';
      const arr = map.get(key); if (arr) arr.push(g); else map.set(key, [g]);
    }
    return [...map.entries()]
      .map(([numero, registros]) => ({
        numero, label: numero || 'Sin número registrado',
        gestiones: registros.length,
        estado: registros[0]?.estado || null,
        fecha: registros[0]?.fecha || null,
        registros,
      }))
      .sort((a, b) => {
        // "Sin número registrado" siempre al final; el resto por fecha de última
        // gestión a ese número, de más reciente a más antigua.
        if (a.numero === '') return 1;
        if (b.numero === '') return -1;
        return (b.fecha?.getTime() ?? 0) - (a.fecha?.getTime() ?? 0);
      });
  }

  /** Una fila "Call Center" (Patricia/Maria/Juana) para agregar al final de cualquier
   *  tabla por sede — mismas columnas de avance (sin ventas, que no les aplica; la meta
   *  queda editable igual que las demás filas, con su propia clave de persistencia). */
  private construirFilaCallCenter(clientes: ClienteCartera[], metaKey: string): ResumenSede {
    let asignados = 0, gestionados = 0, contacto = 0, noContacto = 0, pendientes = 0, gestionesTotal = 0, rellamados = 0;
    for (const c of clientes) {
      asignados++;
      if (c.estado === 'PENDIENTE') pendientes++;
      else { gestionados++; if (c.estado === 'CONTACTO') contacto++; else noContacto++; }
      const n = this.gestionesCallCenterPorDni.get(c.dni)?.length || 0;
      gestionesTotal += n;
      if (n >= 2) rellamados++;
    }
    const { ops: nVentas, monto } = this.calcularVentasCCTotales(clientes);
    return {
      sedeKey: 'call-center', sede: 'Call Center', asignados, gestionados, contacto, noContacto, pendientes,
      avance: asignados > 0 ? Math.round((gestionados / asignados) * 100) : 0,
      gestionesTotal, rellamados, intensidad: gestionados > 0 ? Math.round((gestionesTotal / gestionados) * 100) / 100 : 0,
      nVentas, monto: Math.round(monto),
      ticket: nVentas > 0 ? Math.round(monto / nVentas) : 0,
      concrecion: contacto > 0 ? Math.round((nVentas / contacto) * 100) : 0,
      detEntran: [], detSalen: [],
      ventasEntran: 0, ventasSalen: 0, meta: this.metasCartera[metaKey] || 0, proyeccion: this.proyectar(Math.round(monto)), avanceMeta: 0, metaKey,
      // Call Center no gestiona con cartas: no aplica el Seguimiento No Contacto → Carta.
      segBase: 0, segOk: 0, segPct: 0,
    };
  }

  /** Ventas de Call atribuidas a las 3 asesoras de Call Center, cruzadas por DNI con los
   *  clientes dados — antes la fila "Call Center" siempre mostraba 0 ventas aquí, aunque
   *  el detalle por asesor sí las traía. */
  private calcularVentasCCTotales(clientes: ClienteCartera[]): { ops: number; monto: number } {
    let ops = 0, monto = 0;
    const vistos = new Set<string>();
    for (const c of clientes) {
      if (!c.dni || vistos.has(`${c.asesor}|${c.dni}`)) continue;
      vistos.add(`${c.asesor}|${c.dni}`);
      const d = this.ventasCallPorAsesor.get(c.asesor)?.get(c.dni);
      if (d) { ops += d.ops; monto += d.monto; }
    }
    return { ops, monto };
  }

  /** Agrupa el valor crudo de TipoCliente en el nombre de cuadro (como el Excel):
   *  NUEVO → Afiliaciones · Reenganche/Cancelado → Lover A · Dormidos/No Vigentes → Lover B. */
  private grupoTipo(tipo: string): string {
    const t = (tipo || '').toString().toUpperCase();
    if (!t || t === 'SIN TIPO') return 'SIN TIPO';
    if (/NUEVO|AFILIAC/.test(t)) return 'AFILIACIONES (Nuevos)';
    if (/LOVER\s*A|REENGANCHE|CANCELAD/.test(t)) return 'LOVER A — Reenganche / Cancelado';
    if (/LOVER\s*B|DORMIDO|NO\s*VIGENTE/.test(t)) return 'LOVER B — Dormidos / No Vigentes';
    return t;   // cualquier otro valor se muestra tal cual
  }

  /** ¿El mes de la fecha de corte ya terminó? (mes anterior al actual). */
  private mesCerrado(): boolean {
    const hoy = new Date();
    return this.fecha.getFullYear() < hoy.getFullYear()
      || (this.fecha.getFullYear() === hoy.getFullYear() && this.fecha.getMonth() < hoy.getMonth());
  }

  /** Proyección a fin de mes. Mes cerrado → igual al monto (ya no hay días por proyectar).
   *  Mes en curso → monto ÷ días transcurridos × días del mes; si el corte es un día anterior
   *  a hoy se usa ESE día (no se proyecta con más días de los que de verdad pasaron). */
  private proyectar(monto: number): number {
    if (this.mesCerrado()) return monto;
    const hoy = new Date();
    const diasMes = new Date(this.fecha.getFullYear(), this.fecha.getMonth() + 1, 0).getDate();
    const diasTrans = Math.max(1, Math.min(this.fecha.getDate(), hoy.getDate()));
    return Math.round(monto / diasTrans * diasMes);
  }

  /** Fila "Total general" de un cuadro (se recalcula al vuelo; datos pequeños). */
  tot(s: ResumenSede[]) {
    const asignados = s.reduce((a, r) => a + r.asignados, 0);
    const gestionados = s.reduce((a, r) => a + r.gestionados, 0);
    const gestionesTotal = s.reduce((a, r) => a + r.gestionesTotal, 0);
    const nVentas = s.reduce((a, r) => a + r.nVentas, 0);
    const monto = s.reduce((a, r) => a + r.monto, 0);
    const meta = s.reduce((a, r) => a + r.meta, 0);
    // Mes cerrado → la proyección ES el monto (mismo número, sin redondeos aparte).
    const proyeccion = this.mesCerrado() ? monto : s.reduce((a, r) => a + r.proyeccion, 0);
    const pendientes = s.reduce((a, r) => a + r.pendientes, 0);
    const contacto = s.reduce((a, r) => a + r.contacto, 0);
    const ventasEntran = s.reduce((a, r) => a + r.ventasEntran, 0);
    const ventasSalen = s.reduce((a, r) => a + r.ventasSalen, 0);
    const segBase = s.reduce((a, r) => a + r.segBase, 0);
    const segOk = s.reduce((a, r) => a + r.segOk, 0);
    const rellamados = s.reduce((a, r) => a + (r.rellamados || 0), 0);
    return {
      asignados, gestionados, gestionesTotal, rellamados, nVentas, monto, meta, proyeccion, pendientes,
      ventasEntran, ventasSalen, concrecion: contacto > 0 ? Math.round((nVentas / contacto) * 100) : 0,
      intensidad: gestionados > 0 ? Math.round((gestionesTotal / gestionados) * 100) / 100 : 0,
      ticket: nVentas > 0 ? Math.round(monto / nVentas) : 0,
      avanceMeta: meta > 0 ? Math.round((monto / meta) * 100) : 0,
      segBase, segOk, segPct: segBase > 0 ? Math.round((segOk / segBase) * 100) : 0,
    };
  }

  /** Fila "Total" de las tablas simples por sede / por asesor (asignados, gestionados,
   *  contacto, no contacto, pendientes y el % avance resultante). */
  totBase(s: { asignados: number; gestionados: number; contacto: number; noContacto: number; pendientes: number }[]) {
    const asignados = s.reduce((a, r) => a + r.asignados, 0);
    const gestionados = s.reduce((a, r) => a + r.gestionados, 0);
    const contacto = s.reduce((a, r) => a + r.contacto, 0);
    const noContacto = s.reduce((a, r) => a + r.noContacto, 0);
    const pendientes = s.reduce((a, r) => a + r.pendientes, 0);
    return { asignados, gestionados, contacto, noContacto, pendientes, avance: asignados > 0 ? Math.round((gestionados / asignados) * 100) : 0 };
  }

  /** Total de la columna Intensidad (Realzza). */
  totIntensidad(s: ResumenAsesor[]) {
    const gestionesTotal = s.reduce((a, r) => a + r.gestionesTotal, 0);
    const gestionados = s.reduce((a, r) => a + r.gestionados, 0);
    return {
      gestionesTotal, gestionados, rellamados: s.reduce((a, r) => a + r.rellamados, 0),
      intensidad: gestionados > 0 ? Math.round((gestionesTotal / gestionados) * 100) / 100 : 0,
    };
  }

  /** Total de Ventas (ops)/Monto/Concreción de la tabla "Avance por asesor" (Piso con
   *  sede elegida) — mismo criterio que concrecionAsesor(), pero sumado. */
  totVentasAsesores(s: { asesor: string; contacto: number }[]) {
    let ops = 0, monto = 0, contacto = 0;
    for (const r of s) { ops += this.ventaDe(r.asesor).ops; monto += this.ventaDe(r.asesor).monto; contacto += r.contacto; }
    return { ops, monto, concrecion: contacto > 0 ? Math.round((ops / contacto) * 100) : 0 };
  }

  /** Total del monto de la tabla de detalle de ventas cruzadas (↙/↗). */
  totMontoCruce(s: DetalleVenta[]): number {
    return s.reduce((a, d) => a + d.monto, 0);
  }

  /** Total del desglose por tipo de cliente de un asesor (asignados/vendidos/%). */
  totTipo(s: ConcrecionTipo[]) {
    const asignados = s.reduce((a, r) => a + r.asignados, 0);
    const vendidos = s.reduce((a, r) => a + r.vendidos, 0);
    return { asignados, vendidos, pct: asignados > 0 ? Math.round((vendidos / asignados) * 100) : 0 };
  }

  /** Edita la meta de una sede (persiste con la clave del cuadro: cartera:[grupo:]<sede>). */
  onMetaCartera(r: ResumenSede, valor: any): void {
    r.meta = Number(String(valor).replace(/[^0-9.]/g, '')) || 0;
    r.avanceMeta = r.meta > 0 ? Math.round((r.monto / r.meta) * 100) : 0;
    this.metasCartera[r.metaKey] = r.meta;
    this.ventasSrv.guardarMetaAvance(r.metaKey, r.meta).subscribe({
      error: () => this.snack.open('No se pudo guardar la meta. Vuelve a escribirla cuando tengas conexión.', 'OK',
        { duration: 5000, panelClass: 'toast-error' }),
    });
  }
  claseMeta(pct: number): string { return pct >= 80 ? 'av-ok' : pct >= 40 ? 'av-medio' : 'av-bajo'; }
  soles(n: number): string { return 'S/ ' + Math.round(n || 0).toLocaleString('es-PE'); }

  private calcularGlobales(clientes: ClienteCartera[]): void {
    this.totalCartera = clientes.length;
    this.totalContacto = clientes.filter(c => c.estado === 'CONTACTO').length;
    this.totalNoContacto = clientes.filter(c => c.estado === 'NO CONTACTO').length;
    this.totalGestionados = this.totalContacto + this.totalNoContacto;
    this.totalPendientes = clientes.filter(c => c.estado === 'PENDIENTE').length;
    this.avanceGlobal = this.totalCartera > 0 ? Math.round((this.totalGestionados / this.totalCartera) * 100) : 0;
  }

  // Piso: al elegir/limpiar una sede, TODA la vista (KPIs, gráficos, tabla por
  // asesor y export) se enfoca en esa sede; sin sede vuelve a la vista global.
  onSedeDetalleChanged(): void {
    this.recomputarVista();
  }

  /** Click en una fila de "Avance por sede" (incluida Call Center, que vive en su propia lista). */
  seleccionarSede(r: ResumenSede): void {
    this.sedeDetalle = r.sedeKey || 'sin-sede';
    this.onSedeDetalleChanged();
  }

  get nombreSedeDetalle(): string {
    if (this.sedeDetalle === 'call-center') return 'Call Center';
    return this.sedesDisponiblesDetalle.find(x => x.key === this.sedeDetalle)?.nombre ?? '';
  }

  /** Abre/cierra el detalle de ventas de otra base (↙ entran) o de esta base cerradas en otra sede (↗). */
  verDetalleVentas(r: ResumenSede, tipo: 'in' | 'out', tabla: ResumenSede[]): void {
    if (this.detVentas?.sede === r.sede && this.detVentas?.tipo === tipo && this.detVentas?.tabla === tabla) { this.detVentas = null; return; }
    this.detVentas = { sede: r.sede, tipo, lista: tipo === 'in' ? r.detEntran : r.detSalen, tabla };
  }

  /** Ventas (operaciones y monto) por asesor de la sede en detalle, o de Call Center. */
  ventasAsesor: Record<string, { ops: number; monto: number }> = {};
  ventaDe(asesor: string): { ops: number; monto: number } { return this.ventasAsesor[asesor] ?? { ops: 0, monto: 0 }; }
  /** Concreción del asesor: ventas ÷ contactados (CONTACTO) de su cartera, en %. */
  concrecionAsesor(r: { asesor: string; contacto: number }): number {
    const ops = this.ventaDe(r.asesor).ops;
    return r.contacto > 0 ? Math.round((ops / r.contacto) * 100) : 0;
  }


  /** Subconjunto de clientes según el scope actual (sede seleccionada en Piso). */
  private subsetActual(): ClienteCartera[] {
    if (this.modo === 'piso' && this.sedeDetalle === 'call-center') return this.clientesCallCenter;
    return (this.modo === 'piso' && this.sedeDetalle)
      ? this.clientes.filter(c => (c.sedeKey || 'sin-sede') === this.sedeDetalle)
      : this.clientes;
  }

  /** Recalcula KPIs, gráficos y tabla por asesor para el scope actual. */
  private recomputarVista(): void {
    const subset = this.subsetActual();
    const universo = this.universoGlobal(subset);
    this.calcularGlobales(universo);
    this.construirPorDia(universo);
    this.construirDistribucion();
    this.construirProyeccion();
    // En Piso global (sin sede) la tabla principal es "por sede"; con sede, "por asesor".
    this.resumenAsesores = (this.esPiso && !this.sedeDetalle) ? [] : this.agregarPorAsesor(subset);
    this.ventasAsesor = this.calcularVentasAsesor(subset);
    this.desglosePorAsesor = (this.esPiso && this.sedeDetalle) ? this.calcularDesglosePorTipo(subset) : {};
    const detalleVenta = this.esPiso ? this.calcularDetalleParticipacionVenta() : [];
    this.detalleParticipacionVenta = detalleVenta;
    this.participacionVenta = this.esPiso ? this.calcularParticipacionVenta(detalleVenta) : [];
    this.naturalezaVenta = this.esPiso ? this.calcularNaturalezaVenta(detalleVenta) : [];
    this.rankingSel = null;
    this.refrescarRanking();
    this.asesorDesplegado = null;
  }

  /** Concreción por asesor: ventas de los DNIs de su cartera cerradas en la sede en detalle
   *  (en Call Center, en cualquier sede). Cada DNI cuenta una vez por asesor. */
  private calcularVentasAsesor(clientes: ClienteCartera[]): Record<string, { ops: number; monto: number }> {
    const out: Record<string, { ops: number; monto: number }> = {};
    const enCC = this.sedeDetalle === 'call-center';
    const vistos = new Set<string>();
    for (const c of clientes) {
      if (!c.dni || vistos.has(`${c.asesor}|${c.dni}`)) continue;
      vistos.add(`${c.asesor}|${c.dni}`);
      let ops = 0, monto = 0;
      if (enCC) {
        const d = this.ventasCallPorAsesor.get(c.asesor)?.get(c.dni);
        if (d) { ops = d.ops; monto = d.monto; }
      } else {
        const porSede = this.ventasPorDni.get(c.dni);
        if (!porSede) continue;
        for (const [sk, agg] of porSede) {
          if (sk === this.sedeDetalle) { ops += agg.ops; monto += agg.monto; }
        }
      }
      if (!ops) continue;
      const o = out[c.asesor] ?? { ops: 0, monto: 0 };
      o.ops += ops; o.monto += monto; out[c.asesor] = o;
    }
    return out;
  }

  /** Lo mismo que calcularVentasAsesor, pero separado por tipo de cliente (Afiliaciones /
   *  Lover A / Lover B) — "asignados" cuenta TODAS las filas (igual que agregarPorAsesor,
   *  para que sume lo mismo que la columna "Asignados" de la tabla), "vendidos" dedupe por
   *  DNI (igual que la concreción general). */
  private calcularDesglosePorTipo(clientes: ClienteCartera[]): Record<string, ConcrecionTipo[]> {
    const enCC = this.sedeDetalle === 'call-center';
    const map = new Map<string, Map<string, { asignados: number; vendidos: number }>>();
    const vistos = new Set<string>();
    for (const c of clientes) {
      const tipo = this.grupoTipo(c.tipoCliente);
      let porTipo = map.get(c.asesor);
      if (!porTipo) { porTipo = new Map(); map.set(c.asesor, porTipo); }
      let acc = porTipo.get(tipo);
      if (!acc) { acc = { asignados: 0, vendidos: 0 }; porTipo.set(tipo, acc); }
      acc.asignados++;

      if (!c.dni) continue;
      const clave = `${c.asesor}|${c.dni}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      let ops = 0;
      if (enCC) {
        ops = this.ventasCallPorAsesor.get(c.asesor)?.get(c.dni)?.ops || 0;
      } else {
        const porSede = this.ventasPorDni.get(c.dni);
        const agg = porSede?.get(this.sedeDetalle);
        if (agg) ops = agg.ops;
      }
      // Suma operaciones (no clientes): así "vendidos" calza con "Ventas (ops)" de la
      // fila del asesor (calcularVentasAsesor), que también cuenta operaciones y no clientes.
      acc.vendidos += ops;
    }
    const out: Record<string, ConcrecionTipo[]> = {};
    map.forEach((porTipo, asesor) => {
      out[asesor] = Array.from(porTipo.entries())
        .map(([tipo, v]) => ({ tipo, asignados: v.asignados, vendidos: v.vendidos, pct: v.asignados ? Math.round((v.vendidos / v.asignados) * 100) : 0 }))
        .sort((a, b) => a.tipo.localeCompare(b.tipo));
    });
    return out;
  }

  /** BASE final de una venta: la CARTERA manda siempre que el DNI tenga match —
   *  mismo criterio que usan los cuadros "Gestión de Base de Datos" de este mismo
   *  módulo (buildSedes/grupoTipo, que suman TODAS las ventas del DNI sin mirar si
   *  esa venta puntual vino marcada CLIENTE NUEVO o RECURRENTE) — así R.VIGENTE y
   *  R.DORMIDO calzan con el Total general de esos cuadros (Lover A / Lover B).
   *  AFILIACIONES / REENGANCHE+CANCELADO+LOVER A → R.VIGENTE / DORMIDO+NO
   *  VIGENTE+LOVER B → R.DORMIDO / NUEVO (cartera) → NUEVO. Cuando el DNI NO está en
   *  ninguna base manda el HISTORIAL de ventas (afectaciones, desde 2011): sin ningún
   *  registro antes del mes → NUEVO; si ya tenía alguno → R. NO ASIGNADO (recurrente que no
   *  está en la cartera del mes). El flag CLIENTE NUEVO del Excel no sirve: ~1/3 de esos ya
   *  había comprado; solo se usa de respaldo si el historial no cargó. Un "NUEVO" de la
   *  cartera con compras previas es AFILIACIONES (igual que en los cuadros, grupoTipo). */
  comprasPrevias: Map<string, string> | null = null;
  private compraAnteriorDe(dni: string): string { return this.comprasPrevias?.get(dni.replace(/^0+/, '')) || ''; }
  private categoriaVentaFinal(dni: string, ventaTipoCliente: string, baseCartera: string | undefined): string {
    const esNuevo = this.comprasPrevias ? !this.compraAnteriorDe(dni) : (ventaTipoCliente || '').toUpperCase().includes('NUEVO');
    if (baseCartera) {
      const b = baseCartera.toUpperCase();
      if (/AFILIAC/.test(b)) return 'AFILIACIONES';
      if (/REENGANCHE|CANCELAD|LOVER\s*A/.test(b)) return 'R.VIGENTE';
      if (/DORMIDO|NO\s*VIGENTE|LOVER\s*B/.test(b)) return 'R.DORMIDO';
      if (/NUEVO/.test(b)) return esNuevo ? 'NUEVO' : 'AFILIACIONES';
      return b;
    }
    return esNuevo ? 'NUEVO' : 'R. NO ASIGNADO';
  }

  /** "Grupo Días" de una venta: quincena del mes en que se cerró (1 al 13 / 14 al
   *  31), igual que la columna homónima del Excel de referencia. */
  private grupoDiasDe(fecha: string): string {
    const dia = parseInt((fecha || '').slice(8, 10), 10);
    if (!dia) return '';
    return dia <= 13 ? '1 al 13' : '14 al 31';
  }

  /** Detalle fila por fila (una por venta) detrás de Participación/Naturaleza — mismo
   *  scope (sede actual) y mismo filtro (ya sin NC/incautación). Cruza el DNI comprador
   *  contra la cartera/Call Center importada para saber su asesor asignado y su BASE
   *  (categoriaVentaFinal); si el DNI no está en ninguna base subida, queda "sin
   *  asignar". De acá se derivan, sumando, tanto el donut por tipo de cliente como el
   *  cuadro de Naturaleza — así los tres SIEMPRE suman lo mismo.
   *
   *  OJO: Piso y Call Center son canales de venta DISTINTOS (tablas `ventas` vs
   *  `ventas_call`) — igual que la fila "Call Center" del resto del módulo
   *  (calcularVentasCCTotales), acá Call Center se mide SOLO por su propio canal
   *  (ventasCallPorAsesor), nunca cruzando sus DNIs contra las ventas de piso — si no,
   *  el monto no calza con el que ya se ve en Avance por sede / Asignados Totales. */
  private calcularDetalleParticipacionVenta(): DetalleVentaTipo[] {
    const soloCallCenter = this.sedeDetalle === 'call-center';
    const scopeSede = (this.sedeDetalle && !soloCallCenter) ? this.sedeDetalle : null;

    const dniInfoPiso = new Map<string, { asesor: string; tipoClienteCartera: string }>();
    for (const c of this.clientes) {
      if (c.dni && !dniInfoPiso.has(c.dni)) dniInfoPiso.set(c.dni, { asesor: c.asesor, tipoClienteCartera: c.tipoCliente });
    }
    const dniInfoCC = new Map<string, { asesor: string }>();
    for (const c of this.clientesCallCenter) {
      if (c.dni && !dniInfoCC.has(c.dni)) dniInfoCC.set(c.dni, { asesor: c.asesor });
    }

    const out: DetalleVentaTipo[] = [];

    if (!soloCallCenter) {
      // Piso: ventas de la tabla `ventas`. Los DNIs asignados a Call Center no se
      // cuentan aquí aunque tengan alguna compra de piso — se miden por su canal.
      for (const [dni, ventas] of this.ventasLista) {
        if (dniInfoCC.has(dni)) continue;
        const info = dniInfoPiso.get(dni);
        for (const v of ventas) {
          if (!this.sedeCfg.getConfig(v.sedeKey)?.nombre) continue;   // solo sedes piso reconocidas
          if (scopeSede && v.sedeKey !== scopeSede) continue;
          const asesorAsignado = info?.asesor ?? '';
          const naturaleza = !info ? 'Sin base asignada'
            : (v.vendedor === asesorAsignado ? 'Vendido por el asesor asignado' : 'Vendido por otro asesor');
          out.push({
            dni, asesorAsignado: asesorAsignado || '—', vendedor: v.vendedor || '—', naturaleza,
            grupo: this.categoriaVentaFinal(dni, v.tipoCliente, info?.tipoClienteCartera),
            sedeNombre: v.sedeNombre, monto: v.monto, fecha: v.fecha, grupoDias: this.grupoDiasDe(v.fecha),
            cv: v.cv, cliente: v.cliente, compraAnterior: this.compraAnteriorDe(dni),
          });
        }
      }
    }

    if (!scopeSede) {
      // Call Center: ventas de SU canal (ventasCallPorAsesor) — mismo cruce que usa
      // calcularVentasCCTotales/calcularVentasAsesor para esta fila en el resto del
      // módulo. Solo entra en la vista global o al elegir "Call Center" como sede.
      // Equivale a "R.A CONTAC" del reporte de referencia: clientes asignados a Call
      // Center (base de recontacto) en vez de a la cartera de piso.
      const vistos = new Set<string>();
      for (const c of this.clientesCallCenter) {
        if (!c.dni || vistos.has(`${c.asesor}|${c.dni}`)) continue;
        vistos.add(`${c.asesor}|${c.dni}`);
        const d = this.ventasCallPorAsesor.get(c.asesor)?.get(c.dni);
        if (!d || d.ops <= 0) continue;
        out.push({
          dni: c.dni, asesorAsignado: c.asesor, vendedor: c.asesor, naturaleza: 'Vendido por el asesor asignado',
          grupo: 'R.A CONTAC', sedeNombre: 'Call Center', monto: d.monto, fecha: '', grupoDias: '',
          cv: '', cliente: '', compraAnterior: '',
        });
      }
    }

    return out.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || b.monto - a.monto);
  }

  /** Participación de venta por tipo de cliente (BASE), sumando el detalle anterior. */
  private calcularParticipacionVenta(detalle: DetalleVentaTipo[]): ParticipacionTipo[] {
    const totales = new Map<string, number>();
    for (const d of detalle) totales.set(d.grupo, (totales.get(d.grupo) || 0) + d.monto);
    const total = detalle.reduce((a, d) => a + d.monto, 0);
    return Array.from(totales.entries())
      .map(([tipo, monto]) => ({ tipo, monto, pct: total > 0 ? Math.round((monto / total) * 1000) / 10 : 0 }))
      .sort((a, b) => b.monto - a.monto);
  }

  /** Total vendido de un cuadro de participación (donut y naturaleza comparten el
   *  mismo universo de ventas, así que ambos deben sumar lo mismo). */
  totalMontoTipo(s: { monto: number }[]): number { return s.reduce((a, r) => a + r.monto, 0); }

  /** Naturaleza de la gestión (quién cerró cada venta vs. el asesor asignado), sumando
   *  el mismo detalle anterior — por eso siempre calza con el total del donut. */
  private calcularNaturalezaVenta(detalle: DetalleVentaTipo[]): NaturalezaVenta[] {
    const totales = new Map<string, number>();
    for (const d of detalle) totales.set(d.naturaleza, (totales.get(d.naturaleza) || 0) + d.monto);
    const total = detalle.reduce((a, d) => a + d.monto, 0);
    return Array.from(totales.entries())
      .map(([label, monto]) => ({ label, monto, pct: total > 0 ? Math.round((monto / total) * 1000) / 10 : 0 }))
      .sort((a, b) => b.monto - a.monto);
  }

  /** Asesor cuyo desglose por tipo está desplegado en la tabla (uno a la vez). */
  asesorDesplegado: string | null = null;
  desglosePorAsesor: Record<string, ConcrecionTipo[]> = {};
  toggleDesgloseAsesor(asesor: string): void {
    this.asesorDesplegado = this.asesorDesplegado === asesor ? null : asesor;
  }

  private construirPorDia(clientes: ClienteCartera[]): void {
    this.diasMes = new Date(this.fecha.getFullYear(), this.fecha.getMonth() + 1, 0).getDate();
    const filas: { dia: string; Contacto: number; 'No Contacto': number; Total: number }[] = [];
    for (let d = 1; d <= this.diasMes; d++) filas.push({ dia: String(d), Contacto: 0, 'No Contacto': 0, Total: 0 });
    clientes.forEach(c => {
      if (c.estado === 'PENDIENTE' || !c.diaGestion) return;
      const f = filas[c.diaGestion - 1];
      if (!f) return;
      if (c.estado === 'CONTACTO') f.Contacto++; else f['No Contacto']++;
      f.Total++;
    });
    this.porDia = filas;
  }

  private construirDistribucion(): void {
    this.distribucion = [
      { tipo: 'Contacto', valor: this.totalContacto, color: '#2E9E5B' },
      { tipo: 'No Contacto', valor: this.totalNoContacto, color: '#E0603A' },
      { tipo: 'Pendiente', valor: this.totalPendientes, color: '#9AA7BB' },
    ];
  }

  private construirProyeccion(): void {
    const hoy = new Date();
    const esMesActual = hoy.getMonth() === this.fecha.getMonth() && hoy.getFullYear() === this.fecha.getFullYear();
    this.diasTranscurridos = esMesActual ? Math.min(this.fecha.getDate(), hoy.getDate()) : this.diasMes;
    this.ritmoDiario = this.diasTranscurridos > 0 ? Math.round(this.totalGestionados / this.diasTranscurridos) : 0;
    this.diasParaTerminar = this.ritmoDiario > 0 ? Math.ceil(this.totalPendientes / this.ritmoDiario) : 0;
  }

  claseAvance(pct: number): string {
    if (pct >= 80) return 'av-ok';
    if (pct >= 50) return 'av-medio';
    return 'av-bajo';
  }

  // ── Exportaciones ──
  async exportarPendientes(): Promise<void> {
    const subset = this.subsetActual();
    const pendientes = subset.filter(c => c.estado === 'PENDIENTE');
    if (!pendientes.length) { this.error = 'No hay clientes pendientes para exportar.'; return; }
    const suf = this.esPiso && this.sedeDetalle ? `_${this.nombreSedeDetalle}_PENDIENTES` : '_PENDIENTES';
    await this.exportarClientes(pendientes, 'Pendientes', suf, false);
  }

  async exportarDetalle(): Promise<void> {
    const subset = this.subsetActual();
    if (!subset.length) return;
    const suf = this.esPiso && this.sedeDetalle ? `_${this.nombreSedeDetalle}_DETALLE` : '_DETALLE';
    await this.exportarClientes(subset, 'Detalle', suf, true);
  }

  /** Exporta el detalle de intensidad que se está viendo (la sede/grupo abiertos). */
  async exportarIntensidad(): Promise<void> {
    const lista = this.filasIntensidadActual;
    if (!lista.length || !this.detIntensidad) return;
    const wb = new Workbook();
    const ws = wb.addWorksheet('Intensidad');
    const headers = ['Sede', 'Grupo', 'Asesor', 'DNI', 'Estado Cliente', 'Teléfono Gestionado', 'Última Gestión', 'N° Gestiones a ese número'];
    const hr = ws.addRow(headers);
    hr.eachCell(cell => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A5FAD' } };
    });
    for (const d of lista) {
      const tels = d.telefonosGestionados.length ? d.telefonosGestionados : [{ label: '(sin gestiones)', gestiones: 0, fecha: null } as TelefonoGestionado];
      for (const t of tels) ws.addRow([d.sede, d.grupo, d.asesor, d.dni, d.estado, t.label, t.fecha ? t.fecha.toLocaleString('es-PE') : '', t.gestiones]);
    }
    ws.columns.forEach((col, i) => { col.width = i === 5 ? 24 : 16; });
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const nombre = this.nombreArchivo.replace(/\.[^/.]+$/, '') || 'cartera';
    const sufGrupo = this.detIntensidad.grupo ? `_${this.detIntensidad.grupo}` : '';
    FileSaver.saveAs(blob, `${nombre}_INTENSIDAD_${this.detIntensidad.sede}${sufGrupo}.xlsx`.replace(/\s+/g, '_'));
  }

  private async exportarClientes(lista: ClienteCartera[], hoja: string, sufijo: string, conEstado: boolean): Promise<void> {
    const wb = new Workbook();
    const ws = wb.addWorksheet(hoja);
    const headers = conEstado
      ? [...this.headersOriginales, 'ESTADO AVANCE', 'FECHA GESTIÓN']
      : [...this.headersOriginales];

    const hr = ws.addRow(headers);
    hr.eachCell(cell => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A5FAD' } };
      cell.alignment = { horizontal: 'left', vertical: 'middle' };
    });

    for (const c of lista) {
      const base = this.headersOriginales.map(h => c.raw[h] ?? '');
      const extra = conEstado ? [c.estado, c.fechaGestion ? c.fechaGestion.toLocaleDateString('es-PE') : ''] : [];
      const row = ws.addRow([...base, ...extra]);
      if (conEstado) {
        const argb = c.estado === 'CONTACTO' ? 'FFD6F5DD' : c.estado === 'NO CONTACTO' ? 'FFFAD9CE' : 'FFECEFF3';
        row.getCell(headers.length - 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
      }
    }

    ws.columns.forEach(col => { col.width = 16; });
    ws.views = [{ state: 'frozen', ySplit: 1 }];

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const nombre = this.nombreArchivo.replace(/\.[^/.]+$/, '') || 'cartera';
    FileSaver.saveAs(blob, `${nombre}${sufijo}.xlsx`);
  }

  // ── Helpers ──
  // ───────────── Reutilizable desde Tendencia de Cartera (instancia sin vista) ─────────────

  /** Del Excel de cartera de piso, extrae solo lo que usa el cálculo (para guardarlo en BD). */
  extraerCarteraPiso(filas: Record<string, any>[]): CarteraPisoFila[] {
    if (!filas.length) throw new Error('El archivo no contiene filas de datos.');
    const headers = Object.keys(filas[0]);
    const dniH = this.buscarHeader(headers, CANDIDATOS_DNI)
      ?? this.buscarHeaderIncluye(headers, ['dni', 'documento', 'docidentidad']);
    if (!dniH) throw new Error('No se encontró la columna de DNI en el archivo.');
    const asesorH = this.buscarHeader(headers, CANDIDATOS_ASESOR)
      ?? this.buscarHeaderIncluye(headers, ['asesorcontact', 'asignacioncontact', 'asesorrealzza', 'asesor', 'asignacion']);
    const zonaH = this.buscarHeader(headers, CANDIDATOS_ZONA) ?? this.buscarHeaderIncluye(headers, ['zona', 'sede', 'tienda']);
    if (!zonaH) throw new Error('No se encontró la columna ZONA/SEDE en el archivo (necesaria para separar por sede).');
    const tipoH = this.buscarHeader(headers, CANDIDATOS_TIPO_CLIENTE)
      ?? this.buscarHeaderIncluye(headers, ['tipocliente', 'tipodecliente', 'segmento']);
    const telHs = COLUMNAS_TELEFONO.map(c => this.buscarHeaderExacto(headers, c)).filter((h): h is string => !!h);
    return filas.map(f => ({
      dni: this.soloDigitos(String(f[dniH] ?? '')),
      asesor: (f[asesorH ?? ''] || 'SIN ASESOR').toString().trim().toUpperCase(),
      sede: (f[zonaH] || '').toString().trim(),
      tipoCliente: tipoH ? (f[tipoH] ?? '').toString().trim().toUpperCase() : '',
      telefonos: telHs.flatMap(h => this.extraerNumeros(f[h])).filter((v, i, a) => a.indexOf(v) === i).join(','),
    }));
  }

  /** Calcula el resumen de UN mes (Piso, vista global) a partir de una cartera guardada.
   *  `fecha` = día de corte (fin de mes, o hoy si es el mes en curso). */
  async snapshotPiso(cartera: CarteraPisoFila[], fecha: Date): Promise<SnapshotCarteraPiso> {
    this.modo = 'piso';
    this.reiniciar();
    this.fecha = fecha;
    // Se rearma con cabeceras estándar que el cálculo reconoce.
    const filas = cartera.map(c => ({
      'DNI': c.dni || '', 'ASIGNACION FINAL': c.asesor || '', 'ZONA': c.sede || '',
      'TIPO CLIENTE': c.tipoCliente || '', 'CEL actual': c.telefonos || '',
    }));
    await this.calcularAvance(filas);

    const sum = (rs: ResumenSede[]) => ({
      asignados: rs.reduce((a, r) => a + r.asignados, 0), gestionados: rs.reduce((a, r) => a + r.gestionados, 0),
      contacto: rs.reduce((a, r) => a + r.contacto, 0), ventas: rs.reduce((a, r) => a + r.nVentas, 0),
      monto: rs.reduce((a, r) => a + r.monto, 0),
    });
    const tot = sum(this.consolidado);
    const porTipo = new Map<string, { ventas: number; monto: number }>();
    for (const d of this.detalleParticipacionVenta) {
      const r = porTipo.get(d.grupo) || { ventas: 0, monto: 0 };
      r.ventas++; r.monto += d.monto; porTipo.set(d.grupo, r);
    }
    const ventasTotal = this.detalleParticipacionVenta.length;
    const montoTotal = this.detalleParticipacionVenta.reduce((a, d) => a + d.monto, 0);
    return {
      asignados: this.totalCartera, gestionados: this.totalGestionados, contacto: this.totalContacto,
      noContacto: this.totalNoContacto, pendientes: this.totalPendientes,
      avance: this.totalCartera ? Math.round((this.totalGestionados / this.totalCartera) * 1000) / 10 : 0,
      contactabilidad: this.totalGestionados ? Math.round((this.totalContacto / this.totalGestionados) * 1000) / 10 : 0,
      ventasCartera: tot.ventas, montoCartera: tot.monto,
      concrecion: tot.contacto ? Math.round((tot.ventas / tot.contacto) * 1000) / 10 : 0,
      ventasTotal, montoTotal,
      porGrupo: this.consolidadoGrupos.map(cg => ({ grupo: cg.grupo, ...sum(cg.filas) })),
      porTipoVenta: [...porTipo.entries()].map(([tipo, r]) => ({ tipo, ...r })).sort((a, b) => b.monto - a.monto),
      porSede: this.consolidado.map(r => ({ sede: r.sede, asignados: r.asignados, gestionados: r.gestionados,
        contacto: r.contacto, ventas: r.nVentas, monto: r.monto })),
    };
  }

  private buscarHeader(headers: string[], candidatos: string[]): string | undefined {
    for (const c of candidatos) {
      const h = this.buscarHeaderExacto(headers, c);
      if (h) return h;
    }
    return undefined;
  }

  private buscarHeaderExacto(headers: string[], objetivo: string): string | undefined {
    const o = this.normHeader(objetivo);
    return headers.find(h => this.normHeader(h) === o);
  }

  private buscarHeaderIncluye(headers: string[], fragmentos: string[]): string | undefined {
    return headers.find(h => {
      const n = this.normHeader(h);
      return fragmentos.some(f => n.includes(f));
    });
  }

  private normHeader(s: string): string {
    return s.toString().toLowerCase().trim().normalize('NFD')
      .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
  }

  private extraerNumeros(valor: any): string[] {
    if (valor === null || valor === undefined) return [];
    const t = String(valor).trim();
    if (!t) return [];
    return t.split(/[\/,;\n\r|]+/).map(p => p.replace(/\D/g, '')).filter(p => p.length > 0);
  }

  private soloDigitos(v: string): string { return (v || '').toString().replace(/\D/g, ''); }

  private parseMarcaTemporal(texto: any): Date | null {
    if (!texto || typeof texto !== 'string') return null;
    const m = texto.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM|am|pm)?)?/);
    if (!m) return null;
    const day = +m[1], month = +m[2] - 1, year = +m[3];
    let hour = m[4] ? +m[4] : 0; const min = m[5] ? +m[5] : 0; const sec = m[6] ? +m[6] : 0;
    const ap = m[7]?.toUpperCase();
    if (ap === 'PM' && hour < 12) hour += 12;
    if (ap === 'AM' && hour === 12) hour = 0;
    if (isNaN(day) || isNaN(month) || isNaN(year)) return null;
    const d = new Date(year, month, day, hour, min, sec);
    return isNaN(d.getTime()) ? null : d;
  }

  customizeTooltipPie = (arg: any) => ({ text: `${arg.argumentText}: ${arg.value} (${arg.percentText})` });
  customizeLabelPie = (arg: any) => `${arg.argumentText}: ${arg.valueText} (${arg.percentText})`;
  customizePointPie = (p: any) => ({ color: p.data?.color });

  customizeTooltipVenta = (arg: any) => ({ text: `${arg.argumentText}: ${this.soles(arg.value)} (${arg.percentText})` });
  customizeLabelVenta = (arg: any) => `${arg.argumentText}: ${arg.percentText}`;
  /** Porciones de menos del 2 %: sin etiqueta (se encimaban); siguen en la leyenda, el tooltip y la tabla. */
  ocultarEtiquetaChica = (p: any) => (p.percent < 0.02 ? { visible: false } : {});
  /** Tamaño del monto del centro según el hueco de la dona, para que nunca se corte. */
  tamanoCentro(pie: any): number {
    const r = pie?.getInnerRadius?.() || 70;
    return Math.max(12, Math.min(22, Math.floor(r / 4.2)));
  }
}
