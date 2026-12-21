import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../services/auth.service';
import { MSG_FUERA_DE_HORARIO, fueraDeHorarioRegistro } from '../horario-registro';

/**
 * Aviso "registro cerrado" (tiendas Realzza, desde las 21:00 hora de Lima). Se revisa cada
 * 30 s, así aparece solo aunque la pantalla quede abierta. Uso: `<app-aviso-horario>`.
 */
@Component({
  selector: 'app-aviso-horario',
  standalone: true,
  imports: [CommonModule, MatIconModule],
  template: `
    <div class="ah" *ngIf="cerrado" role="alert">
      <mat-icon>nightlight</mat-icon>
      <div><strong>Registro cerrado</strong><span>{{ mensaje }}</span></div>
    </div>
  `,
  styles: [`
    .ah { display: flex; align-items: center; gap: 12px; margin: 10px 0; padding: 12px 16px; border-radius: 12px;
          background: #1f2547; color: #fff; box-shadow: 0 4px 14px rgba(20, 24, 60, .25); }
    .ah mat-icon { flex: 0 0 auto; color: #ffd54f; }
    .ah div { display: flex; flex-direction: column; gap: 2px; font-size: 13.5px; line-height: 1.35; }
    .ah strong { font-size: 14.5px; }
  `],
})
export class AvisoHorarioComponent implements OnInit, OnDestroy {
  private auth = inject(AuthService);
  readonly mensaje = MSG_FUERA_DE_HORARIO;
  cerrado = false;
  private timer: any;

  ngOnInit(): void {
    this.revisar();
    this.timer = setInterval(() => this.revisar(), 30000);
  }
  ngOnDestroy(): void { clearInterval(this.timer); }
  private revisar(): void { this.cerrado = fueraDeHorarioRegistro(this.auth.getUsuario()); }
}
