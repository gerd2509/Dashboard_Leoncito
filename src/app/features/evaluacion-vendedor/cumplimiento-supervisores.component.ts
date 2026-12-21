import { Component, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { Observable, lastValueFrom } from 'rxjs';
import { Workbook, Worksheet } from 'exceljs';
import * as FileSaver from 'file-saver';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import {
  AsesorSemana, CumplimientoSupervisores, EstadoAsesorSemana, EvalVendedorService, MOTIVOS_EXCLUSION, ResultadoSemana,
  SemanaSupervision, TiendaSemana, VARIABLES_RUGE, VariableRuge,
} from '../../services/eval-vendedor.service';

interface FilaCrecimiento {
  vendedor: string; tienda: string;
  notas: (number | null)[];          // una por semana mostrada
  cambio: number | null;             // última nota − primera del mes
  vars: { k: VariableRuge; valor: number | null; cambio: number | null }[];
}

const TEXTO_RESULTADO: Record<ResultadoSemana, string> = {
  cumplio: 'Cumplió', parcial: 'Parcial', no_cumplio: 'No cumplió', en_curso: 'En curso', sin_equipo: 'Sin equipo',
};
const TEXTO_ESTADO: Record<EstadoAsesorSemana, string> = {
  a_tiempo: 'A tiempo', tarde: 'Fuera de plazo', falta: 'No evaluado', pendiente: 'Pendiente', excluido: 'No corresponde',
};
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** Cumplimiento semanal de los supervisores Realzza: ¿evaluaron a todo su equipo de lunes a sábado? */
@Component({
  selector: 'app-cumplimiento-supervisores',
  standalone: true,
  imports: [...SHARED_MATERIAL_IMPORTS],
  templateUrl: './cumplimiento-supervisores.component.html',
  styleUrl: './cumplimiento-supervisores.component.css',
})
export class CumplimientoSupervisoresComponent implements OnChanges {
  private srv = inject(EvalVendedorService);
  @Input() data: CumplimientoSupervisores | null = null;
  @Input() tienda = '';              // '' = todas las que puede ver
  @Input() etiquetaMes = '';
  @Output() cambio = new EventEmitter<void>();
  @Output() evaluar = new EventEmitter<{ vendedor: string; semana: string }>();

  readonly variables = VARIABLES_RUGE;
  readonly motivos = MOTIVOS_EXCLUSION;
  semSel = '';
  crecimiento: FilaCrecimiento[] = [];
  marcando = '';                     // asesor al que se le está eligiendo el motivo
  guardando = false;
  error = '';

  ngOnChanges(): void {
    const s = this.data?.semanas || [];
    if (!s.some(x => x.lunes === this.semSel)) this.semSel = s.length ? s[s.length - 1].lunes : '';
    this.crecimiento = this.armarCrecimiento();
  }

  nombreTienda(id: string): string { return id === 'REALZZA PIURA' ? 'Piura' : id === 'REALZZA LIMA' ? 'Lima' : 'Chiclayo'; }
  textoResultado(r: ResultadoSemana): string { return TEXTO_RESULTADO[r]; }
  textoEstado(e: EstadoAsesorSemana): string { return TEXTO_ESTADO[e]; }
  fecha(iso: string | null): string { return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—'; }
  dia(iso: string): string { return `${DIAS[new Date(`${iso}T12:00:00`).getDay()]} ${this.fecha(iso)}`; }
  dias(t: TiendaSemana): string { return t.dias.map(d => this.dia(d)).join(' · ') || '—'; }

  get resumen() { return (this.data?.resumen || []).filter(t => !this.tienda || t.tienda === this.tienda); }
  get semana(): SemanaSupervision | null { return this.data?.semanas.find(s => s.lunes === this.semSel) || null; }
  tiendasDe(s: SemanaSupervision): TiendaSemana[] { return s.tiendas.filter(t => !this.tienda || t.tienda === this.tienda); }
  tiendaEn(s: SemanaSupervision, tienda: string): TiendaSemana | undefined { return s.tiendas.find(t => t.tienda === tienda); }
  /** Resultado de cada semana del mes para una tienda (los puntos de la tarjeta). */
  semanasDe(tienda: string): { lunes: string; sabado: string; prueba: boolean; resultado: ResultadoSemana }[] {
    return (this.data?.semanas || []).flatMap(s => {
      const t = this.tiendaEn(s, tienda);
      return t ? [{ lunes: s.lunes, sabado: s.sabado, prueba: s.prueba, resultado: t.resultado }] : [];
    });
  }
  get semanasCuentan(): number { return (this.data?.semanas || []).filter(s => !s.prueba).length; }
  claseResumen(p: number | null): string { return p === null ? 'r-en_curso' : p >= 100 ? 'r-cumplio' : p >= 80 ? 'r-parcial' : 'r-no_cumplio'; }
  claseNota(n: number | null): string { return n == null ? 'n0' : n < 3 ? 'n-baja' : n < 4 ? 'n-media' : 'n-alta'; }
  signo(n: number | null): string { return n === null ? '—' : n > 0 ? `▲ ${n}` : n < 0 ? `▼ ${Math.abs(n)}` : 'Igual'; }

  private dif(a: number | null | undefined, b: number | null | undefined): number | null {
    return a == null || b == null ? null : Math.round((b - a) * 100) / 100;
  }
  /** Cómo avanza cada asesor: nota de cada semana y, por punto, su última nota y el cambio desde la primera. */
  private armarCrecimiento(): FilaCrecimiento[] {
    const semanas = this.data?.semanas || [];
    const m = new Map<string, { vendedor: string; tienda: string; porSem: (AsesorSemana | null)[] }>();
    semanas.forEach((s, i) => this.tiendasDe(s).forEach(t => t.asesores.forEach(a => {
      if (!m.has(a.vendedor)) m.set(a.vendedor, { vendedor: a.vendedor, tienda: t.tienda, porSem: semanas.map(() => null) });
      const f = m.get(a.vendedor)!;
      f.tienda = t.tienda;
      if (a.nota !== null) f.porSem[i] = a;
    })));
    return [...m.values()].map(f => {
      const con = f.porSem.filter((a): a is AsesorSemana => !!a);
      const pri = con[0], ult = con[con.length - 1];
      const varios = con.length > 1;
      return {
        vendedor: f.vendedor, tienda: f.tienda, notas: f.porSem.map(a => a?.nota ?? null),
        cambio: varios ? this.dif(pri.nota, ult.nota) : null,
        vars: VARIABLES_RUGE.map(v => ({ k: v.k, valor: ult?.[v.k] ?? null, cambio: varios ? this.dif(pri[v.k], ult[v.k]) : null })),
      };
    }).sort((a, b) => a.tienda.localeCompare(b.tienda) || a.vendedor.localeCompare(b.vendedor));
  }

  // ── A quién no corresponde evaluar esa semana ──
  async excluir(a: AsesorSemana, t: TiendaSemana, motivo: string): Promise<void> {
    if (!motivo || !this.semana) return;
    await this.guardar(this.srv.excluirDeSemana({ vendedor: a.vendedor, tienda: t.tienda, semana: this.semana.lunes, motivo }));
  }
  async quitarExclusion(a: AsesorSemana): Promise<void> {
    if (a.exclusion) await this.guardar(this.srv.quitarExclusion(a.exclusion.id));
  }
  private async guardar(peticion: Observable<{ success: boolean }>): Promise<void> {
    if (this.guardando) return;
    this.guardando = true; this.error = '';
    try { await lastValueFrom(peticion); this.marcando = ''; this.cambio.emit(); }
    catch (e: any) { this.error = e?.error?.message || 'No se pudo guardar el cambio.'; }
    finally { this.guardando = false; }
  }

  // ── Excel ──
  async exportar(): Promise<void> {
    if (!this.data) return;
    const wb = new Workbook();
    const r = wb.addWorksheet('Resumen del mes');
    r.addRow(['Tienda', 'Supervisor', 'Semanas cerradas', 'Cumplidas', 'Parciales', 'No cumplidas', 'Por evaluar', 'A tiempo', 'Fuera de plazo', 'Sin evaluar', '% a tiempo']);
    this.resumen.forEach(t => r.addRow([this.nombreTienda(t.tienda), t.supervisor, t.semanas, t.cumplidas, t.parciales, t.noCumplidas,
      t.esperados, t.aTiempo, t.tarde, t.faltan, t.pct ?? '']));
    const s = wb.addWorksheet('Por semana');
    s.addRow(['Semana', 'Tipo', 'Tienda', 'Supervisor', 'Resultado', 'Por evaluar', 'A tiempo', 'Fuera de plazo', 'Sin evaluar', 'No corresponde', '% a tiempo', 'Días que usó', 'Fechas']);
    const d = wb.addWorksheet('Detalle por asesor');
    d.addRow(['Semana', 'Tienda', 'Asesor', 'Estado', 'Fecha', 'Evaluado por', 'Nota', ...VARIABLES_RUGE.map(v => v.label), 'Motivo', 'Marcado por']);
    for (const x of this.data.semanas) {
      const rango = `${this.fecha(x.lunes)} al ${this.fecha(x.sabado)}`;
      for (const t of this.tiendasDe(x)) {
        s.addRow([rango, x.prueba ? 'Prueba' : 'Cuenta', this.nombreTienda(t.tienda), t.supervisor, this.textoResultado(t.resultado), t.esperados, t.aTiempo,
          t.tarde, t.faltan, t.excluidos, t.pct ?? '', t.dias.length, this.dias(t)]);
        t.asesores.forEach(a => d.addRow([rango, this.nombreTienda(t.tienda), a.vendedor, this.textoEstado(a.estado), this.fecha(a.fecha), a.evaluador || '',
          a.nota ?? '', ...VARIABLES_RUGE.map(v => a[v.k] ?? ''), a.exclusion?.motivo || '', a.exclusion?.registrado_por || '']));
      }
    }
    const c = wb.addWorksheet('Crecimiento');
    c.addRow(['Tienda', 'Asesor', ...this.data.semanas.map(x => `${this.fecha(x.lunes)} al ${this.fecha(x.sabado)}`), 'Cambio en el mes',
      ...VARIABLES_RUGE.flatMap(v => [v.label, `Cambio ${v.corto}`])]);
    this.crecimiento.forEach(f => c.addRow([this.nombreTienda(f.tienda), f.vendedor, ...f.notas.map(n => n ?? ''), f.cambio ?? '',
      ...f.vars.flatMap(v => [v.valor ?? '', v.cambio ?? ''])]));
    [r, s, d, c].forEach(h => this.estiloHoja(h));
    FileSaver.saveAs(new Blob([await wb.xlsx.writeBuffer()]), `Cumplimiento_Supervisores_${this.etiquetaMes.replace(/\s+/g, '_')}.xlsx`);
  }
  private estiloHoja(h: Worksheet): void {
    const cab = h.getRow(1);
    cab.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cab.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF10295C' } };
    cab.alignment = { wrapText: true, vertical: 'middle' };
    h.views = [{ state: 'frozen', ySplit: 1 }];
    h.columns.forEach(col => {
      let w = 10;
      col.eachCell?.(x => { w = Math.max(w, Math.min(42, String(x.value ?? '').length + 2)); });
      col.width = w;
    });
  }
}
