import { Component, inject, OnInit, ViewChild } from '@angular/core';
import { SHARED_MATERIAL_IMPORTS } from '../../common_imports';
import { DX_COMMON_MODULES } from '../../dx_common_modules';
import { AuthService } from '../../../services/auth.service';
import { GestionKommoService, GestionKommo } from '../../../services/gestion-kommo.service';
import { ExcelExportService } from '../../../services/excel/excel.service';
import { canalDeUsuario, sedeRealzzaDeUsuario, Canal } from '../../../shared/canal-usuario';

// Filtro de este módulo: canal (Leoncito/Realzza) + tienda dentro de Realzza.
// 'REALZZA' sola = Chiclayo (histórico); las otras 2, explícitas.
type TiendaFiltro = '' | 'LEONCITO' | 'REALZZA' | 'REALZZA PIURA' | 'REALZZA LIMA';
import { DxDataGridComponent } from 'devextreme-angular/ui/data-grid';
import { custom } from 'devextreme/ui/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { LoadingOverlayComponent } from '../../../shared/loading-overlay/loading-overlay.component';

/**
 * Gestión Kommo — vista de las gestiones KOMMO desde la BD (tabla gestion_kommo),
 * con EDICIÓN y eliminación. Reemplaza la lectura del Google Sheet. Acotada por
 * rol: Call ve solo Leoncito, Realzza solo Realzza, admin ve todo (con toggle).
 * El REGISTRO de nuevas gestiones está en el módulo Registro KOMMO.
 */
@Component({
  selector: 'app-gestion-kommo',
  standalone: true,
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, LoadingOverlayComponent],
  templateUrl: './gestion-kommo.component.html',
  styleUrl: './gestion-kommo.component.css',
})
export class GestionKommoComponent implements OnInit {
  /** Vacío o puros ceros (00000000) = el cliente no dio el dato. */
  readonly txtDni = (c: any) => (/[1-9]/.test(String(c.value ?? '')) ? c.valueText : 'SIN DNI');
  readonly txtCel = (c: any) => (/[1-9]/.test(String(c.value ?? '')) ? c.valueText : 'SIN CELULAR');
  private auth = inject(AuthService);
  private srv = inject(GestionKommoService);
  private excelService = inject(ExcelExportService);
  private snack = inject(MatSnackBar);

  @ViewChild(DxDataGridComponent, { static: false }) dataGrid!: DxDataGridComponent;

  // Gating por rol.
  readonly scope = canalDeUsuario(this.auth.getUsuario());   // '' (admin) | LEONCITO | REALZZA
  // Para un no-admin de Realzza, su propia tienda (Chiclayo/Piura/Lima) — se le fija el
  // filtro de sede automáticamente, no la elige. No aplica a Leoncito (no tiene tiendas).
  readonly tiendaPropia: TiendaFiltro = this.scope === 'REALZZA'
    ? (sedeRealzzaDeUsuario(this.auth.getUsuario()) as TiendaFiltro) : '';
  get tiendaPropiaLabel(): string {
    if (this.tiendaPropia === 'REALZZA PIURA') return 'Realzza Piura';
    if (this.tiendaPropia === 'REALZZA LIMA') return 'Realzza Lima';
    return 'Realzza';
  }
  get esAdmin(): boolean { return this.scope === ''; }
  filtroTienda: TiendaFiltro = '';

  isLoading = false;
  registros: GestionKommo[] = [];

  // Filtro por rango de fechas (por marca_temporal), como en las demás gestiones.
  desde: Date | null = null;
  hasta: Date | null = null;

  ngOnInit(): void {
    // no-admin arranca fijo: Leoncito en su canal, Realzza en su propia tienda.
    this.filtroTienda = this.scope === 'REALZZA' ? (this.tiendaPropia || 'REALZZA') : (this.scope || '');
    this.cargar();
  }

  private get canalEfectivo(): '' | Canal {
    if (this.scope) return this.scope;
    const t = this.filtroTienda;
    return (t === 'REALZZA' || t === 'REALZZA PIURA' || t === 'REALZZA LIMA') ? 'REALZZA' : (t as '' | Canal);
  }
  /** Tienda Realzza a filtrar (vacío = no aplica, p. ej. en Leoncito o "Todos"). */
  private get sedeEfectiva(): string {
    const t = this.scope === 'REALZZA' ? (this.tiendaPropia || 'REALZZA') : this.filtroTienda;
    return (t === 'REALZZA' || t === 'REALZZA PIURA' || t === 'REALZZA LIMA') ? t : '';
  }

