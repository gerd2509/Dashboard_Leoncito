import { Component, ElementRef, inject, OnInit, ViewChild } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { lastValueFrom } from 'rxjs';
import { SheetsService } from '../../services/service-google.service';
import { DX_COMMON_MODULES } from '../dx_common_modules';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { DxDataGridComponent } from 'devextreme-angular/ui/data-grid';
import { ExcelExportService } from '../../services/excel/excel.service';
import { AuthService } from '../../services/auth.service';
import { SedeConfigService } from '../../services/sede-config.service';
import { CargaComponent } from '../../shared/skeleton/carga.component';

interface ResumenSede {
  key: string; nombre: string; color: string;
  llamadas: number; cartas: number; contacto: number; gestiones: number;
  marketplace: number; derivaciones: number;
}
// Resumen por asesor (contacto / no contacto / total) — estilo tabla KOMMO.
interface ResumenAsesor { nombre: string; contacto: number; noContacto: number; total: number; }
// Política FEM: conteo por sede (SIEMPRE todas, no depende de la sede elegida en el
// combo) + el registro puntual (solo se arma cuando se está viendo UNA sede).
interface ResumenFEM { key: string; nombre: string; color: string; total: number; }
interface RegistroFEM { fecha: any; dni: string; asesor: string; rama: string; detalle: string; celular: string; }

@Component({
  selector: 'app-cierre-gestion-sedes',
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, CargaComponent],
  templateUrl: './cierre-gestion-sedes.component.html',
  styleUrl: './cierre-gestion-sedes.component.css'
})
export class CierreGestionSedesComponent implements OnInit {
  protected service      = inject(SheetsService);
  protected excelService = inject(ExcelExportService);
  protected auth         = inject(AuthService);
  protected sedeConfig   = inject(SedeConfigService);

  form: UntypedFormGroup;
  isLoading = false;

  // Combo de sede: admin ve "Todas" + todas las sedes; usuario de sede queda fijo a la suya.
  sedesDisponibles: { key: string; nombre: string }[] = [];
  bloquearSede = false;
  esAdmin = false;

  // Datos crudos (del rango) y filtrados por sede seleccionada.
  private rawGestion:  any[] = [];
  private rawMarket:   any[] = [];
  private rawDeriv:    any[] = [];
  /** Registros Política FEM de TODAS las sedes del rango (el gráfico siempre las compara). */
  private rawFem:      any[] = [];
  error = '';
  private turno = 0;   // si cambian de sede mientras carga, gana la última petición
  llamadasCartas: any[] = [];
  market:         any[] = [];
  derivaciones:   any[] = [];

  // KPIs de la sede/vista actual.
  kpi = { llamadas: 0, cartas: 0, contacto: 0, gestiones: 0, contactabilidad: 0, marketplace: 0, derivaciones: 0 };
  // Resumen por sede (solo cuando se ve "Todas").
  resumenSedes: ResumenSede[] = [];
  // Política FEM: resumen por sede (siempre, a simple vista) + detalle de registros
  // (solo al entrar a una sede puntual).
  resumenFEM: ResumenFEM[] = [];
  totalFEM = 0;
  registrosFEM: RegistroFEM[] = [];

  // Resúmenes por asesor (solo cuando se ve UNA sede) — estilo imagen KOMMO.
  resumenLlam: ResumenAsesor[] = [];  // Llamadas (contacto/no contacto)
  resumenCart: ResumenAsesor[] = [];  // Cartas (contacto/no contacto)
  resumenMP: ResumenAsesor[] = [];    // Market Place
  resumenDV: ResumenAsesor[] = [];    // Derivaciones (solo total)
  totLlam = { contacto: 0, noContacto: 0, total: 0 };
  totCart = { contacto: 0, noContacto: 0, total: 0 };
  totMP = { contacto: 0, noContacto: 0, total: 0 };
  totDV = 0;

