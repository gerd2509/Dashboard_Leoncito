import { Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { lastValueFrom } from 'rxjs';
import { Workbook } from 'exceljs';
import * as FileSaver from 'file-saver';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { CargaComponent } from '../../shared/skeleton/carga.component';
import { AuthService } from '../../services/auth.service';
import { CapSedesService } from '../../services/cap-sedes.service';
import { AsesoresPorTienda, TIENDAS_REALZZA_TODAS } from '../../shared/asesores-por-tienda';
import { CumplimientoSupervisoresComponent } from './cumplimiento-supervisores.component';
import { tiendaDeSedeRealzza } from '../../shared/canal-usuario';
import {
  CumplimientoSupervisores, EmbudoAsesor, EvalVendedor, EvalVendedorService, NotaSemanal, SoporteBitacora, VARIABLES_EVAL, VARIABLES_RUGE,
  VariableEval, VariableRuge,
} from '../../services/eval-vendedor.service';

/** Ruge Realzza: las notas semanales cuentan desde la marcha blanca (semana del 21/12/2026). */
const RUGE_DESDE = '2026-12-21';
import { nombreDia, ultimoDiaEvaluacion } from '../../shared/semana-evaluacion';
import {
  AMBITOS_GESTION, DiaEntrada, GestionMes, LLAVE_GESTION, METAS_GESTION_MES, RealGestion, calcularGestionMes, claseGestion,
  laborableSinHorario, pctGestionTexto, realVacio,
} from '../../shared/gestion-mes';
import { HorarioCambio, HorarioReglas, HorariosService, estadoDiaAsesor } from '../../services/horarios.service';
import { manejaKommo } from '../../shared/asesores';
import { CargaVentasService } from '../../services/carga-ventas.service';
import { TIENDAS_RZ, calcularBonosRealzza, ventaBonoDesdeFila, VentaBonoRz } from '../../shared/bonos-realzza';
import { RUGE_DESDE as RUGE_MES_DESDE, ResultadoRuge, calcularRuge, categoriasDeTienda, textoEstadoRuge } from '../../shared/ruge-categorias';
/** Notas que exigen comentario. */
const NOTAS_CON_COMENTARIO = [1, 2, 5];

/** Meta mínima obligatoria de motos por vendedor al mes. */
const META_MOTOS = 12;
/** Alerta crítica: vendedores con esta cantidad de motos o menos. */
const UMBRAL_CRITICO = 2;

type Estado = 'EN FOCO' | 'FUERA DE FOCO';
type Seguimiento = 'aldia' | 'atrasado' | 'sin';

interface Fila {
  vendedor: string;
  tienda: string;
  motos: number;
  ventas: number;
  hist: { etiqueta: string; motos: number; actual: boolean }[];
  brecha: number;
  proyeccion: number;
  ritmoSemana: number | null;   // motos por semana que le faltan (null = mes cerrado)
  estado: Estado;
  critico: boolean;
  ev: EvalVendedor | null;
  promedio: number | null;
  ultimaBitacora: string | null;
  nBitacoraMes: number;
  seguimiento: Seguimiento;
  embudo: EmbudoAsesor;
  semanas: NotaSemanal[];        // notas semanales Ruge del mes (por lunes)
  notaSem: number | null;        // promedio de las notas semanales
  gestion: GestionMes | null;    // % de gestión del mes (null = sin dato o mes futuro)
  monto: number;                 // monto neto del mes (regla de Pago de Bonos)
  ruge: ResultadoRuge[] | null;  // categorías Ruge Realzza del mes (null = antes de ene-2027)
}

/** Gestión del mes ya indexada por asesor + horarios de Chiclayo. */
interface DatosGestion { porAsesor: Map<string, Map<string, RealGestion>>; pendPub: Map<string, number>; reglas: HorarioReglas | null; cambios: HorarioCambio[]; }
const normNombre = (v: string) => (v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MES_CORTO = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

/**
 * Evaluación y Plan de Desarrollo por Vendedor — Realzza (Chiclayo, Piura, Lima).
 * Meta 12 motos/mes (vendedor de la venta, todas las motos, contadas al cierre del mes):
 * EN FOCO / FUERA DE FOCO + alerta crítica (≤2). La jefatura califica 4 variables (1-5)
 * una vez al mes, escribe diagnóstico y plan de acción, y lleva una bitácora DIARIA del
 * soporte/coaching que le da al vendedor. Ficha individual imprimible para gerencia.
 */
@Component({
  selector: 'app-evaluacion-vendedor',
  standalone: true,
  imports: [...SHARED_MATERIAL_IMPORTS, CargaComponent, CumplimientoSupervisoresComponent],
  templateUrl: './evaluacion-vendedor.component.html',
  styleUrl: './evaluacion-vendedor.component.css',
})
export class EvaluacionVendedorComponent implements OnInit {
  private srv = inject(EvalVendedorService);
  private auth = inject(AuthService);
  private cap = inject(CapSedesService);
  private horarios = inject(HorariosService);
  private ventasSrv = inject(CargaVentasService);
  readonly textoRuge = textoEstadoRuge;
  // Gestión del mes (misma fórmula que el Panel de Supervisión y la medición de Cierre de Gestión).
  readonly ambitosGestion = AMBITOS_GESTION;
  readonly metasGestion = METAS_GESTION_MES;
  readonly llaveGestion = Math.round(LLAVE_GESTION * 100);
  readonly pctGestion = pctGestionTexto;
  readonly claseGestion = claseGestion;
  gestionError = false;
  private asesores = new AsesoresPorTienda(this.cap);
  @ViewChild('fichaPrint') fichaPrint?: ElementRef<HTMLElement>;

  readonly META = META_MOTOS;
  readonly CRITICO = UMBRAL_CRITICO;
  readonly variables = VARIABLES_EVAL;
  readonly variablesRuge = VARIABLES_RUGE;
  readonly notas = [1, 2, 3, 4, 5];
  readonly MESES = MESES;
  readonly TIENDAS = [
    { id: 'REALZZA', nombre: 'Chiclayo' },
    { id: 'REALZZA PIURA', nombre: 'Piura' },
    { id: 'REALZZA LIMA', nombre: 'Lima' },
  ];
  readonly TIPOS_ACCION = ['Acompañamiento en piso', 'Feedback 1 a 1', 'Role-play', 'Revisión de embudo / Kommo',
    'Capacitación de producto', 'Revisión de seguimiento a clientes', 'Llamada de seguimiento', 'Otro'];
  readonly anios: number[] = [];

  tiendas = this.calcularTiendas();
  /** Hasta que el servidor confirme las tiendas del usuario no se ofrece el selector. */
  tiendasListas = this.auth.getUsuario()?.rol === 'admin';
  tiendaSel = this.tiendas.length > 1 ? '' : (this.tiendas[0]?.id || 'REALZZA');
  anio = new Date().getFullYear();
  mes = new Date().getMonth() + 1;
  filtroEstado: '' | 'critico' | 'fuera' | 'foco' | 'sinEval' | 'cerca' = '';

  cargando = false;
  mensaje = ''; tipoMensaje: 'ok' | 'error' = 'ok';
  corte: string | null = null;
  filas: Fila[] = [];

  // ── Cumplimiento semanal de los supervisores ──
  vista: 'vendedores' | 'supervisores' = 'vendedores';
  readonly esAdmin = this.auth.getUsuario()?.rol === 'admin';
  cumplimiento: CumplimientoSupervisores | null = null;
  async cargarCumplimiento(): Promise<void> {
    const [anio, mes] = [this.anio, this.mes];
    const d = await lastValueFrom(this.srv.supervisores(anio, mes)).catch(e => { console.error(e); return null; });
    if (anio === this.anio && mes === this.mes) this.cumplimiento = d;
  }
  /** Aviso al supervisor: cuántos le faltan esta semana en su tienda. */
  get avisoSemana(): { faltan: number; total: number; vence: string; prueba: boolean } | null {
    const s = this.cumplimiento?.semanas.find(x => !x.cerrada);
    const t = s?.tiendas;
    if (this.esAdmin || !s || t?.length !== 1 || !t[0].esperados) return null;
    return { faltan: t[0].faltan, total: t[0].esperados, vence: s.sabado, prueba: s.prueba };
  }
  evaluarAsesor(vendedor: string, semana: string): void {
    const f = this.filas.find(x => x.vendedor === vendedor);
    if (!f) { this.aviso('Ese asesor ya no está activo en el CAP.', 'error'); return; }
    this.abrir(f);
    if (this.semanasFicha.some(s => s.lunes === semana)) this.elegirSemana(semana);
  }

  // ── Ficha ──
  sel: Fila | null = null;
  form: EvalVendedor | null = null;
  bitacora: SoporteBitacora[] = [];
  nueva: SoporteBitacora = this.bitacoraVacia('');
  guardando = false;

  constructor() {
    const y = new Date().getFullYear();
    for (let a = y; a >= 2025; a--) this.anios.push(a);
  }

  async ngOnInit(): Promise<void> {
    const ficha = this.srv.abrirFicha;
    this.srv.abrirFicha = null;
    await this.cargar();
    if (ficha && this.filas.length) this.evaluarAsesor(ficha.vendedor, ficha.semana);
  }

  // ───────────── Datos ─────────────
  private calcularTiendas(): { id: string; nombre: string }[] {
    const u: any = this.auth.getUsuario();
    const todas = [{ id: 'REALZZA', nombre: 'Chiclayo' }, { id: 'REALZZA PIURA', nombre: 'Piura' }, { id: 'REALZZA LIMA', nombre: 'Lima' }];
    if (!u || u.rol === 'admin') return todas;
    const sedes = this.auth.sedesUsuario().map(x => (x || '').toString().toUpperCase());
    if (sedes.some(x => x === 'TODAS')) return todas;
    const propias = new Set(sedes.filter(x => x.includes('REALZZA')).map(x => tiendaDeSedeRealzza(x) as string));
    if (!propias.size) return todas;
    return todas.filter(t => propias.has(t.id));
  }
  nombreTienda(id: string): string { return this.TIENDAS.find(t => t.id === id)?.nombre || id; }

  private aviso(m: string, tipo: 'ok' | 'error' = 'ok'): void {
    this.mensaje = m; this.tipoMensaje = tipo;
    setTimeout(() => { if (this.mensaje === m) this.mensaje = ''; }, 5000);
  }

  private hoyIso(): string {
    const d = new Date(); const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  async cargar(): Promise<void> {
    this.cargando = true;
    try {
      this.semanasMes = this.calcularSemanas();
      this.semanasFicha = this.conSemanaEnCurso(this.semanasMes);
      const sems = this.semanasFicha;
      const conRuge = `${this.anio}-${String(this.mes).padStart(2, '0')}` >= RUGE_MES_DESDE;
      const [mot, ev, notasSem, , , datosGestion, filasMonto] = await Promise.all([
        lastValueFrom(this.srv.motos(this.anio, this.mes)),
        lastValueFrom(this.srv.delMes(this.anio, this.mes)),
        sems.length ? lastValueFrom(this.srv.notasSemanales(sems[0].lunes, sems[sems.length - 1].lunes)).catch(e => { console.error(e); return null; }) : Promise.resolve([] as NotaSemanal[]),
        this.asesores.cargar(),
        this.cargarCumplimiento(),
        this.cargarGestion(),
        conRuge ? lastValueFrom(this.ventasSrv.obtenerVentasRealzzaModulo(this.anio)).catch(e => { console.error(e); return null; }) : Promise.resolve(null),
      ]);
      this.montoError = conRuge && filasMonto === null;
      const montos = this.montosDelMes(filasMonto || []);
      this.gestionError = datosGestion === null;
      // El servidor dice qué tiendas tiene a cargo (sede de la cuenta o, si es "todas", las del CAP).
      if (Array.isArray(ev?.tiendas)) {
        const suyas = ev.tiendas;
        this.tiendas = this.TIENDAS.filter(t => suyas.includes(t.id));
        if (!this.tiendas.some(t => t.id === this.tiendaSel)) this.tiendaSel = this.tiendas.length === 1 ? this.tiendas[0].id : '';
      }
      this.tiendasListas = true;
      this.notasError = notasSem === null;
      const semPorVend = new Map<string, NotaSemanal[]>();
      for (const n of notasSem || []) {
        const v = (n.vendedor || '').toUpperCase().trim();
        if (!semPorVend.has(v)) semPorVend.set(v, []);
        semPorVend.get(v)!.push(n);
      }
      this.corte = mot?.corte || null;

      // Motos/ventas por vendedor y mes ("aaaa-m").
      const porVend = new Map<string, Map<string, { motos: number; ventas: number }>>();
      for (const r of mot?.rows || []) {
        const v = (r.vendedor || '').toUpperCase().trim();
        if (!porVend.has(v)) porVend.set(v, new Map());
        porVend.get(v)!.set(`${r.anio}-${r.mes}`, { motos: r.motos, ventas: r.ventas });
      }
      const evPorVend = new Map<string, EvalVendedor>();
      for (const e of ev?.evaluaciones || []) evPorVend.set((e.vendedor || '').toUpperCase().trim(), e);

      // Los 4 meses del histórico (3 anteriores + el elegido).
      const meses: { a: number; m: number }[] = [];
      for (let i = 3; i >= 0; i--) { const d = new Date(this.anio, this.mes - 1 - i, 1); meses.push({ a: d.getFullYear(), m: d.getMonth() + 1 }); }

      // Avance del mes: días con data (corte) vs días del mes.
      const diasMes = new Date(this.anio, this.mes, 0).getDate();
      let diaCorte = diasMes;
      if (this.corte) {
        const [ca, cm, cd] = this.corte.split('-').map(Number);
        if (ca === this.anio && cm === this.mes) diaCorte = cd;
        else if (ca < this.anio || (ca === this.anio && cm < this.mes)) diaCorte = 0;   // mes sin data aún
      }
      const mesAbierto = diaCorte < diasMes;
      const hoy = this.hoyIso();
      const finMes = `${this.anio}-${String(this.mes).padStart(2, '0')}-${String(diasMes).padStart(2, '0')}`;
      const refSeg = hoy < finMes ? hoy : finMes;

      const filas: Fila[] = [];
      for (const t of TIENDAS_REALZZA_TODAS) {
        if (!this.tiendas.some(x => x.id === t)) continue;
        for (const vendedor of this.asesores.listaDe(t) || []) {
          const m = porVend.get(vendedor);
          const act = m?.get(`${this.anio}-${this.mes}`);
          const motos = act?.motos || 0;
          const e = evPorVend.get(vendedor) || null;
          const notas = e ? VARIABLES_EVAL.map(x => e[x.k]).filter((n): n is number => n != null) : [];
          const sop = ev?.soporte?.[vendedor];
          const ultima = sop?.ultima || null;
          const diasRestantes = diasMes - diaCorte;
          const faltan = Math.max(0, META_MOTOS - motos);
          filas.push({
            vendedor, tienda: t, motos, ventas: act?.ventas || 0,
            hist: meses.map(x => ({ etiqueta: `${MES_CORTO[x.m - 1]}`, motos: m?.get(`${x.a}-${x.m}`)?.motos || 0, actual: x.a === this.anio && x.m === this.mes })),
            brecha: faltan,
            proyeccion: mesAbierto && diaCorte > 0 ? Math.round(motos / diaCorte * diasMes) : motos,
            ritmoSemana: mesAbierto ? (faltan === 0 ? 0 : Math.round(faltan / Math.max(diasRestantes / 7, 1 / 7) * 10) / 10) : null,
            estado: motos >= META_MOTOS ? 'EN FOCO' : 'FUERA DE FOCO',
            critico: motos <= UMBRAL_CRITICO,
            ev: e,
            promedio: notas.length ? Math.round(notas.reduce((s, n) => s + n, 0) / notas.length * 10) / 10 : null,
            ultimaBitacora: ultima,
            nBitacoraMes: sop?.n_mes || 0,
            seguimiento: this.estadoSeguimiento(ultima, refSeg),
            embudo: ev?.embudo?.[vendedor] || { kommo: 0, mp: 0, interesados: 0, dias_activos: 0, llamadas: 0, int_dni: 0, compraron: 0 },
            semanas: semPorVend.get(vendedor) || [],
            notaSem: this.promedioSemanas(semPorVend.get(vendedor) || []),
            gestion: this.gestionDe(vendedor, t, datosGestion, hoy),
            monto: montos.get(vendedor) || 0,
            ruge: null,
          });
          const f = filas[filas.length - 1];
          if (conRuge) {
            const entrada = { monto: f.monto, motos: f.motos, nota: f.notaSem, gestion: f.gestion?.pct ?? null,
              semanasSinNota: this.semanasMes.filter(s => s.estado === 'pendiente' && !f.semanas.some(n => n.semana === s.lunes)).length };
            f.ruge = categoriasDeTienda(t).map(c => calcularRuge(c, entrada));
          }
        }
      }
      // Por motos vendidas de mayor a menor (empate: más ventas totales, luego nombre).
      filas.sort((a, b) => b.motos - a.motos || b.ventas - a.ventas || a.vendedor.localeCompare(b.vendedor));
      this.filas = filas;
    } catch (e) {
      console.error(e);
      this.aviso('No se pudieron cargar los datos.', 'error');
    } finally { this.cargando = false; }
  }

  // ───────────── Ruge Realzza ─────────────
  montoError = false;
  /** Monto neto del mes por vendedor con la fórmula única de Pago de Bonos (shared/bonos-realzza.ts). */
  private montosDelMes(rows: any[]): Map<string, number> {
    const out = new Map<string, number>();
    const ventas = rows.map(ventaBonoDesdeFila).filter((x): x is VentaBonoRz => !!x);
    if (!ventas.length) return out;
    const desde = new Date(this.anio, this.mes - 1, 1), fin = new Date(this.anio, this.mes, 0), hoy = new Date();
    const hasta = hoy < fin ? hoy : fin;
    const tiendaDe = (v: string, f: string) => this.asesores.tiendaDeVendedor(v, f);
    for (const t of TIENDAS_RZ) {
      for (const f of calcularBonosRealzza(ventas, t, desde, hasta, tiendaDe).filas) {
        if (f.clave === 'CALL' || f.clave === 'BRILLA') continue;
        out.set(f.clave, (out.get(f.clave) || 0) + f.neto);
      }
    }
    return out;
  }
  /** «Cerca del siguiente nivel»: le falta 20 % o menos para subir por resultado. */
  cercaDeSubir(f: Fila): boolean { return !!f.ruge?.some(r => r.siguiente && r.siguiente.pct >= 80); }
  get kCerca(): number { return this.base.filter(f => this.cercaDeSubir(f)).length; }
  get kConCategoria(): number { return this.base.filter(f => f.ruge?.some(r => r.estado === 'gana')).length; }
  get conRuge(): boolean { return `${this.anio}-${String(this.mes).padStart(2, '0')}` >= RUGE_MES_DESDE; }
  tituloRuge(f: Fila, r: ResultadoRuge): string {
    const valor = r.cat === 'ventas' ? `S/ ${Math.round(r.valor).toLocaleString('es-PE')}` : `${r.valor} motos`;
    const sig = r.siguiente ? ` · faltan ${r.cat === 'ventas' ? 'S/ ' + r.siguiente.falta.toLocaleString('es-PE') : r.siguiente.falta + ' motos'} para ${r.siguiente.nivel.nombre}` : '';
    return `${r.cat === 'ventas' ? 'Ventas' : 'Motos'}: ${valor}${sig} · ${this.textoRuge(r)}${r.bono ? ' · bono S/ ' + r.bono : ''}`;
  }

  /** 🟢 anotación hoy/ayer · 🟡 hace 2-3 días · 🔴 más de 3 días o nunca. */
  private estadoSeguimiento(ultima: string | null, ref: string): Seguimiento {
    if (!ultima) return 'sin';
    const d = (Date.parse(ref) - Date.parse(ultima)) / 86400000;
    if (d <= 1) return 'aldia';
    if (d <= 3) return 'atrasado';
    return 'sin';
  }
  textoSeguimiento(s: Seguimiento): string { return s === 'aldia' ? 'Al día' : s === 'atrasado' ? 'Atrasado' : 'Sin seguimiento'; }

  // ───────────── Ruge Realzza: nota semanal ─────────────
  // Semanas del mes = las que tienen su jueves en el mes (como la semana ISO). Solo las ya
  // empezadas y desde la marcha blanca. La categoría del mes usa el promedio de estas notas.
  semanasMes: { lunes: string; domingo: string; estado: 'hecha' | 'pendiente' | 'en_curso' }[] = [];
  /** Las que se pueden evaluar en la ficha: las del mes y, si se ve el mes actual, siempre la semana
   *  en curso aunque cruce dos meses. Esa no entra en los conteos ni en el promedio de este mes. */
  semanasFicha: typeof this.semanasMes = [];
  private conSemanaEnCurso(del: typeof this.semanasMes): typeof this.semanasMes {
    const h = new Date();
    if (this.anio !== h.getFullYear() || this.mes !== h.getMonth() + 1) return del;
    const l = new Date(h.getFullYear(), h.getMonth(), h.getDate() - (h.getDay() + 6) % 7), lunes = this.iso(l);
    if (lunes < RUGE_DESDE || del.some(s => s.lunes === lunes)) return del;
    const dom = this.iso(new Date(l.getFullYear(), l.getMonth(), l.getDate() + 6));
    const sab = ultimoDiaEvaluacion(lunes);   // sábado, o domingo si la semana tuvo feriado
    const s = { lunes, domingo: dom, estado: (sab < this.hoyIso() ? 'pendiente' : 'en_curso') as 'pendiente' | 'en_curso' };
    return [...del, s].sort((a, b) => a.lunes.localeCompare(b.lunes));
  }
  /** Mes en el que cuenta la semana elegida, si no es el que se está viendo ('' = el mismo). */
  get cuentaEnOtroMes(): string {
    if (!this.semSel || this.semanasMes.some(s => s.lunes === this.semSel)) return '';
    const j = new Date(`${this.semSel}T12:00:00`); j.setDate(j.getDate() + 3);
    return `${MESES[j.getMonth()]} ${j.getFullYear()}`.toLowerCase();
  }
  /** No llegaron las notas semanales: no se deja calificar, porque se podría pisar una nota ya puesta. */
  notasError = false;
  semSel = '';
  /** 'sábado', o 'domingo' en las semanas con feriado. */
  readonly nombreDia = nombreDia;
  formSem: NotaSemanal | null = null;

  private iso(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  private calcularSemanas(): { lunes: string; domingo: string; estado: 'hecha' | 'pendiente' | 'en_curso' }[] {
    const hoy = this.hoyIso();
    const d = new Date(this.anio, this.mes - 1, 1);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));   // lunes de la semana del día 1
    const out: { lunes: string; domingo: string; estado: 'hecha' | 'pendiente' | 'en_curso' }[] = [];
    for (let i = 0; i < 6; i++, d.setDate(d.getDate() + 7)) {
      const jueves = new Date(d); jueves.setDate(d.getDate() + 3);
      const dom = new Date(d); dom.setDate(d.getDate() + 6);
      const lunes = this.iso(d);
      const sab = ultimoDiaEvaluacion(lunes);   // el plazo vence el sábado (domingo si hubo feriado)
      if (jueves.getMonth() + 1 !== this.mes || jueves.getFullYear() !== this.anio) continue;
      if (lunes < RUGE_DESDE || lunes > hoy) continue;
      out.push({ lunes, domingo: this.iso(dom), estado: sab < hoy ? 'pendiente' : 'en_curso' });
    }
    return out;
  }
  private promedioSemanas(ns: NotaSemanal[]): number | null {
    const v = ns.filter(n => this.semanasMes.some(s => s.lunes === n.semana)).map(n => n.nota).filter((x): x is number => x != null);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 100) / 100 : null;
  }
  notaDeSemana(f: Fila, lunes: string): NotaSemanal | null { return f.semanas.find(n => n.semana === lunes) || null; }
  semHechas(f: Fila): number { return this.semanasMes.filter(s => this.notaDeSemana(f, s.lunes)).length; }
  semPendientes(f: Fila): number { return this.semanasMes.filter(s => s.estado === 'pendiente' && !this.notaDeSemana(f, s.lunes)).length; }
  get kSemPendientes(): number { return this.base.filter(f => this.semPendientes(f) > 0).length; }
  rangoSemana(lunes: string, domingo: string): string { return `${this.fechaCorta(lunes)} al ${this.fechaCorta(domingo)}`; }

  elegirSemana(lunes: string): void {
    if (!this.sel) return;
    this.semSel = lunes;
    const n = this.notaDeSemana(this.sel, lunes);
    this.formSem = n ? { ...n, comentarios: { ...(n.comentarios || {}) } } : {
      vendedor: this.sel.vendedor, semana: lunes, tienda: this.sel.tienda,
      conocimiento: null, financiamiento: null, cierre: null, objeciones: null, embudo: null, comentarios: {},
    };
  }
  setNotaSem(k: VariableRuge, n: number): void { if (this.formSem) (this.formSem as any)[k] = this.formSem[k] === n ? null : n; }
  pideComentario(k: VariableRuge): boolean { const n = this.formSem?.[k]; return n != null && NOTAS_CON_COMENTARIO.includes(n); }
  comentario(k: VariableRuge): string { return this.formSem?.comentarios?.[k] || ''; }
  setComentario(k: VariableRuge, t: string): void { if (this.formSem) this.formSem.comentarios = { ...this.formSem.comentarios, [k]: t }; }
  get promSem(): number | null {
    if (!this.formSem) return null;
    const ns = VARIABLES_RUGE.map(x => this.formSem![x.k]).filter((n): n is number => n != null);
    return ns.length === 5 ? Math.round(ns.reduce((s, n) => s + n, 0) / 5 * 100) / 100 : null;
  }
  get faltaSem(): string[] {
    if (!this.formSem) return [];
    const f: string[] = VARIABLES_RUGE.filter(x => this.formSem![x.k] == null).map(x => x.label);
    VARIABLES_RUGE.filter(x => this.pideComentario(x.k) && !this.comentario(x.k).trim()).forEach(x => f.push(`comentario de ${x.corto}`));
    return f;
  }
  async guardarSemana(): Promise<void> {
    if (!this.formSem || !this.sel || this.notasError) return;
    if (this.faltaSem.length) { this.aviso('Falta: ' + this.faltaSem.join(', '), 'error'); return; }
    this.guardando = true;
    try {
      const r = await lastValueFrom(this.srv.guardarNotaSemanal({ ...this.formSem, tienda: this.sel.tienda }));
      const n = r?.evaluacion;
      if (n) {
        this.sel.semanas = [...this.sel.semanas.filter(x => x.semana !== n.semana), n].sort((a, b) => a.semana.localeCompare(b.semana));
        this.sel.notaSem = this.promedioSemanas(this.sel.semanas);
        this.formSem = { ...n, comentarios: { ...(n.comentarios || {}) } };
      }
      this.aviso('Nota semanal guardada.');
      this.cargarCumplimiento();
    } catch (e: any) { this.aviso(e?.error?.message || 'No se pudo guardar la nota semanal.', 'error'); }
    finally { this.guardando = false; }
  }

  // ───────────── Vista resumen ─────────────
  get visibles(): Fila[] {
    return this.filas.filter(f => {
      if (this.tiendaSel && f.tienda !== this.tiendaSel) return false;
      switch (this.filtroEstado) {
        case 'critico': return f.critico;
        case 'fuera': return f.estado === 'FUERA DE FOCO';
        case 'foco': return f.estado === 'EN FOCO';
        case 'sinEval': return !f.ev;
        case 'cerca': return this.cercaDeSubir(f);
        default: return true;
      }
    });
  }
  private get base(): Fila[] { return this.filas.filter(f => !this.tiendaSel || f.tienda === this.tiendaSel); }
  get kEnFoco(): number { return this.base.filter(f => f.estado === 'EN FOCO').length; }
  get kFuera(): number { return this.base.filter(f => f.estado === 'FUERA DE FOCO').length; }
  get kCriticos(): number { return this.base.filter(f => f.critico).length; }
  get kSinEval(): number { return this.base.filter(f => !f.ev).length; }
  get kPromMotos(): number { const b = this.base; return b.length ? Math.round(b.reduce((s, f) => s + f.motos, 0) / b.length * 10) / 10 : 0; }
  get kTotalMotos(): number { return this.base.reduce((s, f) => s + f.motos, 0); }
  get kSinSeguimiento(): number { return this.base.filter(f => f.seguimiento === 'sin').length; }
  get etiquetaMes(): string { return `${MESES[this.mes - 1]} ${this.anio}`; }
  get corteTexto(): string {
    if (!this.corte) return '';
    const [a, m, d] = this.corte.split('-').map(Number);
    return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${a}`;
  }
  toggleFiltro(f: typeof this.filtroEstado): void { this.filtroEstado = this.filtroEstado === f ? '' : f; }

  nota(f: Fila, k: VariableEval): number | null { return f.ev ? (f.ev[k] ?? null) : null; }
  claseNota(n: number | null | undefined): string {
    if (n == null) return 'n0';
    return n <= 2 ? 'n-baja' : n === 3 ? 'n-media' : 'n-alta';
  }
  claseProm(p: number | null): string { return this.claseNota(p == null ? null : Math.round(p)); }
  pctMeta(motos: number): number { return Math.min(100, Math.round(motos / META_MOTOS * 100)); }
  maxHist(f: Fila): number { return Math.max(META_MOTOS, ...f.hist.map(h => h.motos)); }

  // ───────────── Ficha individual ─────────────
  private bitacoraVacia(vendedor: string): SoporteBitacora {
    return { fecha: this.hoyIso(), vendedor, tipo_accion: '', variable: '', detalle: '', compromiso: '' };
  }

  // Acción de la bitácora: selección múltiple. Se guarda en tipo_accion como texto
  // separado por ", " (ninguna opción lleva coma), en el orden de TIPOS_ACCION.
  accionesAbierto = false;
  get accionesSel(): string[] { return (this.nueva.tipo_accion || '').split(', ').filter(Boolean); }
  toggleAccion(t: string): void {
    const sel = new Set(this.accionesSel);
    if (sel.has(t)) sel.delete(t); else sel.add(t);
    this.nueva.tipo_accion = this.TIPOS_ACCION.filter(x => sel.has(x)).join(', ');
  }

  async abrir(f: Fila): Promise<void> {
    this.accionesAbierto = false;
    this.sel = f;
    this.form = f.ev ? { ...f.ev } : {
      anio: this.anio, mes: this.mes, tienda: f.tienda, vendedor: f.vendedor,
      conocimiento_producto: null, financiamiento: null, tecnica_cierre: null, manejo_objeciones: null, productividad_embudo: null,
      diagnostico: '', plan_accion: '', compromiso_motos: META_MOTOS,
    };
    this.nueva = this.bitacoraVacia(f.vendedor);
    // Nota semanal: abre la semana en curso si falta evaluarla; si no, la primera atrasada (o la última del mes)
    const sinNota = this.semanasFicha.filter(s => !this.notaDeSemana(f, s.lunes));
    const pend = sinNota.find(s => s.estado === 'en_curso') || sinNota[0];
    const ult = this.semanasFicha[this.semanasFicha.length - 1];
    this.semSel = ''; this.formSem = null;
    if (pend || ult) this.elegirSemana((pend || ult).lunes);
    this.bitacora = [];
    try { this.bitacora = await lastValueFrom(this.srv.bitacora(f.vendedor)) || []; }
    catch { this.aviso('No se pudo cargar la bitácora.', 'error'); }
  }
  cerrar(): void { this.sel = null; this.form = null; this.formSem = null; }

  setNota(k: VariableEval, n: number): void { if (this.form) (this.form as any)[k] = this.form[k] === n ? null : n; }
  get promForm(): number | null {
    if (!this.form) return null;
    const ns = VARIABLES_EVAL.map(x => this.form![x.k]).filter((n): n is number => n != null);
    return ns.length ? Math.round(ns.reduce((s, n) => s + n, 0) / ns.length * 10) / 10 : null;
  }
  /** Variables con nota ≤ 2 (las que hay que trabajar primero). */
  get variablesBajas(): string[] {
    if (!this.form) return [];
    return VARIABLES_EVAL.filter(x => this.form![x.k] != null && (this.form![x.k] as number) <= 2).map(x => x.label);
  }
  get faltaEval(): string[] {
    if (!this.form) return [];
    const f: string[] = VARIABLES_EVAL.filter(x => this.form![x.k] == null).map(x => x.label);
    if (!(this.form.diagnostico || '').trim()) f.push('Diagnóstico');
    if (!(this.form.plan_accion || '').trim()) f.push('Plan de acción');
    return f;
  }
  private pct(a: number, b: number): number | null { return b ? Math.round(a / b * 1000) / 10 : null; }
  /** 1) General: ventas del mes (todas las líneas) ÷ registros INTERESADO. */
  convGeneral(f: Fila): number | null { return this.pct(f.ventas, f.embudo.interesados); }
  /** 2) Real por DNI: de sus clientes interesados (DNI único), % que compró en Realzza. */
  convDni(f: Fila): number | null { return this.pct(f.embudo.compraron || 0, f.embudo.int_dni || 0); }
  /** 3) En motos: motos del mes ÷ registros INTERESADO (alineada a la meta de 12). */
  convMotos(f: Fila): number | null { return this.pct(f.motos, f.embudo.interesados); }

  async guardarEval(): Promise<void> {
    if (!this.form || !this.sel) return;
    if (this.faltaEval.length) { this.aviso('Falta completar: ' + this.faltaEval.join(', '), 'error'); return; }
    this.guardando = true;
    try {
      const r = await lastValueFrom(this.srv.guardar({ ...this.form, anio: this.anio, mes: this.mes, tienda: this.sel.tienda, motos_al_evaluar: this.sel.motos }));
      const ev = r?.evaluacion || null;
      if (ev) {
        this.sel.ev = ev; this.form = { ...ev };
        const ns = VARIABLES_EVAL.map(x => ev[x.k]).filter((n): n is number => n != null);
        this.sel.promedio = ns.length ? Math.round(ns.reduce((s, n) => s + n, 0) / ns.length * 10) / 10 : null;
      }
      this.aviso('Evaluación guardada.');
    } catch { this.aviso('No se pudo guardar la evaluación.', 'error'); }
    finally { this.guardando = false; }
  }

  async agregarBitacora(): Promise<void> {
    if (!this.sel) return;
    this.accionesAbierto = false;
    if (!(this.nueva.detalle || '').trim()) { this.aviso('Escribe qué seguimiento o soporte le diste.', 'error'); return; }
    this.guardando = true;
    try {
      await lastValueFrom(this.srv.agregarBitacora({ ...this.nueva, vendedor: this.sel.vendedor, tienda: this.sel.tienda }));
      this.bitacora = await lastValueFrom(this.srv.bitacora(this.sel.vendedor)) || [];
      // Refresca el semáforo de la fila sin recargar todo.
      const ult = this.bitacora[0]?.fecha || null;
      this.sel.ultimaBitacora = ult;
      const pref = `${this.anio}-${String(this.mes).padStart(2, '0')}`;
      this.sel.nBitacoraMes = this.bitacora.filter(b => b.fecha.startsWith(pref)).length;
      this.sel.seguimiento = this.estadoSeguimiento(ult, this.hoyIso());
      this.nueva = this.bitacoraVacia(this.sel.vendedor);
      this.aviso('Anotación agregada a la bitácora.');
    } catch { this.aviso('No se pudo guardar la anotación.', 'error'); }
    finally { this.guardando = false; }
  }

  async borrarBitacora(b: SoporteBitacora): Promise<void> {
    if (!b.id || !this.sel) return;
    if (!confirm(`¿Eliminar la anotación del ${this.fechaCorta(b.fecha)}?`)) return;
    try {
      await lastValueFrom(this.srv.borrarBitacora(b.id));
      this.bitacora = this.bitacora.filter(x => x.id !== b.id);
      this.sel.ultimaBitacora = this.bitacora[0]?.fecha || null;
      this.sel.seguimiento = this.estadoSeguimiento(this.sel.ultimaBitacora, this.hoyIso());
    } catch { this.aviso('No se pudo eliminar.', 'error'); }
  }

  /** Bitácora del mes elegido (lo que va en la ficha impresa). */
  get bitacoraMes(): SoporteBitacora[] {
    const pref = `${this.anio}-${String(this.mes).padStart(2, '0')}`;
    return this.bitacora.filter(b => b.fecha.startsWith(pref));
  }
  fechaCorta(iso: string | null | undefined): string {
    if (!iso) return '—';
    const [a, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${a}`;
  }

  /** Abre la ficha en una ventana limpia para imprimir / guardar como PDF. */
  imprimir(): void {
    const el = this.fichaPrint?.nativeElement; if (!el || !this.sel) return;
    const w = window.open('', '_blank', 'width=900,height=1000'); if (!w) { this.aviso('Permite las ventanas emergentes para imprimir.', 'error'); return; }
    const estilos = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]')).map(n => n.outerHTML).join('\n');
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Ficha ${this.sel.vendedor.replace(/[<>&]/g, '')} — ${this.etiquetaMes}</title>${estilos}
      <style>body{background:#fff;margin:0;padding:18px;font-family:Roboto,Arial,sans-serif}.no-print{display:none!important}
      @page{size:A4;margin:12mm}</style></head><body>${el.outerHTML}</body></html>`);
    w.document.close();
    setTimeout(() => { w.focus(); w.print(); }, 600);
  }

  // ───────────── Gestión del mes ─────────────
  private async cargarGestion(): Promise<DatosGestion | null> {
    try {
      const sede = 'REALZZA CHICLAYO';
      const [rows, reglas, cambios] = await Promise.all([
        lastValueFrom(this.srv.gestionMes(this.anio, this.mes)),
        lastValueFrom(this.horarios.obtenerReglas(sede, this.anio, this.mes)).catch(e => { console.error(e); return null; }),
        lastValueFrom(this.horarios.obtenerCambios(sede, this.anio, this.mes)).catch(e => { console.error(e); return [] as HorarioCambio[]; }),
      ]);
      const porAsesor = new Map<string, Map<string, RealGestion>>();
      const pendPub = new Map<string, number>();   // `${asesor}|${fecha}` → publicaciones sin revisar
      for (const r of rows || []) {
        const k = normNombre(r.asesor);
        if (!porAsesor.has(k)) porAsesor.set(k, new Map());
        porAsesor.get(k)!.set(r.fecha, { llamadas: r.llamadas || 0, agenda: r.agenda || 0, market: r.market || 0, kommo: r.kommo || 0, publicaciones: r.publicaciones || 0 });
        if (r.publicacionesPend) pendPub.set(`${k}|${r.fecha}`, r.publicacionesPend);
      }
      return { porAsesor, pendPub, reglas, cambios: cambios || [] };
    } catch (e) { console.error(e); return null; }
  }

  /** Del 1 al último día con dato (hoy, o fin de mes si ya cerró). Chiclayo: días de Horarios; Piura/Lima: lun-sáb. */
  private gestionDe(vendedor: string, tienda: string, d: DatosGestion | null, hoy: string): GestionMes | null {
    if (!d) return null;
    const p = (n: number) => String(n).padStart(2, '0');
    const ini = `${this.anio}-${p(this.mes)}-01`;
    if (ini > hoy) return null;
    const diasMes = new Date(this.anio, this.mes, 0).getDate();
    const fin = `${this.anio}-${p(this.mes)}-${p(diasMes)}`, hasta = fin < hoy ? fin : hoy;
    const suyo = d.porAsesor.get(normNombre(vendedor));
    const dias: DiaEntrada[] = [];
    for (let dia = 1; dia <= diasMes; dia++) {
      const fecha = `${this.anio}-${p(this.mes)}-${p(dia)}`;
      if (fecha > hasta) break;
      const real = suyo?.get(fecha) || realVacio();
      const laborable = tienda === 'REALZZA' && d.reglas
        ? estadoDiaAsesor(vendedor, new Date(this.anio, this.mes - 1, dia), d.reglas, d.cambios) === 'trabaja'
        : laborableSinHorario(fecha, real);
      dias.push({ fecha, laborable, real, pendPub: d.pendPub.get(`${normNombre(vendedor)}|${fecha}`) || 0 });
    }
    return calcularGestionMes(dias, hoy, manejaKommo(vendedor));
  }
  textoDiaGestion(e: string): string { return e === 'descanso' ? 'Descanso' : e === 'feriado' ? 'Feriado' : e === 'en-curso' ? 'En curso' : ''; }
  pctMetaDia(real: number, k: keyof typeof METAS_GESTION_MES): number { return Math.min(real / this.metasGestion[k], 1) * 100; }

  // ───────────── Excel ─────────────
  async exportar(): Promise<void> {
    const wb = new Workbook();
    const ws = wb.addWorksheet('Evaluación');
    ws.columns = [
      { header: 'Tienda', key: 'tienda', width: 12 }, { header: 'Vendedor', key: 'vendedor', width: 38 },
      { header: 'Motos', key: 'motos', width: 8 }, { header: 'Meta', key: 'meta', width: 7 }, { header: 'Brecha', key: 'brecha', width: 8 },
      { header: 'Proyección', key: 'proy', width: 11 }, { header: 'Motos/sem. que faltan', key: 'ritmo', width: 12 },
      { header: 'Estado', key: 'estado', width: 15 }, { header: 'Crítico', key: 'critico', width: 8 },
      ...VARIABLES_EVAL.map(v => ({ header: v.label, key: v.k, width: 14 })),
      { header: 'Promedio', key: 'prom', width: 10 }, { header: 'Diagnóstico', key: 'diag', width: 40 }, { header: 'Plan de acción', key: 'plan', width: 40 },
      { header: 'Compromiso motos', key: 'comp', width: 11 }, { header: 'Evaluado por', key: 'por', width: 22 },
      { header: 'Gestión del mes %', key: 'gest', width: 11 }, { header: 'Días medidos', key: 'gdias', width: 9 },
      { header: 'Monto neto', key: 'monto', width: 12 }, { header: 'Ruge ventas', key: 'rv', width: 24 }, { header: 'Ruge motos', key: 'rm', width: 24 },
      { header: 'Bono Ruge', key: 'rb', width: 10 },
      { header: 'Seguimiento', key: 'seg', width: 15 }, { header: 'Última bitácora', key: 'ult', width: 13 }, { header: 'Anotaciones del mes', key: 'nb', width: 11 },
      { header: 'Kommo', key: 'kommo', width: 8 }, { header: 'Market Place', key: 'mp', width: 9 }, { header: 'Interesados', key: 'int', width: 10 },
      { header: 'Llamadas', key: 'llam', width: 9 }, { header: 'Ventas (todas)', key: 'ventas', width: 9 },
      { header: 'Conv. general %', key: 'cgen', width: 10 }, { header: 'Conv. real DNI %', key: 'cdni', width: 10 },
      { header: 'Interesados que compraron', key: 'cdniTxt', width: 13 }, { header: 'Conv. motos %', key: 'cmot', width: 10 },
    ];
    for (const f of this.visibles) {
      const fila: any = {
        tienda: this.nombreTienda(f.tienda), vendedor: f.vendedor, motos: f.motos, meta: META_MOTOS, brecha: f.brecha,
        proy: f.proyeccion, ritmo: f.ritmoSemana ?? '', estado: f.estado, critico: f.critico ? 'SÍ' : '',
        prom: f.promedio ?? '', diag: f.ev?.diagnostico || '', plan: f.ev?.plan_accion || '', comp: f.ev?.compromiso_motos ?? '',
        por: f.ev?.evaluado_por || '',
        gest: f.gestion?.pct == null ? '' : Math.floor(f.gestion.pct * 1000 + 1e-6) / 10, gdias: f.gestion?.diasContados ?? '',
        monto: Math.round(f.monto),
        rv: f.ruge?.find(r => r.cat === 'ventas') ? this.textoRuge(f.ruge.find(r => r.cat === 'ventas')!) : '',
        rm: f.ruge?.find(r => r.cat === 'motos') ? this.textoRuge(f.ruge.find(r => r.cat === 'motos')!) : '',
        rb: f.ruge ? f.ruge.reduce((s, r) => s + r.bono, 0) : '',
        seg: this.textoSeguimiento(f.seguimiento), ult: this.fechaCorta(f.ultimaBitacora), nb: f.nBitacoraMes,
        kommo: f.embudo.kommo, mp: f.embudo.mp, int: f.embudo.interesados, llam: f.embudo.llamadas, ventas: f.ventas,
        cgen: this.convGeneral(f) ?? '', cdni: this.convDni(f) ?? '', cdniTxt: `${f.embudo.compraron || 0} de ${f.embudo.int_dni || 0}`, cmot: this.convMotos(f) ?? '',
      };
      for (const v of VARIABLES_EVAL) fila[v.k] = this.nota(f, v.k) ?? '';
      const row = ws.addRow(fila);
      row.getCell('estado').font = { bold: true, color: { argb: f.estado === 'EN FOCO' ? 'FF17845F' : 'FFB3261E' } };
    }
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF10295C' } };
    ws.getRow(1).alignment = { wrapText: true, vertical: 'middle' };
    const buf = await wb.xlsx.writeBuffer();
    FileSaver.saveAs(new Blob([buf]), `Evaluacion_Vendedores_${MESES[this.mes - 1]}_${this.anio}.xlsx`);
  }
}
