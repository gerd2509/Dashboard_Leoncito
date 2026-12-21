import { Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { lastValueFrom } from 'rxjs';
import html2canvas from 'html2canvas';
import { Workbook } from 'exceljs';
import * as FileSaver from 'file-saver';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { DX_COMMON_MODULES } from '../dx_common_modules';
import { CargaComponent } from '../../shared/skeleton/carga.component';
import { AuthService } from '../../services/auth.service';
import { AvisoHorarioComponent } from '../../shared/aviso-horario/aviso-horario.component';
import { MSG_FUERA_DE_HORARIO, fueraDeHorarioRegistro } from '../../shared/horario-registro';
import { CierreDiario, CierreDiarioService, CRONOGRAMA_REALZZA, ValoresCierre } from '../../services/cierre-diario.service';
import { tiendaDeSedeRealzza } from '../../shared/canal-usuario';
import { EstadoPush, PushService } from '../../services/push.service';

type Vista = 'registrar' | 'historial' | 'cronograma';
type CampoNum = keyof ValoresCierre;

/**
 * Plantilla de Cierre — Realzza: lo que la jefatura envía a las 8:00 p.m. Los números se
 * PRE-LLENAN desde el sistema (Kommo, Market Place, ventas) y la jefatura los revisa,
 * completa los clientes HOT y guarda. Queda un registro por día y tienda (historial) y
 * sale la "tarjeta" lista para copiar como imagen o como texto para WhatsApp.
 */
@Component({
  selector: 'app-cierre-diario-realzza',
  standalone: true,
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, CargaComponent, AvisoHorarioComponent],
  templateUrl: './cierre-diario-realzza.component.html',
  styleUrl: './cierre-diario-realzza.component.css',
})
export class CierreDiarioRealzzaComponent implements OnInit {
  private srv = inject(CierreDiarioService);
  private auth = inject(AuthService);
  /** Tiendas Realzza: desde las 21:00 (Lima) no se registra (el servidor también lo bloquea). */
  get horaCerrada(): boolean { return fueraDeHorarioRegistro(this.auth.getUsuario()); }
  private push = inject(PushService);
  @ViewChild('tarjeta') tarjeta?: ElementRef<HTMLElement>;
  @ViewChild('tarjetaHist') tarjetaHist?: ElementRef<HTMLElement>;

  readonly cronograma = CRONOGRAMA_REALZZA;
  readonly TIENDAS = [
    { id: 'REALZZA', nombre: 'Chiclayo' },
    { id: 'REALZZA PIURA', nombre: 'Piura' },
    { id: 'REALZZA LIMA', nombre: 'Lima' },
  ];
  tiendas = this.calcularTiendas();
  vista: Vista = 'registrar';
  cargando = false;
  mensaje = ''; tipoMensaje: 'ok' | 'error' = 'ok';

  // ── Registrar ──
  fecha: Date = new Date();
  tienda = this.tiendas[0]?.id || 'REALZZA';
  form: CierreDiario = this.vacio();
  sugerido: Partial<ValoresCierre> = {};
  guardado: CierreDiario | null = null;   // si ya existía el cierre de ese día

  readonly hoy = new Date();
  /** Acceso por clave dinámica desde la plantilla (campos numéricos). */
  get f(): any { return this.form; }
  get sug(): any { return this.sugerido; }
  nombreTiendaCelda = (r: CierreDiario) => this.nombreTienda(r.tienda);

  // ── Historial ──
  hDesde: Date = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  hHasta: Date = new Date();
  hTienda = '';
  historial: CierreDiario[] = [];
  seleccionado: CierreDiario | null = null;

