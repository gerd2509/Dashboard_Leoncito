import { Component, Input, OnChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { Workbook } from 'exceljs';
import * as FileSaver from 'file-saver';
import { EXPEDIENTES_DESDE, ExpedientesMotoService, FilaExpediente, ResumenVendedorExp, diaCorto } from '../../services/expedientes-moto.service';
import { nombreCorto } from '../../shared/asesores';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
const PASOS = ['', 'Bancarización sin solicitar', 'Documentos sin enviar', 'Inmatriculación sin recibir', 'Expediente por completar'];

/**
 * Expedientes de motos de una tienda (Panel del supervisor, también para el admin): lo que cada
 * asesor marcó, los atrasados y los entregados por verificar. Verificar = visto bueno;
 * Observar = vuelve al asesor con el motivo.
 */
@Component({
  selector: 'app-expedientes-control',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule],
  styleUrl: './expedientes-control.component.css',
  template: `
  <section class="card ec">
    <div class="ec-cab">
      <div><h3>Expedientes de motos</h3><p>Lo que marcó cada asesor. Plazo: {{ plazo }} días desde la venta para todo. Verifica los entregados.</p></div>
      <div class="ec-mes">
        <button type="button" (click)="mover(-1)" aria-label="Mes anterior"><mat-icon>chevron_left</mat-icon></button>
        <b>{{ nombreMes | titlecase }} {{ anioSel }}</b>
        <button type="button" (click)="mover(1)" [disabled]="esMesActual" aria-label="Mes siguiente"><mat-icon>chevron_right</mat-icon></button>
      </div>
      <button type="button" class="ec-xls" [disabled]="!filas.length" (click)="exportar()"><mat-icon>file_download</mat-icon> Excel</button>
    </div>

    <p class="ec-previa" *ngIf="vistaPrevia"><mat-icon>visibility</mat-icon> Vista previa del administrador con ventas anteriores. Asesores y jefes de tienda lo ven desde el {{ dia(inicio) }} de 2027, con las ventas desde ese día.</p>
    <p class="ec-msg" *ngIf="cargando">Cargando expedientes…</p>
    <p class="ec-msg err" *ngIf="error">{{ error }} <button type="button" class="ec-link" (click)="cargar()">Reintentar</button></p>

    <ng-container *ngIf="!cargando && !error">
      <div class="ec-kpis">
        <div><span>Motos facturadas</span><b>{{ delMes.length }}</b><small>{{ nombreMes }}</small></div>
        <div><span>Sin bancarización</span><b class="rojo">{{ cuenta(1) }}</b><small>paso 1</small></div>
        <div><span>En trámite</span><b class="azul">{{ cuenta(2) + cuenta(3) + cuenta(4) }}</b><small>pasos 2 a 4</small></div>
        <div class="dest"><span>Por verificar</span><b class="naranja">{{ porVerificar.length }}</b><small>entregados por el asesor</small></div>
        <div><span>Verificados</span><b class="verde">{{ verificados }}</b><small>{{ delMes.length ? (verificados / delMes.length * 100 | number:'1.0-0') + '% del mes' : '' }}</small></div>
        <div class="alerta"><span>Atrasados</span><b class="rojo">{{ atrasados.length }}</b><small>pasaron su plazo</small></div>
      </div>

      <h4>Por verificar <i>{{ porVerificar.length }}</i></h4>
      <p class="ec-vacio" *ngIf="!porVerificar.length">No hay expedientes entregados pendientes de verificar.</p>
      <div class="ec-ver">
        <article *ngFor="let f of porVerificar; trackBy: porCv">
          <div class="ec-ver-info">
            <b>CV {{ f.codigo_cv }} · {{ f.producto | titlecase }}</b>
            <span>{{ corto(f.vendedor) }} · {{ f.entidad }} · facturada {{ dia(f.fecha_cv) }} · entregado {{ dia(f.entregado_en) }}</span>
            <span class="ec-docs"><mat-icon>checklist</mat-icon>{{ f.completos }} de {{ f.total }}: {{ nombresDocs(f) }}{{ f.casado ? ' · casado(a)' : '' }}</span>
          </div>
          <div class="ec-ver-acc" *ngIf="observando !== f.codigo_cv">
            <button type="button" class="ec-btn pri" [disabled]="guardando === f.codigo_cv" (click)="verificar(f)"><mat-icon>verified</mat-icon> Verificar</button>
            <button type="button" class="ec-btn" [disabled]="guardando === f.codigo_cv" (click)="observando = f.codigo_cv; obs = ''"><mat-icon>report</mat-icon> Observar</button>
          </div>
          <div class="ec-obs" *ngIf="observando === f.codigo_cv">
            <label [for]="'obs-' + f.codigo_cv">¿Qué falta o qué está mal? El asesor lo verá en su panel.</label>
            <textarea [id]="'obs-' + f.codigo_cv" rows="2" maxlength="300" [(ngModel)]="obs"></textarea>
            <div><button type="button" class="ec-btn pri" [disabled]="!obs.trim() || guardando === f.codigo_cv" (click)="observar(f)">Enviar observación</button>
              <button type="button" class="ec-btn" (click)="observando = null">Cancelar</button></div>
          </div>
          <p class="ec-err" *ngIf="errores[f.codigo_cv]">{{ errores[f.codigo_cv] }}</p>
        </article>
      </div>

      <h4>Atrasados <i class="r">{{ atrasados.length }}</i></h4>
      <p class="ec-vacio" *ngIf="!atrasados.length">Nadie está fuera de plazo.</p>
      <div class="ec-tabla" *ngIf="atrasados.length"><table>
        <thead><tr><th>CV</th><th class="izq">Asesor</th><th class="izq">Moto</th><th>Facturada</th><th class="izq">Dónde se quedó</th><th>Días de atraso</th></tr></thead>
        <tbody><tr *ngFor="let f of atrasados; trackBy: porCv">
          <td>{{ f.codigo_cv }}</td><td class="izq">{{ corto(f.vendedor) }}</td><td class="izq">{{ f.producto | titlecase }}</td><td>{{ dia(f.fecha_cv) }}</td>
          <td class="izq"><span class="tag">{{ pasoTexto(f) }}</span></td><td class="rojo">{{ f.diasAtraso }}</td></tr></tbody>
      </table></div>

      <h4>Por asesor</h4>
      <p class="ec-vacio" *ngIf="!vendedores.length">Sin motos facturadas en {{ nombreMes }}.</p>
      <div class="ec-tabla" *ngIf="vendedores.length"><table>
        <thead><tr><th class="izq">Asesor</th><th>Motos</th><th>Sin bancarización</th><th>Bancarización solicitada</th><th>Docs enviados</th><th>Inmatriculado</th><th>Por verificar</th><th>Verificado</th><th>Atrasados</th><th>% verificado</th></tr></thead>
        <tbody><tr *ngFor="let v of vendedores">
          <td class="izq">{{ v.vendedor | titlecase }}</td><td><b>{{ v.motos }}</b></td><td>{{ v.p1 }}</td><td>{{ v.p2 }}</td><td>{{ v.p3 }}</td><td>{{ v.p4 }}</td>
          <td>{{ v.porVerificar }}</td><td>{{ v.verificados }}</td><td [class.rojo]="v.atrasados">{{ v.atrasados }}</td>
          <td><span class="bar"><i [style.width.%]="v.verificados / v.motos * 100"></i></span>{{ v.verificados / v.motos * 100 | number:'1.0-0' }}%</td></tr></tbody>
      </table></div>

      <h4>Todas las motos</h4>
      <div class="ec-tabla" *ngIf="filas.length"><table>
        <thead><tr><th>CV</th><th class="izq">Asesor</th><th class="izq">Moto</th><th class="izq">Entidad</th><th>Facturada</th><th>Bancarización</th><th>Docs enviados</th><th>Inmatriculación</th><th>Expediente</th><th class="izq">Estado</th></tr></thead>
        <tbody><tr *ngFor="let f of filas; trackBy: porCv" [class.fila-rojo]="f.atrasado">
          <td>{{ f.codigo_cv }}</td><td class="izq">{{ corto(f.vendedor) }}</td><td class="izq">{{ f.producto | titlecase }}</td><td class="izq">{{ f.entidad }}</td>
          <td>{{ dia(f.fecha_cv) }}</td><td>{{ dia(f.banc_en) || '—' }}</td><td>{{ dia(f.docs_en) || '—' }}</td><td>{{ dia(f.inmat_en) || '—' }}</td>
          <td>{{ f.entregado_en ? dia(f.entregado_en) : f.completos + '/' + f.total }}</td>
          <td class="izq"><span class="tag {{ claseEstado(f) }}">{{ estado(f) }}</span></td></tr></tbody>
      </table></div>
    </ng-container>
  </section>`,
})
export class ExpedientesControlComponent implements OnChanges {
  private srv = inject(ExpedientesMotoService);
  @Input() tienda = 'REALZZA';
  @Input() anio = new Date().getFullYear();
  @Input() mes = new Date().getMonth() + 1;

