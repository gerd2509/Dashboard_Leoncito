import { Component, inject } from '@angular/core';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { DX_COMMON_MODULES } from '../dx_common_modules';
import { lastValueFrom } from 'rxjs';
import * as XLSX from 'xlsx';
import { Workbook } from 'exceljs';
import * as FileSaver from 'file-saver';
import { SheetsService } from '../../services/service-google.service';
import { CargaVentasService } from '../../services/carga-ventas.service';
import { tiendaDeSedeRealzza } from '../../shared/canal-usuario';

type Modo = 'call' | 'realzza' | 'sedes';
type TiendaRealzza = 'REALZZA' | 'REALZZA PIURA' | 'REALZZA LIMA';
type SedeDeriv = 'Ferreñafe' | 'Lambayeque';

// Candidatos de cabecera DNI en las hojas de cartera / ventas (la columna puede
// venir como DNI, Dni, dni, DocIdentidad, Documento, etc.). La normalización iguala
// mayúsculas/tildes/espacios; el fallback por coincidencia atrapa el resto.
const CANDIDATOS_DNI = [
  'DNI', 'Dni', 'dni', 'DNI CLIENTE', 'DNICLIENTE', 'DNI_CLIENTE', 'NRO DNI', 'N° DNI', 'NUM DNI',
  'DocIdentidad', 'DOC IDENTIDAD', 'DOCIDENTIDAD', 'DOCUMENTO IDENTIDAD', 'DOCUMENTO DE IDENTIDAD',
  'DOCUMENTO', 'NRO DOCUMENTO', 'DOC', 'NRO DOC',
];
// Fragmentos para el fallback (cabecera que CONTENGA alguno).
const FRAG_DNI = ['dni', 'docidentidad', 'documento', 'identidad'];

// Columnas de teléfono en la cartera (mismas que Avance de Cartera) para cruzar
// también por celular (últimos 9 dígitos), no solo por DNI.
const COLUMNAS_TELEFONO = [
  'CEL actual', 'Telefono', 'Fax', 'Movil', 'Nextel',
  'ProvedorExterno1', 'ProvedorExterno2', 'ProvedorExterno3',
];
const FRAG_TEL = ['celular', 'telefono', 'movil', 'cel', 'fono', 'whatsapp'];

// Candidatos y fragmentos para la columna de ASESOR en las hojas de cartera.
const CANDIDATOS_ASESOR = [
  'ASESOR', 'Asesor', 'asesor', 'ASESOR ASIGNADO', 'ASESOR CONTACT', 'ASESOR DE VENTA', 'ASESORVENTA',
  'VENDEDOR', 'EJECUTIVO', 'GESTOR', 'RESPONSABLE', 'PROMOTOR',
];
const FRAG_ASESOR = ['asesor', 'vendedor', 'ejecutivo', 'gestor', 'promotor', 'responsable'];

interface Etapa { nombre: string; op: number; ratio: number; codigo: string; }

// Detalle por asesor dentro de una cartera: cuánto tiene asignado y cuánto le falta.
interface DetalleAsesor {
  asesor: string;
  asignados: number;
  gestionados: number;
  pendientes: number;   // FALTA = asignados − gestionados
  contactados: number;
  interesados: number;
  ventas: number;
  pctAvance: number;    // gestionados / asignados
}

interface Embudo {
  titulo: string;
  color: string;
  kommoLeads: boolean;
  asignados: number;
  etapas: Etapa[];
  hoja?: string;
  detalle?: DetalleAsesor[];   // detalle por asesor (si la cartera trae columna de asesor)
  etapasAnt?: (Etapa | undefined)[];   // mismo embudo en el mes anterior (modo comparar), alineado por etapa
}

/** Periodo que mide un embudo: mes/año y hasta qué día (inclusive). Sin comparar, es
 *  el mes completo; comparando, ambos meses se cortan al mismo día. */
interface Periodo { mes: number; anio: number; dia: number; }

// Estado agregado por DNI en una gestión.
interface EstadoDni { gestionado: boolean; contactado: boolean; interesado: boolean; }
// Índice de la gestión por DNI y por teléfono.
interface IndiceGestion { porDni: Map<string, EstadoDni>; porTel: Map<string, EstadoDni>; }

import { LoadingOverlayComponent } from '../../shared/loading-overlay/loading-overlay.component';

@Component({
  selector: 'app-embudos-gestion',
  standalone: true,
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, LoadingOverlayComponent],
  templateUrl: './embudos-gestion.component.html',
  styleUrls: ['./embudos-gestion.component.css'],
})
export class EmbudosGestionComponent {
  private sheets = inject(SheetsService);
  private ventasSrv = inject(CargaVentasService);

  modo: Modo | null = null;
  // Tienda dentro de Realzza (Chiclayo/Piura/Lima). Solo importa cuando modo==='realzza'.
  tienda: TiendaRealzza = 'REALZZA';
  // Sede dentro de Sedes (Ferreñafe/Lambayeque, las únicas con derivación Market
  // Place hoy). Solo importa cuando modo==='sedes'.
  sedeDeriv: SedeDeriv = 'Ferreñafe';
  arrastrando = false;
  procesando = false;
  error = '';
  nombreArchivo = '';
  listo = false;
  fecha: Date = new Date();

  embudos: Embudo[] = [];