  /** Campos editables con su etiqueta (el orden es el de la plantilla). */
  // manual = lo llena la jefatura; prellenado = editable pero arranca con el valor del sistema.
  readonly campos: { k: CampoNum; label: string; ayuda: string; soles?: boolean; manual?: boolean; prellenado?: boolean }[] = [
    { k: 'mkp_presupuesto', label: 'MKP con presupuesto', ayuda: 'Registros Market Place con presupuesto del día' },
    { k: 'mkp_organico', label: 'MKP orgánico', ayuda: 'Registros Market Place sin presupuesto del día' },
    { k: 'kommos_dia', label: 'N° de Kommos del día', ayuda: 'Gestiones Kommo (sin Market Place) del día' },
    { k: 'interesados_dia', label: 'N° de interesados del día', ayuda: 'Kommo + Market Place con resultado INTERESADO' },
    { k: 'clientes_hot', label: 'Clientes HOT del día', ayuda: 'Lo llena la jefatura: clientes listos para cerrar', manual: true },
    { k: 'ventas_dia', label: 'Cierre del día (ventas)', ayuda: 'Viene del sistema; corrígelo si hace falta', manual: true, prellenado: true },
    { k: 'monto_dia', label: 'Cierre del día (S/)', ayuda: 'Viene del sistema; corrígelo si hace falta', soles: true, manual: true, prellenado: true },
    { k: 'unidades_mes', label: 'Avance de unidades del mes', ayuda: 'Viene del sistema (ventas válidas del 1 del mes a la fecha); corrígelo si hace falta', manual: true, prellenado: true },
    { k: 'monto_mes', label: 'Monto del mes (S/)', ayuda: 'Viene del sistema (monto del 1 del mes a la fecha); corrígelo si hace falta', soles: true, manual: true, prellenado: true },
  ];

  ngOnInit(): void { this.cargarDia(); }

  private calcularTiendas(): { id: string; nombre: string }[] {
    const u: any = this.auth.getUsuario();
    if (!u || u.rol === 'admin') return this.TIENDAS;
    const sedes = this.auth.sedesUsuario().map(x => (x || '').toString().toUpperCase());
    if (sedes.some(x => x === 'TODAS')) return this.TIENDAS;
    const propias = new Set(sedes.filter(x => x.includes('REALZZA')).map(x => tiendaDeSedeRealzza(x) as string));
    if (!propias.size) return this.TIENDAS;
    return this.TIENDAS.filter(t => propias.has(t.id));
  }
  nombreTienda(id: string): string { return 'Realzza ' + (this.TIENDAS.find(t => t.id === id)?.nombre || id); }

