import { Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SkeletonComponent } from './skeleton.component';
import { BarraCargaComponent } from './barra-carga.component';

interface Bloque { tipo: 'kpis' | 'tabla' | 'grafico' | 'paneles'; n: number; columnas: number; }

/**
 * Carga de una pantalla: decide sola entre silueta y barra fina.
 *  · Primera vez, u otro filtro (cambió `clave`) → silueta, y OCULTA los hermanos que van después.
 *  · Mismo filtro otra vez                       → los datos se quedan y solo corre la barra.
 *  · Sin `clave`                                 → siempre silueta (el contenido se quita al cargar).
 * Va justo ANTES del contenido que reemplaza. Los hermanos se ocultan sin sacarlos de la
 * pantalla (estilos en src/styles.css), así tablas y gráficos no pierden su tamaño ni su estado.
 *
 *   <app-carga [visible]="isLoading" [clave]="[anio, mes]" forma="kpis:4 tabla:8:6"></app-carga>
 *
 * forma: bloques separados por espacio → kpis:cantidad · tabla:filas:columnas · grafico · paneles:cantidad
 */
@Component({
  selector: 'app-carga',
  standalone: true,
  imports: [CommonModule, SkeletonComponent, BarraCargaComponent],
  template: `
    <app-barra-carga *ngIf="barra" [visible]="visible && !nueva" [mensaje]="mensaje"></app-barra-carga>
    <div class="carga-ancla" *ngIf="visible && nueva">
      <div class="carga-caja">
        <app-skeleton *ngFor="let b of bloques; let i = index" [tipo]="b.tipo" [cantidad]="b.n" [filas]="b.n"
          [columnas]="b.columnas" [porFilaMovil]="2" [mensaje]="i === 0 && barra ? mensaje : ''"></app-skeleton>
      </div>
    </div>
  `,
  host: { '[class.carga-activa]': 'visible && nueva', '[class.carga-baja]': 'soloKpis' },
})
export class CargaComponent implements OnChanges {
  @Input() visible = false;
  @Input() clave: unknown;
  @Input() mensaje = 'Cargando…';
  /** false en la segunda silueta de una misma pantalla, para no repetir barra ni aviso. */
  @Input() barra = true;
  @Input() set forma(f: string) {
    this.bloques = f.trim().split(/\s+/).map(t => {
      const [tipo, n, col] = t.split(':');
      return { tipo: tipo as Bloque['tipo'], n: +n || (tipo === 'tabla' ? 8 : 4), columnas: +col || 6 };
    });
    this.soloKpis = this.bloques.every(b => b.tipo === 'kpis');
  }

  bloques: Bloque[] = [{ tipo: 'tabla', n: 8, columnas: 6 }];
  soloKpis = false;
  nueva = true;

  private cargando = false;
  private pedida = '';
  private mostrada: string | null = null;

  ngOnChanges(): void {
    const actual = JSON.stringify(this.clave) ?? '';
    if (this.visible && !this.cargando) {
      this.pedida = actual;
      this.nueva = this.clave === undefined || actual !== this.mostrada;
    } else if (!this.visible && this.cargando) {
      // Si el filtro cambió a mitad de la carga no se sabe qué quedó en pantalla: la próxima va con silueta.
      this.mostrada = actual === this.pedida ? actual : null;
    }
    this.cargando = this.visible;
  }
}
