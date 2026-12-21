import { Component, ElementRef, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../services/auth.service';
import { NavegacionService } from '../../services/navegacion.service';
import { MSG_FUERA_DE_HORARIO, fueraDeHorarioRegistro } from '../horario-registro';

/**
 * Aviso "registro cerrado" (tiendas Realzza, desde las 21:00 hora de Lima). Se muestra como
 * ventana emergente centrada al abrir la pantalla (o cuando llega la hora con la pantalla abierta);
 * al pulsar "Entendido" queda una etiqueta pequeña que la vuelve a abrir. Se revisa cada 30 s.
 * Mismo diseño en todas las pantallas. Uso: `<app-aviso-horario>`.
 */
@Component({
  selector: 'app-aviso-horario',
  standalone: true,
  imports: [CommonModule, MatIconModule],
  template: `
    <button type="button" class="ah-chip" *ngIf="cerrado && !abierto" (click)="abierto = true"
            title="Ver aviso de horario">
      <mat-icon>nightlight</mat-icon> Registro cerrado · vuelve mañana
    </button>

    <div #velo class="ah-velo" *ngIf="cerrado && abierto">
      <div class="ah-tarjeta" role="alertdialog" aria-modal="true" aria-labelledby="ah-titulo" aria-describedby="ah-texto">
        <div class="ah-luna"><mat-icon>nightlight</mat-icon></div>
        <h2 id="ah-titulo">Registro cerrado</h2>
        <p id="ah-texto">{{ mensaje }}</p>
        <div class="ah-hora"><mat-icon>schedule</mat-icon> Horario de registro: hasta las 9:00 p. m.</div>
        <button type="button" class="ah-ok" (click)="aceptar()">
          <mat-icon>{{ enPanel ? 'check' : 'space_dashboard' }}</mat-icon>
          {{ enPanel ? 'Entendido' : 'Volver a mi panel' }}
        </button>
      </div>
    </div>
  `,
  styles: [`
    .ah-chip { display: inline-flex; align-items: center; gap: 6px; margin: 6px 0 10px; padding: 6px 12px;
               border: 0; border-radius: 999px; background: #1f2547; color: #fff; font-size: 12.5px;
               font-weight: 600; cursor: pointer; box-shadow: 0 2px 8px rgba(20, 24, 60, .2); }
    .ah-chip mat-icon { font-size: 16px; width: 16px; height: 16px; color: #ffd54f; }
    .ah-chip:hover { background: #2b3366; }

    .ah-velo { position: fixed; inset: 0; z-index: 3000; display: flex; align-items: center; justify-content: center;
               padding: 16px; background: rgba(12, 16, 40, .55); backdrop-filter: blur(2px);
               animation: ah-fade .18s ease-out; }
    .ah-tarjeta { width: 100%; max-width: 400px; padding: 28px 24px 22px; border-radius: 20px; text-align: center;
                  background: linear-gradient(180deg, #1f2547 0%, #2a3170 100%); color: #fff;
                  box-shadow: 0 18px 50px rgba(10, 14, 40, .45); animation: ah-sube .22s ease-out; }
    .ah-luna { width: 72px; height: 72px; margin: 0 auto 14px; border-radius: 50%; display: flex;
               align-items: center; justify-content: center; background: rgba(255, 213, 79, .14);
               box-shadow: 0 0 0 8px rgba(255, 213, 79, .06); }
    .ah-luna mat-icon { font-size: 38px; width: 38px; height: 38px; color: #ffd54f; }
    .ah-tarjeta h2 { margin: 0 0 8px; font-size: 20px; font-weight: 700; }
    .ah-tarjeta p { margin: 0 0 14px; font-size: 14px; line-height: 1.45; color: rgba(255, 255, 255, .88); }
    .ah-hora { display: inline-flex; align-items: center; gap: 6px; margin-bottom: 20px; padding: 6px 12px;
               border-radius: 999px; background: rgba(255, 255, 255, .1); font-size: 12.5px; }
    .ah-hora mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .ah-ok mat-icon { font-size: 19px; width: 19px; height: 19px; }
    .ah-ok { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; padding: 11px 0; border: 0; border-radius: 12px; cursor: pointer;
             background: #ffd54f; color: #1f2547; font-size: 15px; font-weight: 700; }
    .ah-ok:hover { background: #ffe082; }
    @keyframes ah-fade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes ah-sube { from { opacity: 0; transform: translateY(12px) scale(.97); } to { opacity: 1; transform: none; } }
  `],
})
export class AvisoHorarioComponent implements OnInit, OnDestroy {
  private auth = inject(AuthService);
  private navegacion = inject(NavegacionService);
  /** true en el propio panel (Panel de Supervisión): el botón solo cierra el aviso. */
  @Input() enPanel = false;
  /** Se emite al pulsar el botón del aviso. */
  @Output() entendido = new EventEmitter<void>();
  readonly mensaje = MSG_FUERA_DE_HORARIO;
  cerrado = false;
  /** Ventana emergente visible; se abre sola cada vez que el registro pasa a cerrado. */
  abierto = false;
  private timer: any;

  ngOnInit(): void {
    this.revisar();
    this.timer = setInterval(() => this.revisar(), 30000);
  }
  ngOnDestroy(): void {
    clearInterval(this.timer);
    this.nodoVelo?.remove();
  }

  /**
   * El velo se mueve a <body>: dentro de una ventana de DevExtreme (Mi Panel) el `transform`
   * del contenedor encerraría el `position: fixed` y no taparía toda la pantalla.
   */
  private nodoVelo?: HTMLElement;
  @ViewChild('velo') set velo(ref: ElementRef<HTMLElement> | undefined) {
    if (ref && ref.nativeElement.parentElement !== document.body) document.body.appendChild(ref.nativeElement);
    this.nodoVelo = ref?.nativeElement;
  }

  /** Cierra el aviso, avisa al contenedor (p. ej. la ventana de registro de Mi Panel) y vuelve al panel. */
  @HostListener('document:keydown.escape')
  aceptar(): void {
    if (!this.abierto) return;
    this.abierto = false;
    this.entendido.emit();
    if (!this.enPanel) this.navegacion.irAlPanel();
  }

  private revisar(): void {
    const antes = this.cerrado;
    this.cerrado = fueraDeHorarioRegistro(this.auth.getUsuario());
    if (this.cerrado && !antes) this.abierto = true;
    if (!this.cerrado) this.abierto = false;
  }
}