  mostrarDetalle = false;   // el detalle (grillas grandes) arranca colapsado
  toggleDetalle(): void { this.mostrarDetalle = !this.mostrarDetalle; }

  @ViewChild('cgsScroll') cgsScroll?: ElementRef<HTMLElement>;
  @ViewChild('gridLC') gridLC!: DxDataGridComponent;
  @ViewChild('gridMP') gridMP!: DxDataGridComponent;
  @ViewChild('gridDV') gridDV!: DxDataGridComponent;

  private readonly coloresSede: Record<string, string> = {
    motupe: '#1565C0', olmos: '#00695C', ferrenafe: '#6A1B9A', jayanca: '#E65100',
    mochumi: '#2E7D32', morrope: '#AD1457', lambayeque: '#283593', oyotun: '#558B2F',
    cayalti: '#00838F', chongoyape: '#4E342E',
  };

  constructor(private fb: UntypedFormBuilder) {
    // Por defecto la data mostrada es la de HOY (desde = hasta = hoy).
    this.form = this.fb.group({
      sede:        ['todas'],
      fechaInicio: [new Date()],
      fechaFin:    [new Date()],
    });
  }

  async ngOnInit() {
    const u = this.auth.getUsuario();
    this.esAdmin = !u || u.rol === 'admin' || ['todas', 'call'].includes((u.sede || '').toLowerCase());

    if (this.esAdmin) {
      this.sedesDisponibles = [{ key: 'todas', nombre: 'Todas las sedes' }, ...this.sedeConfig.getSedesConGestionCall()];
      this.form.patchValue({ sede: 'todas' });
    } else {
      const cfg = this.sedeConfig.getConfig(u!.sede);
      const key = this.sedeConfig.normalizar(u!.sede);
      this.sedesDisponibles = cfg ? [{ key, nombre: cfg.nombre }] : [];
      this.bloquearSede = true;
      this.form.patchValue({ sede: key });
    }

    await this.cargar();
  }

  // ── Título dinámico: "Cierre Gestión Sedes" / "Cierre Gestión Lambayeque" ──
  get titulo(): string {
    const sede = this.form.value.sede;
    if (!sede || sede === 'todas') return 'Cierre Gestión Sedes';
    const cfg = this.sedeConfig.getConfig(sede);
    return `Cierre Gestión ${cfg?.nombre ?? sede}`;
  }
  get colorActual(): string {
    const sede = this.form.value.sede;
    if (!sede || sede === 'todas') return '#1A5FAD';
    return this.coloresSede[this.sedeConfig.normalizar(sede)] || '#1A5FAD';
  }
  colorSede(key: string): string { return this.coloresSede[key] || '#1A5FAD'; }
  get esVistaSede(): boolean { const s = this.form.value.sede; return !!s && s !== 'todas'; }

  private rango() {
    const { fechaInicio, fechaFin } = this.form.value;
    return { desde: fechaInicio ? new Date(fechaInicio) : undefined, hasta: fechaFin ? new Date(fechaFin) : undefined };
  }