  // ── Comparar con el mes anterior (solo Realzza) ──
  // Ambos meses se cortan al MISMO día (por defecto ayer: las ventas llegan con un día
  // de retraso). Ej.: hoy 12-dic → dic 1–11 vs nov 1–11.
  compararMesAnt = false;
  diaCorte = 1;
  comparando = false;            // el resultado en pantalla trae el mes anterior
  etiquetaAct = ''; etiquetaAnt = '';
  get puedeComparar(): boolean { return this.modo === 'realzza'; }
  onCompararChange(): void { if (this.compararMesAnt) this.sugerirCorte(); }
  onFechaChange(): void { if (this.compararMesAnt) this.sugerirCorte(); }
  /** Mes en curso → ayer (mín. 1); mes pasado → su último día. */
  private sugerirCorte(): void {
    const hoy = new Date();
    const f = this.fecha || hoy;
    const esActual = f.getFullYear() === hoy.getFullYear() && f.getMonth() === hoy.getMonth();
    this.diaCorte = esActual ? Math.max(1, hoy.getDate() - 1) : new Date(f.getFullYear(), f.getMonth() + 1, 0).getDate();
  }
  /** Periodo del mes elegido (desplaz=0) o del anterior (-1), con el corte aplicado. */
  private periodo(desplaz = 0): Periodo {
    const d = new Date(this.fecha.getFullYear(), this.fecha.getMonth() + desplaz, 1);
    const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const conCorte = this.compararMesAnt && this.puedeComparar;
    const dia = conCorte ? Math.min(Math.max(1, Math.floor(this.diaCorte || ultimo)), ultimo) : ultimo;
    return { mes: d.getMonth(), anio: d.getFullYear(), dia };
  }
  private etiquetaPeriodo(p: Periodo): string {
    const m = new Date(p.anio, p.mes, 1).toLocaleDateString('es-PE', { month: 'short' }).replace('.', '');
    return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${String(p.anio).slice(-2)} (1–${p.dia})`;
  }
  /** Engancha a cada embudo actual el MISMO embudo del mes anterior (por título). */
  private aplicarComparacion(act: Embudo[], ant: Embudo[], pAct: Periodo, pAnt: Periodo): void {
    const porTitulo = new Map(ant.map(e => [e.titulo, e]));
    act.forEach(e => {
      const a = porTitulo.get(e.titulo);
      e.etapasAnt = a ? e.etapas.map(x => a.etapas.find(y => y.nombre === x.nombre)) : undefined;
    });
    this.comparando = true;
    this.etiquetaAct = this.etiquetaPeriodo(pAct);
    this.etiquetaAnt = this.etiquetaPeriodo(pAnt);
  }
  /** Variación % del mes actual vs el anterior (null si el anterior es 0). */
  variacion(act: number, ant: number | undefined): number | null {
    if (ant === undefined || ant === null || ant === 0) return null;
    return Math.round(((act - ant) / ant) * 1000) / 10;
  }

  // Popup para ampliar un embudo individual
  popupVisible = false;
  embudoSel: Embudo | null = null;
  abrirEmbudo(e: Embudo): void { this.embudoSel = e; this.popupVisible = true; }

  // Popup del detalle por asesor de una cartera
  popupDetalleVisible = false;
  embudoDetalle: Embudo | null = null;
  abrirDetalle(e: Embudo): void { this.embudoDetalle = e; this.popupDetalleVisible = true; }

  private readonly paleta = ['#2E5DAA', '#3E8E41', '#E0701A', '#6A1B9A', '#00838F', '#AD1457', '#37474F'];

  get nombreModo(): string { return this.modo === 'realzza' ? 'Realzza' : this.modo === 'sedes' ? 'Sedes' : 'Call'; }
  /** Piura/Lima: por ahora SOLO se arma el embudo KOMMO (LEADS) + Market Place, sin
   *  subir Excel de carteras (esas tiendas aún no tienen ese flujo armado). */
  get soloKommo(): boolean { return this.modo === 'realzza' && this.tienda !== 'REALZZA'; }
  /** Sedes (Ferreñafe/Lambayeque): no hay carteras Excel ni roster de asesores acá —
   *  solo el embudo MARKET PLACE cruzando la derivación con las ventas de la sede. */
  get soloSedes(): boolean { return this.modo === 'sedes'; }
  /** El botón "Ver KOMMO/Market Place" (sin subir Excel) está disponible en TODO
   *  Realzza, incluido Chiclayo — ahí además se puede subir el Excel de carteras
   *  aparte (las dos vías conviven; en Piura/Lima la cartera no existe todavía). */
  get mostrarVerRapido(): boolean { return this.modo === 'realzza'; }

  seleccionarModo(m: Modo): void { this.modo = m; this.tienda = 'REALZZA'; this.sedeDeriv = 'Ferreñafe'; this.reiniciar(); }
  seleccionarTienda(t: TiendaRealzza): void { if (this.tienda === t) return; this.tienda = t; this.reiniciar(); }
  seleccionarSedeDeriv(s: SedeDeriv): void { if (this.sedeDeriv === s) return; this.sedeDeriv = s; this.reiniciar(); }
  volverModos(): void { this.modo = null; this.tienda = 'REALZZA'; this.sedeDeriv = 'Ferreñafe'; this.reiniciar(); }

  onDragOver(e: DragEvent): void { e.preventDefault(); this.arrastrando = true; }
  onDragLeave(e: DragEvent): void { e.preventDefault(); this.arrastrando = false; }
  onDrop(e: DragEvent): void {
    e.preventDefault(); this.arrastrando = false;
    const f = e.dataTransfer?.files?.[0]; if (f) this.procesarArchivo(f);
  }
  onFileChange(e: Event): void {
    const t = e.target as HTMLInputElement;
    const f = t.files?.[0]; if (f) this.procesarArchivo(f);
    t.value = '';
  }

  reiniciar(): void {
    this.listo = false; this.error = ''; this.nombreArchivo = ''; this.embudos = [];
    this.comparando = false; this.etiquetaAct = ''; this.etiquetaAnt = '';
  }

  /** Exporta a Excel el resumen de los embudos que se ven en pantalla: una fila por
   *  etapa de cada embudo, y una hoja aparte por cada cartera que trae detalle por
   *  asesor (si se subió Excel y esa hoja traía columna de asesor). */
  async exportarResumen(): Promise<void> {
    if (!this.embudos.length) return;
    const wb = new Workbook();
    const ws = wb.addWorksheet('Embudos');
    ws.addRow(this.comparando
      ? ['Embudo', 'Etapa', 'Código', `OP ${this.etiquetaAnt}`, `Ratio % ${this.etiquetaAnt}`, `OP ${this.etiquetaAct}`, `Ratio % ${this.etiquetaAct}`, 'Variación OP %']
      : ['Embudo', 'Etapa', 'Código', 'OP', 'Ratio %']);
    ws.getRow(1).font = { bold: true };
    for (const emb of this.embudos) {
      emb.etapas.forEach((e, i) => {
        const ratio = (x: Etapa) => (x.nombre === 'ASIGNADOS' ? 100 : x.ratio);
        if (!this.comparando) { ws.addRow([emb.titulo, e.nombre, e.codigo, e.op, ratio(e)]); return; }
        const a = emb.etapasAnt?.[i];
        ws.addRow([emb.titulo, e.nombre, e.codigo, a?.op ?? '', a ? ratio(a) : '', e.op, ratio(e), this.variacion(e.op, a?.op) ?? '']);
      });
    }
    ws.columns.forEach(col => { col.width = 22; });

    for (const emb of this.embudos) {
      if (!emb.detalle?.length) continue;
      const wsD = wb.addWorksheet(this.nombreHojaValido(emb.titulo, wb));
      wsD.addRow(['Asesor', 'Asignados', 'Gestionados', 'Falta', '% Avance', 'Contactados', 'Interesados', 'Ventas']);
      wsD.getRow(1).font = { bold: true };
      for (const d of emb.detalle) {
        wsD.addRow([d.asesor, d.asignados, d.gestionados, d.pendientes, d.pctAvance, d.contactados, d.interesados, d.ventas]);
      }
      wsD.columns.forEach(col => { col.width = 18; });
    }

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const base = (this.nombreArchivo ? `Embudos - ${this.nombreArchivo}` : 'Embudos de Gestión').replace(/[\\/:*?"<>|]/g, '');
    FileSaver.saveAs(blob, `${base}.xlsx`);
  }

  /** Nombre de hoja Excel válido: máx. 31 caracteres, sin \ / * ? : [ ], y sin repetir
   *  uno ya usado en el workbook (Excel no permite hojas duplicadas). */
  private nombreHojaValido(titulo: string, wb: Workbook): string {
    const limpio = (titulo || 'Detalle').replace(/[\\/*?:[\]]/g, ' ').trim().substring(0, 28) || 'Detalle';
    let nombre = limpio, i = 2;
    while (wb.getWorksheet(nombre)) { nombre = `${limpio} (${i++})`.substring(0, 31); }
    return nombre;
  }

  /** Piura/Lima (sin Excel de carteras): arma SOLO el embudo KOMMO (LEADS) + Market
   *  Place del mes elegido, directo contra la BD. */
  async cargarKommoMarketPlace(): Promise<void> {
    this.reiniciar();
    this.procesando = true;
    try {
      const pAct = this.periodo(0);
      const embKmp = async (p: Periodo): Promise<Embudo[]> => {
        const [dataVentas, dataKommo, leadsDetalle, dataMp] = await Promise.all([
          lastValueFrom(this.ventasSrv.obtenerVentasRealzzaModulo(p.anio)),
          lastValueFrom(this.sheets.getGestionKommo({ leadMes: p.mes + 1, leadAnio: p.anio, canal: 'REALZZA', sede: this.tienda })),
          lastValueFrom(this.ventasSrv.obtenerLeadsDetalle('realzza', p.anio, p.mes + 1, this.tienda)),
          this.cargarGestionMp(p),
        ]);
        const ventasTienda = (dataVentas || []).filter(v => tiendaDeSedeRealzza(v.sede) === this.tienda);
        return [
          this.armarEmbudoKommo(p, ventasTienda, dataKommo || [], leadsDetalle || [], this.paleta[0]),
          this.armarEmbudoMarketPlace(p, ventasTienda, dataMp, this.paleta[1]),
        ];
      };
      const comparar = this.compararMesAnt && this.puedeComparar;
      const pAnt = this.periodo(-1);
      const [act, ant] = await Promise.all([embKmp(pAct), comparar ? embKmp(pAnt) : Promise.resolve([] as Embudo[])]);
      this.embudos = act;
      if (comparar) this.aplicarComparacion(act, ant, pAct, pAnt);
      const nombreTienda = this.tienda === 'REALZZA PIURA' ? 'Realzza Piura' : this.tienda === 'REALZZA LIMA' ? 'Realzza Lima' : 'Realzza Chiclayo';
      this.nombreArchivo = comparar
        ? `${nombreTienda} — ${this.etiquetaAct} vs ${this.etiquetaAnt}`
        : `${nombreTienda} — ${this.fecha.toLocaleDateString('es-PE', { month: 'long', year: 'numeric' })}`;
      this.listo = true;
    } catch (err: any) {
      this.error = err?.message ?? 'No se pudo cargar KOMMO/Market Place (revisa la conexión al servidor).';
    } finally {
      this.procesando = false;
    }
  }

  /** Sedes (Ferreñafe/Lambayeque): arma SOLO el embudo MARKET PLACE del mes elegido,
   *  cruzando la gestión REAL de la sede (gestion_call_sedes — misma fuente que
   *  "Evolución de Registros"/Control Call Sedes) con las ventas de la sede. */
  async cargarEmbudoSedes(): Promise<void> {
    this.reiniciar();
    this.procesando = true;
    try {
      const mes = this.fecha.getMonth(), anio = this.fecha.getFullYear();
      const desde = new Date(anio, mes, 1), hasta = new Date(anio, mes + 1, 0);
      const [gestionSede, ventas] = await Promise.all([
        lastValueFrom(this.sheets.getCallSedesDB({ desde, hasta })),
        lastValueFrom(this.ventasSrv.listarAtribucionSede(this.sedeDeriv, anio, mes + 1)),
      ]);
      this.embudos = [this.armarEmbudoSedesMarketPlace(mes, anio, gestionSede || [], ventas || [], this.paleta[0])];
      this.nombreArchivo = `${this.sedeDeriv} (Market Place) — ${this.fecha.toLocaleDateString('es-PE', { month: 'long', year: 'numeric' })}`;
      this.listo = true;
    } catch (err: any) {
      this.error = err?.message ?? 'No se pudo cargar el embudo de Sedes (revisa la conexión al servidor).';
    } finally {
      this.procesando = false;
    }
  }

  /**
   * Arma el embudo MARKET PLACE de una sede (Ferreñafe/Lambayeque):
   *  GESTIONADOS = gestiones REALES de la sede en el mes (tabla gestion_call_sedes,
   *  1 por DNI — misma definición que "Evolución de Registros"/Control Call Sedes,
   *  NO solo lo marcado Market Place: es el total de registros reales del mes);
   *  INTERESADOS = de esas, RESULTADO DE GESTIÓN = INTERESADO;
   *  TOTAL VENTAS = aparte, ventas de la sede del mes (ya cruzadas con su fuente
   *  generadora) marcadas MARKET PLACE, netas de NC/incautación del mismo mes de
   *  venta (el cruce de Sedes no trae ventas de otros meses para restar una NC
   *  "arrastrada").
   */
  private armarEmbudoSedesMarketPlace(mes: number, anio: number, gestionSede: any[], ventas: any[], color: string): Embudo {
    const filasSede = (gestionSede || []).filter(r => this.norm(r['SEDE']) === this.norm(this.sedeDeriv));
    const porCliente = new Map<string, boolean>();   // dni/fila → ¿interesado en alguna gestión?
    filasSede.forEach((r, i) => {
      const dni = (r['DNI CLIENTE'] ?? '').toString().replace(/\D/g, '');
      const clave = dni ? `dni:${dni}` : `fila:${i}`;
      const interesado = (r['RESULTADO DE GESTIÓN'] || '').toString().trim().toUpperCase() === 'INTERESADO';
      porCliente.set(clave, (porCliente.get(clave) ?? false) || interesado);
    });
    const gestionados = porCliente.size;
    const interesados = [...porCliente.values()].filter(Boolean).length;

    const esMarketPlace = (v: any) => this.norm(v.fuente) === 'marketplace';
    const mpVentas = (ventas || []).filter(esMarketPlace);
    const nc = mpVentas.filter(v => this.esVentaReductora(v) && +v.mes_af === mes + 1 && +v.anio_af === anio).length;
    const totalVentas = mpVentas.length - nc;

    const r = (n: number) => (gestionados > 0 ? Math.round((n / gestionados) * 1000) / 10 : 0);
    const etapas: Etapa[] = [
      { nombre: 'GESTIONADOS', op: gestionados, ratio: 100, codigo: 'RG' },
      { nombre: 'INTERESADOS', op: interesados, ratio: r(interesados), codigo: 'RI/G' },
      { nombre: 'TOTAL VENTAS', op: totalVentas, ratio: r(totalVentas), codigo: 'RV/G' },
    ];
    return { titulo: `MARKET PLACE — ${this.sedeDeriv.toUpperCase()}`, color, kommoLeads: false, asignados: gestionados, etapas };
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
        await this.construirEmbudos(wb);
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

  // ── Núcleo ──
  // Todas las hojas del Excel son CARTERAS (solo definen ASIGNADOS). La gestión, las
  // ventas y los leads KOMMO ya NO se leen del Excel: se cruzan EN VIVO contra la BD
  // (gestión: igual que antes; ventas: tabla ventas/ventas_realzza; KOMMO: leads_kommo_*
  // + gestión Kommo), así no hace falta preparar hojas VENTAS ni "kommo" a mano.
  private async construirEmbudos(wb: XLSX.WorkBook): Promise<void> {
    if (!wb.SheetNames.length) throw new Error('El Excel no tiene hojas.');
    const comparar = this.compararMesAnt && this.puedeComparar;
    const pAct = this.periodo(0), pAnt = this.periodo(-1);
    // Las MISMAS carteras se cruzan contra cada periodo (mes elegido y, si se compara,
    // el anterior cortado al mismo día).
    const [act, ant] = await Promise.all([
      this.embudosExcel(wb, pAct),
      comparar ? this.embudosExcel(wb, pAnt) : Promise.resolve([] as Embudo[]),
    ]);
    this.embudos = act;
    if (comparar) {
      this.aplicarComparacion(act, ant, pAct, pAnt);
      this.nombreArchivo = `${this.nombreArchivo} — ${this.etiquetaAct} vs ${this.etiquetaAnt}`;
    }
  }

  private async embudosExcel(wb: XLSX.WorkBook, p: Periodo): Promise<Embudo[]> {
    const hojasCartera = wb.SheetNames;

    // 1) Gestión del periodo (backend, "Marca temporal") + gestión Kommo del mes (por
    //    FECHA DE LEAD ASIGNADO, cortada al día abajo) + ventas + leads Kommo (detalle).
    const mes = p.mes, anio = p.anio;
    const desde = new Date(anio, mes, 1), hasta = new Date(anio, mes, p.dia);
    let dataModo: any[] = [], dataKommo: any[] = [], dataVentas: any[] = [], leadsDetalle: any[] = [], dataMp: any[] = [];
    try {
      [dataModo, dataKommo, dataVentas, leadsDetalle, dataMp] = await Promise.all([
        lastValueFrom(this.modo === 'realzza'
          ? this.sheets.getSheetDataCampoRango({ desde, hasta })   // Google Form campo/realzza
          : this.sheets.getSheetDataCallRango({ desde, hasta })),  // Google Form call
        // canal+sede: antes mezclaba Call/Realzza y las 3 tiendas Realzza juntas.
        lastValueFrom(this.sheets.getGestionKommo({
          leadMes: mes + 1, leadAnio: anio,
          canal: this.modo === 'realzza' ? 'REALZZA' : 'LEONCITO',
          sede: this.modo === 'realzza' ? this.tienda : undefined,
        })),
        lastValueFrom(this.modo === 'realzza'
          ? this.ventasSrv.obtenerVentasRealzzaModulo(anio)                        // se filtra por tienda/mes abajo
          : this.ventasSrv.obtenerVentasCanal('call', { anio, mes: mes + 1 })),
        // Esta ruta (subir Excel de carteras) nunca corre en modo 'sedes' (sin Excel, ver soloSedes).
        lastValueFrom(this.ventasSrv.obtenerLeadsDetalle(this.modo as 'call' | 'realzza', anio, mes + 1, this.modo === 'realzza' ? this.tienda : undefined)),
        this.cargarGestionMp(p),
      ]);
    } catch {
      throw new Error('No se pudo cargar la gestión/ventas (revisa la conexión al servidor).');
    }

    // Realzza: `ventas`/`ventas_realzza` trae las 3 tiendas juntas — se acota a la
    // elegida (Chiclayo/Piura/Lima) ANTES de cruzar carteras y armar el embudo KOMMO.
    const dataVentasTienda = this.modo === 'realzza'
      ? (dataVentas || []).filter(v => tiendaDeSedeRealzza(v.sede) === this.tienda)
      : (dataVentas || []);

    // 2) Ventas NETAS del mes: una venta cuenta en su mes de VENTA (mes_cv) a valor
    //    pleno; si luego se vuelve NOTA DE CRÉDITO/INCAUTACIÓN, resta en su mes de
    //    AFECTACIÓN (mes_af) — mismo criterio que Ventas Campo / Reporte Global (si la
    //    NC es del mismo mes, se anula; si es de un mes posterior, "arrastra" y resta
    //    ese mes, sin tocar el mes original de la venta). Antes se excluían las NC por
    //    completo según su estado ACTUAL, lo que borraba la venta también de su propio
    //    mes de venta cuando la NC llegaba después — ya no.
    //    ventasSet = DNIs con venta NETA (para cruzar contra las carteras); ventasBbddKommo
    //    = solo lo que usa la "cartera kommo" de Realzza (ventas con TipoBase=BBDD KOMMO).
    const dniBruto = new Set<string>();
    const dniNC = new Set<string>();
    let brutoBbddKommo = 0, ncBbddKommo = 0;
    for (const v of dataVentasTienda) {
      if ((Number(v.monto_consolidado) || 0) <= 0) continue;
      const dni = this.dig(v.doc_identidad);
      if (!dni) continue;
      const esBbddKommo = this.norm(this.modo === 'realzza' ? v.tipo_base : v.contacto) === 'bbddkommo';
      if (this.ventaEnPeriodo(v, p)) {
        dniBruto.add(dni);
        if (esBbddKommo) brutoBbddKommo++;
      }
      if (this.ncEnPeriodo(v, p)) {
        dniNC.add(dni);
        if (esBbddKommo) ncBbddKommo++;
      }
    }
    const ventasSet = new Set([...dniBruto].filter(d => !dniNC.has(d)));
    const ventasBbddKommo = brutoBbddKommo - ncBbddKommo;

    // TODAS las carteras (incluida "cartera kommo") cruzan contra la gestión del modo
    // (Call Center en modo Call / Realzza en modo Realzza). La gestión Kommo solo se
    // usa para el embudo KOMMO (LEADS). El backend ya filtra por rango; se re-corta por
    // si el registro trae hora del último día.
    dataModo = (dataModo || []).filter(r => this.fechaEnPeriodo(r['Marca temporal'], p, true));
    const idxModo = this.indexar(dataModo,'DNI CLIENTE', 'CELULAR GESTIONADO', 'ESTADO DE GESTIÓN', 'RESULTADO DE GESTIÓN');

    // 4) Un embudo por cartera.
    const embudos: Embudo[] = [];
    let ci = 0;
    for (const hoja of hojasCartera) {
      const rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[hoja], { defval: '', raw: false });
      if (!rows.length) continue;
      const headers = Object.keys(rows[0]);
      const dniCol = this.buscarHeader(headers, CANDIDATOS_DNI) ?? this.buscarIncluye(headers, FRAG_DNI);
      if (!dniCol) continue;
      const asesorCol = this.buscarHeader(headers, CANDIDATOS_ASESOR) ?? this.buscarIncluye(headers, FRAG_ASESOR);
      const telCols = this.telColsDe(headers);

      // Clientes ÚNICOS por DNI, con sus teléfonos (para cruzar por DNI + celular).
      const clientes = new Map<string, Set<string>>();
      for (const r of rows) {
        const dni = this.dig(r[dniCol]);
        if (!dni) continue;
        let tels = clientes.get(dni);
        if (!tels) { tels = new Set(); clientes.set(dni, tels); }
        for (const tc of telCols) for (const n of this.extraerNumeros(r[tc])) tels.add(n.slice(-9));
      }

      let gestionados = 0, contactados = 0, interesados = 0, ventasDni = 0;
      clientes.forEach((tels, dni) => {
        const e = this.estadoCliente(dni, tels, idxModo);
        if (e.gestionado) gestionados++;
        if (e.contactado) contactados++;
        if (e.interesado) interesados++;
        if (ventasSet.has(dni)) ventasDni++;
      });
      // En Realzza, la "cartera kommo" toma sus ventas de VENTAS con TipoBase = BBDD KOMMO
      // (en vez del cruce por DNI). Las demás carteras siguen por cruce de DNI.
      const esCarteraKommo = this.norm(hoja).includes('kommo');
      const ventas = (this.modo === 'realzza' && esCarteraKommo) ? ventasBbddKommo : ventasDni;
      const emb = this.armarEmbudo(hoja, clientes.size, gestionados, contactados, interesados, ventas, this.paleta[ci++ % this.paleta.length], false);
      emb.hoja = hoja;
      // Detalle por asesor (solo si la cartera trae una columna de asesor).
      emb.detalle = asesorCol ? this.calcularDetalleAsesor(rows, dniCol, asesorCol, telCols, idxModo, ventasSet) : [];
      embudos.push(emb);
    }

    // 5) Embudo KOMMO (LEADS) + embudo MARKET PLACE aparte — SIEMPRE se arman (ya no
    //    depende de subir una hoja "kommo"/"market place").
    embudos.push(this.armarEmbudoKommo(p, dataVentasTienda, dataKommo, leadsDetalle, this.paleta[ci++ % this.paleta.length]));
    embudos.push(this.armarEmbudoMarketPlace(p, dataVentasTienda, dataMp, this.paleta[ci++ % this.paleta.length]));

    return embudos;
  }

  /** Venta (bruta) dentro del periodo: su mes de VENTA es el del periodo y su día ≤ corte. */
  private ventaEnPeriodo(v: any, p: Periodo): boolean {
    return +v.mes_cv === p.mes + 1 && +v.anio_cv === p.anio && (+v.dia_cv || 1) <= p.dia;
  }
  /** NC/incautación que resta en el periodo: su AFECTACIÓN cae en el mes y día ≤ corte. */
  private ncEnPeriodo(v: any, p: Periodo): boolean {
    return this.esVentaReductora(v) && +v.mes_af === p.mes + 1 && +v.anio_af === p.anio && (+v.dia_af || 1) <= p.dia;
  }

  /** Ventas NETAS del mes de un tipo (kommo/marketplace), según su propia columna
   *  (Call = "contacto"; Realzza = "tipo_base"): cuenta en su mes de VENTA (mes_cv) a
   *  valor pleno; si se volvió NOTA DE CRÉDITO/INCAUTACIÓN, resta en su mes de
   *  AFECTACIÓN (mes_af) — mismo criterio que el resto del embudo. */
  private contarVentasPorTipo(dataVentas: any[], p: Periodo, tipo: 'kommo' | 'marketplace' | 'marketplacepresupuesto'): number {
    let bruto = 0, nc = 0;
    for (const v of (dataVentas || [])) {
      if ((Number(v.monto_consolidado) || 0) <= 0) continue;
      if (this.norm(this.modo === 'realzza' ? v.tipo_base : v.contacto) !== tipo) continue;
      if (this.ventaEnPeriodo(v, p)) bruto++;
      if (this.ncEnPeriodo(v, p)) nc++;
    }
    return bruto - nc;
  }
  /** ¿Es una venta NOTA DE CRÉDITO/INCAUTACIÓN (resta en su mes de AFECTACIÓN, no en
   *  el de venta)? Mismo criterio que `esVentaReductora` en Ventas Campo. */
  private esVentaReductora(v: any): boolean {
    const est = (v.estado_venta || '').toString().toUpperCase();
    return est.includes('NOTA DE') || est.includes('INCAUTAC');
  }
  private esInteresado(r: any): boolean {
    return (r['RESULTADO DE GESTIÓN'] || '').toString().trim().toUpperCase() === 'INTERESADO';
  }
  /** Columna de gestión Kommo que marca Market Place: "L" (Leoncito/Call) o "R" (Realzza). */
  private get campoMarketPlace(): string { return this.modo === 'realzza' ? 'MARKET PLACE R' : 'MARKET PLACE L'; }

  /**
   * Arma el embudo KOMMO (LEADS):
   *  ASIGNADOS = leads del mes (tabla leads_kommo_<canal>, en BD);
   *  CONTACTADOS = de esos, con "Modificado por" no vacío;
   *  GESTIONADOS = registros de gestión Kommo con FECHA DE LEAD ASIGNADO en el mes
   *  Y Market Place = NO (los marcados SI son del embudo Market Place aparte — no
   *  se cuentan en los dos lados, cada gestión es de uno o del otro);
   *  INTERESADOS = de esos, RESULTADO DE GESTIÓN = INTERESADO;
   *  TOTAL VENTAS = ventas KOMMO del mes (ventas reales; Market Place es su propio
   *  embudo aparte, no se mezcla acá).
   */
  private armarEmbudoKommo(p: Periodo, dataVentas: any[], dataKommo: any[], leadsDetalleMes: any[], color: string): Embudo {
    const ventasKommo = this.contarVentasPorTipo(dataVentas, p, 'kommo');
    const kommoMes = (dataKommo || [])
      .filter(r => this.fechaEnPeriodo(r['FECHA DE LEAD ASIGNADO'], p))
      .filter(r => this.norm(r[this.campoMarketPlace]) !== 'si');
    // Leads creados hasta el día de corte (si el backend aún no manda dia_cr, cuentan todos).
    const leadsDetalle = (leadsDetalleMes || []).filter(l => l.dia_cr == null || +l.dia_cr <= p.dia);
    const asignados = leadsDetalle.length;
    const contactados = leadsDetalle.filter(r => (r.modificado_por ?? '').toString().trim() !== '').length;
    const gestionados = kommoMes.length;
    const interesados = kommoMes.filter(r => this.esInteresado(r)).length;
    return this.armarEmbudo('KOMMO (LEADS)', asignados, gestionados, contactados, interesados, ventasKommo, color, true);
  }

  /**
   * Arma el embudo MARKET PLACE, APARTE del de KOMMO:
   *  GESTIONADOS = registros de gestión Kommo del mes marcados Market Place (no hay
   *  "asignados" acá — a diferencia de KOMMO, Market Place no parte de un lead
   *  asignado, parte de lo gestionado);
   *  INTERESADOS = de esos, RESULTADO DE GESTIÓN = INTERESADO;
   *  TOTAL VENTAS = ventas reales con esa etiqueta.
   */
  private armarEmbudoMarketPlace(p: Periodo, dataVentas: any[], gestionMp: any[], color: string): Embudo {
    // Ventas: el tipo de base viene como MARKET PLACE (sin presupuesto) o MARKET PLACE
    // PRESUPUESTO — las dos son Market Place.
    const ventasMpSin = this.contarVentasPorTipo(dataVentas, p, 'marketplace');
    const ventasMpCon = this.contarVentasPorTipo(dataVentas, p, 'marketplacepresupuesto');
    const ventasMarket = ventasMpSin + ventasMpCon;
    // TODO lo registrado como Market Place en el periodo, por FECHA DE REGISTRO (Marca
    // temporal) — igual que el módulo Embudo Market Place. Antes se filtraba por FECHA DE
    // LEAD ASIGNADO y los registros MP sin esa fecha (no vienen de un lead) se perdían.
    const mpMes = (gestionMp || []).filter(r =>
      this.norm(r[this.campoMarketPlace]) === 'si' && this.fechaEnPeriodo(r['Marca temporal'], p, true));
    const presup = (r: any) => this.norm(r['MK - PRESUPUESTO']);
    const gestionados = mpMes.length;
    const conPresup = mpMes.filter(r => presup(r) === 'si').length;
    const sinPresup = mpMes.filter(r => presup(r) === 'no').length;
    const interesados = mpMes.filter(r => this.esInteresado(r)).length;
    const intConPresup = mpMes.filter(r => presup(r) === 'si' && this.esInteresado(r)).length;
    const intSinPresup = mpMes.filter(r => presup(r) === 'no' && this.esInteresado(r)).length;
    const r = (n: number) => (gestionados > 0 ? Math.round((n / gestionados) * 1000) / 10 : 0);
    const etapas: Etapa[] = [
      { nombre: 'GESTIONADOS', op: gestionados, ratio: 100, codigo: 'RG' },
      { nombre: '↳ CON PRESUPUESTO', op: conPresup, ratio: r(conPresup), codigo: 'RCP/G' },
      { nombre: '↳ SIN PRESUPUESTO', op: sinPresup, ratio: r(sinPresup), codigo: 'RSP/G' },
      { nombre: 'INTERESADOS', op: interesados, ratio: r(interesados), codigo: 'RI/G' },
      { nombre: '↳ INT. CON PRESUP.', op: intConPresup, ratio: r(intConPresup), codigo: '' },
      { nombre: '↳ INT. SIN PRESUP.', op: intSinPresup, ratio: r(intSinPresup), codigo: '' },
      { nombre: 'TOTAL VENTAS', op: ventasMarket, ratio: r(ventasMarket), codigo: 'RV/G' },
      { nombre: '↳ VENTAS CON PRESUP.', op: ventasMpCon, ratio: r(ventasMpCon), codigo: '' },
      { nombre: '↳ VENTAS SIN PRESUP.', op: ventasMpSin, ratio: r(ventasMpSin), codigo: '' },
    ];
    return { titulo: 'MARKET PLACE', color, kommoLeads: false, asignados: gestionados, etapas };
  }

  /** Gestión Kommo registrada (Marca temporal) en el periodo — fuente del embudo Market
   *  Place. El canal/tienda siguen al modo elegido. */
  private cargarGestionMp(p: Periodo): Promise<any[]> {
    return lastValueFrom(this.sheets.getGestionKommo({
      desde: new Date(p.anio, p.mes, 1), hasta: new Date(p.anio, p.mes, p.dia),
      canal: this.modo === 'realzza' ? 'REALZZA' : 'LEONCITO',
      sede: this.modo === 'realzza' ? this.tienda : undefined,
    })).then(r => r || []);
  }

  /** ¿La fecha (d/m/yyyy | d.m.yyyy | yyyy-m-d, con o sin hora) cae en el periodo
   *  (mes/año y día ≤ corte)? `siNoParsea` = qué devolver si el valor no se entiende. */
  private fechaEnPeriodo(valor: any, per: Periodo, siNoParsea = false): boolean {
    if (!valor) return siNoParsea;
    const s = valor.toString().trim().split(/[ T]/)[0];
    const p = s.split(/[\/.\-]/).map((x: string) => x.trim());
    if (p.length < 3) return siNoParsea;
    let d: number, m: number, y: number;
    if (p[0].length === 4) { y = +p[0]; m = +p[1]; d = +p[2]; }
    else { d = +p[0]; m = +p[1]; y = +p[2]; }
    if (isNaN(m) || isNaN(y)) return siNoParsea;
    return (m - 1) === per.mes && y === per.anio && (isNaN(d) || d <= per.dia);
  }

  private armarEmbudo(titulo: string, asignados: number, gestionados: number, contactados: number,
                      interesados: number, ventas: number, color: string, kommoLeads: boolean): Embudo {
    const r = (n: number) => (asignados > 0 ? Math.round((n / asignados) * 1000) / 10 : 0);
    // DERIVADOS = TOTAL VENTAS (según lo definido).
    let etapas: Etapa[] = [
      { nombre: 'ASIGNADOS',    op: asignados,   ratio: 100,           codigo: '' },
      { nombre: 'GESTIONADOS',  op: gestionados, ratio: r(gestionados), codigo: '' },
      { nombre: 'CONTACTADOS',  op: contactados, ratio: r(contactados), codigo: '' },
      { nombre: 'INTERESADOS',  op: interesados, ratio: r(interesados), codigo: '' },
      { nombre: 'DERIVADOS',    op: ventas,      ratio: r(ventas),      codigo: '' },
      { nombre: 'TOTAL VENTAS', op: ventas,      ratio: r(ventas),      codigo: '' },
    ];
    // Solo en el embudo KOMMO: CONTACTADOS va en 2º lugar (antes de GESTIONADOS).
    if (kommoLeads) etapas = [etapas[0], etapas[2], etapas[1], etapas[3], etapas[4], etapas[5]];
    const codigos = ['RG/A', 'RCT/A', 'RI/A', 'RD/A', 'RV/A', ''];
    etapas.forEach((e, i) => (e.codigo = codigos[i]));
    return { titulo, color, kommoLeads, asignados, etapas };
  }

  /**
   * Detalle por asesor de una cartera: agrupa los DNIs por asesor y, cruzando con
   * la gestión del mes, calcula asignados / gestionados / FALTA (pendientes) /
   * contactados / interesados / ventas / % avance. Ordena por los que más faltan.
   */
  private calcularDetalleAsesor(rows: Record<string, any>[], dniCol: string, asesorCol: string,
                                telCols: string[], idxModo: IndiceGestion, ventasSet: Set<string>): DetalleAsesor[] {
    // Por asesor → clientes únicos (DNI) con sus teléfonos.
    const porAsesor = new Map<string, Map<string, Set<string>>>();
    for (const r of rows) {
      const dni = this.dig(r[dniCol]);
      if (!dni) continue;
      const asesor = (r[asesorCol] ?? '').toString().trim().toUpperCase() || 'SIN ASESOR';
      let clientes = porAsesor.get(asesor);
      if (!clientes) { clientes = new Map(); porAsesor.set(asesor, clientes); }
      let tels = clientes.get(dni);
      if (!tels) { tels = new Set(); clientes.set(dni, tels); }
      for (const tc of telCols) for (const n of this.extraerNumeros(r[tc])) tels.add(n.slice(-9));
    }

    const detalle: DetalleAsesor[] = [];
    porAsesor.forEach((clientes, asesor) => {
      let g = 0, c = 0, i = 0, v = 0;
      clientes.forEach((tels, dni) => {
        const e = this.estadoCliente(dni, tels, idxModo);
        if (e.gestionado) g++;
        if (e.contactado) c++;
        if (e.interesado) i++;
        if (ventasSet.has(dni)) v++;
      });
      const asignados = clientes.size;
      detalle.push({
        asesor, asignados, gestionados: g, pendientes: asignados - g,
        contactados: c, interesados: i, ventas: v,
        pctAvance: asignados > 0 ? Math.round((g / asignados) * 1000) / 10 : 0,
      });
    });
    detalle.sort((a, b) => b.pendientes - a.pendientes);
    return detalle;
  }

  onCellPreparedDetalle(e: any): void {
    if (e.rowType === 'header') {
      e.cellElement.style.backgroundColor = '#293964';
      e.cellElement.style.color = 'white';
      e.cellElement.style.fontWeight = 'bold';
      e.cellElement.style.textAlign = 'center';
    }
    if (e.rowType === 'data') {
      if (e.column.dataField === 'pendientes' && e.data.pendientes > 0) {
        e.cellElement.style.color = '#b71c1c';
        e.cellElement.style.fontWeight = '700';
      }
      if (e.column.dataField === 'pctAvance') {
        const p = e.data.pctAvance;
        e.cellElement.style.fontWeight = '700';
        e.cellElement.style.color = p >= 80 ? '#2E7D32' : p >= 50 ? '#E65100' : '#b71c1c';
      }
    }
    if (e.rowType === 'totalFooter') {
      e.cellElement.style.fontWeight = 'bold';
      e.cellElement.style.backgroundColor = '#f0f3fa';
    }
  }

  /** Índice de la gestión por DNI y por teléfono (últimos 9 dígitos) → estado agregado. */
  private indexar(data: any[], colDni: string, colCel: string, colEstado: string, colResultado: string): IndiceGestion {
    const porDni = new Map<string, EstadoDni>();
    const porTel = new Map<string, EstadoDni>();
    const upd = (map: Map<string, EstadoDni>, key: string, contacto: boolean, interes: boolean) => {
      let e = map.get(key);
      if (!e) { e = { gestionado: true, contactado: false, interesado: false }; map.set(key, e); }
      if (contacto) e.contactado = true;
      if (interes) e.interesado = true;
    };
    for (const item of data) {
      const contacto = (item[colEstado] || '').toString().trim().toUpperCase() === 'CONTACTO';
      const interes = (item[colResultado] || '').toString().trim().toUpperCase() === 'INTERESADO';
      const dni = this.dig(item[colDni]);
      if (dni) upd(porDni, dni, contacto, interes);
      const tel = this.dig(item[colCel]).slice(-9);
      if (tel.length >= 9) upd(porTel, tel, contacto, interes);
    }
    return { porDni, porTel };
  }

  /** Estado de un cliente cruzando su DNI y sus teléfonos contra la gestión. */
  private estadoCliente(dni: string, telefonos: Set<string>, idx: IndiceGestion): EstadoDni {
    let gestionado = false, contactado = false, interesado = false;
    const aplicar = (e?: EstadoDni) => {
      if (!e) return;
      gestionado = true;
      if (e.contactado) contactado = true;
      if (e.interesado) interesado = true;
    };
    aplicar(idx.porDni.get(dni));
    telefonos.forEach(t => { if (t.length >= 9) aplicar(idx.porTel.get(t)); });
    return { gestionado, contactado, interesado };
  }

  // Detecta las columnas de teléfono de una cartera (exactas o por fragmento).
  private telColsDe(headers: string[]): string[] {
    const cols = new Set<string>();
    COLUMNAS_TELEFONO.forEach(c => { const h = this.buscarHeader(headers, [c]); if (h) cols.add(h); });
    this.buscarTodosIncluye(headers, FRAG_TEL).forEach(h => cols.add(h));
    return Array.from(cols);
  }

  // Extrae los teléfonos (solo dígitos) de una celda que puede traer varios separados.
  private extraerNumeros(valor: any): string[] {
    const t = (valor ?? '').toString().trim();
    if (!t) return [];
    return t.split(/[\/,;\n\r|]+/).map((p: string) => p.replace(/\D/g, '')).filter((p: string) => p.length > 0);
  }

  // ── Helpers ──
  private buscarHeader(headers: string[], candidatos: string[]): string | undefined {
    for (const c of candidatos) {
      const o = this.norm(c);
      const h = headers.find(x => this.norm(x) === o);
      if (h) return h;
    }
    return undefined;
  }
  private buscarIncluye(headers: string[], fragmentos: string[]): string | undefined {
    return headers.find(h => { const n = this.norm(h); return fragmentos.some(f => n.includes(f)); });
  }
  private buscarTodosIncluye(headers: string[], fragmentos: string[]): string[] {
    return headers.filter(h => { const n = this.norm(h); return fragmentos.some(f => n.includes(f)); });
  }
  private norm(s: any): string {
    return (s ?? '').toString().toLowerCase().trim().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
  }
  private dig(v: any): string { return (v ?? '').toString().replace(/\D/g, ''); }

  anchoBarra(e: Etapa): number {
    // Ancho relativo al asignados (la 1ª etapa = 100%). Mínimo visible SIEMPRE (incluso
    // en 0, para que se note que es un 0 real y no que falta el dato), tope 100%.
    return Math.min(100, Math.max(e.ratio, 4));
  }
}