  anioSel = this.anio; mesSel = this.mes;
  cargando = false; error = '';
  plazo = 3; hoy = ''; desde = '';
  readonly inicio = EXPEDIENTES_DESDE;
  get vistaPrevia(): boolean { return !!this.desde && this.desde < EXPEDIENTES_DESDE; }
  filas: FilaExpediente[] = [];
  vendedores: ResumenVendedorExp[] = [];
  observando: number | null = null; obs = '';
  guardando: number | null = null;
  errores: Record<number, string> = {};
  readonly dia = diaCorto;
  readonly corto = nombreCorto;

  get nombreMes(): string { return MESES[this.mesSel - 1]; }
  get esMesActual(): boolean { return !!this.hoy && this.anioSel === +this.hoy.slice(0, 4) && this.mesSel === +this.hoy.slice(5, 7); }
  private get clave(): string { return `${this.anioSel}-${String(this.mesSel).padStart(2, '0')}`; }
  /** Facturadas en el mes elegido (las de meses anteriores sin verificar también se listan). */
  get delMes(): FilaExpediente[] { return this.filas.filter(f => f.fecha_cv.startsWith(this.clave)); }
  get porVerificar(): FilaExpediente[] { return this.filas.filter(f => f.paso === 5 && !f.verificado); }
  get atrasados(): FilaExpediente[] { return this.filas.filter(f => f.atrasado).sort((a, b) => b.diasAtraso - a.diasAtraso); }
  get verificados(): number { return this.delMes.filter(f => f.verificado).length; }
  cuenta(paso: number): number { return this.filas.filter(f => f.paso === paso).length; }

