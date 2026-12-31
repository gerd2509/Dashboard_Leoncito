import { Component, Input, OnChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import {
  ControlPublicaciones, EquipoPublicaciones, PUBLICACIONES_INICIO, PublicacionMp, PublicacionesMpService, diaPub, horaDe,
} from '../../services/publicaciones-mp.service';
import { nombreCorto } from '../../shared/asesores';

const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/**
 * Publicaciones en Market Place de una tienda (Panel del supervisor): la jefatura valida EN EL DÍA
 * las capturas que subieron los asesores. Lo que se revisa otro día queda como «atención tardía»,
 * pero igual le cuenta al asesor. Solo las válidas suman a la Gestión del mes (2 al día).
 */
@Component({
  selector: 'app-publicaciones-control',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule],
  template: `
  <section class="card pc">
    <div class="pc-cab">
      <div><h3>Publicaciones en Market Place</h3>
        <p>{{ meta }} al día por asesor. Valida cada captura <b>hoy mismo</b>: debe verse la hora del celular y el «Publicado hace…». Solo las válidas suman a su gestión.</p></div>
      <div class="pc-dia">
        <button type="button" (click)="mover(-1)" aria-label="Día anterior"><mat-icon>chevron_left</mat-icon></button>
        <b>{{ fecha === hoy ? 'Hoy' : '' }} {{ dia(fecha) }}</b>
        <button type="button" (click)="mover(1)" [disabled]="fecha >= hoy" aria-label="Día siguiente"><mat-icon>chevron_right</mat-icon></button>
      </div>
      <button type="button" class="pc-ref" [disabled]="cargando" (click)="cargar()" title="Actualizar" aria-label="Actualizar"><mat-icon>refresh</mat-icon></button>
    </div>

    <p class="pc-previa" *ngIf="hoy && hoy < inicio"><mat-icon>visibility</mat-icon> Empieza el {{ dia(inicio) }}: desde ese día los asesores suben sus capturas en Mi Panel y cuentan en su gestión.</p>
    <p class="pc-msg" *ngIf="cargando && !datos">Cargando publicaciones…</p>
    <p class="pc-msg err" *ngIf="error">{{ error }} <button type="button" class="pc-link" (click)="cargar()">Reintentar</button></p>

    <ng-container *ngIf="datos && !error">
      <div class="pc-kpis">
        <div><span>Asesores</span><b>{{ equipo.length }}</b><small>del equipo</small></div>
        <div><span>Completos</span><b class="verde">{{ completos }}</b><small>{{ meta }} válidas</small></div>
        <div class="dest"><span>Por revisar</span><b class="naranja">{{ porRevisarDia.length }}</b><small>{{ fecha === hoy ? 'de hoy' : 'de ese día' }}</small></div>
        <div class="alerta"><span>Atrasadas</span><b class="rojo">{{ atrasadas.length }}</b><small>de días anteriores</small></div>
        <div><span>Sin subir</span><b>{{ sinSubir }}</b><small>asesores con 0</small></div>
      </div>

      <h4>Por revisar <i>{{ porRevisar.length }}</i></h4>
      <p class="pc-vacio" *ngIf="!porRevisar.length">No hay capturas pendientes de revisar.</p>
      <div class="pc-lista" *ngIf="porRevisar.length">
        <article class="pc-item" *ngFor="let p of porRevisar; trackBy: porId" [class.tarde]="p.vencida">
          <a class="pc-foto" [href]="p.foto" target="_blank" rel="noopener" title="Abrir captura en grande"><img [src]="p.foto" alt="Captura"></a>
          <div class="pc-info">
            <b>{{ corto(p.asesor) }}</b>
            <span>Publicación del <b>{{ dia(p.fecha) }}</b> · subida a las <b>{{ hora(p.subido_en) }}</b> (hora del servidor)</span>
            <span *ngIf="p.archivo_en" class="pc-sub">Hora del archivo en el celular: {{ p.archivo_en.slice(0, 10) === p.fecha ? hora(p.archivo_en + ':00') : dia(p.archivo_en.slice(0, 10)) + ' ' + hora(p.archivo_en + ':00') }}</span>
            <a *ngIf="p.enlace" [href]="p.enlace" target="_blank" rel="noopener" class="pc-link">Abrir la publicación</a>
            <span class="pc-tarde" *ngIf="p.vencida"><mat-icon>schedule</mat-icon> Debió revisarse el {{ dia(p.fecha) }}: quedará como atención tardía (igual cuenta al asesor)</span>
          </div>
          <div class="pc-acc">
            <button type="button" class="pc-btn ok" [disabled]="guardando === p.id" (click)="validar(p)"><mat-icon>check</mat-icon> Válida</button>
            <div class="pc-no">
              <select [(ngModel)]="motivo[p.id]" [disabled]="guardando === p.id" aria-label="Motivo">
                <option [ngValue]="undefined">Motivo si no es válida…</option>
                <option *ngFor="let m of motivos" [ngValue]="m">{{ m }}</option>
              </select>
              <button type="button" class="pc-btn mal" [disabled]="guardando === p.id || !motivo[p.id]" (click)="rechazar(p)"><mat-icon>close</mat-icon> No válida</button>
            </div>
            <span class="pc-err" *ngIf="errores[p.id]">{{ errores[p.id] }}</span>
          </div>
        </article>
      </div>

      <h4>Equipo — {{ fecha === hoy ? 'hoy' : dia(fecha) }}</h4>
      <div class="pc-tabla-wrap">
        <table class="pc-tabla">
          <thead><tr><th class="l">Asesor</th><th>Subidas</th><th>Válidas</th><th>Por revisar</th><th>No válidas</th></tr></thead>
          <tbody>
            <tr *ngFor="let e of equipo; trackBy: porAsesor" [class.ok]="e.validas >= meta" [class.cero]="!e.subidas">
              <td class="l">{{ corto(e.asesor) }}</td><td>{{ e.subidas }}</td>
              <td><b [class.verde]="e.validas >= meta">{{ e.validas }} / {{ meta }}</b></td>
              <td><span [class.naranja]="e.pendientes">{{ e.pendientes }}</span></td><td><span [class.rojo]="e.rechazadas">{{ e.rechazadas }}</span></td>
            </tr>
            <tr *ngIf="!equipo.length"><td colspan="5" class="pc-vacio">No hay asesores activos en el CAP para esta tienda.</td></tr>
          </tbody>
        </table>
      </div>

      <ng-container *ngIf="revisadas.length">
        <h4>Revisadas {{ fecha === hoy ? 'hoy' : 'ese día' }} <i>{{ revisadas.length }}</i></h4>
        <ul class="pc-rev">
          <li *ngFor="let p of revisadas; trackBy: porId" [class.mal]="p.estado === 'NO_VALIDA'">
            <a [href]="p.foto" target="_blank" rel="noopener"><img [src]="p.foto" alt="Captura"></a>
            <span><b>{{ corto(p.asesor) }}</b> · {{ hora(p.subido_en) }} · {{ p.estado === 'VALIDA' ? 'Válida' : 'No válida: ' + p.motivo }}
              <em *ngIf="p.tardia" class="pc-tag">Atención tardía</em>
              <small>por {{ p.revisado_por | titlecase }} el {{ dia(p.revisado_en && p.revisado_en.slice(0, 10)) }} {{ p.revisado_en?.slice(11, 16) }}</small></span>
            <button type="button" class="pc-link" [disabled]="guardando === p.id" (click)="deshacer(p)">Deshacer</button>
          </li>
        </ul>
      </ng-container>
    </ng-container>
  </section>`,
  styles: [`
  :host { display: block; }
  .card { background: #fff; border: 1px solid #E6ECF5; border-radius: 18px; padding: 20px 22px; min-width: 0; color: #1B2A49; }
  .pc-cab { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px; margin-bottom: 14px; }
  .pc-cab > div:first-child { flex: 1 1 300px; }
  .pc-cab h3 { margin: 0; font-size: 16.5px; font-weight: 700; color: #10295C; }
  .pc-cab p { margin: 2px 0 0; font-size: 13.5px; color: #5B6B86; }
  .pc-dia { display: flex; align-items: center; gap: 6px; }
  .pc-dia button, .pc-ref { display: grid; place-items: center; width: 36px; height: 36px; border: 1px solid #D5E0EE; border-radius: 10px; background: #fff; color: #1A5FAD; cursor: pointer; }
  .pc-dia button:disabled, .pc-ref:disabled { opacity: .4; cursor: default; }
  .pc-dia b { min-width: 96px; text-align: center; }
  .pc-previa { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 10px; background: #EEF5FF; color: #1A5FAD; font-size: 13px; }
  .pc-msg { font-size: 14px; color: #5B6B86; } .pc-msg.err { color: #C43C32; }
  .pc-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin-bottom: 8px; }
  .pc-kpis > div { padding: 12px 14px; border: 1px solid #E6ECF5; border-radius: 14px; background: #F8FAFD; }
  .pc-kpis > div.dest { background: #FFF6E9; border-color: #F5D9AE; }
  .pc-kpis > div.alerta { background: #FFF5F5; border-color: #F3C4C4; }
  .pc-kpis span { display: block; font-size: 12px; font-weight: 700; color: #5B6B86; }
  .pc-kpis b { display: block; font-size: 26px; font-weight: 800; line-height: 1.2; }
  .pc-kpis small { font-size: 12px; color: #5B6B86; }
  .rojo { color: #C43C32 !important; font-weight: 700; } .verde { color: #17845F; } .naranja { color: #B26200; font-weight: 700; }
  h4 { display: flex; align-items: center; gap: 8px; margin: 18px 0 8px; font-size: 14.5px; color: #10295C; }
  h4 i { font-style: normal; font-size: 12px; padding: 1px 8px; border-radius: 99px; background: #E3EEFB; color: #1A5FAD; }
  .pc-vacio { margin: 0; padding: 12px; border-radius: 10px; background: #F7FAFD; font-size: 13.5px; color: #5B6B86; }
  .pc-lista { display: flex; flex-direction: column; gap: 10px; }
  .pc-item { display: flex; flex-wrap: wrap; gap: 12px 16px; padding: 12px; border: 1px solid #F5D9AE; border-radius: 12px; background: #FFFBF4; }
  .pc-item.tarde { border-color: #F3C4C4; background: #FFF8F8; }
  .pc-foto img { width: 150px; height: 190px; object-fit: cover; object-position: top; border-radius: 10px; border: 1px solid #D5E0EE; display: block; }
  .pc-info { flex: 1 1 240px; display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: #40566F; min-width: 0; }
  .pc-info > b { font-size: 15px; color: #1B2A49; }
  .pc-sub { font-size: 12px; color: #5B6B86; }
  .pc-tarde { display: flex; align-items: center; gap: 5px; color: #A31F1F; font-size: 12.5px; font-weight: 600; }
  .pc-tarde mat-icon { font-size: 17px; width: 17px; height: 17px; }
  .pc-acc { flex: 0 1 260px; display: flex; flex-direction: column; gap: 8px; justify-content: center; }
  .pc-no { display: flex; flex-direction: column; gap: 6px; }
  .pc-no select { padding: 8px; border: 1px solid #D5E0EE; border-radius: 9px; font: inherit; font-size: 13px; background: #fff; }
  .pc-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 38px; padding: 0 14px; border: 0; border-radius: 10px; color: #fff; font: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer; }
  .pc-btn.ok { background: #17845F; } .pc-btn.mal { background: #C43C32; }
  .pc-btn:disabled { opacity: .45; cursor: default; }
  .pc-err { color: #C43C32; font-size: 12.5px; }
  .pc-link { border: 0; background: none; color: #1A5FAD; cursor: pointer; font: inherit; font-size: 13px; text-decoration: underline; padding: 0; }
  .pc-tabla-wrap { overflow-x: auto; }
  .pc-tabla { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  .pc-tabla th, .pc-tabla td { padding: 8px 10px; border-bottom: 1px solid #EEF2F7; text-align: center; }
  .pc-tabla th { font-size: 12px; color: #5B6B86; font-weight: 700; } .pc-tabla .l { text-align: left; }
  .pc-tabla tr.ok td { background: #F3FBF6; } .pc-tabla tr.cero td:first-child { color: #A31F1F; }
  .pc-rev { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .pc-rev li { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 10px; background: #F3FBF6; font-size: 13px; }
  .pc-rev li.mal { background: #FFF5F5; }
  .pc-rev img { width: 40px; height: 40px; object-fit: cover; border-radius: 6px; display: block; }
  .pc-rev span { flex: 1; min-width: 0; } .pc-rev small { display: block; color: #5B6B86; }
  .pc-tag { font-style: normal; margin-left: 6px; padding: 1px 8px; border-radius: 99px; background: #FFE9C7; color: #8A4B00; font-size: 11.5px; font-weight: 700; }
  @media (max-width: 600px) { .pc-foto img { width: 110px; height: 140px; } .pc-acc { flex-basis: 100%; } }
  `],
})
export class PublicacionesControlComponent implements OnChanges {
  private srv = inject(PublicacionesMpService);