  async cargar(): Promise<void> {
    const turno = ++this.turno;
    this.isLoading = true;
    this.error = '';
    try {
      const r = this.rango();
      const unaSede = this.esVistaSede;
      const [g, m, d, fem] = await Promise.all([
        // Con una sede elegida, el servidor manda solo esa sede (antes, todas).
        lastValueFrom(this.service.getGestionSedesDB({ ...r, sedekeys: this.esVistaSede ? [this.sedeConfig.normalizar(this.form.value.sede)] : [] })),
        lastValueFrom(this.service.getCallSedesDB(r)),
        lastValueFrom(this.service.getDerivacionesDB(r)),
        unaSede && !this.bloquearSede ? lastValueFrom(this.service.getGestionSedesDB({ ...r, soloFem: true })) : null,
      ]);
      if (turno !== this.turno) return;
      this.rawGestion = g || [];
      this.rawMarket  = m || [];
      this.rawDeriv   = d || [];
      this.rawFem     = fem || this.rawGestion;
      this.aplicar();
    } catch (e) {
      console.error('Error al cargar Cierre Gestión Sedes:', e);
      if (turno !== this.turno) return;
      this.error = 'No se pudo cargar la gestión de sedes. Revisa tu conexión y vuelve a intentar.';
      this.rawGestion = this.rawMarket = this.rawDeriv = this.rawFem = [];
      this.aplicar();
    } finally {
      if (turno === this.turno) this.isLoading = false;
      // El DOM recién se arma/reordena con la data nueva (secciones que aparecen o
      // desaparecen arriba): el navegador a veces "ancla" el scroll a algo que ya no
      // está en su lugar y deja el contenedor desplazado — se ve como si el título y
      // la fila de arriba de las tarjetas quedaran cortados. Se fuerza arriba del todo
      // una vez que Angular terminó de pintar.
      setTimeout(() => { if (this.cgsScroll) this.cgsScroll.nativeElement.scrollTop = 0; });
    }
  }

  onSedeChanged(): void { this.cargar(); }   // la gestión se pide por sede al servidor

  private esContacto(resultado: any): boolean {
    const r = (resultado || '').toString().toUpperCase();
    return r.includes('CONTACTO') && !r.includes('NO CONTACTO');
  }
  private esLlamada(tipo: any): boolean { return (tipo || '').toString().toUpperCase().includes('LLAMADA'); }
  private esCarta(tipo: any):   boolean { return (tipo || '').toString().toUpperCase().includes('CARTA'); }
  /** Política FEM puede venir del motivo de Contacto o del de No Contacto (el mismo
   *  motivo está en ambas listas del formulario). Comparación sin tildes/mayúsculas:
   *  nuestra app guarda "Política FEM", pero el formulario de las OTRAS sedes (que es
   *  de donde viene todo el dato real hasta ahora) lo guarda como "Politica FEM", sin
   *  tilde — si se compara exacto, nunca calza y el panel queda vacío. */
  private esMotivoFEM(v: any): boolean {
    const s = (v || '').toString().trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return s === 'POLITICA FEM';
  }
  private motivoPoliticaFEM(r: any): 'Contacto' | 'No Contacto' | null {
    if (this.esMotivoFEM(r['MOTIVOS "CONTACTO EN LA GESTION"'])) return 'Contacto';
    if (this.esMotivoFEM(r['MOTIVOS "NO CONTACTO EN LA GESTION"'])) return 'No Contacto';
    return null;
  }

