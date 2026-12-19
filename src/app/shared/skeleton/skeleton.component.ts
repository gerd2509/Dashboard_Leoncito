import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

/**
 * Silueta de la pantalla mientras CARGA por primera vez (o con otro filtro).
 *  · Cargar una pantalla            → <app-skeleton>
 *  · Procesar (Excel, cruces, guardar) → <app-loading-overlay> (spinner con mensaje)
 *  · Actualizar lo que ya se ve     → <app-barra-carga>
 * Tipos: kpis (tarjetas), tabla, grafico, paneles (secciones plegadas de Mi Panel).
 */
@Component({
  selector: 'app-skeleton',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span class="sk-lector" role="status">{{ mensaje }}</span>
    <div class="sk" [ngSwitch]="tipo" aria-hidden="true">
      <div *ngSwitchCase="'kpis'" class="sk-kpis" [style.--sk-n]="cantidad" [style.--sk-m]="porFilaMovil" [style.--sk-alto.px]="alto">
        <div class="sk-caja sk-kpi" *ngFor="let i of lista(cantidad)"><i class="b w50"></i><i class="b alto w70"></i><i class="b w60"></i></div>
      </div>

      <div *ngSwitchCase="'tabla'" class="sk-caja">
        <div class="sk-fila sk-cab"><i class="b" *ngFor="let c of lista(columnas)"></i></div>
        <div class="sk-fila" *ngFor="let f of lista(filas)"><i class="b" *ngFor="let c of lista(columnas)"></i></div>
      </div>

      <div *ngSwitchCase="'grafico'" class="sk-caja">
        <i class="b w30"></i>
        <div class="sk-barras"><i class="b" *ngFor="let h of alturas" [style.height.%]="h"></i></div>
      </div>

      <ng-container *ngSwitchCase="'paneles'">
        <div class="sk-caja sk-panel" *ngFor="let i of lista(cantidad)"><i class="b ico"></i><i class="b w30"></i><i class="b w15 der"></i></div>
      </ng-container>
    </div>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .sk-lector { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    /* Aparece con un pequeño retraso: si la carga es instantánea no parpadea */
    .sk { animation: sk-ver .2s .12s ease both; }
    @keyframes sk-ver { from { opacity: 0; } to { opacity: 1; } }
    .b {
      display: block; height: 12px; border-radius: 6px;
      background: linear-gradient(90deg, #e6edf5 25%, #f4f8fc 45%, #e6edf5 65%) 0 0 / 300% 100%;
      animation: sk-brillo 1.4s linear infinite;
    }
    @keyframes sk-brillo { from { background-position: 100% 0; } to { background-position: -50% 0; } }
    .w15 { width: 15%; } .w30 { width: 30%; } .w50 { width: 50%; } .w60 { width: 60%; } .w70 { width: 70%; }
    .sk-caja { background: #fff; border: 1px solid #e0e8f2; border-radius: 12px; overflow: hidden; padding: 16px; }
    .sk-kpis { display: grid; grid-template-columns: repeat(var(--sk-n, 4), minmax(0, 1fr)); gap: 14px; }
    .sk-kpi { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 18px 16px; min-height: var(--sk-alto, 0); box-sizing: border-box; }
    .alto { height: 24px; }
    .sk-fila { display: flex; gap: 18px; padding: 12px 0; border-top: 1px solid #eff3f8; }
    .sk-fila .b { flex: 1; }
    .sk-fila .b:first-child { flex: 1.8; }
    .sk-cab { border-top: 0; padding-top: 0; }
    .sk-cab .b { height: 16px; }
    .sk-barras { display: flex; align-items: flex-end; gap: 12px; height: 200px; margin-top: 16px; }
    .sk-barras .b { flex: 1; border-radius: 6px 6px 0 0; }
    .sk-panel { display: flex; align-items: center; gap: 14px; margin-top: 14px; border-radius: 16px; }
    .ico { width: 36px; height: 36px; border-radius: 10px; flex: none; }
    .der { margin-left: auto; }
    @media (max-width: 1024px) { .sk-kpis { grid-template-columns: repeat(min(var(--sk-n, 3), 3), minmax(0, 1fr)); gap: 8px; } }
    @media (max-width: 768px) {
      .sk-kpis { grid-template-columns: repeat(var(--sk-m, 3), minmax(0, 1fr)); }
      .sk-kpi { padding: 12px 8px; gap: 8px; min-height: calc(var(--sk-alto, 0px) * .76); }
      .sk-fila .b:nth-child(n+5) { display: none; }
    }
    @media (prefers-reduced-motion: reduce) { .b { animation: none; background: #e6edf5; } }
  `],
})
export class SkeletonComponent {
  @Input() tipo: 'kpis' | 'tabla' | 'grafico' | 'paneles' = 'tabla';
  @Input() cantidad = 4;   // kpis / paneles
  @Input() alto = 0;       // kpis: alto real de la tarjeta, para que la pantalla no salte
  @Input() porFilaMovil = 3;   // kpis en celular
  @Input() filas = 6;      // tabla
  @Input() columnas = 5;   // tabla
  @Input() mensaje = 'Cargando…';   // lo leen los lectores de pantalla

  readonly alturas = [45, 70, 55, 85, 60, 95, 75, 50, 80, 65];
  private readonly listas = new Map<number, number[]>();
  /** Siempre el mismo arreglo por tamaño: no se redibuja en cada ciclo. */
  lista(n: number): number[] {
    if (!this.listas.has(n)) this.listas.set(n, Array.from({ length: n }, (_, i) => i));
    return this.listas.get(n)!;
  }
}
