import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';

/**
 * Aviso visible cuando una carga falla: así nunca se confunde "no se pudo traer" con "hay 0".
 *
 *   <app-aviso-error [mensaje]="error" (reintentar)="cargar()"></app-aviso-error>
 */
@Component({
  selector: 'app-aviso-error',
  standalone: true,
  imports: [CommonModule, MatIconModule],
  template: `
    <div class="ae" *ngIf="mensaje" role="alert">
      <mat-icon>cloud_off</mat-icon><span>{{ mensaje }}</span>
      <button type="button" *ngIf="reintentar.observed" (click)="reintentar.emit()"><mat-icon>refresh</mat-icon> Reintentar</button>
    </div>
  `,
  styles: [`
    .ae { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin: 10px 0; padding: 10px 14px; border-radius: 10px;
          background: #fdecec; color: #b71c1c; font-weight: 600; font-size: 13.5px; }
    .ae mat-icon { flex: 0 0 auto; }
    .ae span { flex: 1 1 200px; }
    .ae button { display: inline-flex; align-items: center; gap: 4px; border: 1px solid #e0a3a3; background: #fff; color: #b71c1c;
                 border-radius: 8px; padding: 5px 12px; font-weight: 700; cursor: pointer; }
    .ae button mat-icon { font-size: 18px; width: 18px; height: 18px; }
  `],
})
export class AvisoErrorComponent {
  @Input() mensaje = '';
  @Output() reintentar = new EventEmitter<void>();
}
