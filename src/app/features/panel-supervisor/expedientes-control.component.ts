import { Component, HostListener, Input, OnChanges, inject } from '@angular/core';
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

      <!-- Por verificar y atrasados: una fila por asesor; el detalle se abre en una ventana -->
      <div class="ec-dos">
        <div class="ec-grupo">
          <h4>Por verificar <i>{{ porVerificar.length }}</i></h4>
          <p class="ec-vacio" *ngIf="!porVerificar.length">No hay expedientes entregados pendientes de verificar.</p>
          <ul class="ec-asesores" *ngIf="porVerificar.length">
            <li *ngFor="let g of grupos(porVerificar); trackBy: porVendedor">
              <div><b>{{ corto(g.vendedor) }}</b><small>entregó el más antiguo el {{ dia(masAntiguo(g.items)) }}</small></div>
              <span class="ec-cnt n">{{ g.items.length }}</span>
              <button type="button" class="ec-btn pri" (click)="abrir('verificar', g.vendedor)"><mat-icon>fact_check</mat-icon> Revisar</button>
            </li>
          </ul>
        </div>
        <div class="ec-grupo">
          <h4>Atrasados <i class="r">{{ atrasados.length }}</i></h4>
          <p class="ec-vacio" *ngIf="!atrasados.length">Nadie está fuera de plazo.</p>
          <ul class="ec-asesores" *ngIf="atrasados.length">
            <li *ngFor="let g of grupos(atrasados); trackBy: porVendedor">
              <div><b>{{ corto(g.vendedor) }}</b><small>hasta {{ g.items[0].diasAtraso }} días de atraso{{ conNota(g.items) ? ' · ' + conNota(g.items) + ' con mensaje' : '' }}</small></div>
              <span class="ec-cnt r">{{ g.items.length }}</span>
              <button type="button" class="ec-btn" (click)="abrir('atrasados', g.vendedor)"><mat-icon>visibility</mat-icon> Ver</button>
            </li>
          </ul>
        </div>
      </div>

      <h4>Por asesor</h4>
      <p class="ec-vacio" *ngIf="!vendedores.length">Sin motos facturadas en {{ nombreMes }}.</p>
      <div class="ec-tabla" *ngIf="vendedores.length"><table>
        <thead><tr><th class="izq">Asesor</th><th>Motos</th><th>Sin bancarización</th><th>Bancarización solicitada</th><th>Docs enviados</th><th>Inmatriculado</th><th>Por verificar</th><th>Verificado</th><th>Atrasados</th><th>% verificado</th></tr></thead>
        <tbody><tr *ngFor="let v of vendedores">
          <td class="izq">{{ v.vendedor | titlecase }}</td><td><b>{{ v.motos }}</b></td><td>{{ v.p1 }}</td><td>{{ v.p2 }}</td><td>{{ v.p3 }}</td><td>{{ v.p4 }}</td>
          <td>{{ v.porVerificar }}</td><td>{{ v.verificados }}</td><td [class.rojo]="v.atrasados">{{ v.atrasados }}</td>
          <td><span class="bar"><i [style.width.%]="v.verificados / v.motos * 100"></i></span>{{ v.verificados / v.motos * 100 | number:'1.0-0' }}%</td></tr></tbody>
      </table></div>

      <h4>Todas las motos <i>{{ filas.length }}</i></h4>
      <div class="ec-filtros" *ngIf="filas.length">
        <label class="ec-buscar"><mat-icon>search</mat-icon>
          <input type="search" placeholder="Buscar CV, asesor, moto o entidad…" [(ngModel)]="busca" (ngModelChange)="pagina = 1" aria-label="Buscar en todas las motos" /></label>
        <select [(ngModel)]="filtroEstado" (ngModelChange)="pagina = 1" aria-label="Filtrar por estado">
          <option value="">Todos los estados</option>
          <option value="atrasado">Atrasados</option>
          <option value="tramite">En trámite</option>
          <option value="observado">Observados / con mensaje</option>
          <option value="porverificar">Por verificar</option>
          <option value="verificado">Verificados</option>
        </select>
      </div>
      <p class="ec-vacio" *ngIf="filas.length && !filtradas.length">Ninguna moto coincide con la búsqueda.</p>
      <div class="ec-tabla" *ngIf="filtradas.length"><table>
        <thead><tr><th>CV</th><th class="izq">Asesor</th><th class="izq">Moto</th><th class="izq">Entidad</th><th>Facturada</th><th>Bancarización</th><th>Docs enviados</th><th>Inmatriculación</th><th>Expediente</th><th class="izq">Estado</th></tr></thead>
        <tbody><tr *ngFor="let f of paginaFilas; trackBy: porCv" [class.fila-rojo]="f.atrasado">
          <td>{{ f.codigo_cv }}</td><td class="izq">{{ corto(f.vendedor) }}</td><td class="izq">{{ f.producto | titlecase }}</td><td class="izq">{{ f.entidad }}</td>
          <td>{{ dia(f.fecha_cv) }}</td><td>{{ dia(f.banc_en) || '—' }}</td><td>{{ dia(f.docs_en) || '—' }}</td><td>{{ dia(f.inmat_en) || '—' }}</td>
          <td>{{ f.entregado_en ? dia(f.entregado_en) : f.completos + '/' + f.total }}</td>
          <td class="izq"><span class="tag {{ claseEstado(f) }}">{{ estado(f) }}</span></td></tr></tbody>
      </table></div>
      <div class="ec-pag" *ngIf="filtradas.length > porPagina">
        <span>{{ (pagina - 1) * porPagina + 1 }}–{{ min(pagina * porPagina, filtradas.length) }} de {{ filtradas.length }}</span>
        <button type="button" (click)="pagina = pagina - 1" [disabled]="pagina === 1" aria-label="Página anterior"><mat-icon>chevron_left</mat-icon></button>
        <button type="button" *ngFor="let p of paginas" [class.sel]="p === pagina" (click)="pagina = p">{{ p }}</button>
        <button type="button" (click)="pagina = pagina + 1" [disabled]="pagina === totalPaginas" aria-label="Página siguiente"><mat-icon>chevron_right</mat-icon></button>
      </div>
    </ng-container>
  </section>

  <!-- Ventana con el detalle de un asesor -->
  <div class="ec-capa" *ngIf="pop" (click)="cerrar()">
    <div class="ec-pop" role="dialog" aria-modal="true" [attr.aria-label]="tituloPop" (click)="$event.stopPropagation()">
      <div class="ec-pop-cab">
        <div><h3>{{ tituloPop }}</h3><p>{{ corto(pop.vendedor) }} · {{ itemsPop.length }} {{ itemsPop.length === 1 ? 'moto' : 'motos' }}</p></div>
        <button type="button" class="ec-x" (click)="cerrar()" aria-label="Cerrar"><mat-icon>close</mat-icon></button>
      </div>
      <p class="ec-vacio" *ngIf="!itemsPop.length">{{ pop.tipo === 'verificar' ? 'Ya revisaste todos los de este asesor.' : 'Este asesor ya no tiene atrasados.' }}</p>
      <div class="ec-ver">
        <article *ngFor="let f of itemsPop; trackBy: porCv" [class.atr]="pop.tipo === 'atrasados'">
          <div class="ec-ver-info">
            <b>CV {{ f.codigo_cv }} · {{ f.producto | titlecase }}</b>
            <span>{{ f.entidad }} · facturada {{ dia(f.fecha_cv) }}<ng-container *ngIf="pop.tipo === 'verificar'"> · entregado {{ dia(f.entregado_en) }}</ng-container></span>
            <span class="ec-docs" *ngIf="pop.tipo === 'verificar'"><mat-icon>checklist</mat-icon>{{ f.completos }} de {{ f.total }}: {{ nombresDocs(f) }}{{ f.casado ? ' · casado(a)' : '' }}</span>
            <span *ngIf="pop.tipo === 'atrasados'"><span class="tag">{{ pasoTexto(f) }}</span> <b class="rojo">{{ f.diasAtraso }} días de atraso</b></span>
            <span class="ec-nota" *ngIf="pop.tipo === 'atrasados' && f.observacion"><mat-icon>chat</mat-icon>Tu mensaje: «{{ f.observacion }}»</span>
          </div>
          <div class="ec-ver-acc" *ngIf="observando !== f.codigo_cv">
            <ng-container *ngIf="pop.tipo === 'verificar'">
              <button type="button" class="ec-btn pri" [disabled]="guardando === f.codigo_cv" (click)="verificar(f)"><mat-icon>verified</mat-icon> Verificar</button>
              <button type="button" class="ec-btn" [disabled]="guardando === f.codigo_cv" (click)="observando = f.codigo_cv; obs = ''"><mat-icon>report</mat-icon> Observar</button>
            </ng-container>
            <button type="button" class="ec-btn" *ngIf="pop.tipo === 'atrasados'" [disabled]="guardando === f.codigo_cv" (click)="observando = f.codigo_cv; obs = f.observacion || ''">
              <mat-icon>chat</mat-icon> {{ f.observacion ? 'Cambiar mensaje' : 'Enviar mensaje' }}</button>
          </div>
          <div class="ec-obs" *ngIf="observando === f.codigo_cv">
            <label [for]="'obs-' + f.codigo_cv">{{ pop.tipo === 'verificar' ? '¿Qué falta o qué está mal? El asesor lo verá en su panel.' : 'Mensaje para el asesor (lo verá en su panel hasta que entregue).' }}</label>
            <textarea [id]="'obs-' + f.codigo_cv" rows="2" maxlength="300" [(ngModel)]="obs"></textarea>
            <div><button type="button" class="ec-btn pri" [disabled]="!obs.trim() || guardando === f.codigo_cv" (click)="observar(f)">{{ pop.tipo === 'verificar' ? 'Enviar observación' : 'Enviar mensaje' }}</button>
              <button type="button" class="ec-btn" (click)="observando = null">Cancelar</button></div>
          </div>
          <p class="ec-err" *ngIf="errores[f.codigo_cv]">{{ errores[f.codigo_cv] }}</p>
        </article>
      </div>
    </div>
  </div>`,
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

  // Ventana de detalle por asesor
  pop: { tipo: 'verificar' | 'atrasados'; vendedor: string } | null = null;
  get tituloPop(): string { return this.pop?.tipo === 'verificar' ? 'Por verificar' : 'Atrasados'; }
  /** Se recalcula con las filas actuales: al verificar, la moto sale de la lista. */
  get itemsPop(): FilaExpediente[] {
    if (!this.pop) return [];
    const base = this.pop.tipo === 'verificar' ? this.porVerificar : this.atrasados;
    return base.filter(f => f.vendedor === this.pop!.vendedor);
  }
  abrir(tipo: 'verificar' | 'atrasados', vendedor: string): void { this.pop = { tipo, vendedor }; this.observando = null; this.obs = ''; }
  cerrar(): void { this.pop = null; this.observando = null; }
  @HostListener('document:keydown.escape') alEscape(): void { if (this.pop) this.cerrar(); }

  /** Agrupa por asesor, el que tiene más primero (las filas ya vienen ordenadas). */
  grupos(lista: FilaExpediente[]): { vendedor: string; items: FilaExpediente[] }[] {
    const m = new Map<string, FilaExpediente[]>();
    for (const f of lista) { const g = m.get(f.vendedor); if (g) g.push(f); else m.set(f.vendedor, [f]); }
    return [...m.entries()].map(([vendedor, items]) => ({ vendedor, items }))
      .sort((a, b) => b.items.length - a.items.length || a.vendedor.localeCompare(b.vendedor));
  }
  masAntiguo(items: FilaExpediente[]): string { return items.map(f => f.entregado_en || '').filter(Boolean).sort()[0] || ''; }
  conNota(items: FilaExpediente[]): number { return items.filter(f => !!f.observacion).length; }
  porVendedor(_: number, g: { vendedor: string }): string { return g.vendedor; }

  // Todas las motos: búsqueda, filtro por estado y páginas de 10
  busca = ''; filtroEstado = ''; pagina = 1;
  readonly porPagina = 10;
  readonly min = Math.min;
  get filtradas(): FilaExpediente[] {
    const q = this.busca.trim().toUpperCase();
    return this.filas.filter(f => {
      if (q && !`${f.codigo_cv} ${f.vendedor} ${f.producto} ${f.entidad} ${this.estado(f)}`.toUpperCase().includes(q)) return false;
      switch (this.filtroEstado) {
        case 'atrasado': return f.atrasado;
        case 'tramite': return f.paso <= 4 && !f.atrasado && !f.observado;
        case 'observado': return f.observado;
        case 'porverificar': return f.paso === 5 && !f.verificado;
        case 'verificado': return f.verificado;
        default: return true;
      }
    });
  }
  get totalPaginas(): number { return Math.max(1, Math.ceil(this.filtradas.length / this.porPagina)); }
  get paginaFilas(): FilaExpediente[] {
    const p = Math.min(this.pagina, this.totalPaginas);
    return this.filtradas.slice((p - 1) * this.porPagina, p * this.porPagina);
  }
  /** Hasta 7 números alrededor de la página actual. */
  get paginas(): number[] {
    const t = this.totalPaginas, ini = Math.max(1, Math.min(this.pagina - 3, t - 6));
    return Array.from({ length: Math.min(7, t) }, (_, i) => ini + i);
  }

  ngOnChanges(): void { this.anioSel = this.anio; this.mesSel = this.mes; this.cargar(); }

  mover(d: number): void {
    const m = this.mesSel + d;
    this.mesSel = m < 1 ? 12 : m > 12 ? 1 : m;
    if (m < 1) this.anioSel--; else if (m > 12) this.anioSel++;
    this.cargar();
  }

  cargar(): void {
    this.cargando = true; this.error = ''; this.pop = null; this.pagina = 1;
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
