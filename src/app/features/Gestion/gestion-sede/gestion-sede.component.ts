import { Component, inject, OnInit, ViewChild } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { lastValueFrom } from 'rxjs';
import { SheetsService } from '../../../services/service-google.service';
import { DX_COMMON_MODULES } from '../../dx_common_modules';
import { SHARED_MATERIAL_IMPORTS } from '../../common_imports';
import { DxDataGridComponent } from 'devextreme-angular/ui/data-grid';
import { ExcelExportService } from '../../../services/excel/excel.service';
import { AuthService } from '../../../services/auth.service';
import { SedeConfigService } from '../../../services/sede-config.service';
import { CapSedesService } from '../../../services/cap-sedes.service';
import { AvisoErrorComponent } from '../../../shared/aviso-error/aviso-error.component';

import { CargaComponent } from '../../../shared/skeleton/carga.component';

@Component({
  selector: 'app-gestion-sede',
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, CargaComponent, AvisoErrorComponent],
  templateUrl: './gestion-sede.component.html',
  styleUrl: './gestion-sede.component.css'
})
export class GestionSedeComponent implements OnInit {
  protected service      = inject(SheetsService);
  protected excelService = inject(ExcelExportService);
  protected auth         = inject(AuthService);
  protected sedeConfig   = inject(SedeConfigService);
  private cap            = inject(CapSedesService);

  formGestion: UntypedFormGroup;
  dataFiltrada: any[] = [];
  listData:     any[] = [];

  protected showFilterRow = true;
  protected currentFilter = 'auto';

  isLoading = false;
  errorCarga = '';
  private capPorSede: Record<string, string[]> = {};   // vendedores ACTIVOS del CAP por sede

  // Combos
  sedesDisponibles: { key: string; nombre: string }[] = [];
  asesores: string[] = [];
  bloquearSede = false;   // true para jefes de tienda (1 sola sede)

  @ViewChild(DxDataGridComponent, { static: false }) dataGrid!: DxDataGridComponent;

  constructor(private fb: UntypedFormBuilder) {
    this.formGestion = this.fb.group({
      sedes:       [[] as string[]],
      asesor:      [''],
      fechaInicio: [null],
      fechaFin:    [null],
    });
  }

  async ngOnInit() {
    // Determinar sedes disponibles según el usuario
    const u = this.auth.getUsuario();
    const sedesU = this.auth.sedesUsuario();
    const esGlobal = !u || u.rol === 'admin' || this.sedeConfig.incluyeTodas(sedesU);

    if (esGlobal) {
      this.sedesDisponibles = this.sedeConfig.getSedesConGestionCall();
    } else {
      // Una o varias sedes/zonas asignadas (las zonas se expanden a sus sedes).
      const fisicas = this.sedeConfig.expandirSedes(sedesU);
      this.sedesDisponibles = this.sedeConfig.getSedesConGestionCall().filter(s => fisicas.includes(s.key));
      this.bloquearSede = this.sedesDisponibles.length <= 1;
    }
    await this.cargarCap();

    // Sede inicial = primera disponible
    const sedesIniciales = this.sedesDisponibles[0] ? [this.sedesDisponibles[0].key] : [];
    this.formGestion.patchValue({ sedes: sedesIniciales });
    this.actualizarComboAsesores(sedesIniciales);

    // Rango por defecto = mes actual. Antes se pedía TODA la tabla `gestion` (cientos de
    // miles de filas, crece a diario) y se filtraba en el navegador → tumbaba el backend
    // por "heap out of memory". Ahora siempre se pide un rango acotado al servidor.
    const hoy = new Date();
    const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
    this.formGestion.patchValue({ fechaInicio: inicioMes, fechaFin: hoy });

    await this.cargarData();
  }

  async cargarData(): Promise<void> {
    this.isLoading = true;
    this.errorCarga = '';
    try {
      const { fechaInicio, fechaFin } = this.formGestion.value;
      const desde = fechaInicio || new Date(new Date().getFullYear(), new Date().getMonth(), 1);
      const hasta = fechaFin || new Date();
      // Fuente única = BD (tabla gestion), ya mapeada a la forma del sheet (+ id + ASESOR).
      // Solo las sedes elegidas (filtra el servidor; antes se bajaban todas las sedes).
      const sedekeys: string[] = (this.formGestion.value.sedes || [])
        .map((k: string) => this.sedeConfig.normalizar(this.sedeConfig.getConfig(k)?.valorSede || k));
      this.listData = await lastValueFrom(this.service.getGestionSedesDB({ desde, hasta, sedekeys }));
      this.actualizarComboAsesores(this.formGestion.value.sedes || []);
      this.aplicarFiltros();
    } catch (e) {
      console.error('Error al cargar datos de sedes:', e);
      this.listData = [];
      this.dataFiltrada = [];
      this.errorCarga = 'No se pudo cargar la gestión de sedes. Revisa tu conexión e inténtalo de nuevo.';
    } finally {
      this.isLoading = false;
    }
  }