  @Input() tienda = 'REALZZA';

  datos: ControlPublicaciones | null = null;
  cargando = false;
  error = '';
  hoy = '';
  fecha = '';
  meta = 2;
  motivos: string[] = [];
  readonly inicio = PUBLICACIONES_INICIO;
  filas: PublicacionMp[] = [];
  equipo: EquipoPublicaciones[] = [];
  motivo: Record<number, string | undefined> = {};
  guardando: number | null = null;
  errores: Record<number, string> = {};
  readonly dia = diaPub;
  readonly hora = horaDe;
  readonly corto = nombreCorto;

  get porRevisar(): PublicacionMp[] {
    return this.filas.filter(f => f.estado === 'PENDIENTE').sort((a, b) => a.fecha.localeCompare(b.fecha) || a.subido_en.localeCompare(b.subido_en));
  }
  get porRevisarDia(): PublicacionMp[] { return this.porRevisar.filter(f => f.fecha === this.fecha); }
  get atrasadas(): PublicacionMp[] { return this.porRevisar.filter(f => f.fecha < this.hoy); }
  get revisadas(): PublicacionMp[] { return this.filas.filter(f => f.fecha === this.fecha && f.estado !== 'PENDIENTE'); }
  get completos(): number { return this.equipo.filter(e => e.validas >= this.meta).length; }
  get sinSubir(): number { return this.equipo.filter(e => !e.subidas).length; }