  private aplicar(): void {
    const sedeKey = this.form.value.sede;
    const todas = !sedeKey || sedeKey === 'todas';

    const filtra = (rows: any[], campo: string) =>
      todas ? rows : rows.filter(r => this.sedeConfig.normalizar(r[campo]) === sedeKey);

    this.llamadasCartas = filtra(this.rawGestion, 'TIENDA SEDE');
    this.market         = filtra(this.rawMarket,  'SEDE');
    this.derivaciones   = filtra(this.rawDeriv,   'sede');

    // KPIs de la vista actual.
    const llam = this.llamadasCartas.filter(r => this.esLlamada(r['TIPO DE GESTION'])).length;
    const cart = this.llamadasCartas.filter(r => this.esCarta(r['TIPO DE GESTION'])).length;
    const cont = this.llamadasCartas.filter(r => this.esContacto(r['RESULTADO DE GESTION'])).length;
    const tot  = this.llamadasCartas.length;
    this.kpi = {
      llamadas: llam, cartas: cart, contacto: cont, gestiones: tot,
      contactabilidad: tot ? Math.round((cont / tot) * 100) : 0,
      marketplace: this.market.length, derivaciones: this.derivaciones.length,
    };

    // Resumen coloreado por sede (solo en la vista "Todas").
    this.resumenSedes = todas ? this.construirResumen() : [];

    // Política FEM — resumen por sede SIEMPRE (no depende de qué sede esté elegida
    // en el combo, se arma del rango completo sin filtrar) para tenerlo a simple
    // vista; el detalle de registros solo cuando se está viendo UNA sede puntual.
    this.resumenFEM = this.construirResumenFEM();
    this.totalFEM = this.resumenFEM.reduce((s, r) => s + r.total, 0);
    this.registrosFEM = todas ? [] : this.llamadasCartas
      .filter(r => this.motivoPoliticaFEM(r))
      .map(r => ({
        fecha: r['Marca temporal'], dni: r['DNI CLIENTE'], asesor: r['ASESOR'],
        rama: this.motivoPoliticaFEM(r)!,
        detalle: r['DETALLE(COMENTARIO) POLITICA FEM'] || '',
        celular: r['CELULAR GESTIONADO'] || '',
      }));

    // Resúmenes por asesor (solo al ver UNA sede). Llamadas y Cartas van SEPARADAS.
    if (todas) {
      this.resumenLlam = this.resumenCart = this.resumenMP = this.resumenDV = [];
      this.totLlam = this.totCart = this.totMP = { contacto: 0, noContacto: 0, total: 0 }; this.totDV = 0;
    } else {
      const llam = this.llamadasCartas.filter(r => this.esLlamada(r['TIPO DE GESTION']));
      const cart = this.llamadasCartas.filter(r => this.esCarta(r['TIPO DE GESTION']));
      this.resumenLlam = this.agruparPorAsesor(llam, 'ASESOR', 'RESULTADO DE GESTION');
      this.resumenCart = this.agruparPorAsesor(cart, 'ASESOR', 'RESULTADO DE GESTION');
      this.resumenMP   = this.agruparPorAsesor(this.market, 'ASESOR', 'ESTADO DE GESTIÓN');
      this.resumenDV   = this.agruparPorAsesor(this.derivaciones, 'asesor', null);
      this.totLlam = this.sumar(this.resumenLlam);
      this.totCart = this.sumar(this.resumenCart);
      this.totMP   = this.sumar(this.resumenMP);
      this.totDV   = this.resumenDV.reduce((s, r) => s + r.total, 0);
    }
  }

  /** Vuelve a la vista Global (Todas). Disponible solo si el usuario no está fijo a una sede. */
  volverGlobal(): void {
    if (this.bloquearSede) return;
    this.form.patchValue({ sede: 'todas' });
    this.aplicar();
  }

  /** Solo el primer nombre (los rosters son "APELLIDO APELLIDO NOMBRE ..."). */
  private primerNombre(full: any): string {
    const t = (full || '').toString().trim().split(/\s+/).filter(Boolean);
    if (t.length >= 3) return t[2];            // 2 apellidos + nombre → el 3º token
    return t[t.length - 1] || (full || '').toString();
  }

  /** Agrupa filas por asesor → { contacto, noContacto, total }. Si `campoResultado`
   *  es null (derivaciones), solo cuenta el total. Muestra el primer nombre. */
  private agruparPorAsesor(rows: any[], campoAsesor: string, campoResultado: string | null): ResumenAsesor[] {
    const map = new Map<string, ResumenAsesor>();
    for (const r of rows) {
      const full = (r[campoAsesor] || '').toString().trim();
      if (!full) continue;
      let a = map.get(full);
      if (!a) { a = { nombre: this.primerNombre(full), contacto: 0, noContacto: 0, total: 0 }; map.set(full, a); }
      a.total++;
      if (campoResultado) {
        if (this.esContacto(r[campoResultado])) a.contacto++; else a.noContacto++;
      }
    }
    return [...map.values()].sort((x, y) => y.total - x.total);
  }

  private sumar(rows: ResumenAsesor[]) {
    return rows.reduce((s, r) => ({
      contacto: s.contacto + r.contacto, noContacto: s.noContacto + r.noContacto, total: s.total + r.total,
    }), { contacto: 0, noContacto: 0, total: 0 });
  }

