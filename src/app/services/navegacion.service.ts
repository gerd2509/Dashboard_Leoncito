import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Pedidos de navegación desde componentes que no conocen el dashboard.
 * `irAlPanel()` → el dashboard abre el panel del usuario (Panel de Supervisión o Mi Panel).
 */
@Injectable({ providedIn: 'root' })
export class NavegacionService {
  private readonly _irAlPanel = new Subject<void>();
  readonly irAlPanel$ = this._irAlPanel.asObservable();

  irAlPanel(): void { this._irAlPanel.next(); }
}