  // ── Editar / eliminar registros del grid (persisten en la BD) ──
  onRowUpdated(e: any): void {
    const id = e?.key ?? e?.data?.id;
    if (!id) return;
    this.service.updateGestionSede(id, e.data).subscribe({
      // Sincroniza el arreglo maestro para que el cambio no se pierda al re-filtrar.
      next: () => {
        const i = this.listData.findIndex(r => String(r.id) === String(id));
        if (i >= 0) this.listData[i] = { ...this.listData[i], ...e.data };
      },
      error: () => { alert('No se pudo guardar el cambio; se recargará la información.'); this.cargarData(); },
    });
  }
  onRowRemoved(e: any): void {
    const id = e?.key ?? e?.data?.id;
    if (!id) return;
    this.service.deleteGestionSede(id).subscribe({
      // Quita la fila también de `listData` (el grid solo mutó la vista `dataFiltrada`).
      // Sin esto la fila reaparecía al re-filtrar/Actualizar aunque ya estaba borrada en BD.
      next: () => { this.listData = this.listData.filter(r => String(r.id) !== String(id)); },
      error: () => { alert('No se pudo eliminar; se recargará la información.'); this.cargarData(); },
    });
  }

  aplicarFiltros(): void {
    const { sedes, asesor, fechaInicio, fechaFin } = this.formGestion.value;
    let filtrados = [...this.listData];

    // 1) Por sede (una o varias)
    if (sedes && sedes.length) {
      const valores: string[] = sedes
        .map((k: string) => this.sedeConfig.getConfig(k)?.valorSede)
        .filter((v: string | undefined): v is string => !!v);
      if (valores.length) {
        filtrados = filtrados.filter(r => valores.some(v => this.sedeConfig.mismaSede(r['TIENDA SEDE'], v)));
      }
    }

    // 2) Por rango de fechas (opcional)
    if (fechaInicio && fechaFin) {
      const desde = new Date(fechaInicio); desde.setHours(0, 0, 0, 0);
      const hasta = new Date(fechaFin);    hasta.setHours(23, 59, 59, 999);
      filtrados = filtrados.filter(r => {
        const f = this.parseMarcaTemporal(r['Marca temporal']);
        return f ? f >= desde && f <= hasta : false;
      });
    }

    // 3) Por asesor (opcional)
    if (asesor) {
      filtrados = filtrados.filter(r =>
        (r['ASESOR'] || '').toString().trim().toUpperCase() === asesor.trim().toUpperCase()
      );
    }

    this.dataFiltrada = filtrados;
  }

  onSedeChanged(event: any): void {
    const sedes: string[] = event.value || [];
    this.actualizarComboAsesores(sedes);
    this.formGestion.patchValue({ asesor: '' });
    this.cargarData();   // vuelve a pedir solo las sedes elegidas
  }

  onAsesorChanged(event: any): void {
    this.formGestion.patchValue({ asesor: event.value });
    this.aplicarFiltros();
  }

  /** Cambió el rango de fecha: se vuelve a pedir al servidor (no se filtra en el navegador
   *  sobre datos ya cargados, porque `listData` solo trae el rango pedido anteriormente). */
  filtrarPorFecha(): void {
    this.cargarData();
  }

  /** Vendedores ACTIVOS del CAP de las sedes del usuario (si el CAP falla, solo los de la data). */
  private async cargarCap(): Promise<void> {
    const out: Record<string, string[]> = {};
    await Promise.all(this.sedesDisponibles.map(async s => {
      out[s.key] = await this.cap.vendedoresActivos(s.key).catch(() => [] as string[]);
    }));
    this.capPorSede = out;
  }

  // Combo de asesor = vendedores activos del CAP + quien aparezca en lo cargado (así salen
  // también los que ya renunciaron pero tienen gestiones en el rango).
  private actualizarComboAsesores(sedeKeys: string[]): void {
    const set = new Set<string>();
    for (const k of sedeKeys) (this.capPorSede[k] || []).forEach(a => set.add(a.trim().toUpperCase()));
    this.listData.forEach(r => { const a = (r['ASESOR'] || '').toString().trim().toUpperCase(); if (a) set.add(a); });
    this.asesores = Array.from(set).sort();
  }

  exportar(): void {
    if (this.dataGrid) this.excelService.exportarDesdeGrid('gestion-sedes', this.dataGrid);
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
