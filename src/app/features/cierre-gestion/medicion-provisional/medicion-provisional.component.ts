import { Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { DxPopupModule } from 'devextreme-angular';
import * as XLSX from 'xlsx';
import { LoadingOverlayComponent } from '../../../shared/loading-overlay/loading-overlay.component';

// ══════════ PROVISIONAL (19 al 31 de diciembre de 2026) ══════════
// Mide a los asesores de Realzza Chiclayo con las metas que arrancan en enero de 2027.
// PARA QUITARLO: borrar esta carpeta, <app-medicion-provisional> en cierre-gestion.component.html
// y su import + `contarDiaChiclayo` en cierre-gestion.component.ts.

type Ambito = 'llamadas' | 'agenda' | 'kommo' | 'market';
/** Lo que hizo un asesor en un día (lo calcula Cierre de Gestión con los conteos de sus tablas). */
export interface ConteoDiaAsesor {
  nombre: string; completo: string; laborable: boolean;
  real: Record<Ambito, number>;
  aplica: Record<Ambito, boolean>;
  atrasados: number;   // clientes de agendamientos pasados que gestionó (no suman)
}
interface Celda { real: number; meta: number; pct: number; diasOk: number; aplica: boolean; }
interface Fila { nombre: string; completo: string; dias: number; celdas: Record<Ambito, Celda>; pct: number; atrasados: number; }

@Component({
  selector: 'app-medicion-provisional',
  standalone: true,
  imports: [CommonModule, MatIconModule, DxPopupModule, LoadingOverlayComponent],
  templateUrl: './medicion-provisional.component.html',
  styleUrl: './medicion-provisional.component.css',
})
export class MedicionProvisionalComponent implements OnChanges {
  @Input({ required: true }) contarDia!: (fecha: Date) => ConteoDiaAsesor[];
  /** Trae lo necesario para reconocer los agendamientos pasados (noviembre). */
  @Input() preparar: () => Promise<void> = async () => {};
  /** Mes que Cierre de Gestión tiene en memoria ('2026-12'). */
  @Input() mesCargado = '';
  /** Cambia cada vez que llegan datos nuevos: recalcula si la ventana está abierta. */
  @Input() version = 0;

  readonly ANIO = 2026;
  readonly MES = 12;
  readonly DESDE = 19;
  readonly HASTA = 31;
  readonly LLAVE = 0.9;
  /** 25 de diciembre: solo cuenta para quien registró gestión. */
  private readonly FERIADOS = [25];

  // KOMMO es un rango de 2 a 5: con 2 ya cumple el día.
  readonly ambitos: { k: Ambito; t: string; meta: number; texto: string }[] = [
    { k: 'llamadas', t: 'Llamadas', meta: 30, texto: '30' },
    { k: 'agenda', t: 'Agendamientos', meta: 5, texto: '5' },
    { k: 'market', t: 'Market Place', meta: 5, texto: '5' },
    { k: 'kommo', t: 'KOMMO', meta: 2, texto: '2 a 5' },
  ];

  visible = false;
  cargando = false;
  errorPrevio = false;                       // no se pudo traer noviembre
  hayDatos = false;
  dias: number[] = [];                       // días ya transcurridos del período
  sel: number | 'acumulado' = 'acumulado';
  filas: Fila[] = [];
  califican = 0;
  evaluados = 0;
  hoy = 0;                                   // día de hoy si cae en el período (0 = no)

  ngOnChanges(): void { if (this.visible && !this.cargando) this.calcular(); }

  async abrir(): Promise<void> {
    this.visible = true;
    this.sel = 'acumulado';
    if (this.cargando) return;
    this.cargando = true;
    this.errorPrevio = false;
    try {
      try { await this.preparar(); } catch { this.errorPrevio = true; }
      await new Promise(r => setTimeout(r, 30));   // deja pintar el spinner antes del cálculo
      this.calcular();
    } finally { this.cargando = false; }
  }

  elegir(s: number | 'acumulado'): void { this.sel = s; this.calcular(); }

  /** Días que suman al acumulado: los terminados. El de hoy recién suma mañana, salvo que sea el primero. */
  get diasAcumulado(): number[] {
    const cerrados = this.dias.filter(d => d !== this.hoy);
    return cerrados.length ? cerrados : this.dias;
  }

  get periodo(): string {
    const f = (d: number) => `${String(d).padStart(2, '0')}/${this.MES}/${this.ANIO}`;
    if (this.sel !== 'acumulado') return f(this.sel) + (this.sel === this.hoy ? ' (en curso)' : '');
    const d = this.diasAcumulado;
    if (!d.length) return '';
    if (d.length === 1) return f(d[0]) + (d[0] === this.hoy ? ' (en curso)' : '');
    return `${f(d[0])} al ${f(d[d.length - 1])}`;
  }

  private calcular(): void {
    const ahora = new Date();
    const hoy0 = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
    this.dias = []; this.hoy = 0;
    for (let d = this.DESDE; d <= this.HASTA; d++) {
      const f = new Date(this.ANIO, this.MES - 1, d);
      if (f <= hoy0) this.dias.push(d);
      if (f.getTime() === hoy0.getTime()) this.hoy = d;
    }
    this.hayDatos = this.mesCargado === `${this.ANIO}-${this.MES}` && this.dias.length > 0;
    this.filas = this.hayDatos ? this.armar(this.sel === 'acumulado' ? this.diasAcumulado : [this.sel]) : [];
    const activos = this.filas.filter(f => f.dias > 0);
    this.evaluados = activos.length;
    this.califican = activos.filter(f => this.califica(f.pct)).length;
  }

  /** Días que cuentan para el asesor: los laborables y, en feriado, solo si gestionó. */
  private cuenta(c: ConteoDiaAsesor, dia: number): boolean {
    return c.laborable && (!this.FERIADOS.includes(dia) || this.ambitos.some(a => c.real[a.k] > 0));
  }

  /** Cada meta del día cuenta hasta 100 %; se promedian las metas y luego los días. */
  private armar(dias: number[]): Fila[] {
    const acc = new Map<string, Fila>();
    for (const dia of dias) {
      for (const c of this.contarDia(new Date(this.ANIO, this.MES - 1, dia))) {
        let x = acc.get(c.completo);
        if (!x) {
          const celdas = {} as Record<Ambito, Celda>;
          this.ambitos.forEach(a => celdas[a.k] = { real: 0, meta: 0, pct: 0, diasOk: 0, aplica: c.aplica[a.k] });
          acc.set(c.completo, x = { nombre: c.nombre, completo: c.completo, dias: 0, celdas, pct: 0, atrasados: 0 });
        }
        if (!this.cuenta(c, dia)) continue;
        x.dias++;
        x.atrasados += c.atrasados;
        for (const a of this.ambitos) {
          const z = x.celdas[a.k];
          if (!z.aplica) continue;
          z.real += c.real[a.k];
          z.meta += a.meta;
          z.pct += Math.min(c.real[a.k] / a.meta, 1);   // suma de los días; abajo se promedia
          if (c.real[a.k] >= a.meta) z.diasOk++;
        }
      }
    }
    const filas = [...acc.values()];
    for (const x of filas) {
      const usados = this.ambitos.map(a => x.celdas[a.k]).filter(z => z.aplica);
      if (x.dias) usados.forEach(z => z.pct /= x.dias);
      x.pct = usados.length ? usados.reduce((s, z) => s + z.pct, 0) / usados.length : 0;
    }
    return filas.sort((p, q) => (q.dias > 0 ? 1 : 0) - (p.dias > 0 ? 1 : 0) || q.pct - p.pct || p.nombre.localeCompare(q.nombre));
  }

  califica(p: number): boolean { return p >= this.LLAVE - 1e-9; }
  /** Porcentaje sin redondear hacia arriba: 89.6 % no debe leerse como 90 %. */
  pctTexto(p: number): string { return `${Math.floor(p * 100 + 1e-6)}%`; }
  clase(p: number): string { return this.califica(p) ? 'mp-ok' : p >= 0.7 ? 'mp-medio' : 'mp-bajo'; }

  exportar(): void {
    const pct = (p: number) => Math.floor(p * 1000 + 1e-6) / 10;
    const resumen = this.armar(this.diasAcumulado).map(f => {
      const o: any = { 'ASESOR': f.completo, 'DÍAS EVALUADOS': f.dias };
      this.ambitos.forEach(a => {
        const z = f.celdas[a.k], T = a.t.toUpperCase();
        o[T] = z.aplica ? z.real : 'NO APLICA';
        o[`${T} %`] = z.aplica && f.dias ? pct(z.pct) : '';
        o[`${T} DÍAS OK`] = z.aplica ? z.diasOk : '';
      });
      o['AGENDAMIENTOS PASADOS (NO SUMAN)'] = f.atrasados;
      o['% GESTIÓN'] = f.dias ? pct(f.pct) : '';
      o['LLEGA AL 90%'] = !f.dias ? '—' : this.califica(f.pct) ? 'SI' : 'NO';
      return o;
    });
    const detalle: any[] = [];
    for (const d of this.dias) {
      for (const f of this.armar([d])) {
        const o: any = { 'FECHA': `${d}/${this.MES}/${this.ANIO}`, 'ASESOR': f.completo, 'CUENTA': f.dias ? 'SI' : 'NO (descanso o feriado)' };
        this.ambitos.forEach(a => o[a.t.toUpperCase()] = !f.celdas[a.k].aplica ? 'NO APLICA' : f.dias ? f.celdas[a.k].real : '');
        o['AGENDAMIENTOS PASADOS (NO SUMAN)'] = f.dias ? f.atrasados : '';
        o['% GESTIÓN'] = f.dias ? pct(f.pct) : '';
        detalle.push(o);
      }
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumen), 'Acumulado');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detalle), 'Detalle por día');
    XLSX.writeFile(wb, `medicion_gestion_chiclayo_dic${this.ANIO}.xlsx`);
  }
}
