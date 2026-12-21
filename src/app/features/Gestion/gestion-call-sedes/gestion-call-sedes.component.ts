import { Component, inject, OnInit, ViewChild } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { lastValueFrom } from 'rxjs';
import { SheetsService } from '../../../services/service-google.service';
import { AuthService } from '../../../services/auth.service';
import { SedeConfigService } from '../../../services/sede-config.service';
import { DX_COMMON_MODULES } from '../../dx_common_modules';
import { SHARED_MATERIAL_IMPORTS } from '../../common_imports';
import { DxDataGridComponent } from 'devextreme-angular/ui/data-grid';
import { ExcelExportService } from '../../../services/excel/excel.service';

import { CargaComponent } from '../../../shared/skeleton/carga.component';
import { AvisoErrorComponent } from '../../../shared/aviso-error/aviso-error.component';

@Component({
  selector: 'app-gestion-call-sedes',
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, CargaComponent, AvisoErrorComponent],
  templateUrl: './gestion-call-sedes.component.html',
  styleUrl: './gestion-call-sedes.component.css'
})
export class GestionCallSedesComponent implements OnInit {
  private service      = inject(SheetsService);
  private excelService = inject(ExcelExportService);
  private auth         = inject(AuthService);
  private sedeCfg      = inject(SedeConfigService);

  formGestion: UntypedFormGroup;
  dataFiltrada: any[] = [];
  listData:     any[] = [];

  protected showFilterRow = true;
  protected currentFilter = 'auto';

  isLoading = false;
  errorCarga = '';

  // ── Sede (mismo criterio que control-call-sedes: perfil del login) ──
  esAdmin = false;
  sedesDisponibles: { key: string; nombre: string }[] = [];
  sedeKey = 'ferrenafe';

  // Asesores disponibles (registrados en la data de gestión de la sede)
  asesores: string[] = [];

  @ViewChild(DxDataGridComponent, { static: false }) dataGrid!: DxDataGridComponent;

  constructor(private fb: UntypedFormBuilder) {
    this.formGestion = this.fb.group({
      sede:        ['ferrenafe'],
      asesor:      [''],
      fechaInicio: [null],
      fechaFin:    [null],
    });
  }

  async ngOnInit() {
    this.configurarSedeSegunUsuario();
    await this.cargarData();
  }

  // admin / 'todas' → todas las sedes Call; usuario → solo su(s) sede(s) (zonas expandidas).
  private configurarSedeSegunUsuario() {
    const u = this.auth.getUsuario();
    const sedesU = this.auth.sedesUsuario();
    this.esAdmin = !u || u.rol === 'admin' || this.sedeCfg.incluyeTodas(sedesU);
    const todas = this.sedeCfg.getSedesCall();
    if (this.esAdmin) {
      this.sedesDisponibles = todas;
    } else {
      const fisicas = this.sedeCfg.expandirSedes(sedesU);
      this.sedesDisponibles = todas.filter(s => fisicas.includes(s.key));
      if (!this.sedesDisponibles.length) {
        const key = this.sedeCfg.normalizar(u!.sede);
        this.sedesDisponibles = [{ key, nombre: this.sedeCfg.getConfig(u!.sede)?.nombre ?? u!.sede }];
      }
    }
    this.sedeKey = this.sedesDisponibles[0]?.key ?? 'ferrenafe';
    this.formGestion.patchValue({ sede: this.sedeKey }, { emitEvent: false });
  }

  /** Hay que mostrar el combo de sede: admin o usuario con varias sedes. */
  get eligeSede(): boolean { return this.esAdmin || this.sedesDisponibles.length > 1; }

  get sedeNombre(): string {
    return this.sedeCfg.getConfig(this.sedeKey)?.nombre ?? this.sedeKey;
  }

  // Filas de la sede seleccionada (columna SEDE de la BD, sin importar mayúsculas/tildes)
  // y con asesor (las filas compartidas de otro asesor llegan sin asesor ni sede).
  private filasDeSede(): any[] {
    return this.listData.filter(r =>
      this.sedeCfg.normalizar(r['SEDE'] ?? '') === this.sedeKey && (r['ASESOR'] ?? '').toString().trim() !== '');
  }

