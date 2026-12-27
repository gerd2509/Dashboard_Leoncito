import { Component, OnInit, inject } from '@angular/core';
import * as XLSX from 'xlsx';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { CargaComponent } from '../../shared/skeleton/carga.component';
import {
  ArchivoGeneracion, Candidato, Generacion, GeneracionBaseService, LocalFijo, MicrozonaFija,
  ResumenCandidatos, ResumenGeneracion,
} from '../../services/generacion-base.service';

interface EstadoSubida { subiendo: boolean; txt: string; pct: number; error: string; ok: string; }

/**
 * Generación de Base (solo admin): fin de mes y retanqueo quincenal.
 * Paso 1: crear la generación y subir sus archivos — AFILIACIONES (y consulta masiva solo en quincena).
 * Paso 2: candidatos (Filtrador del GeneradorBBDD) calculados en el servidor desde ventas +
 * primeras cuotas con la fecha de corte; validado 99,5 % contra el Excel del 30-nov.
 * Pasos 3-4 (limpieza/asignación, descargas) vienen después.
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
    { n: 1, titulo: 'Archivos', desc: 'Afiliaciones (+ masiva en quincena)' },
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

  /** La consulta masiva solo se usa en la quincena; fin de mes solo pide afiliaciones. */
  get archivosVisibles() {
    const quincena = this.seleccion?.tipo === 'QUINCENA';
    return this.archivosDef.filter(a => a.tipo !== 'masiva' || quincena);
  }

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

  // Paso 2
  cand: ResumenCandidatos | null = null;
  cargandoCand = false;
  calculando = false;
  descargando = false;
  errorCand = '';

  // Tablas fijas
  verFijas = false;
  locales: LocalFijo[] = [];
  microzonas: MicrozonaFija[] = [];
  cargandoFijas = false;
  filtroMz = '';
  nuevaMz = '';
  errorFijas = '';

  ngOnInit(): void {
    // Por defecto: la base del mes siguiente, con corte hoy.
    const hoy = new Date();
    const sig = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1);
    this.nuevoPeriodo = `${sig.getFullYear()}-${String(sig.getMonth() + 1).padStart(2, '0')}`;
    this.nuevaFecha = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    this.cargar();
  }

  get ocupado(): boolean {
    return this.subidas.afiliaciones.subiendo || this.subidas.masiva.subiendo || this.calculando;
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
    this.cargarCandidatos();
  }

  cargarResumen(): void {
    if (!this.seleccion) return;
    this.cargandoResumen = true;
    this.srv.resumen(this.seleccion.id).subscribe({
      next: (r) => { this.resumen = r; this.cargandoResumen = false; },
      error: () => { this.resumen = null; this.cargandoResumen = false; },
    });
  }

  cargarCandidatos(): void {
    if (!this.seleccion) return;
    this.cargandoCand = true; this.errorCand = '';
    this.srv.resumenCandidatos(this.seleccion.id).subscribe({
      next: (r) => { this.cand = r.calculado_en ? r : null; this.cargandoCand = false; },
      error: () => { this.cand = null; this.cargandoCand = false; },
    });
  }

  calcular(): void {
    if (!this.seleccion || this.ocupado) return;
    this.calculando = true; this.errorCand = '';
    const id = this.seleccion.id;
    this.srv.calcularCandidatos(id).subscribe({
      next: () => { this.calculando = false; this.cargar(id); },
      error: (e) => { this.calculando = false; this.errorCand = e?.error?.message || 'No se pudo calcular los candidatos.'; },
    });
  }

  /** Excel con los que entran (o todos, con el motivo de descarte). */
  descargar(todos: boolean): void {
    if (!this.seleccion || this.descargando) return;
    const g = this.seleccion;
    this.descargando = true; this.errorCand = '';
    this.srv.candidatos(g.id, todos).subscribe({
      next: (l) => {
        this.descargando = false;
        const si = (b: boolean) => (b ? 'SI' : 'NO');
        const filas = l.map((c: Candidato) => ({
          DNI: c.dni, CuotasAdeuda: c.cuotas_adeuda, CuotasPagadas: c.cuotas_pagadas,
          UltimaFechaPago: c.ultima_fecha_pago, Dias: c.dias, AtrasoMaximo: c.atraso_max,
          UltEstado: c.ult_estado, Vivienda: c.vivienda, Microzona: c.microzona, TipoCliente: c.tipo_cliente,
          VctoProxNoPagado: c.vcto_prox, AtrasoUltimaCompra: c.atraso_ult_cv, RangoAtrasos: c.rango,
          Vigencia: c.vigencia, Retanqueo: si(c.retanqueo), Dormido: si(c.dormido),
          EnBaseDelMes: si(c.en_base), GestionadoContactMes: si(c.en_gestion),
          ...(todos ? { Entra: si(c.entra), Motivo: c.motivo || '' } : {}),
        }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Candidatos');
        XLSX.writeFile(wb, `Candidatos_${g.tipo === 'FIN_MES' ? 'FinDeMes' : 'Quincena'}_${g.periodo}${todos ? '_todos' : ''}.xlsx`);
      },
      error: () => { this.descargando = false; this.errorCand = 'No se pudo descargar el detalle.'; },
    });
  }

  abrirFijas(): void {
    this.verFijas = !this.verFijas;
    if (!this.verFijas || this.locales.length) return;
    this.cargandoFijas = true; this.errorFijas = '';
    this.srv.config().subscribe({
      next: (r) => { this.locales = r.locales; this.microzonas = r.microzonas; this.cargandoFijas = false; },
      error: () => { this.cargandoFijas = false; this.errorFijas = 'No se pudieron cargar las tablas fijas.'; },
    });
  }

  get microzonasFiltradas(): MicrozonaFija[] {
    const f = this.filtroMz.trim().toUpperCase();
    return f ? this.microzonas.filter(m => m.microzona.toUpperCase().includes(f) || (m.zona || '').toUpperCase().includes(f)) : this.microzonas;
  }

  /** Cambia un check y lo guarda al toque; si falla, lo devuelve como estaba. */
  cambiarLocal(l: LocalFijo): void {
    l.filtro_bds = !l.filtro_bds; this.errorFijas = '';
    this.srv.guardarLocal(l).subscribe({ error: () => { l.filtro_bds = !l.filtro_bds; this.errorFijas = 'No se pudo guardar el local.'; } });
  }

  cambiarMz(m: MicrozonaFija, campo: 'atendida' | 'dormidos'): void {
    m[campo] = !m[campo]; this.errorFijas = '';
    this.srv.guardarMicrozona(m).subscribe({ error: () => { m[campo] = !m[campo]; this.errorFijas = 'No se pudo guardar la microzona.'; } });
  }

  agregarMz(): void {
    const nombre = this.nuevaMz.trim().toUpperCase();
    if (!nombre) return;
    if (this.microzonas.some(m => m.microzona.toUpperCase() === nombre)) { this.errorFijas = 'Esa microzona ya existe.'; return; }
    const m: MicrozonaFija = { microzona: nombre, zona: null, atendida: true, dormidos: false };
    this.srv.guardarMicrozona(m).subscribe({
      next: () => { this.microzonas = [...this.microzonas, m].sort((a, b) => a.microzona.localeCompare(b.microzona)); this.nuevaMz = ''; },
      error: () => { this.errorFijas = 'No se pudo agregar la microzona.'; },
    });
  }

  borrar(): void {
    if (!this.seleccion) return;
    const id = this.seleccion.id;
    this.srv.eliminar(id).subscribe({
      next: () => { this.seleccion = null; this.resumen = null; this.cand = null; this.confirmarBorrar = false; this.cargar(); },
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
