import { AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, OnInit, Output, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { nombreCorto } from '../../shared/asesores';
import { AgendaPanel } from '../../services/panel-supervisor.service';

type Tramo = 'hoy' | 'd3' | 'd7' | 'mas';
interface Grupo { asesor: string; corto: string; inicial: string; rows: AgendaPanel[]; atrasados: number; hoy: number; ancho: number; }

/**
 * Agendamientos del equipo: a la izquierda los asesores, a la derecha los clientes de quien se elige
 * (en celular, una cosa a la vez). Los tramos de atraso de arriba filtran ambos lados.
 */
@Component({
  selector: 'app-agenda-equipo',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule],
  template: `
  <div class="ae-velo" (click)="cerrar.emit()">
    <section class="ae" [class.viendo]="abierto" role="dialog" aria-modal="true" aria-labelledby="ae-tit" (click)="$event.stopPropagation()">
      <header>
        <div><h2 id="ae-tit">Agendamientos del equipo</h2><p>Clientes de hoy y atrasados de este mes que siguen sin atender</p></div>
        <button #x type="button" class="ae-x" (click)="cerrar.emit()" aria-label="Cerrar"><mat-icon>close</mat-icon></button>
      </header>

      <div class="ae-tramos">
        <button type="button" *ngFor="let t of tramos" class="{{ t.id }}" [class.on]="tramo === t.id" [attr.aria-pressed]="tramo === t.id" (click)="elegirTramo(t.id)">
          <b>{{ t.n }}</b><span>{{ t.texto }}</span>
        </button>
      </div>

      <div class="ae-cuerpo">
        <aside>
          <label class="ae-buscar"><mat-icon>search</mat-icon><input type="search" [(ngModel)]="texto" (ngModelChange)="filtrar()" placeholder="Cliente, DNI o celular" aria-label="Buscar cliente, DNI o celular"></label>
          <div class="ae-ases">
            <button type="button" *ngFor="let g of grupos; trackBy: porAsesor" [class.on]="g.asesor === sel?.asesor" (click)="elegir(g)">
              <i>{{ g.inicial }}</i>
              <span class="ae-nom"><b>{{ g.corto }}</b><span class="ae-barra"><em [style.width.%]="g.ancho"></em></span></span>
              <strong>{{ g.rows.length }}</strong>
              <mat-icon>chevron_right</mat-icon>
            </button>
          </div>
        </aside>

        <div class="ae-det">
          <ng-container *ngIf="sel as g; else nada">
            <div class="ae-quien">
              <button type="button" class="ae-volver" (click)="abierto = false" aria-label="Volver a los asesores"><mat-icon>arrow_back</mat-icon></button>
              <i>{{ g.inicial }}</i>
              <div><h3>{{ g.asesor | titlecase }}</h3><p>{{ resumen(g) }}</p></div>
            </div>
            <div class="ae-lista" #det><ng-container *ngFor="let b of bloques">
              <h4 class="{{ b.id }}">{{ b.texto }}<span>{{ b.rows.length }}</span></h4>
              <article *ngFor="let r of b.rows">
                <div class="ae-cli">
                  <b>{{ r.cliente ? (r.cliente | titlecase) : 'Cliente sin nombre' }}</b>
                  <p><span *ngIf="r.celular">{{ r.celular }}</span><span *ngIf="r.dni">DNI {{ r.dni }}</span><span *ngIf="r.producto">{{ frase(r.producto) }}</span></p>
                  <p class="ae-com" *ngIf="r.comentario || r.motivo">{{ frase(r.comentario || r.motivo) }}</p>
                </div>
                <div class="ae-fec"><b>{{ r.dias ? (r.dias === 1 ? 'Ayer' : 'Hace ' + r.dias + ' días') : (r.hora || 'Hoy') }}</b><span *ngIf="r.dias">{{ fecha(r.fecha) }}{{ r.hora ? ', ' + r.hora : '' }}</span></div>
              </article>
            </ng-container></div>
          </ng-container>
          <ng-template #nada><div class="ae-nada"><mat-icon>{{ rows.length ? 'search_off' : 'event_available' }}</mat-icon><b>{{ rows.length ? 'Sin resultados' : 'Todo al día' }}</b>
            <span>{{ rows.length ? 'Prueba con otro filtro o búsqueda.' : 'Nadie del equipo tiene agendamientos pendientes.' }}</span></div></ng-template>
        </div>
      </div>
    </section>
  </div>`,
  styleUrl: './agenda-equipo.component.css',
})
export class AgendaEquipoComponent implements OnInit, AfterViewInit {
  @Input() rows: AgendaPanel[] = [];
  @Output() cerrar = new EventEmitter<void>();
  @ViewChild('x') private x!: ElementRef<HTMLButtonElement>;
  @ViewChild('det') private det?: ElementRef<HTMLElement>;

