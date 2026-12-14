import { Component, OnInit, inject } from '@angular/core';
import { lastValueFrom } from 'rxjs';
import { Workbook } from 'exceljs';
import * as FileSaver from 'file-saver';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { DX_COMMON_MODULES } from '../dx_common_modules';
import { LoadingOverlayComponent } from '../../shared/loading-overlay/loading-overlay.component';
import { GestionKommoService, RegistroEmbudoMP, VentaMP } from '../../services/gestion-kommo.service';
import { AuthService } from '../../services/auth.service';
import { tiendaDeSedeRealzza } from '../../shared/canal-usuario';

type Rama = 'SI' | 'NO' | 'SD';   // con presupuesto / sin presupuesto / sin dato (registros antiguos)
type Etapa = 'total' | 'rama' | 'int' | 'venta';
/** Calidad del dato de contacto del registro: DNI y/o celular. */
type Dato = 'ambos' | 'sinDni' | 'sinCel' | 'ninguno';

/** Conteo de calidad de datos (total o por asesor). */
interface FilaDatos { clave: string; total: number; ambos: number; sinDni: number; sinCel: number; ninguno: number; }

/** Fila de resumen (por día o por asesor). */
interface FilaResumen {
  clave: string; etiqueta: string;
  total: number;
  pres: number; presInt: number; presVenta: number;
  sinPres: number; sinPresInt: number; sinPresVenta: number;
  sinDato: number;
  ventas: number; monto: number;
}

interface PasoEmbudo { etapa: Etapa; nombre: string; valor: number; pctAnterior: number | null; pctTotal: number; }

/** Filtro activo sobre el detalle (clic en un día, asesor o etapa del embudo). */
interface FiltroDetalle { dia?: string; asesor?: string; rama?: Rama; etapa?: Etapa; dato?: Dato; }

const esSi = (v: any) => { const s = (v ?? '').toString().trim().toUpperCase(); return s === 'SI' || s === 'SÍ'; };
const esNo = (v: any) => (v ?? '').toString().trim().toUpperCase() === 'NO';
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
/** Vacío o puros ceros (00000000) = el cliente no dio el dato. */
const tieneValor = (v: any) => /[1-9]/.test((v ?? '').toString());
const DATO_TXT: Record<Dato, string> = { ambos: 'Con DNI y celular', sinDni: 'Sin DNI (solo celular)', sinCel: 'Sin celular (solo DNI)', ninguno: 'Sin DNI ni celular' };

/**
 * Embudo Market Place — Realzza: todos los registros KOMMO marcados MARKET PLACE = SI
 * (Chiclayo/Piura/Lima) día por día → cuántos traen PRESUPUESTO (MK - PRESUPUESTO) → de
 * esos cuántos quedaron INTERESADOS → y de esos cuántos terminaron en VENTA (DNI con venta
 * válida en ventas_realzza desde el día del registro). Misma lectura para la rama "sin
 * presupuesto". Clic en un día / asesor / etapa filtra el detalle.
 */
@Component({
  selector: 'app-embudo-market-place',
  standalone: true,
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, LoadingOverlayComponent],
  templateUrl: './embudo-market-place.component.html',
  styleUrl: './embudo-market-place.component.css',
})
export class EmbudoMarketPlaceComponent implements OnInit {
  private kommo = inject(GestionKommoService);
  private auth = inject(AuthService);

  readonly TIENDAS = [
    { id: 'REALZZA', nombre: 'Chiclayo' },
    { id: 'REALZZA PIURA', nombre: 'Piura' },
    { id: 'REALZZA LIMA', nombre: 'Lima' },
  ];
  tiendasOpciones: { id: string; nombre: string }[] = [];
  tienda = '';

  desde: Date = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  hasta: Date = new Date();
  asesor = '';
  asesores: string[] = [];

  cargando = false;
  error = '';
  data: RegistroEmbudoMP[] = [];

