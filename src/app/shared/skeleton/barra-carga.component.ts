import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

/** Barra fina arriba de la pantalla: se está actualizando lo que ya se ve. */
@Component({
  selector: 'app-barra-carga',
  standalone: true,
  imports: [CommonModule],
  template: `<div class="bc" *ngIf="visible" role="status" [attr.aria-label]="mensaje"><i></i></div>`,
  styles: [`
    .bc { position: fixed; top: 0; left: 0; right: 0; height: 4px; z-index: 9000; overflow: hidden; background: #d6e4f3; }
    .bc i { position: absolute; inset: 0 auto 0 0; width: 35%; background: linear-gradient(90deg, #1A5FAD, #F07420); animation: bc-ir 1.1s ease-in-out infinite; }
    @keyframes bc-ir { from { transform: translateX(-100%); } to { transform: translateX(290%); } }
    @media (prefers-reduced-motion: reduce) { .bc i { width: 100%; animation: none; } }
  `],
})
export class BarraCargaComponent {
  @Input() visible = false;
  @Input() mensaje = 'Actualizando…';
}