  readonly BLOQUES: { id: Tramo; texto: string }[] = [
    { id: 'hoy', texto: 'Para hoy' }, { id: 'd3', texto: '1 a 3 días de atraso' }, { id: 'd7', texto: '4 a 7 días de atraso' }, { id: 'mas', texto: 'Más de 7 días de atraso' },
  ];
  tramos: { id: Tramo | 'todos'; texto: string; n: number }[] = [];
  tramo: Tramo | 'todos' = 'todos';
  texto = '';
  grupos: Grupo[] = [];
  sel: Grupo | null = null;
  bloques: { id: Tramo; texto: string; rows: AgendaPanel[] }[] = [];
  abierto = false;                       // celular: viendo los clientes de un asesor
  porAsesor = (_: number, g: Grupo) => g.asesor;

  ngOnInit(): void {
    const cuenta = (id: Tramo) => this.rows.filter(r => this.tramoDe(r) === id).length;
    this.tramos = [
      { id: 'todos', texto: 'Todos', n: this.rows.length }, { id: 'hoy', texto: 'Para hoy', n: cuenta('hoy') }, { id: 'd3', texto: '1 a 3 días', n: cuenta('d3') },
      { id: 'd7', texto: '4 a 7 días', n: cuenta('d7') }, { id: 'mas', texto: 'Más de 7 días', n: cuenta('mas') },
    ];
    this.filtrar();
  }
  ngAfterViewInit(): void { this.x.nativeElement.focus({ preventScroll: true }); }
  @HostListener('document:keydown.escape') alEscape(): void { this.cerrar.emit(); }

  private tramoDe(r: AgendaPanel): Tramo { return r.dias <= 0 ? 'hoy' : r.dias <= 3 ? 'd3' : r.dias <= 7 ? 'd7' : 'mas'; }
  private plano(s: string): string { return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  elegirTramo(t: Tramo | 'todos'): void { this.tramo = t; this.filtrar(); }
  filtrar(): void {
    const q = this.plano(this.texto.trim());
    const m = new Map<string, AgendaPanel[]>();
    for (const r of this.rows) {
      if (this.tramo !== 'todos' && this.tramoDe(r) !== this.tramo) continue;
      if (q && !this.plano(`${r.cliente} ${r.dni} ${r.celular}`).includes(q)) continue;
      m.set(r.asesor, [...(m.get(r.asesor) || []), r]);
    }
    const max = Math.max(1, ...[...m.values()].map(x => x.length));
    this.grupos = [...m.entries()].map(([asesor, rows]) => {
      const c = nombreCorto(asesor).toLowerCase(), corto = c.charAt(0).toUpperCase() + c.slice(1);
      const hoy = rows.filter(r => r.dias <= 0).length;
      return { asesor, corto, inicial: corto.charAt(0), rows, hoy, atrasados: rows.length - hoy, ancho: rows.length / max * 100 };
    }).sort((a, b) => b.rows.length - a.rows.length || a.corto.localeCompare(b.corto));
    this.mostrar(this.grupos.find(g => g.asesor === this.sel?.asesor) || this.grupos[0] || null);
    if (!this.grupos.length) this.abierto = false;
  }
  elegir(g: Grupo): void { this.mostrar(g); this.abierto = true; }
  private mostrar(g: Grupo | null): void {
    this.sel = g;
    this.bloques = !g ? [] : this.BLOQUES.map(b => ({ ...b, rows: g.rows.filter(r => this.tramoDe(r) === b.id).sort((x, y) => x.dias - y.dias || (x.hora || '99').localeCompare(y.hora || '99')) }))
      .filter(b => b.rows.length);
    if (this.det) this.det.nativeElement.scrollTop = 0;
  }
  resumen(g: Grupo): string {
    const a = g.atrasados ? `${g.atrasados} ${g.atrasados === 1 ? 'atrasado' : 'atrasados'}` : '', h = g.hoy ? `${g.hoy} para hoy` : '';
    return [a, h].filter(Boolean).join(' y ');
  }
  frase(s: string): string { const t = (s || '').trim(); return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t; }
  fecha(f: string): string { return new Date(`${f}T12:00:00`).toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short' }); }
}