  // Resultados
  embudoPres: PasoEmbudo[] = [];
  embudoSinPres: PasoEmbudo[] = [];
  porDia: FilaResumen[] = [];
  porAsesor: FilaResumen[] = [];
  totales: FilaResumen = this.filaVacia('', 'Total');
  clientesUnicos = 0;
  ventasFueraEmbudo = 0;      // compraron pero NO estaban como interesados
  // Ventas DEL periodo cuyo registro Kommo MP es de un periodo ANTERIOR (lead de un mes,
  // compra al siguiente): se suman a 'Cerrados en venta' para cuadrar con Embudos de Gestión.
  arrastreCon = 0;
  arrastreSin = 0;
  montoVentas = 0;
  ventasUnicas = 0;
  hayPresupuesto = true;      // si en el rango ya se registraba el campo MK - PRESUPUESTO
  maxDia = 1;

  filtro: FiltroDetalle = {};
  detalle: RegistroEmbudoMP[] = [];

  // Ventas MARKET PLACE del periodo (por fecha de venta y tipo de base) = Embudos de Gestión
  ventasMp: VentaMP[] = [];
  verMapeo = false;

  // Calidad de datos (DNI / celular)
  datosTotal: FilaDatos = this.datosVacio('Total');
  datosPorAsesor: FilaDatos[] = [];
  readonly DATO_TXT = DATO_TXT;

  ngOnInit(): void {
    this.tiendasOpciones = this.calcularTiendas();
    this.tienda = this.tiendasOpciones[0]?.id ?? '';
    this.cargar();
  }

  private calcularTiendas(): { id: string; nombre: string }[] {
    const todas = [{ id: '', nombre: 'Todas las tiendas' }, ...this.TIENDAS];
    const u = this.auth.getUsuario();
    if (!u || u.rol === 'admin') return todas;
    const sedes = this.auth.sedesUsuario().map(x => (x || '').toString().toUpperCase());
    if (sedes.some(x => x === 'TODAS')) return todas;
    const propias = new Set(sedes.filter(x => x.includes('REALZZA')).map(x => tiendaDeSedeRealzza(x)));
    if (!propias.size) return todas;
    return this.TIENDAS.filter(t => propias.has(t.id as any));
  }