  setFiltroTienda(t: TiendaFiltro): void {
    if (!this.esAdmin) return;   // solo admin cambia el filtro
    this.filtroTienda = t;
    this.cargar();
  }

  cargar(): void {
    this.isLoading = true;
    const canal = this.canalEfectivo;
    const sede = this.sedeEfectiva;
    const opts: { canal?: string; desde?: string; hasta?: string; sede?: string } = {};
    if (canal) opts.canal = canal;
    if (sede) opts.sede = sede;
    if (this.desde) opts.desde = this.ymd(this.desde);
    if (this.hasta) opts.hasta = this.ymd(this.hasta);
    this.srv.listar(Object.keys(opts).length ? opts : undefined).subscribe({
      next: (rows) => { this.registros = rows || []; this.isLoading = false; },
      error: () => { this.registros = []; this.isLoading = false; },
    });
  }

  /** Limpia el rango de fechas y recarga. */
  limpiarFechas(): void { this.desde = null; this.hasta = null; this.cargar(); }

  /** Date → 'YYYY-MM-DD' para el backend (filtra por marca_temporal). */
  private ymd(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** Al editar: en el popup solo se muestran los campos que tienen valor en ese registro. */
  onEditingStart(e: any): void {
    const grid = e.component;
    const data = e.data || {};
    Object.keys(data).forEach(field => {
      if (field === 'id') return;
      const v = data[field];
      const lleno = v !== null && v !== undefined && `${v}`.trim() !== '';
      try { grid.columnOption(field, 'formItem.visible', lleno); } catch { /* columna no editable */ }
    });
  }

  onRowUpdating(e: any): void {
    const id = e.oldData?.id;
    if (!id) return;
    e.cancel = new Promise<boolean>((resolve) => {
      this.srv.actualizar(id, e.newData).subscribe({
        next: () => { this.toast('✔ Registro actualizado.'); resolve(false); },
        error: () => { this.toast('❌ No se pudo actualizar.', true); resolve(true); },
      });
    });
  }
  onRowRemoving(e: any): void {
    const id = e.data?.id;
    if (!id) return;
    // Confirmación propia (título + botones de color), igual que Gestión Realzza/Call.
    const dialog = custom({
      title: 'Eliminar gestión — KOMMO',
      messageHtml: '<div style="padding:10px 6px;font-size:15px;color:#1E3A5F;">¿Eliminar esta gestión de forma permanente?</div>',
      buttons: [
        { text: 'Cancelar', type: 'danger', stylingMode: 'contained', onClick: () => false },
        { text: 'Eliminar', type: 'success', stylingMode: 'contained', onClick: () => true },
      ],
    });
    e.cancel = dialog.show().then((confirmado: boolean) => {
      if (!confirmado) return true;   // cancelado → no elimina
      return new Promise<boolean>((resolve) => {
        this.srv.eliminar(id).subscribe({
          next: () => { this.toast('✔ Registro eliminado.'); resolve(false); },
          error: () => { this.toast('❌ No se pudo eliminar.', true); resolve(true); },
        });
      });
    });
  }

  exportar(): void {
    if (this.dataGrid) {
      const suf = (this.sedeEfectiva || this.canalEfectivo || 'GENERAL').replace(/\s+/g, '_');
      this.excelService.exportarDesdeGrid(`Gestion_Kommo_${suf}`, this.dataGrid);
    }
  }

  onCellPrepared(e: any): void {
    if (e.rowType === 'header') {
      e.cellElement.style.backgroundColor = '#293964';
      e.cellElement.style.color = 'white';
      e.cellElement.style.fontWeight = 'bold';
      e.cellElement.style.textAlign = 'center';
    }
  }

  private toast(msg: string, error = false): void {
    this.snack.open(msg, 'OK', {
      duration: error ? 5000 : 3000,
      horizontalPosition: 'end', verticalPosition: 'top',
      panelClass: error ? 'toast-error' : 'toast-ok',
    });
  }
}