  ngOnChanges(): void { this.cargar(); }

  mover(n: number): void {
    const f = sumarDias(this.fecha || this.hoy, n);
    if (this.hoy && f > this.hoy) return;
    this.fecha = f;
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.srv.control(this.fecha).subscribe({
      next: (d) => {
        this.datos = d; this.hoy = d.hoy; this.fecha = d.fecha; this.meta = d.meta; this.motivos = d.motivos || [];
        this.filas = (d.rows || []).filter(f => f.tienda === this.tienda);
        this.equipo = (d.equipo || []).filter(e => e.tienda === this.tienda);
        this.cargando = false;
      },
      error: (e) => { this.error = e?.error?.message || 'No se pudieron cargar las publicaciones.'; this.cargando = false; },
    });
  }

  validar(p: PublicacionMp): void { this.enviar(p, { ok: true }); }
  rechazar(p: PublicacionMp): void { const m = this.motivo[p.id]; if (m) this.enviar(p, { ok: false, motivo: m }); }
  deshacer(p: PublicacionMp): void { this.enviar(p, { deshacer: true }); }

  private enviar(p: PublicacionMp, cuerpo: { ok: true } | { ok: false; motivo: string } | { deshacer: true }): void {
    if (this.guardando) return;
    this.guardando = p.id;
    delete this.errores[p.id];
    this.srv.revisar(p.id, cuerpo).subscribe({
      next: (r) => {
        this.filas = this.filas.map(f => (f.id === p.id ? r.fila : f));
        this.recontar();
        this.guardando = null;
      },
      error: (e) => { this.errores[p.id] = e?.error?.message || 'No se pudo guardar.'; this.guardando = null; },
    });
  }

  /** Recalcula el resumen del equipo del día con lo revisado (sin volver a pedir todo). */
  private recontar(): void {
    const delDia = this.filas.filter(f => f.fecha === this.fecha);
    this.equipo = this.equipo.map(e => {
      const s = delDia.filter(f => f.asesor === e.asesor);
      return { ...e, subidas: s.filter(f => f.estado !== 'NO_VALIDA').length, validas: Math.min(s.filter(f => f.estado === 'VALIDA').length, this.meta),
        pendientes: s.filter(f => f.estado === 'PENDIENTE').length, rechazadas: s.filter(f => f.estado === 'NO_VALIDA').length };
    });
  }

  porId(_: number, p: PublicacionMp): number { return p.id; }
  porAsesor(_: number, e: EquipoPublicaciones): string { return e.asesor; }
}