  private iso(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  async cargar(): Promise<void> {
    if (!this.desde || !this.hasta) return;
    this.cargando = true; this.error = '';
    try {
      const [data, vmp] = await Promise.all([
        lastValueFrom(this.kommo.embudoMarketPlace(this.iso(this.desde), this.iso(this.hasta), this.tienda)),
        lastValueFrom(this.kommo.ventasMarketPlace(this.iso(this.desde), this.iso(this.hasta), this.tienda)).catch(() => [] as VentaMP[]),
      ]);
      this.data = data;
      this.ventasMp = vmp || [];
      this.asesores = [...new Set(this.data.map(r => r.asesor).filter(Boolean))].sort();
      if (this.asesor && !this.asesores.includes(this.asesor)) this.asesor = '';
      this.filtro = {};
      this.calcular();
    } catch (e: any) {
      this.error = e?.error?.message || 'No se pudo cargar el embudo de Market Place.';
      this.data = []; this.calcular();
    } finally {
      this.cargando = false;
    }
  }

  onAsesor(): void { this.filtro = {}; this.calcular(); }

  // ───────────────────── ventas MP del periodo + mapeo ─────────────────────
  esVentaCon(v: VentaMP): boolean { return (v.tipo_base || '').toUpperCase().includes('PRESUPUESTO'); }
  get vmCon(): number { return this.ventasMp.filter(v => this.esVentaCon(v)).length; }
  get vmSin(): number { return this.ventasMp.length - this.vmCon; }
  get vmMonto(): number { return this.ventasMp.reduce((s, v) => s + (v.monto || 0), 0); }
  /** Estado del mapeo de la venta con su registro Kommo Market Place. */
  mapeo(v: VentaMP): { clase: string; texto: string } {
    if (!v.reg_id) return v.regs_no_mp
      ? { clase: 'm-warn', texto: 'Registrada como Kommo (no como Market Place)' }
      : { clase: 'm-bad', texto: 'Sin registro en Gestión Kommo' };
    const regCon = esSi(v.reg_presupuesto);
    if (regCon !== this.esVentaCon(v)) return { clase: 'm-warn', texto: 'Presupuesto distinto al de la venta' };
    if (v.reg_fecha && (v.reg_fecha < this.iso(this.desde) || v.reg_fecha > this.iso(this.hasta)))
      return { clase: 'm-info', texto: 'Registro de otro periodo' };
    return { clase: 'm-ok', texto: (v.reg_origen === 'ajuste-mapeo' ? 'Mapeada (registro de ajuste)' : 'Mapeada') };
  }
  /** Ventas a corregir (amarillo/rojo). 'Registro de otro periodo' (azul) es correcto: no cuenta. */
  get vmNoMapeadas(): number { return this.ventasMp.filter(v => !['m-ok', 'm-info'].includes(this.mapeo(v).clase)).length; }

  // ───────────────────────── cálculo ─────────────────────────
  rama(r: RegistroEmbudoMP): Rama { return esSi(r.mk_presupuesto) ? 'SI' : esNo(r.mk_presupuesto) ? 'NO' : 'SD'; }
  esInteresado(r: RegistroEmbudoMP): boolean { return (r.resultado_gestion || '').toUpperCase().trim() === 'INTERESADO'; }
  tieneVenta(r: RegistroEmbudoMP): boolean { return !!r.codigo_cv; }
  dato(r: RegistroEmbudoMP): Dato {
    const d = tieneValor(r.dni), c = tieneValor(r.celular_gestionado);
    return d && c ? 'ambos' : c ? 'sinDni' : d ? 'sinCel' : 'ninguno';
  }
  private datosVacio(clave: string): FilaDatos { return { clave, total: 0, ambos: 0, sinDni: 0, sinCel: 0, ninguno: 0 }; }

  private get base(): RegistroEmbudoMP[] {
    return this.asesor ? this.data.filter(r => r.asesor === this.asesor) : this.data;
  }

  private filaVacia(clave: string, etiqueta: string): FilaResumen {
    return { clave, etiqueta, total: 0, pres: 0, presInt: 0, presVenta: 0, sinPres: 0, sinPresInt: 0, sinPresVenta: 0, sinDato: 0, ventas: 0, monto: 0 };
  }

  private acumular(f: FilaResumen, r: RegistroEmbudoMP, cvs: Set<string>): void {
    f.total++;
    const ra = this.rama(r), int = this.esInteresado(r), v = this.tieneVenta(r);
    if (ra === 'SI') { f.pres++; if (int) { f.presInt++; if (v) f.presVenta++; } }
    else if (ra === 'NO') { f.sinPres++; if (int) { f.sinPresInt++; if (v) f.sinPresVenta++; } }
    else f.sinDato++;
    if (v) {
      f.ventas++;
      if (!cvs.has(r.codigo_cv!)) { cvs.add(r.codigo_cv!); f.monto += r.monto_venta || 0; }
    }
  }

  private resumir(clave: (r: RegistroEmbudoMP) => string, etiqueta: (k: string) => string): FilaResumen[] {
    const m = new Map<string, { f: FilaResumen; cvs: Set<string> }>();
    for (const r of this.base) {
      const k = clave(r) || '(sin dato)';
      if (!m.has(k)) m.set(k, { f: this.filaVacia(k, etiqueta(k)), cvs: new Set() });
      const x = m.get(k)!; this.acumular(x.f, r, x.cvs);
    }
    return [...m.values()].map(x => x.f);
  }

  private calcular(): void {
    const B = this.base;
    const cvs = new Set<string>();
    const t = this.filaVacia('', 'Total');
    B.forEach(r => this.acumular(t, r, cvs));
    this.totales = t;
    this.montoVentas = t.monto;
    this.ventasUnicas = cvs.size;
    this.clientesUnicos = new Set(B.map(r => r.dni).filter(Boolean)).size;
    this.ventasFueraEmbudo = B.filter(r => this.tieneVenta(r) && !(this.rama(r) !== 'SD' && this.esInteresado(r))).length;
    this.hayPresupuesto = t.pres + t.sinPres > 0;

    const pasos = (nombreRama: string, rama: number, int: number, venta: number): PasoEmbudo[] => {
      const pct = (a: number, b: number) => b ? Math.round((a / b) * 1000) / 10 : 0;
      return [
        { etapa: 'total', nombre: 'Registros Market Place', valor: t.total, pctAnterior: null, pctTotal: 100 },
        { etapa: 'rama', nombre: nombreRama, valor: rama, pctAnterior: pct(rama, t.total), pctTotal: pct(rama, t.total) },
        { etapa: 'int', nombre: 'Interesados', valor: int, pctAnterior: pct(int, rama), pctTotal: pct(int, t.total) },
        { etapa: 'venta', nombre: 'Cerrados en venta', valor: venta, pctAnterior: pct(venta, int), pctTotal: pct(venta, t.total) },
      ];
    };
    const d0 = this.iso(this.desde);
    const arr = this.ventasMp.filter(v => v.reg_id && v.reg_fecha && v.reg_fecha < d0 && (!this.asesor || v.reg_asesor === this.asesor));
    this.arrastreCon = arr.filter(v => esSi(v.reg_presupuesto)).length;
    this.arrastreSin = arr.length - this.arrastreCon;
    this.embudoPres = pasos('Con presupuesto', t.pres, t.presInt, t.presVenta + this.arrastreCon);
    this.embudoSinPres = pasos('Sin presupuesto', t.sinPres, t.sinPresInt, t.sinPresVenta + this.arrastreSin);

    this.porDia = this.resumir(r => r.fecha, k => this.etiquetaDia(k)).sort((a, b) => a.clave.localeCompare(b.clave));
    this.maxDia = Math.max(1, ...this.porDia.map(f => f.total));
    this.porAsesor = this.resumir(r => r.asesor, k => k).sort((a, b) => b.total - a.total);

    // Calidad de datos: total y por asesor (los que más registros incompletos tienen, arriba).
    const dt = this.datosVacio('Total');
    const dm = new Map<string, FilaDatos>();
    for (const r of B) {
      const k = r.asesor || '(sin asesor)';
      if (!dm.has(k)) dm.set(k, this.datosVacio(k));
      const x = this.dato(r);
      for (const f of [dt, dm.get(k)!]) { f.total++; f[x]++; }
    }
    this.datosTotal = dt;
    this.datosPorAsesor = [...dm.values()].sort((a, b) =>
      (b.total - b.ambos) - (a.total - a.ambos) || b.total - a.total);
    this.aplicarFiltro();
  }

  etiquetaDia(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    if (!y) return iso;
    const f = new Date(y, m - 1, d);
    return `${DIAS[f.getDay()]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
  }

  // ───────────────────────── filtros del detalle ─────────────────────────
  filtrarDia(dia: string): void { this.filtro = this.filtro.dia === dia && !this.filtro.etapa ? {} : { dia }; this.aplicarFiltro(); }
  filtrarAsesor(asesor: string): void { this.filtro = this.filtro.asesor === asesor && !this.filtro.etapa ? {} : { asesor }; this.aplicarFiltro(); }
  filtrarCelda(ev: MouseEvent, f: FilaResumen, tipo: 'dia' | 'asesor', rama: Rama | undefined, etapa: Etapa): void {
    ev.stopPropagation();
    this.filtro = tipo === 'dia' ? { dia: f.clave, rama, etapa } : { asesor: f.clave, rama, etapa };
    this.aplicarFiltro();
  }
  filtrarEtapa(rama: Rama, etapa: Etapa): void {
    this.filtro = etapa === 'total' ? {} : { rama, etapa };
    this.aplicarFiltro();
  }
  /** Filtra el detalle por calidad del dato (opcionalmente de un asesor). */
  filtrarDato(dato: Dato, asesor?: string, ev?: MouseEvent): void {
    ev?.stopPropagation();
    const mismo = this.filtro.dato === dato && this.filtro.asesor === asesor && !this.filtro.etapa;
    this.filtro = mismo ? {} : (asesor ? { asesor, dato } : { dato });
    this.aplicarFiltro();
  }
  datoActivo(dato: Dato, asesor?: string): boolean { return this.filtro.dato === dato && this.filtro.asesor === asesor; }
  verTodasLasVentas(): void { this.filtro = { etapa: 'venta' }; this.aplicarFiltro(); }
  limpiarFiltro(): void { this.filtro = {}; this.aplicarFiltro(); }

  private aplicarFiltro(): void {
    const F = this.filtro;
    this.detalle = this.base.filter(r => {
      if (F.dia && r.fecha !== F.dia) return false;
      if (F.asesor && r.asesor !== F.asesor) return false;
      if (F.dato && this.dato(r) !== F.dato) return false;
      if (F.etapa === 'venta' && !F.rama) return this.tieneVenta(r);
      if (F.rama && F.etapa && F.etapa !== 'total') {
        if (this.rama(r) !== F.rama) return false;
        if ((F.etapa === 'int' || F.etapa === 'venta') && !this.esInteresado(r)) return false;
        if (F.etapa === 'venta' && !this.tieneVenta(r)) return false;
      }
      return true;
    });
  }

  get textoFiltro(): string {
    const F = this.filtro; const partes: string[] = [];
    if (F.dia) partes.push(this.etiquetaDia(F.dia));
    if (F.asesor) partes.push(F.asesor);
    if (F.dato) partes.push(DATO_TXT[F.dato]);
    if (F.rama) partes.push(F.rama === 'SI' ? 'Con presupuesto' : F.rama === 'NO' ? 'Sin presupuesto' : 'Sin dato');
    if (F.etapa === 'int') partes.push('Interesados');
    if (F.etapa === 'venta') partes.push(F.rama ? 'Cerrados en venta' : 'Con venta');
    return partes.join(' · ');
  }

  esActivo(rama: Rama, etapa: Etapa): boolean {
    return !this.filtro.dia && !this.filtro.asesor && this.filtro.rama === rama && this.filtro.etapa === etapa;
  }

  anchoPaso(p: PasoEmbudo, lista: PasoEmbudo[]): number {
    const max = lista[0]?.valor || 1;
    return Math.max(8, Math.round((p.valor / max) * 100));
  }

  pct(a: number, b: number): string { return b ? `${Math.round((a / b) * 1000) / 10}%` : '—'; }

  // ───────────────────────── grilla ─────────────────────────
  presupuestoTexto = (r: RegistroEmbudoMP) => this.rama(r) === 'SI' ? 'SI' : this.rama(r) === 'NO' ? 'NO' : 'Sin dato';
  ventaTexto = (r: RegistroEmbudoMP) => r.codigo_cv ? 'SI' : 'NO';
  dniTexto = (r: RegistroEmbudoMP) => tieneValor(r.dni) ? r.dni : 'SIN DNI';
  celTexto = (r: RegistroEmbudoMP) => tieneValor(r.celular_gestionado) ? r.celular_gestionado : 'SIN CELULAR';

  onCellPrepared(e: any): void {
    if (e.rowType !== 'data') return;
    if (e.column.dataField === 'mk_presupuesto') {
      const ra = this.rama(e.data);
      e.cellElement.classList.add(ra === 'SI' ? 'c-si' : ra === 'NO' ? 'c-no' : 'c-sd');
    }
    if (e.column.caption === 'Venta' && e.data.codigo_cv) e.cellElement.classList.add('c-venta');
    if (e.column.dataField === 'resultado_gestion' && this.esInteresado(e.data)) e.cellElement.classList.add('c-int');
    if (e.column.dataField === 'dni' && !tieneValor(e.data.dni)) e.cellElement.classList.add('c-falta');
    if (e.column.dataField === 'celular_gestionado' && !tieneValor(e.data.celular_gestionado)) e.cellElement.classList.add('c-falta');
  }

  // ───────────────────────── Excel ─────────────────────────
  async exportar(): Promise<void> {
    const wb = new Workbook();
    const cab = (ws: any) => {
      const h = ws.getRow(1); h.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      h.eachCell((c: any) => c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A5FAD' } });
      ws.views = [{ state: 'frozen', ySplit: 1 }];
    };
    const resumenCols = (primera: string) => [
      { header: primera, key: 'etiqueta', width: 34 },
      { header: 'Registros MP', key: 'total', width: 13 },
      { header: 'Con presupuesto', key: 'pres', width: 15 },
      { header: 'Interesados (c/pres.)', key: 'presInt', width: 18 },
      { header: 'Ventas (c/pres. int.)', key: 'presVenta', width: 18 },
      { header: 'Sin presupuesto', key: 'sinPres', width: 15 },
      { header: 'Interesados (s/pres.)', key: 'sinPresInt', width: 18 },
      { header: 'Ventas (s/pres. int.)', key: 'sinPresVenta', width: 18 },
      { header: 'Sin dato presupuesto', key: 'sinDato', width: 18 },
      { header: 'Ventas totales MP', key: 'ventas', width: 16 },
      { header: 'Monto vendido', key: 'monto', width: 15, style: { numFmt: '#,##0.00' } },
    ];
    const ws1 = wb.addWorksheet('Por día');
    ws1.columns = resumenCols('Día') as any;
    this.porDia.forEach(f => ws1.addRow({ ...f, etiqueta: f.clave }));
    ws1.addRow({ ...this.totales, etiqueta: 'TOTAL' }).font = { bold: true };
    cab(ws1);
    const ws2 = wb.addWorksheet('Por asesor');
    ws2.columns = resumenCols('Asesor') as any;
    this.porAsesor.forEach(f => ws2.addRow(f));
    ws2.addRow({ ...this.totales, etiqueta: 'TOTAL' }).font = { bold: true };
    cab(ws2);
    const wsD = wb.addWorksheet('Datos DNI-celular');
    wsD.columns = [
      { header: 'Asesor', key: 'clave', width: 34 }, { header: 'Registros MP', key: 'total', width: 13 },
      { header: 'Con DNI y celular', key: 'ambos', width: 16 }, { header: 'Sin DNI (solo celular)', key: 'sinDni', width: 20 },
      { header: 'Sin celular (solo DNI)', key: 'sinCel', width: 20 }, { header: 'Sin DNI ni celular', key: 'ninguno', width: 18 },
      { header: '% completos', key: 'pctOk', width: 12 },
    ] as any;
    const pctOk = (f: FilaDatos) => f.total ? Math.round(f.ambos / f.total * 1000) / 10 : 0;
    this.datosPorAsesor.forEach(f => wsD.addRow({ ...f, pctOk: pctOk(f) }));
    wsD.addRow({ ...this.datosTotal, clave: 'TOTAL', pctOk: pctOk(this.datosTotal) }).font = { bold: true };
    cab(wsD);
    const ws3 = wb.addWorksheet('Detalle');
    ws3.columns = [
      { header: 'Fecha', key: 'fecha', width: 12 }, { header: 'Hora', key: 'hora', width: 8 },
      { header: 'Tienda', key: 'sede', width: 16 }, { header: 'Asesor', key: 'asesor', width: 34 },
      { header: 'DNI', key: 'dni', width: 12 }, { header: 'Cliente', key: 'nombre_cliente', width: 30 },
      { header: 'Celular', key: 'celular_gestionado', width: 13 }, { header: 'Tipo cliente', key: 'tipo_cliente', width: 14 },
      { header: 'Estado', key: 'estado_gestion', width: 13 }, { header: 'Resultado', key: 'resultado_gestion', width: 18 },
      { header: 'Presupuesto', key: 'presupuesto', width: 12 }, { header: 'Producto interés', key: 'producto_interes', width: 20 },
      { header: 'Venta', key: 'venta', width: 8 }, { header: 'Código CV', key: 'codigo_cv', width: 12 },
      { header: 'Fecha venta', key: 'fecha_venta', width: 12 },
      { header: 'Monto venta', key: 'monto_venta', width: 13, style: { numFmt: '#,##0.00' } },
      { header: 'Productos venta', key: 'productos_venta', width: 40 }, { header: 'Vendedor', key: 'vendedor_venta', width: 30 },
    ] as any;
    this.detalle.forEach(r => ws3.addRow({ ...r, dni: this.dniTexto(r), celular_gestionado: this.celTexto(r),
      presupuesto: this.presupuestoTexto(r), venta: this.ventaTexto(r) }));
    cab(ws3);
    const buf = await wb.xlsx.writeBuffer();
    FileSaver.saveAs(new Blob([buf]), `Embudo_MarketPlace_${this.iso(this.desde)}_${this.iso(this.hasta)}.xlsx`);
  }
}