  ngOnChanges(): void { this.anioSel = this.anio; this.mesSel = this.mes; this.cargar(); }

  mover(d: number): void {
    const m = this.mesSel + d;
    this.mesSel = m < 1 ? 12 : m > 12 ? 1 : m;
    if (m < 1) this.anioSel--; else if (m > 12) this.anioSel++;
    this.cargar();
  }

  cargar(): void {
    this.cargando = true; this.error = '';
    this.srv.control(this.anioSel, this.mesSel).subscribe({
      next: (r) => { this.hoy = r.hoy; this.plazo = r.plazo; this.desde = (r as { desde?: string }).desde || ''; this.aplicar(r.rows || []); this.cargando = false; },
      error: (e) => { this.error = e?.error?.message || 'No se pudieron cargar los expedientes.'; this.cargando = false; },
    });
  }

  /** Solo la tienda que se está viendo; el resumen por asesor se arma con esas filas. */
  private aplicar(rows: FilaExpediente[]): void {
    this.filas = rows.filter(f => f.tienda === this.tienda);
    const m = new Map<string, ResumenVendedorExp>();
    for (const f of this.filas) {
      const r = m.get(f.vendedor) || { vendedor: f.vendedor, tienda: f.tienda, motos: 0, p1: 0, p2: 0, p3: 0, p4: 0, porVerificar: 0, verificados: 0, atrasados: 0 };
      m.set(f.vendedor, r);
      r.motos++;
      if (f.paso === 1) r.p1++; else if (f.paso === 2) r.p2++; else if (f.paso === 3) r.p3++; else if (f.paso === 4) r.p4++;
      else if (f.verificado) r.verificados++; else r.porVerificar++;
      if (f.atrasado) r.atrasados++;
    }
    this.vendedores = [...m.values()].sort((a, b) => b.motos - a.motos || a.vendedor.localeCompare(b.vendedor));
  }

  verificar(f: FilaExpediente): void { this.enviar(f, true); }
  observar(f: FilaExpediente): void { this.enviar(f, false, this.obs.trim()); }
  private enviar(f: FilaExpediente, ok: boolean, obs = ''): void {
    this.guardando = f.codigo_cv; delete this.errores[f.codigo_cv];
    this.srv.verificar(f.codigo_cv, ok, obs).subscribe({
      next: (r) => {
        this.aplicar(this.filas.map(x => (x.codigo_cv === f.codigo_cv ? r.fila : x)).concat());
        this.observando = null; this.guardando = null;
      },
      error: (e) => { this.errores[f.codigo_cv] = e?.error?.message || 'No se pudo guardar.'; this.guardando = null; },
    });
  }

  nombresDocs(f: FilaExpediente): string { return f.documentos.filter(d => d.ok).map(d => d.nombre).join(', '); }
  pasoTexto(f: FilaExpediente): string { return PASOS[f.paso] || ''; }
  estado(f: FilaExpediente): string {
    if (f.paso === 5) return f.verificado ? 'Verificado' : 'Por verificar';
    if (f.observado) return 'Observado';
    return (f.atrasado ? 'Atrasado · ' : '') + PASOS[f.paso];
  }
  claseEstado(f: FilaExpediente): string {
    return f.verificado ? 'verde' : f.paso === 5 ? 'naranja' : f.atrasado || f.observado ? 'rojo' : 'azul';
  }
  porCv(_: number, f: FilaExpediente): number { return f.codigo_cv; }

  async exportar(): Promise<void> {
    const wb = new Workbook(), ws = wb.addWorksheet('Expedientes');
    ws.addRow(['CV', 'Asesor', 'Tienda', 'Moto', 'Entidad', 'Monto', 'Facturada', 'Bancarización solicitada', 'Docs enviados',
      'Inmatriculación recibida', 'Entregado', 'Documentos', 'Estado', 'Días de atraso', 'Verificado por', 'Observación']).font = { bold: true };
    for (const f of this.filas) ws.addRow([f.codigo_cv, f.vendedor, f.tienda, f.producto, f.entidad, f.monto, f.fecha_cv, f.banc_en || '', f.docs_en || '',
      f.inmat_en || '', f.entregado_en || '', `${f.completos}/${f.total}`, this.estado(f), f.diasAtraso || '', f.verificado_por, f.observacion]);
    ws.columns.forEach(c => { c.width = 18; });
    FileSaver.saveAs(new Blob([await wb.xlsx.writeBuffer()]), `Expedientes_motos_${this.tienda.replace(/\s+/g, '_')}_${this.clave}.xlsx`);
  }
}