  // Lista de asesores disponibles = distintos asesores en la data de la sede
  private actualizarAsesoresDisponibles(): void {
    this.asesores = Array.from(
      new Set(this.filasDeSede().map(r => (r['ASESOR'] ?? '').toString().trim()))
    ).filter(a => a).sort();
  }

  onSedeChange(e: any) {
    const key = e?.value ?? this.formGestion.value.sede;
    if (!key || key === this.sedeKey) return;
    this.sedeKey = key;
    this.formGestion.patchValue({ asesor: '' }, { emitEvent: false });
    this.actualizarAsesoresDisponibles();
    this.aplicarFiltros();
  }

  async cargarData(): Promise<void> {
    this.isLoading = true;
    this.errorCarga = '';
    try {
      // Gestión de sedes Call desde la BD (tabla gestion_call_sedes: hoja migrada + app).
      this.listData = await lastValueFrom(this.service.getCallSedesDB());
      this.actualizarAsesoresDisponibles();
      this.aplicarFiltros();
    } catch (e) {
      console.error('Error al cargar datos de gestión de sedes:', e);
      this.listData = [];
      this.dataFiltrada = [];
      this.asesores = [];
      this.errorCarga = 'No se pudo cargar la gestión de sedes. Revisa tu conexión e inténtalo de nuevo.';
    } finally {
      this.isLoading = false;
    }
  }

  aplicarFiltros(): void {
    const { asesor, fechaInicio, fechaFin } = this.formGestion.value;

    // 0) Acotar a la sede seleccionada + mapear 'asesor'
    let filtrados = this.filasDeSede().map(r => ({ ...r, asesor: (r['ASESOR'] ?? '').toString().trim() }));

    // 1) Por rango de fechas (opcional)
    if (fechaInicio && fechaFin) {
      const desde = new Date(fechaInicio); desde.setHours(0, 0, 0, 0);
      const hasta = new Date(fechaFin);    hasta.setHours(23, 59, 59, 999);
      filtrados = filtrados.filter(r => {
        const f = this.parseMarcaTemporal(r['Marca temporal']);
        return f ? f >= desde && f <= hasta : false;
      });
    }

    // 2) Por asesor (opcional)
    if (asesor) {
      filtrados = filtrados.filter(r => r.asesor.toUpperCase() === asesor.trim().toUpperCase());
    }

    this.dataFiltrada = filtrados;
  }

  onAsesorChanged(event: any): void {
    this.formGestion.patchValue({ asesor: event.value }, { emitEvent: false });
    this.aplicarFiltros();
  }

  /** Botón Actualizar: vuelve a leer la BD (antes solo re-filtraba lo ya cargado). */
  async filtrarPorFecha(): Promise<void> {
    await this.cargarData();
  }

  exportar(): void {
    if (this.dataGrid) this.excelService.exportarDesdeGrid(`gestion-call-${this.sedeKey}`, this.dataGrid);
  }

  onCellPrepared(e: any) {
    if (e.rowType === 'header') {
      e.cellElement.style.padding         = '8px';
      e.cellElement.style.backgroundColor = '#293964';
      e.cellElement.style.color           = 'white';
      e.cellElement.style.textAlign       = 'center';
      e.cellElement.style.fontWeight      = 'bold';
      e.cellElement.style.whiteSpace      = 'normal';
      e.cellElement.style.height          = 'auto';
      e.cellElement.style.border          = '1.5px solid black';
    }
  }

  private parseMarcaTemporal(texto: string): Date | null {
    if (!texto || typeof texto !== 'string') return null;
    const regex = /(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM|am|pm)?)?/;
    const match = texto.match(regex);
    if (!match) return null;

    let day    = parseInt(match[1], 10);
    let month  = parseInt(match[2], 10) - 1;
    const year = parseInt(match[3], 10);
    let hour   = match[4] ? parseInt(match[4], 10) : 0;
    const min  = match[5] ? parseInt(match[5], 10) : 0;
    const sec  = match[6] ? parseInt(match[6], 10) : 0;
    const ampm = match[7]?.toUpperCase() ?? null;

    if (ampm === 'PM' && hour < 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;
    if (isNaN(day) || isNaN(month) || isNaN(year)) return null;

    const d = new Date(year, month, day, hour, min, sec, 0);
    return isNaN(d.getTime()) ? null : d;
  }
}