  private iso(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  fechaLarga(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('es-PE', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
  }
  private vacio(): CierreDiario {
    return { fecha: '', tienda: '', mkp_presupuesto: null, mkp_organico: null, kommos_dia: null, interesados_dia: null,
      clientes_hot: null, ventas_dia: null, monto_dia: null, unidades_mes: null, monto_mes: null, ticket_prom_mes: null,
      clientes_hot_detalle: '', observaciones: '' };
  }
  private aviso(m: string, tipo: 'ok' | 'error' = 'ok'): void {
    this.mensaje = m; this.tipoMensaje = tipo;
    setTimeout(() => { if (this.mensaje === m) this.mensaje = ''; }, 5000);
  }

  // ───────────── Registrar ─────────────
  /** Trae el cierre ya guardado de ese día (si existe) y los valores del sistema. */
  async cargarDia(): Promise<void> {
    if (!this.fecha) return;
    const f = this.iso(this.fecha);
    this.cargando = true;
    try {
      const [sug, guardados] = await Promise.all([
        lastValueFrom(this.srv.sugerido(f, this.tienda)),
        lastValueFrom(this.srv.listar({ desde: f, hasta: f, tienda: this.tienda })),
      ]);
      this.sugerido = sug || {};
      this.guardado = guardados?.[0] || null;
      // Los datos del SISTEMA siempre se toman del cálculo actual (no se editan);
      // de lo guardado solo se conservan los campos manuales (HOT, detalle, observaciones).
      this.form = this.guardado
        ? { ...this.vacio(), ...this.guardado, ...this.soloSistema(this.sugerido) }
        : { ...this.vacio(), ...this.soloSistema(this.sugerido), ...this.prellenados(this.sugerido), fecha: f, tienda: this.tienda, clientes_hot: null };
      this.form.fecha = f; this.form.tienda = this.tienda;
    } catch (e: any) {
      this.aviso(e?.error?.message || 'No se pudo cargar el cierre del día.', 'error');
    } finally { this.cargando = false; }
  }

  /** Solo los campos que calcula el sistema (todo lo que no es manual). */
  private soloSistema(v: Partial<ValoresCierre>): Partial<ValoresCierre> {
    const o: any = {};
    for (const c of this.campos) if (!c.manual) o[c.k] = (v as any)?.[c.k] ?? 0;
    return o;
  }
  /** Valores iniciales (del sistema) de los campos editables pre-llenados. */
  private prellenados(v: Partial<ValoresCierre>): Partial<ValoresCierre> {
    const o: any = {};
    for (const c of this.campos) if (c.prellenado) o[c.k] = (v as any)?.[c.k] ?? 0;
    return o;
  }
  /** ¿El valor editado es distinto al que calcula el sistema? */
  difiereDelSistema(k: CampoNum): boolean {
    const s = (this.sugerido as any)?.[k]; const v = (this.form as any)[k];
    return s != null && v != null && (v as any) !== '' && Number(s) !== Number(v);
  }
  esSistema(k: CampoNum): boolean { return !this.campos.find(c => c.k === k)?.manual; }

  /** Vuelve a traer del sistema los números del día (no toca los campos manuales). */
  async actualizarSistema(): Promise<void> {
    if (!this.fecha) return;
    this.cargando = true;
    try {
      this.sugerido = (await lastValueFrom(this.srv.sugerido(this.iso(this.fecha), this.tienda))) || {};
      Object.assign(this.form, this.soloSistema(this.sugerido));
      this.aviso('Datos del sistema actualizados.');
    } catch { this.aviso('No se pudo actualizar los datos del sistema.', 'error'); }
    finally { this.cargando = false; }
  }

  get totalMkp(): number { return (Number(this.form.mkp_presupuesto) || 0) + (Number(this.form.mkp_organico) || 0); }
  ticket(c: CierreDiario): number { const u = Number(c.unidades_mes) || 0; return u ? Math.round((Number(c.monto_mes) || 0) / u * 100) / 100 : 0; }
  totalMkpDe(c: CierreDiario): number { return (Number(c.mkp_presupuesto) || 0) + (Number(c.mkp_organico) || 0); }

  get faltantes(): string[] {
    return this.campos.filter(c => this.form[c.k] === null || this.form[c.k] === undefined || (this.form[c.k] as any) === '').map(c => c.label);
  }

  async guardar(): Promise<void> {
    if (this.horaCerrada) { this.aviso(MSG_FUERA_DE_HORARIO, 'error'); return; }
    if (this.faltantes.length) { this.aviso('Falta completar: ' + this.faltantes.join(', '), 'error'); return; }
    this.cargando = true;
    try {
      const body: CierreDiario = { ...this.form, ticket_prom_mes: this.ticket(this.form), sugerido: this.sugerido };
      await lastValueFrom(this.srv.guardar(body));
      this.aviso(this.guardado ? 'Cierre actualizado.' : 'Cierre guardado. Ya puedes copiar la imagen y enviarla.');
      const l = await lastValueFrom(this.srv.listar({ desde: this.form.fecha, hasta: this.form.fecha, tienda: this.tienda }));
      this.guardado = l?.[0] || null;
    } catch (e: any) {
      this.aviso(e?.error?.message || 'No se pudo guardar el cierre.', 'error');
    } finally { this.cargando = false; }
  }

  // ───────────── Imagen / texto ─────────────
  private async canvasDe(el?: ElementRef<HTMLElement>): Promise<HTMLCanvasElement | null> {
    if (!el) return null;
    return html2canvas(el.nativeElement, { backgroundColor: null, scale: 2, useCORS: true });
  }
  async copiarImagen(hist = false): Promise<void> {
    try {
      const cv = await this.canvasDe(hist ? this.tarjetaHist : this.tarjeta);
      if (!cv) return;
      const blob: Blob = await new Promise((ok, mal) => cv.toBlob(b => b ? ok(b) : mal(new Error('sin imagen')), 'image/png'));
      const CI = (window as any).ClipboardItem;
      if (!CI || !navigator.clipboard?.write) { this.descargarBlob(blob, hist); this.aviso('Tu navegador no permite copiar imágenes: se descargó el PNG.'); return; }
      await navigator.clipboard.write([new CI({ 'image/png': blob })]);
      this.aviso('Imagen copiada: pégala en WhatsApp con Ctrl+V.');
    } catch { this.aviso('No se pudo copiar la imagen. Usa "Descargar imagen".', 'error'); }
  }
  async descargarImagen(hist = false): Promise<void> {
    const cv = await this.canvasDe(hist ? this.tarjetaHist : this.tarjeta);
    if (!cv) return;
    cv.toBlob(b => b && this.descargarBlob(b, hist), 'image/png');
  }
  private descargarBlob(b: Blob, hist: boolean): void {
    const c = hist ? this.seleccionado! : this.form;
    FileSaver.saveAs(b, `Cierre_${(c.tienda || '').replace(/\s+/g, '_')}_${c.fecha}.png`);
  }

  textoWhatsApp(c: CierreDiario): string {
    const n = (v: any) => v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('es-PE');
    const s = (v: any) => v === null || v === undefined || v === '' ? '—' : 'S/ ' + Number(v).toLocaleString('es-PE', { maximumFractionDigits: 0 });
    const lineas = [
      `*PLANTILLA DE CIERRE — ${this.nombreTienda(c.tienda).toUpperCase()}*`,
      `📅 ${this.fechaLarga(c.fecha)}`,
      '',
      `• *Número total de MKP:* ${n(this.totalMkpDe(c))}`,
      `   – MKP presupuesto: ${n(c.mkp_presupuesto)}`,
      `   – MKP orgánico: ${n(c.mkp_organico)}`,
      `• *N° de Kommos del día:* ${n(c.kommos_dia)}`,
      `• *N° de interesados del día:* ${n(c.interesados_dia)}`,
      `• *Clientes HOT del día:* ${n(c.clientes_hot)}`,
      `• *Cierre del día:* ${n(c.ventas_dia)} ventas · ${s(c.monto_dia)}`,
      `• *Avance de unidades del mes:* ${n(c.unidades_mes)} (${s(c.monto_mes)})`,
      `• *Ticket promedio mes:* ${s(this.ticket(c))}`,
    ];
    if (c.clientes_hot_detalle) lineas.push('', `🔥 *HOT:* ${c.clientes_hot_detalle}`);
    if (c.observaciones) lineas.push('', `📝 ${c.observaciones}`);
    return lineas.join('\n');
  }
  async copiarTexto(c: CierreDiario): Promise<void> {
    try { await navigator.clipboard.writeText(this.textoWhatsApp(c)); this.aviso('Texto copiado: pégalo en WhatsApp.'); }
    catch { this.aviso('No se pudo copiar el texto.', 'error'); }
  }

  // ───────────── Historial ─────────────
  async cargarHistorial(): Promise<void> {
    this.cargando = true;
    try {
      this.historial = await lastValueFrom(this.srv.listar({ desde: this.iso(this.hDesde), hasta: this.iso(this.hHasta), tienda: this.hTienda }));
      const permitidas = new Set(this.tiendas.map(t => t.id));
      this.historial = this.historial.filter(h => permitidas.has(h.tienda)).map(h => ({ ...h, mkp_total: this.totalMkpDe(h) } as any));
    } catch (e: any) {
      this.aviso(e?.error?.message || 'No se pudo cargar el historial.', 'error');
    } finally { this.cargando = false; }
  }
  verCierre(e: any): void { this.seleccionado = e?.data || null; }
  editarCierre(c: CierreDiario): void {
    const [y, m, d] = c.fecha.split('-').map(Number);
    this.fecha = new Date(y, m - 1, d); this.tienda = c.tienda;
    this.seleccionado = null; this.vista = 'registrar'; this.cargarDia();
  }
  setVista(v: Vista): void {
    this.vista = v;
    if (v === 'historial' && !this.historial.length) this.cargarHistorial();
    if (v === 'cronograma') this.cargarPush();
  }

  async exportar(): Promise<void> {
    const wb = new Workbook(); const ws = wb.addWorksheet('Cierres');
    ws.columns = [
      { header: 'Fecha', key: 'fecha', width: 12 }, { header: 'Tienda', key: 'tienda', width: 16 },
      { header: 'Total MKP', key: 'mkp_total', width: 11 }, { header: 'MKP presupuesto', key: 'mkp_presupuesto', width: 15 },
      { header: 'MKP orgánico', key: 'mkp_organico', width: 13 }, { header: 'Kommos día', key: 'kommos_dia', width: 12 },
      { header: 'Interesados día', key: 'interesados_dia', width: 14 }, { header: 'Clientes HOT', key: 'clientes_hot', width: 12 },
      { header: 'Ventas día', key: 'ventas_dia', width: 11 }, { header: 'Monto día', key: 'monto_dia', width: 13, style: { numFmt: '#,##0.00' } },
      { header: 'Unidades mes', key: 'unidades_mes', width: 13 }, { header: 'Monto mes', key: 'monto_mes', width: 14, style: { numFmt: '#,##0.00' } },
      { header: 'Ticket prom. mes', key: 'ticket_prom_mes', width: 15, style: { numFmt: '#,##0.00' } },
      { header: 'Detalle HOT', key: 'clientes_hot_detalle', width: 40 }, { header: 'Observaciones', key: 'observaciones', width: 40 },
      { header: 'Registrado por', key: 'registrado_por', width: 28 },
    ] as any;
    this.historial.forEach(h => ws.addRow({ ...h, mkp_total: this.totalMkpDe(h) }));
    const r1 = ws.getRow(1); r1.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    r1.eachCell(c => c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF10295C' } });
    const buf = await wb.xlsx.writeBuffer();
    FileSaver.saveAs(new Blob([buf]), `Cierres_Realzza_${this.iso(this.hDesde)}_${this.iso(this.hHasta)}.xlsx`);
  }

  // ───────────── Cronograma ─────────────
  estadoPush: EstadoPush = 'inactivo';
  pushOcupado = false;
  suscritos: any[] = [];
  get esAdmin(): boolean { return (this.auth.getUsuario() as any)?.rol === 'admin'; }
  async cargarPush(): Promise<void> {
    try { this.estadoPush = await this.push.estado(); } catch { /* */ }
    try { this.suscritos = await lastValueFrom(this.push.suscripciones()); } catch { this.suscritos = []; }
  }
  async activarPush(): Promise<void> {
    this.pushOcupado = true;
    try {
      this.estadoPush = await this.push.activar();
      if (this.estadoPush === 'activo') this.aviso('Avisos activados en este dispositivo.');
      else if (this.estadoPush === 'bloqueado') this.aviso('Los avisos están bloqueados en este navegador: habilítalos en los permisos del sitio.', 'error');
      this.suscritos = await lastValueFrom(this.push.suscripciones());
    } catch { this.aviso('No se pudo activar los avisos.', 'error'); }
    finally { this.pushOcupado = false; }
  }
  async desactivarPush(): Promise<void> {
    this.pushOcupado = true;
    try { await this.push.desactivar(); this.estadoPush = await this.push.estado(); this.suscritos = await lastValueFrom(this.push.suscripciones()); }
    finally { this.pushOcupado = false; }
  }
  async probarPush(): Promise<void> {
    this.pushOcupado = true;
    try { this.aviso(await this.push.probar()); } catch { this.aviso('No se pudo enviar la prueba.', 'error'); }
    finally { this.pushOcupado = false; }
  }
  dispositivo(ua: string): string {
    const u = (ua || '').toLowerCase();
    const so = /iphone|ipad/.test(u) ? 'iPhone' : /android/.test(u) ? 'Android' : /windows/.test(u) ? 'PC Windows' : /mac os/.test(u) ? 'Mac' : 'Otro';
    const nav = /edg\//.test(u) ? 'Edge' : /chrome|crios/.test(u) ? 'Chrome' : /firefox/.test(u) ? 'Firefox' : /safari/.test(u) ? 'Safari' : '';
    return nav ? `${so} · ${nav}` : so;
  }
  verRecordatorio(id: string | null): void { this.srv.abrirCronograma$.next(id); }
  get totalReportes(): number { return this.cronograma.reduce((a, c) => a + c.items.length, 0); }
}