  private construirResumen(): ResumenSede[] {
    const norm = (s: any) => this.sedeConfig.normalizar(s);
    const map = new Map<string, ResumenSede>();
    const get = (key: string): ResumenSede => {
      if (!map.has(key)) {
        const cfg = this.sedeConfig.getConfig(key);
        map.set(key, {
          key, nombre: cfg?.nombre ?? key, color: this.colorSede(key),
          llamadas: 0, cartas: 0, contacto: 0, gestiones: 0, marketplace: 0, derivaciones: 0,
        });
      }
      return map.get(key)!;
    };
    for (const r of this.rawGestion) {
      const s = get(norm(r['TIENDA SEDE'])); s.gestiones++;
      if (this.esLlamada(r['TIPO DE GESTION'])) s.llamadas++;
      if (this.esCarta(r['TIPO DE GESTION']))   s.cartas++;
      if (this.esContacto(r['RESULTADO DE GESTION'])) s.contacto++;
    }
    for (const r of this.rawMarket) get(norm(r['SEDE'])).marketplace++;
    for (const r of this.rawDeriv)  get(norm(r['sede'])).derivaciones++;
    return [...map.values()]
      .filter(s => s.key && (s.gestiones || s.marketplace || s.derivaciones))
      .sort((a, b) => (b.gestiones + b.marketplace + b.derivaciones) - (a.gestiones + a.marketplace + a.derivaciones));
  }

  contactabilidadSede(s: ResumenSede): number {
    return s.gestiones ? Math.round((s.contacto / s.gestiones) * 100) : 0;
  }

  /** Conteo de registros con motivo "Política FEM" por sede, SIEMPRE sobre el rango
   *  completo (this.rawFem, sin filtrar por la sede elegida en el combo) — para
   *  que el gráfico comparativo esté visible sin tener que entrar a cada sede. */
  private construirResumenFEM(): ResumenFEM[] {
    const norm = (s: any) => this.sedeConfig.normalizar(s);
    const map = new Map<string, ResumenFEM>();
    for (const r of this.rawFem) {
      if (!this.motivoPoliticaFEM(r)) continue;
      const key = norm(r['TIENDA SEDE']);
      if (!key) continue;
      let s = map.get(key);
      if (!s) {
        const cfg = this.sedeConfig.getConfig(key);
        s = { key, nombre: cfg?.nombre ?? key, color: this.colorSede(key), total: 0 };
        map.set(key, s);
      }
      s.total++;
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }

  // Color por sede en el gráfico de Política FEM (misma paleta que el resto del módulo).
  customizeFEMPoint = (pointInfo: any) => {
    const s = this.resumenFEM.find(x => x.nombre === pointInfo.argument);
    return { color: s?.color || '#1A5FAD' };
  };
  customizeFEMTooltip = (arg: any) => ({ text: `${arg.argumentText}: ${arg.value} registro(s)` });

  // Al hacer clic en una tarjeta de sede del resumen → filtra a esa sede.
  verSede(key: string): void {
    this.form.patchValue({ sede: key });
    this.aplicar();
  }

  exportarLC(): void { if (this.gridLC) this.excelService.exportarDesdeGrid('llamadas-cartas', this.gridLC); }
  exportarMP(): void { if (this.gridMP) this.excelService.exportarDesdeGrid('market-place', this.gridMP); }
  exportarDV(): void { if (this.gridDV) this.excelService.exportarDesdeGrid('derivaciones', this.gridDV); }

  onCellPrepared(e: any) {
    if (e.rowType === 'header') {
      e.cellElement.style.padding         = '8px';
      e.cellElement.style.backgroundColor = '#293964';
      e.cellElement.style.color           = 'white';
      e.cellElement.style.textAlign       = 'center';
      e.cellElement.style.fontWeight      = 'bold';
      e.cellElement.style.whiteSpace      = 'normal';
      e.cellElement.style.height          = 'auto';
    }
  }
}
