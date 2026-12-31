import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { SkeletonComponent } from '../../../shared/skeleton/skeleton.component';
import {
  PublicacionMp, PublicacionesMpService, comprimirCaptura, diaPub, fechaArchivo, horaDe,
} from '../../../services/publicaciones-mp.service';

/**
 * "Mis publicaciones en Market Place" de Mi Panel (Realzza): 2 al día. El asesor sube la captura
 * de cada publicación (debe verse la hora del celular y el "Publicado hace…"); la jefatura de su
 * tienda la valida en el Panel del supervisor. Solo las válidas suman a la Gestión del mes.
 */
@Component({
  selector: 'app-mis-publicaciones',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, SkeletonComponent],
  template: `
  <section class="mpub" *ngIf="mostrar" id="mis-publicaciones" [class.open]="abierto">
    <button class="mpub-head" type="button" (click)="abierto = !abierto" [attr.aria-expanded]="abierto">
      <span class="mpub-ico"><mat-icon>storefront</mat-icon></span>
      <span class="mpub-title">Publicaciones en Market Place — hoy</span>
      <span class="mpub-sum" *ngIf="!cargando && !error" [class.ok]="activasHoy.length >= meta"><b>{{ activasHoy.length }}</b> / {{ meta }}</span>
      <mat-icon class="mpub-chev">expand_more</mat-icon>
    </button>

    <div class="mpub-body" *ngIf="abierto">
      <p class="mpub-previa" *ngIf="vistaPrevia"><mat-icon>visibility</mat-icon> <span><b>Vista previa.</b> Puedes probarla desde ya; empieza a contar en tu gestión el {{ dia(desde) }}.</span></p>
      <p class="mpub-nota"><mat-icon>info</mat-icon> Sube la captura de cada publicación de hoy. En la captura debe verse
        <b>la hora del celular</b> y el <b>«Publicado hace…»</b> de Market Place. Tu jefe la valida en el día; solo las válidas suman a tu gestión.</p>

      <div class="mpub-vacio" *ngIf="error">{{ error }} <button type="button" class="mpub-link" (click)="cargar()">Reintentar</button></div>
      <app-skeleton *ngIf="!error && cargando && !filas.length" tipo="tabla" [filas]="2" [columnas]="3" mensaje="Cargando tus publicaciones…"></app-skeleton>

      <div class="mpub-slots" *ngIf="!cargando || filas.length">
        <article class="mpub-slot" *ngFor="let p of deHoy; trackBy: porId" [ngClass]="clase(p)">
          <a class="mpub-mini" [href]="p.foto" target="_blank" rel="noopener" title="Ver captura"><img [src]="p.foto" alt="Captura de la publicación"></a>
          <div class="mpub-info">
            <b>Subida {{ hora(p.subido_en) }}</b>
            <span class="mpub-est">{{ estadoTexto(p) }}</span>
            <span class="mpub-mot" *ngIf="p.estado === 'NO_VALIDA'">“{{ p.motivo }}” — sube otra captura.</span>
            <a *ngIf="p.enlace" [href]="p.enlace" target="_blank" rel="noopener" class="mpub-link">Ver publicación</a>
          </div>
          <button type="button" class="mpub-x" *ngIf="p.estado === 'PENDIENTE'" [disabled]="ocupado" (click)="quitar(p)" title="Quitar (me equivoqué de imagen)" aria-label="Quitar captura"><mat-icon>delete</mat-icon></button>
        </article>

        <article class="mpub-slot nuevo" *ngIf="activasHoy.length < meta && !error">
          <label class="mpub-subir" [class.dis]="ocupado">
            <input type="file" accept="image/*" (change)="elegir($event)" [disabled]="ocupado">
            <mat-icon>{{ ocupado ? 'hourglass_top' : 'add_a_photo' }}</mat-icon>
            <span>{{ ocupado ? 'Subiendo…' : 'Subir captura de la publicación ' + (activasHoy.length + 1) }}</span>
          </label>
          <input class="mpub-enlace" type="url" [(ngModel)]="enlace" placeholder="Enlace de la publicación (opcional)" [disabled]="ocupado">
        </article>
      </div>
      <p class="mpub-err" *ngIf="errorSubir" role="alert"><mat-icon>error</mat-icon> {{ errorSubir }}</p>

      <details class="mpub-hist" *ngIf="anteriores.length">
        <summary>Días anteriores ({{ anteriores.length }})</summary>
        <ul>
          <li *ngFor="let p of anteriores; trackBy: porId" [ngClass]="clase(p)">
            <span>{{ dia(p.fecha) }} · {{ hora(p.subido_en) }}</span><span class="mpub-est">{{ estadoTexto(p) }}</span>
          </li>
        </ul>
      </details>
    </div>
  </section>`,
  styles: [`
  :host { display: block; }
  .mpub { background: #fff; border: 1px solid #e1eaf5; border-radius: 16px; box-shadow: 0 4px 14px rgba(20,49,90,.07); margin-bottom: 16px; overflow: hidden; scroll-margin-top: 12px; }
  .mpub-head { display: flex; align-items: center; gap: 12px; width: 100%; padding: 14px 18px; border: 0; background: none; cursor: pointer; color: #1E3A5F; font: inherit; text-align: left; }
  .mpub-head:hover { background: #f5f9fe; }
  .mpub-ico { display: grid; place-items: center; width: 40px; height: 40px; flex: none; border-radius: 12px; color: #fff; background: linear-gradient(135deg, #1565C0, #42a5f5); box-shadow: 0 5px 12px rgba(21,101,192,.3); }
  .mpub-title { font-size: 16px; font-weight: 800; text-transform: uppercase; }
  .mpub-sum { margin-left: auto; font-size: 14px; color: #b45309; font-weight: 700; } .mpub-sum.ok { color: #2E7D32; }
  .mpub-sum b { font-size: 18px; }
  .mpub-chev { color: #90a4ae; transition: transform .25s; flex: none; }
  .mpub.open .mpub-chev { transform: rotate(180deg); }
  .mpub-body { padding: 0 18px 18px; }
  .mpub-previa { display: flex; gap: 8px; align-items: center; margin: 0 0 10px; padding: 9px 12px; border-radius: 10px; background: #EEF5FF; color: #1A5FAD; font-size: 13px; }
  .mpub-nota { display: flex; gap: 8px; align-items: flex-start; margin: 0 0 12px; font-size: 12.5px; color: #5d748b; }
  .mpub-nota mat-icon { font-size: 18px; width: 18px; height: 18px; color: #1A5FAD; flex: none; }
  .mpub-slots { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px; }
  .mpub-slot { display: flex; gap: 12px; align-items: center; padding: 10px; border: 1px solid #e1eaf5; border-radius: 12px; }
  .mpub-slot.ok { border-color: #a5d6a7; background: #f4fbf4; } .mpub-slot.mal { border-color: #f3b9b9; background: #fffafa; }
  .mpub-slot.pend { border-color: #ffe0a3; background: #fffdf6; }
  .mpub-slot.nuevo { flex-direction: column; align-items: stretch; border-style: dashed; }
  .mpub-mini img { width: 64px; height: 64px; object-fit: cover; border-radius: 8px; border: 1px solid #dbe6f4; display: block; }
  .mpub-info { display: flex; flex-direction: column; gap: 2px; font-size: 13px; color: #40566f; min-width: 0; flex: 1; }
  .mpub-info b { color: #1E3A5F; }
  .mpub-est { font-size: 12px; font-weight: 700; }
  .ok .mpub-est { color: #2E7D32; } .mal .mpub-est { color: #b32020; } .pend .mpub-est { color: #b45309; }
  .mpub-mot { font-size: 12px; color: #7a1414; overflow-wrap: anywhere; }
  .mpub-x { border: 0; background: none; color: #90a4ae; cursor: pointer; } .mpub-x:hover { color: #C62828; }
  .mpub-subir { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 52px; padding: 10px; border-radius: 10px; background: #1A5FAD; color: #fff; font-weight: 700; font-size: 14px; cursor: pointer; text-align: center; }
  .mpub-subir.dis { opacity: .6; cursor: default; }
  .mpub-subir input { display: none; }
  .mpub-enlace { margin-top: 8px; padding: 9px 10px; border: 1px solid #d3e0ef; border-radius: 9px; font: inherit; font-size: 13px; }
  .mpub-err { display: flex; align-items: center; gap: 6px; color: #b32020; font-size: 13px; margin: 10px 0 0; }
  .mpub-vacio { padding: 16px; color: #5d748b; font-size: 14px; background: #f7fafd; border-radius: 12px; }
  .mpub-link { border: 0; background: none; color: #1A5FAD; cursor: pointer; font: inherit; font-size: 12.5px; text-decoration: underline; padding: 0; }
  .mpub-hist { margin-top: 12px; font-size: 13px; color: #40566f; }
  .mpub-hist summary { cursor: pointer; font-weight: 700; color: #1E3A5F; }
  .mpub-hist ul { list-style: none; padding: 0; margin: 8px 0 0; display: flex; flex-direction: column; gap: 4px; }
  .mpub-hist li { display: flex; justify-content: space-between; gap: 10px; padding: 6px 10px; border-radius: 8px; background: #f7fafd; }
  @media (max-width: 600px) { .mpub-title { font-size: 14px; } }
  `],
})
export class MisPublicacionesComponent implements OnInit {
  private srv = inject(PublicacionesMpService);

