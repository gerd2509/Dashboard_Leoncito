import { Component, EventEmitter, HostListener, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { lastValueFrom } from 'rxjs';
import { AgendaEquipoComponent } from './agenda-equipo.component';
import { ExpedientesControlComponent } from './expedientes-control.component';
import { PublicacionesControlComponent } from './publicaciones-control.component';
import { EXPEDIENTES_DESDE } from '../../services/expedientes-moto.service';

const hoyLima = (): string => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
import { CargaComponent } from '../../shared/skeleton/carga.component';
import { manejaKommo, nombreCorto } from '../../shared/asesores';
import { AuthService } from '../../services/auth.service';
import { AvisoHorarioComponent } from '../../shared/aviso-horario/aviso-horario.component';
import { MSG_FUERA_DE_HORARIO, fueraDeHorarioRegistro } from '../../shared/horario-registro';
import { PermissionsService } from '../../services/permissions.service';
import { CierreDiarioService, CorteCronograma, CRONOGRAMA_REALZZA } from '../../services/cierre-diario.service';
import { EvalVendedorService } from '../../services/eval-vendedor.service';
import { estadoDiaAsesor, HorariosService } from '../../services/horarios.service';
import { EstadoPush, PushService } from '../../services/push.service';
import { FERIADOS_EVALUACION, diasSemanaEvaluacion, letraDia, nombreDia } from '../../shared/semana-evaluacion';
import {
  AgendaPanel, AsesorPanel, DiaPanel, MarcaPanel, PanelSupervisor, PanelSupervisorService, ProcesoPanel, TiendaPanel,
} from '../../services/panel-supervisor.service';

type Tab = 'hoy' | 'semana' | 'desempeno' | 'expedientes' | 'publicaciones';
type EstadoCorte = 'listo' | 'ahora' | 'falta' | 'luego';
interface FilaEquipo extends AsesorPanel { corto: string; descansa: boolean; avance: number; celdas: { v: number; meta: number; pct: number; aplica: boolean; pend: number }[]; }
interface Tarea { icono: string; titulo: string; hecho: number; meta: number; pct: number; texto: string; boton: string; modulo: string; listo: boolean; }

const NOMBRE_TIENDA: Record<string, string> = { 'REALZZA': 'Chiclayo', 'REALZZA PIURA': 'Piura', 'REALZZA LIMA': 'Lima' };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const PROCESOS: Record<ProcesoPanel, { titulo: string; icono: string; detalle: (h: number, m: number) => string }> = {
  evaluaciones: { titulo: 'Evaluaciones semanales', icono: 'military_tech', detalle: (h, m) => `${h} de ${m} en las semanas cerradas` },
  reportes: { titulo: 'Reportes del día', icono: 'checklist', detalle: (h, m) => `${h} de ${m} marcados como enviados` },
  cierre: { titulo: 'Plantilla de cierre', icono: 'assignment_turned_in', detalle: (h, m) => `${h} de ${m} días antes de las 8:30 p. m.` },
  seguimiento: { titulo: 'Seguimiento diario', icono: 'forum', detalle: (h, m) => `${h} de ${m} anotaciones a quienes trabajaron` },
  rellamadas: { titulo: 'Re-llamadas', icono: 'phone_callback', detalle: (h, m) => `${h} de ${m}, hasta 30 por día` },
};

/**
 * Panel de supervisión Realzza: primera pantalla de las jefaturas (reemplaza al cronograma flotante)
 * y del administrador, que ve las 3 tiendas y puede entrar al panel de cada una sin modificarlo.
 * Hoy · Mi semana · Mi desempeño. Los cálculos vienen del servidor (_panel.js).
 */
@Component({
  selector: 'app-panel-supervisor',
  standalone: true,
  imports: [CommonModule, MatIconModule, CargaComponent, AgendaEquipoComponent, AvisoHorarioComponent, ExpedientesControlComponent, PublicacionesControlComponent],
  templateUrl: './panel-supervisor.component.html',
  styleUrl: './panel-supervisor.component.css',
})
export class PanelSupervisorComponent implements OnInit, OnDestroy {
  @Output() abrirModulo = new EventEmitter<string>();

  private srv = inject(PanelSupervisorService);
  private auth = inject(AuthService);
  /** Tiendas Realzza: desde las 21:00 (Lima) no se registra (el servidor también lo bloquea). */
  get horaCerrada(): boolean { return fueraDeHorarioRegistro(this.auth.getUsuario()); }
  private permisos = inject(PermissionsService);
  private cierre = inject(CierreDiarioService);
  private evaluacion = inject(EvalVendedorService);
  private horarios = inject(HorariosService);
  private push = inject(PushService);
  private reloj: ReturnType<typeof setInterval> | null = null;

  readonly cortes = CRONOGRAMA_REALZZA;
  readonly tabs: { id: Tab; texto: string; icono: string }[] = [
    { id: 'hoy', texto: 'Hoy', icono: 'today' },
    { id: 'semana', texto: 'Mi semana', icono: 'groups' },
    { id: 'desempeno', texto: 'Mi desempeño', icono: 'insights' },
    { id: 'publicaciones', texto: 'Publicaciones MP', icono: 'storefront' },
    { id: 'expedientes', texto: 'Expedientes de motos', icono: 'description' },
  ];
  readonly esAdmin = this.auth.getUsuario()?.rol === 'admin';
  /** Expedientes de motos: la jefatura lo ve desde el 2-ene-2027; el admin, desde ya (vista previa). */
  readonly tabsVisibles = this.tabs.filter(x => x.id !== 'expedientes' || this.esAdmin || hoyLima() >= EXPEDIENTES_DESDE);

  cargando = false;
  error = '';
  aviso = '';
  data: PanelSupervisor | null = null;
  anio = new Date().getFullYear();
  mes = new Date().getMonth() + 1;
  tab: Tab = 'hoy';
  t: TiendaPanel | null = null;          // null = comparativo de tiendas
  corteSel: CorteCronograma = this.cortes[0];
  equipo: FilaEquipo[] = [];
  tareas: Tarea[] = [];
  gestionEquipo: { pct: number; llegan: number; de: number } | null = null;   // promedio de quienes trabajan hoy
  private minutos = 0;                   // hora de Lima, en minutos
  private horaBase = 0;
  private descansan = new Set<string>(); // asesores de Chiclayo con descanso hoy (Horarios)

  agenda: Record<string, AgendaPanel[]> | null = null;
  agendaError = false;
  agendaVista: AgendaPanel[] | null = null;   // ventana abierta

  estadoPush: EstadoPush | null = null;
  pushOcupado = false;

  ngOnInit(): void {
    this.cargar();
    this.cargarAgenda();
    if (!this.esAdmin) this.push.estado().then(e => this.estadoPush = e).catch(() => {});
    this.reloj = setInterval(() => {
      if (this.leido) { this.minutos = Math.min(1439, this.minutosAhora()); this.calcular(); }
      if (document.visibilityState === 'visible' && (this.cambioDia || Date.now() - this.leido > 300000)) this.refrescar();
    }, 60000);
  }
  ngOnDestroy(): void { if (this.reloj) clearInterval(this.reloj); }

  @HostListener('document:visibilitychange')
  alVolver(): void { if (document.visibilityState === 'visible' && (this.cambioDia || Date.now() - this.leido > 120000)) this.refrescar(); }

  /** Minutos de Lima contados desde el día que se leyó: 1440 o más = ya es otro día. */
  private minutosAhora(): number { return this.horaBase + Math.floor((Date.now() - this.leido) / 60000); }
  private get cambioDia(): boolean { return !!this.data && this.minutosAhora() >= 1440; }
  /** Pone al día la pantalla sin taparla. Si cambió el día y se veía el mes en curso, pasa al mes nuevo. */
  private refrescar(): void {
    if (this.cargando || this.guardando) return;
    const d = this.data;
    let anio = this.anio, mes = this.mes;
    if (d && this.cambioDia && d.hoy.startsWith(`${anio}-${String(mes).padStart(2, '0')}`)) {
      const f = new Date(Date.parse(`${d.hoy}T12:00:00Z`) + Math.floor(this.minutosAhora() / 1440) * 86400000);
      anio = f.getUTCFullYear(); mes = f.getUTCMonth() + 1;
    }
    this.cargar(anio, mes, true);
    this.cargarAgenda();
  }

  // ───────── Datos ─────────
  private leido = 0;
  private turno = 0;
  private guardando = 0;                 // marcas que se están guardando
  private cambios = 0;                   // sube con cada marca, para no pisarla con una lectura anterior
  /** `callada`: actualización automática, sin silueta de carga ni mensaje si falla (se repite al minuto). */
  async cargar(anio = this.anio, mes = this.mes, callada = false): Promise<void> {
    const turno = ++this.turno, cambios = this.cambios;
    if (!callada) { this.cargando = true; this.error = ''; }
    try {
      const d = await lastValueFrom(this.srv.cargar(anio, mes));
      if (turno !== this.turno || (callada && (this.guardando || cambios !== this.cambios))) return;
      const primera = !this.data || this.data.hoy !== d.hoy;   // al entrar o al empezar otro día
      this.data = d; this.leido = Date.now(); this.error = '';
      this.anio = anio; this.mes = mes;
      const [h, m] = d.hora.split(':').map(Number);
      this.minutos = this.horaBase = h * 60 + m;
      this.t = this.t ? d.tiendas.find(x => x.tienda === this.t!.tienda) || null : null;
      if (!this.t && d.tiendas.length === 1) this.t = d.tiendas[0];
      if (primera) this.corteSel = this.corteActual();
      this.calcular();
      if (primera) this.cargarDescansos();
    } catch (e) {
      console.error(e);
      if (turno === this.turno && !callada) this.error = 'No se pudo cargar el panel. Revisa tu conexión e intenta otra vez.';
    } finally { if (turno === this.turno) this.cargando = false; }
  }
  async cargarAgenda(): Promise<void> {
    if (!this.agenda) this.agendaError = false;
    try {
      const d = await lastValueFrom(this.srv.agendamientos());
      this.agenda = Object.fromEntries(d.tiendas.map(x => [x.tienda, x.rows])); this.agendaError = false;
    } catch (e) { console.error(e); this.agendaError = !this.agenda; }   // si ya había lista, se conserva
    this.calcular();
  }
  /** Solo Chiclayo tiene Horarios. Si la cuenta no puede leerlos, nadie figura con descanso. */
  private async cargarDescansos(): Promise<void> {
    const ch = this.data?.tiendas.find(x => x.tienda === 'REALZZA');
    if (!ch) return;
    const [a, m, d] = this.data!.hoy.split('-').map(Number);
    try {
      const [reglas, cambios] = await Promise.all([
        lastValueFrom(this.horarios.obtenerReglas('REALZZA CHICLAYO', a, m)), lastValueFrom(this.horarios.obtenerCambios('REALZZA CHICLAYO', a, m)),
      ]);
      this.descansan = new Set(ch.asesores.filter(x => estadoDiaAsesor(x.asesor, new Date(a, m - 1, d), reglas, cambios) !== 'trabaja').map(x => x.asesor));
      this.calcular();
    } catch { /* sin Horarios */ }
  }
  moverMes(n: number): void {
    const f = new Date(this.anio, this.mes - 1 + n, 1);
    this.cargar(f.getFullYear(), f.getMonth() + 1);   // el título cambia recién cuando llegan los datos
  }
  get hayMesAnterior(): boolean { return this.anio * 12 + this.mes > 2026 * 12 + 12; }
  get hayMesSiguiente(): boolean { return !!this.data && `${this.anio}-${String(this.mes).padStart(2, '0')}` < this.data.hoy.slice(0, 7); }
  get nombreMes(): string { return MESES[this.mes - 1]; }

  verTienda(x: TiendaPanel | null): void {
    this.t = x; this.tab = 'hoy';
    if (x) this.corteSel = this.corteActual();
    this.calcular();
  }
  nombreTienda(id: string): string { return NOMBRE_TIENDA[id] || id; }
  corto(n: string): string { const c = nombreCorto(n).toLowerCase(); return c.charAt(0).toUpperCase() + c.slice(1); }

  // ───────── Cabecera ─────────
  get saludo(): string {
    const h = Math.floor(this.minutos / 60);
    return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  }
  get nombre(): string {
    const n = (this.auth.getUsuario()?.nombre || '').trim();
    return n && n !== n.toUpperCase() ? n.split(/\s+/)[0] : this.corto(n);
  }
  get fechaLarga(): string {
    return this.data ? new Date(`${this.data.hoy}T12:00:00`).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
  }
  get pctHoy(): number { return Math.round(this.hechosDia / this.totalDia * 100); }
  get hechosDia(): number { return this.t?.hoy.marcas.length || 0; }
  readonly totalDia = CRONOGRAMA_REALZZA.reduce((a, c) => a + c.items.length, 0);

  /** Lo primero que debe hacer ahora, en una frase. */
  siguiente: { texto: string; boton: string; accion: 'corte' | string } | null = null;
  private calcularSiguiente(): void {
    const t = this.t;
    if (!t) { this.siguiente = null; return; }
    if (this.esFeriado) { this.siguiente = { texto: 'Hoy es feriado: no se mide a nadie. Los reportes y procesos vuelven a contar el próximo día laborable.', boton: '', accion: '' }; return; }
    const pend = this.cortes.filter(c => ['ahora', 'falta'].includes(this.estadoCorte(c)));
    const actual = pend.find(c => this.estadoCorte(c) === 'ahora') || pend[pend.length - 1];
    if (actual) {
      const n = actual.items.length - this.hechosDe(actual);
      this.siguiente = { texto: `${n === 1 ? 'Falta 1 reporte' : `Faltan ${n} reportes`} de ${this.hora(actual)}: ${actual.titulo.toLowerCase()}`, boton: 'Ver reportes', accion: actual.id };
      return;
    }
    const tarea = this.tareas.find(x => !x.listo && x.meta > 0 && x.modulo !== 'agenda');
    const prox = this.cortes.find(c => this.estadoCorte(c) === 'luego');
    this.siguiente = tarea ? { texto: `Reportes al día. Sigue: ${tarea.titulo.toLowerCase()}, ${tarea.texto.toLowerCase()}`, boton: tarea.boton, accion: 'm:' + tarea.modulo }
      : { texto: prox ? `Todo al día. El próximo reporte es a las ${this.hora(prox)}` : 'Todo listo por hoy. ¡Buen trabajo!', boton: '', accion: '' };
  }
  hacerSiguiente(): void {
    const a = this.siguiente?.accion || '';
    if (a.startsWith('m:')) { this.ir(a.slice(2)); return; }
    const c = this.cortes.find(x => x.id === a);
    if (!c) return;
    this.tab = 'hoy'; this.corteSel = c;
    setTimeout(() => document.getElementById('ps-reportes')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }

  // ───────── Reportes del día (cronograma) ─────────
  private min(hhmm: string): number { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; }
  private horaCorte(c: CorteCronograma): string { return this.t?.tienda === 'REALZZA LIMA' && c.horaLima ? c.horaLima : c.hora; }
  hora(c: CorteCronograma): string {
    const [h, m] = this.horaCorte(c).split(':').map(Number);
    return `${h > 12 ? h - 12 : h}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`;
  }
  marca(c: CorteCronograma, i: number): MarcaPanel | undefined { return this.t?.hoy.marcas.find(m => m.corte === c.id && m.item === i); }
  hechosDe(c: CorteCronograma): number { return c.items.filter((_, i) => this.marca(c, i)).length; }
  private corteActual(): CorteCronograma {
    return [...this.cortes].reverse().find(c => this.min(this.horaCorte(c)) <= this.minutos) || this.cortes[0];
  }
  /** Feriado (FERIADOS_EVALUACION): no se mide ni a vendedores ni a la jefatura. */
  get esFeriado(): boolean { return !!this.data && FERIADOS_EVALUACION.includes(this.data.hoy); }
  estadoCorte(c: CorteCronograma): EstadoCorte {
    if (this.hechosDe(c) === c.items.length) return 'listo';
    if (this.esFeriado) return 'luego';
    if (this.min(this.horaCorte(c)) > this.minutos) return 'luego';
    return c === this.corteActual() ? 'ahora' : 'falta';
  }
  textoCorte(c: CorteCronograma): string {
    const n = c.items.length - this.hechosDe(c);
    if (this.esFeriado && this.estadoCorte(c) !== 'listo') return 'Feriado';
    return { listo: 'Completo', ahora: `Faltan ${n}`, falta: `Quedaron ${n}`, luego: 'Más tarde' }[this.estadoCorte(c)];
  }
  /** El administrador mira; solo la jefatura de la tienda marca. */
  get puedeMarcar(): boolean { return !this.esAdmin && !this.horaCerrada; }
  async marcar(c: CorteCronograma, items: number[], hecho: boolean): Promise<void> {
    const t = this.t, d = this.data;
    if (this.horaCerrada) { this.avisar(MSG_FUERA_DE_HORARIO); return; }
    if (!t || !d || !this.puedeMarcar) return;
    if (this.cambioDia) { this.avisar('Empezó un nuevo día. Actualizando tus reportes…'); this.refrescar(); return; }
    const previas = t.hoy.marcas;
    const suyas = items.filter(i => !this.marca(c, i) === hecho);
    if (!suyas.length) return;
    t.hoy.marcas = hecho
      ? [...previas, ...suyas.map(item => ({ corte: c.id, item, hora: null, quien: '', mio: true }))]
      : previas.filter(m => !(m.corte === c.id && suyas.includes(m.item) && m.mio));
    this.calcular();
    this.cambios++; this.guardando++;
    try {
      await lastValueFrom(this.cierre.marcasCronograma(d.hoy, suyas.map(item => ({ corte: c.id, item, hecho }))));
    } catch (e) {
      console.error(e);
      // Deshace solo estas marcas: otras hechas a la vez pueden haberse guardado bien.
      const ahora = this.data?.hoy === d.hoy ? this.data.tiendas.find(x => x.tienda === t.tienda) : null;
      if (ahora) {
        const esSuya = (m: MarcaPanel) => m.corte === c.id && suyas.includes(m.item);
        ahora.hoy.marcas = [...ahora.hoy.marcas.filter(m => !esSuya(m)), ...previas.filter(esSuya)];
      }
      this.calcular();
      this.avisar((e as any)?.error?.fueraDeHorario ? MSG_FUERA_DE_HORARIO : 'No se guardó la marca. Revisa tu conexión e intenta otra vez.');
    } finally { this.guardando--; }
  }
  todos(c: CorteCronograma): void { this.marcar(c, c.items.map((_, i) => i), true); }

  // ───────── Tareas y equipo ─────────
  private calcular(): void {
    const t = this.t, d = this.data;
    if (!t || !d) { this.equipo = []; this.tareas = []; this.siguiente = null; return; }
    const M = d.metas;
    this.equipo = t.asesores.map(a => {
      // 5ª meta: publicaciones en Market Place validadas (desde M.publicacionesDesde); las pendientes no suman.
      const conPub = !!M.publicaciones && !!M.publicacionesDesde && d.hoy >= M.publicacionesDesde;
      const celdas = [[a.llamadas, M.llamadas], [a.agenda, M.agenda], [a.market, M.market], [a.kommo, M.kommo], [a.publicaciones || 0, M.publicaciones || 2]]
        .map(([v, meta], i) => ({ v, meta, pct: Math.min(100, v / meta * 100), aplica: i === 4 ? conPub : i < 3 || manejaKommo(a.asesor),
          pend: i === 4 ? a.publicacionesPend || 0 : 0 }));
      const usadas = celdas.filter(c => c.aplica);
      return { ...a, corto: this.corto(a.asesor), descansa: t.tienda === 'REALZZA' && this.descansan.has(a.asesor), celdas,
        avance: Math.floor(usadas.reduce((s, c) => s + c.pct, 0) / usadas.length + 1e-6) };   // sin redondear hacia arriba: 89.6 no es 90
    }).sort((a, b) => Number(a.descansa) - Number(b.descansa) || b.avance - a.avance || a.corto.localeCompare(b.corto));

    const presentes = this.equipo.filter(a => !a.descansa);
    this.gestionEquipo = presentes.length ? { pct: Math.floor(presentes.reduce((s, a) => s + a.avance, 0) / presentes.length), llegan: presentes.filter(a => a.avance >= 90).length, de: presentes.length } : null;
    const seg = presentes.filter(a => a.seguimiento.includes(d.hoy)).length;
    const pct = (a: number, b: number) => (b ? Math.min(100, Math.round(a / b * 100)) : 0);
    const s = t.semana;
    const ag = this.agenda?.[t.tienda];
    const atras = ag?.filter(x => x.dias > 0).length || 0, deHoy = ag?.filter(x => x.dias === 0).length || 0;
    const venceHoy = d.hoy === d.sabado;
    this.tareas = [
      { icono: 'military_tech', titulo: 'Evaluar a mi equipo', hecho: s?.aTiempo || 0, meta: s?.esperados || 0, pct: pct(s?.aTiempo || 0, s?.esperados || 0),
        texto: !d.midiendo ? 'Empieza el lunes 21 de diciembre' : !s?.faltan ? 'Todo el equipo evaluado' : `Faltan ${s.faltan}. ${venceHoy ? 'Vence hoy' : `Vence el ${nombreDia(d.sabado)}`}`,
        boton: 'Evaluar', modulo: 'evaluacion-vendedor', listo: d.midiendo && !!s && !s.faltan },
      { icono: 'forum', titulo: 'Seguimiento del día', hecho: seg, meta: presentes.length, pct: pct(seg, presentes.length),
        texto: seg >= presentes.length ? 'Todos con anotación hoy' : `Faltan ${presentes.length - seg} por anotar hoy`,
        boton: 'Anotar', modulo: 'evaluacion-vendedor', listo: seg >= presentes.length },
      { icono: 'phone_callback', titulo: 'Re-llamadas', hecho: t.hoy.controles, meta: M.rellamadas, pct: pct(t.hoy.controles, M.rellamadas),
        texto: t.hoy.controles >= M.rellamadas ? 'Meta del día cumplida' : `Faltan ${M.rellamadas - t.hoy.controles} para la meta`,
        boton: 'Registrar', modulo: 'registro-supervisor', listo: t.hoy.controles >= M.rellamadas },
      { icono: 'event_busy', titulo: 'Agendamientos del equipo', hecho: atras, meta: -1, pct: 0,
        texto: this.agendaError ? 'No se pudieron cargar' : !ag ? 'Cargando…' : `Atrasados del mes. ${deHoy} más para hoy`,
        boton: this.agendaError ? 'Reintentar' : 'Ver lista', modulo: 'agenda', listo: !!ag && !atras },
    ];
    this.calcularSiguiente();
  }
  get pendientesEvaluar(): number { return this.t?.semana?.faltan || 0; }
  puede(modulo: string): boolean {
    const u = this.auth.getUsuario();
    return modulo === 'agenda' || modulo === 'cierre-diario-realzza' || (!!u && this.permisos.canAccess(modulo, u.rol, u.sede, u.modulos));
  }
  ir(modulo: string): void {
    if (modulo === 'agenda') { this.agendaError ? this.cargarAgenda() : this.verAgenda(); return; }
    if (!this.puede(modulo)) { this.avisar('Tu cuenta aún no tiene ese módulo. Pídelo al administrador.'); return; }
    this.abrirModulo.emit(modulo);
  }
  /** Abre Evaluación de Vendedores directamente en la ficha del asesor. */
  evaluar(a: AsesorPanel): void {
    if (this.puede('evaluacion-vendedor') && this.data) this.evaluacion.abrirFicha = { vendedor: a.asesor, semana: this.data.lunes };
    this.ir('evaluacion-vendedor');
  }
  verAgenda(): void { this.agendaVista = this.agenda?.[this.t?.tienda || ''] || null; }
  atrasadosDe(rows: AgendaPanel[]): number { return rows.filter(r => r.dias > 0).length; }

  // ───────── Mi semana ─────────
  get diasSemana(): { fecha: string; letra: string; futuro: boolean; hoy: boolean }[] {
    const d = this.data;
    if (!d) return [];
    // Lunes a sábado; si hay feriado (25-dic, 1-ene) ese día no va y entra el domingo.
    return (d.diasSemana?.length ? d.diasSemana : diasSemanaEvaluacion(d.lunes))
      .map(fecha => ({ fecha, letra: letraDia(fecha), futuro: fecha > d.hoy, hoy: fecha === d.hoy }));
  }
  /** 'sábado', o 'domingo' en las semanas con feriado. */
  get diaLimite(): string { return this.data ? nombreDia(this.data.sabado) : 'sábado'; }
  get rangoSemana(): string { return this.data ? this.rango(this.data.lunes, this.data.sabado) : ''; }
  rango(a: string, b: string): string {
    const [, ma, da] = a.split('-').map(Number), [, mb, db] = b.split('-').map(Number);
    return ma === mb ? `${da} al ${db} de ${MESES[mb - 1]}` : `${da} de ${MESES[ma - 1]} al ${db} de ${MESES[mb - 1]}`;
  }
  /** Primero los ya evaluados, luego los que faltan y al final los que no corresponden. */
  get equipoSemana(): FilaEquipo[] {
    const orden = (a: FilaEquipo) => ({ a_tiempo: 0, tarde: 1, pendiente: 2, falta: 2, excluido: 3 } as Record<string, number>)[a.evaluacion || ''] ?? 2;
    return [...this.equipo].sort((a, b) => orden(a) - orden(b) || b.seguimiento.length - a.seguimiento.length || a.corto.localeCompare(b.corto));
  }
  porAsesor = (_: number, a: { asesor: string }) => a.asesor;

  // ───────── Mi desempeño ─────────
  proceso(k: ProcesoPanel) { return PROCESOS[k]; }
  tono(p: number | null): string { return p === null ? 'nada' : p >= 90 ? 'bien' : p >= 70 ? 'medio' : 'bajo'; }
  textoTono(p: number | null): string { return { nada: 'Sin medir', bien: 'Muy bien', medio: 'Regular', bajo: 'Por mejorar' }[this.tono(p)]!; }
  claseTienda(id: string): string { return id === 'REALZZA PIURA' ? 'ti-piura' : id === 'REALZZA LIMA' ? 'ti-lima' : 'ti-chiclayo'; }
  get textoSinSemanas(): string {
    return this.data?.midiendo ? 'Aún no empieza ninguna semana de este mes.' : 'Empieza el lunes 21 de diciembre como práctica. Desde el 4 de enero cuenta para el porcentaje.';
  }
  sinMedir(k: ProcesoPanel): string {
    if (k !== 'evaluaciones' && k !== 'seguimiento') return 'Aún no hay días cerrados este mes';
    const antes = !!this.data && `${this.anio}-${String(this.mes).padStart(2, '0')}` < this.data.evaluacionesDesde.slice(0, 7);
    return antes ? 'Se mide desde el 4 de enero de 2027' : 'Se verá al cerrar la primera semana';
  }
  /** Calendario en semanas de lunes a domingo, con huecos antes del primer día medido. */
  get calendario(): (DiaPanel | null)[] {
    const c = this.t?.mes.calendario || [];
    if (!c.length) return [];
    const hueco = (new Date(`${c[0].fecha}T12:00:00`).getDay() + 6) % 7;
    return [...Array(hueco).fill(null), ...c];
  }
  claseDia(d: DiaPanel): string {
    return d.estado === 'cuenta' ? this.tono(Math.round(d.reportes / this.totalDia * 100)) : d.estado === 'sin' ? 'bajo' : d.estado;
  }
  textoDia(d: DiaPanel): string {
    const f = new Date(`${d.fecha}T12:00:00`).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
    if (d.estado === 'futuro') return f;
    if (d.estado === 'descanso') return `${f}: sin actividad, se toma como descanso`;
    if (d.estado === 'feriado') return `${f}: feriado, no se mide`;
    return `${f}: ${d.reportes} de ${this.totalDia} reportes, ${d.controles} re-llamadas, cierre ${d.cierre ? `a las ${d.cierre}${d.aTiempo ? '' : ' (tarde)'}` : 'sin enviar'}`;
  }

  // ───────── Avisos ─────────
  async activarPush(): Promise<void> {
    if (this.estadoPush === 'ios-instalar') { this.avisar('En iPhone: toca Compartir → Agregar a inicio y abre la plataforma desde ese ícono.'); return; }
    if (this.estadoPush === 'bloqueado') { this.avisar('Los avisos están bloqueados. Habilítalos en los permisos del sitio y vuelve a intentar.'); return; }
    this.pushOcupado = true;
    try {
      this.estadoPush = await this.push.activar();
      if (this.estadoPush === 'activo') this.avisar('Listo. Este equipo te avisará a cada hora de reporte.');
    } catch { this.avisar('No se pudo activar. Revisa tu conexión e intenta otra vez.'); }
    finally { this.pushOcupado = false; }
  }
  private avisar(m: string): void { this.aviso = m; setTimeout(() => { if (this.aviso === m) this.aviso = ''; }, 6000); }
}
