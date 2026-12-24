import { Component, OnInit, inject } from '@angular/core';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { CargaComponent } from '../../shared/skeleton/carga.component';
import {
  ArchivoGeneracion, Generacion, GeneracionBaseService, ResumenGeneracion,
} from '../../services/generacion-base.service';

interface EstadoSubida { subiendo: boolean; txt: string; pct: number; error: string; ok: string; }

/**
 * Generación de Base (solo admin): fin de mes y retanqueo quincenal.
 * Paso 1 (este): crear la generación y subir sus archivos — AFILIACIONES y consulta masiva.
 * Pasos 2-4 (candidatos, limpieza/asignación, descargas) se construyen después de validar
 * el cálculo contra el GeneradorBBDD del 30-nov.
 */
@Component({
  selector: 'app-generacion-base',
  imports: [...SHARED_MATERIAL_IMPORTS, CargaComponent],
  templateUrl: './generacion-base.component.html',
  styleUrl: './generacion-base.component.css',
})
export class GeneracionBaseComponent implements OnInit {
  private srv = inject(GeneracionBaseService);

  readonly pasos = [
    { n: 1, titulo: 'Archivos', desc: 'Afiliaciones y consulta masiva' },
    { n: 2, titulo: 'Candidatos', desc: 'Retanqueo desde afectaciones y cuotas' },
    { n: 3, titulo: 'Limpieza y asignación', desc: 'Teléfonos, migración, vendedores' },
    { n: 4, titulo: 'Descargas', desc: 'Base Piso, Realzza, DNIs, resumen' },
  ];
  readonly archivosDef: { tipo: ArchivoGeneracion; titulo: string; icono: string; ayuda: string }[] = [
    { tipo: 'afiliaciones', titulo: 'Afiliaciones', icono: 'how_to_reg',
      ayuda: 'Export del sistema. Entran solo las APROBADAS con bancarización BOK u NB.' },
    { tipo: 'masiva', titulo: 'Consulta masiva', icono: 'manage_search',
      ayuda: 'Archivo REPORTE_FINAL (.xls). Entran todos los DNI.' },
  ];

  generaciones: Generacion[] = [];
  cargando = false;
  errorLista = '';

  // Nueva generación
  nuevoTipo: Generacion['tipo'] = 'FIN_MES';
  nuevoPeriodo = '';
  nuevaFecha = '';
  creando = false;
  errorCrear = '';

  seleccion: Generacion | null = null;
  resumen: ResumenGeneracion | null = null;
  cargandoResumen = false;
  confirmarBorrar = false;
  subidas: Record<ArchivoGeneracion, EstadoSubida> = {
    afiliaciones: { subiendo: false, txt: '', pct: 0, error: '', ok: '' },
    masiva: { subiendo: false, txt: '', pct: 0, error: '', ok: '' },
  };

  ngOnInit(): void {
    // Por defecto: la base del mes siguiente, con corte hoy.
    const hoy = new Date();
    const sig = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1);
    this.nuevoPeriodo = `${sig.getFullYear()}-${String(sig.getMonth() + 1).padStart(2, '0')}`;
    this.nuevaFecha = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    this.cargar();
  }

  get ocupado(): boolean {
    return this.subidas.afiliaciones.subiendo || this.subidas.masiva.subiendo;
  }

  cargar(seleccionarId?: number): void {
    this.cargando = true; this.errorLista = '';
    this.srv.listar().subscribe({
      next: (l) => {
        this.generaciones = l; this.cargando = false;
        const id = seleccionarId ?? this.seleccion?.id;
        const g = l.find(x => x.id === id) ?? null;
        if (g) this.elegir(g, true);
      },
      error: () => { this.cargando = false; this.errorLista = 'No se pudo cargar la lista de generaciones.'; },
    });
  }

  crear(): void {
    if (this.creando) return;
    this.errorCrear = '';
    if (!this.nuevoPeriodo || !this.nuevaFecha) { this.errorCrear = 'Completa el mes de la base y la fecha de corte.'; return; }
    this.creando = true;
    this.srv.crear(this.nuevoTipo, this.nuevoPeriodo, this.nuevaFecha).subscribe({
      next: (r) => { this.creando = false; this.cargar(r.id); },
      error: (e) => { this.creando = false; this.errorCrear = e?.error?.message || 'No se pudo crear la generación.'; },
    });
  }

  elegir(g: Generacion, refrescar = false): void {
    if (this.ocupado) return;
    if (!refrescar && this.seleccion?.id === g.id) return;
    this.seleccion = g;
    this.confirmarBorrar = false;
    for (const k of Object.keys(this.subidas) as ArchivoGeneracion[]) {
      this.subidas[k] = { subiendo: false, txt: '', pct: 0, error: '', ok: refrescar ? this.subidas[k].ok : '' };
    }
    this.cargarResumen();
  }

  cargarResumen(): void {
    if (!this.seleccion) return;
    this.cargandoResumen = true;
    this.srv.resumen(this.seleccion.id).subscribe({
      next: (r) => { this.resumen = r; this.cargandoResumen = false; },
      error: () => { this.resumen = null; this.cargandoResumen = false; },
    });
  }

  borrar(): void {
    if (!this.seleccion) return;
    const id = this.seleccion.id;
    this.srv.eliminar(id).subscribe({
      next: () => { this.seleccion = null; this.resumen = null; this.confirmarBorrar = false; this.cargar(); },
      error: (e) => { this.confirmarBorrar = false; this.errorLista = e?.error?.message || 'No se pudo eliminar.'; },
    });
  }

  async onArchivo(tipo: ArchivoGeneracion, ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const archivo = input.files?.[0];
    input.value = '';
    if (!archivo || !this.seleccion || this.ocupado) return;
    const s = this.subidas[tipo];
    Object.assign(s, { subiendo: true, txt: '', pct: 0, error: '', ok: '' });
    try {
      const r = await this.srv.subir(this.seleccion.id, tipo, archivo, (txt, pct) => { s.txt = txt; s.pct = pct; });
      s.ok = `${r.filas.toLocaleString('es-PE')} filas guardadas` + (r.sinDni ? ` · ${r.sinDni} sin DNI (no se guardaron)` : '');
      this.cargar(this.seleccion.id);
    } catch (e: any) {
      s.error = e?.message || 'No se pudo subir el archivo.';
    } finally {
      s.subiendo = false;
    }
  }

  archivoDe(tipo: ArchivoGeneracion) {
    return this.resumen?.archivos.find(a => a.tipo === tipo) ?? null;
  }

  tipoTxt(t: Generacion['tipo']): string {
    return t === 'FIN_MES' ? 'Fin de mes' : 'Quincena';
  }

  periodoTxt(p: string): string {
    const [a, m] = p.split('-').map(Number);
    const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    return `${meses[(m || 1) - 1]} ${a}`;
  }
}