  abierto = true;
  cargando = false;
  ocupado = false;
  error = '';
  errorSubir = '';
  enlace = '';
  hoy = '';
  desde = '';
  meta = 2;
  vistaPrevia = false;
  filas: PublicacionMp[] = [];
  readonly dia = diaPub;
  readonly hora = horaDe;

  /** Empieza el 2-ene-2027: antes la sección no se muestra si no hay nada. */
  get mostrar(): boolean { return !!this.error || this.vistaPrevia || this.filas.length > 0 || (!!this.hoy && this.hoy >= this.desde); }
  get deHoy(): PublicacionMp[] { return this.filas.filter(f => f.fecha === this.hoy); }
  get activasHoy(): PublicacionMp[] { return this.deHoy.filter(f => f.estado !== 'NO_VALIDA'); }
  get anteriores(): PublicacionMp[] { return this.filas.filter(f => f.fecha !== this.hoy); }

  ngOnInit(): void { this.cargar(); }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.srv.mias().subscribe({
      next: (r) => { this.hoy = r.hoy; this.desde = r.desde; this.meta = r.meta; this.vistaPrevia = !!r.vistaPrevia; this.filas = r.rows || []; this.cargando = false; },
      error: () => { this.error = 'No se pudieron cargar tus publicaciones.'; this.cargando = false; },
    });
  }

  async elegir(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const archivo = input.files?.[0];
    input.value = '';
    if (!archivo || this.ocupado) return;
    this.errorSubir = '';
    if (!archivo.type.startsWith('image/')) { this.errorSubir = 'Elige una imagen (captura de pantalla o foto).'; return; }
    this.ocupado = true;
    try {
      const foto = await comprimirCaptura(archivo);
      this.srv.subir(foto, this.enlace.trim(), fechaArchivo(archivo)).subscribe({
        next: (r) => { this.filas = [...this.filas, r.fila]; this.enlace = ''; this.ocupado = false; },
        error: (e) => { this.errorSubir = e?.error?.message || 'No se pudo subir. Revisa tu conexión.'; this.ocupado = false; },
      });
    } catch (e) {
      this.errorSubir = (e as Error).message || 'No se pudo leer la imagen.';
      this.ocupado = false;
    }
  }

  quitar(p: PublicacionMp): void {
    if (this.ocupado) return;
    this.ocupado = true;
    this.srv.quitar(p.id).subscribe({
      next: () => { this.filas = this.filas.filter(f => f.id !== p.id); this.ocupado = false; },
      error: (e) => { this.errorSubir = e?.error?.message || 'No se pudo quitar.'; this.ocupado = false; },
    });
  }

  clase(p: PublicacionMp): string { return p.estado === 'VALIDA' ? 'ok' : p.estado === 'NO_VALIDA' ? 'mal' : 'pend'; }
  estadoTexto(p: PublicacionMp): string {
    if (p.estado === 'VALIDA') return p.tardia ? 'Válida (revisión tardía de tu jefe)' : 'Válida';
    if (p.estado === 'NO_VALIDA') return 'No válida';
    return p.vencida ? 'Pendiente: tu jefe aún no la revisa' : 'Pendiente de revisión';
  }
  porId(_: number, p: PublicacionMp): number { return p.id; }
}
