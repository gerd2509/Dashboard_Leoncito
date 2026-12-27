import { Component, OnInit, inject } from '@angular/core';
import { SHARED_MATERIAL_IMPORTS } from '../../common_imports';
import { SkeletonComponent } from '../../../shared/skeleton/skeleton.component';
import { ExpedientesMotoService, FilaExpediente, MarcaExpediente, diaCorto } from '../../../services/expedientes-moto.service';

type Vista = 'pendientes' | 'atrasados' | 'entregados';
interface ChipPaso { n: number; texto: string; clase: 'ok' | 'now' | 'off' | 'bad'; }

/**
 * "Mis expedientes de motos" de Mi Panel (Realzza): cada moto facturada a nombre del asesor con
 * sus 4 pasos (bancarización → documentos para inmatricular → inmatriculación → expediente).
 * El asesor solo marca; el jefe de tienda lo verifica desde el Panel del supervisor.
 * Plazos y reglas: services/_expedientes.js del servidor.
 */
@Component({
  selector: 'app-mis-expedientes',
  standalone: true,
  imports: [...SHARED_MATERIAL_IMPORTS, SkeletonComponent],
  templateUrl: './mis-expedientes.component.html',
  styleUrl: './mis-expedientes.component.css',
})
export class MisExpedientesComponent implements OnInit {
  private srv = inject(ExpedientesMotoService);

  abierto = true;
  cargando = false;
  error = false;
  vista: Vista = 'pendientes';
  hoy = '';
  plazo = 3;
  desde = '';
  /** Antes del inicio del control (2-ene-2027) la sección no se muestra si no hay nada. */
  get mostrar(): boolean { return this.error || this.filas.length > 0 || (!!this.hoy && this.hoy >= this.desde); }
  filas: FilaExpediente[] = [];
  expandido: number | null = null;   // CV con la lista de documentos abierta
  guardando: number | null = null;
  errores: Record<number, string> = {};
  readonly dia = diaCorto;

  get pendientes(): FilaExpediente[] { return this.filas.filter(f => f.paso <= 4); }
  get atrasados(): FilaExpediente[] { return this.filas.filter(f => f.atrasado); }
  get observados(): FilaExpediente[] { return this.filas.filter(f => f.observado); }
  get entregados(): FilaExpediente[] { return this.filas.filter(f => f.paso === 5); }
  get visibles(): FilaExpediente[] {
    const l = this.vista === 'atrasados' ? this.atrasados : this.vista === 'entregados' ? this.entregados : this.pendientes;
    return [...l].sort((a, b) => +b.observado - +a.observado || b.diasAtraso - a.diasAtraso || a.fecha_cv.localeCompare(b.fecha_cv));
  }

  ngOnInit(): void { this.cargar(); }

  cargar(): void {
    this.cargando = true;
    this.error = false;
    this.srv.mios().subscribe({
      next: (r) => { this.hoy = r.hoy; this.plazo = r.plazo; this.desde = r.desde || ''; this.filas = r.rows || []; this.cargando = false; },
      error: () => { this.error = true; this.cargando = false; },
    });
  }

  irAExpedientes(): void {
    this.abierto = true;
    this.vista = this.observados.length ? 'pendientes' : 'atrasados';
    setTimeout(() => document.getElementById('mis-expedientes')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  marcar(f: FilaExpediente, marca: MarcaExpediente): void {
    if (this.guardando) return;
    this.guardando = f.codigo_cv;
    delete this.errores[f.codigo_cv];
    this.srv.marcar(f.codigo_cv, marca).subscribe({
      next: (r) => {
        this.filas = this.filas.map(x => (x.codigo_cv === f.codigo_cv ? r.fila : x));
        if (r.fila.paso === 5 && this.expandido === f.codigo_cv) this.expandido = null;
        this.guardando = null;
      },
      error: (e) => { this.errores[f.codigo_cv] = e?.error?.message || 'No se pudo guardar. Revisa tu conexión.'; this.guardando = null; },
    });
  }

  marcarDoc(f: FilaExpediente, clave: string, ev: Event): void {
    this.marcar(f, { doc: clave, ok: (ev.target as HTMLInputElement).checked });
  }

  /** Deshacer el último paso marcado (por si se marcó por error). */
  deshacer(f: FilaExpediente): void {
    const paso = f.paso === 2 ? 'banc' : f.paso === 3 ? 'docs' : f.paso === 4 ? 'inmat' : null;
    if (paso) this.marcar(f, { paso, hecho: false });
  }

  chips(f: FilaExpediente): ChipPaso[] {
    const atr = (t: string) => `${t}: ${f.diasAtraso} ${f.diasAtraso === 1 ? 'día' : 'días'} de atraso`;
    const actual = (n: number, normal: string, tarde: string): ChipPaso =>
      ({ n, texto: f.atrasado ? atr(tarde) : normal, clase: f.atrasado ? 'bad' : 'now' });
    const p = f.paso;
    return [
      f.banc_en ? { n: 1, texto: `Bancarización solicitada ${diaCorto(f.banc_en)}`, clase: 'ok' }
        : actual(1, '¿Ya solicitaste la bancarización?', 'Bancarización sin solicitar'),
      f.docs_en ? { n: 2, texto: `Documentos enviados ${diaCorto(f.docs_en)}`, clase: 'ok' }
        : p === 2 ? actual(2, '¿Ya enviaste los documentos a inmatricular?', 'Documentos sin enviar') : { n: 2, texto: 'Documentos', clase: 'off' },
      f.inmat_en ? { n: 3, texto: `Inmatriculación recibida ${diaCorto(f.inmat_en)}`, clase: 'ok' }
        : p === 3 ? actual(3, '¿Ya llegó la inmatriculación?', 'Inmatriculación sin recibir') : { n: 3, texto: 'Inmatriculación', clase: 'off' },
      f.entregado_en ? { n: 4, texto: `Expediente entregado ${diaCorto(f.entregado_en)}`, clase: 'ok' }
        : p === 4 ? actual(4, `Expediente: ${f.completos} de ${f.total} documentos`, `Expediente (${f.completos} de ${f.total})`) : { n: 4, texto: 'Expediente', clase: 'off' },
    ];
  }

  plazoTexto(f: FilaExpediente): string {
    if (f.paso === 5) return f.verificado ? `Verificado${f.verificado_por ? ' por ' + f.verificado_por : ''} el ${diaCorto(f.verificado_en)}` : 'Entregado · falta que tu jefe lo verifique';
    if (!f.vence) return '';
    if (f.atrasado) return `Venció el ${diaCorto(f.vence)}`;
    return f.vence === this.hoy ? 'Todo vence hoy' : `Todo vence el ${diaCorto(f.vence)}`;
  }

  puedeEntregar(f: FilaExpediente): boolean { return f.casado !== null && f.completos === f.total; }
  porCv(_: number, f: FilaExpediente): number { return f.codigo_cv; }
}
