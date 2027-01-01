import { Component, Input, OnChanges, SimpleChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { lastValueFrom } from 'rxjs';
import { SkeletonComponent } from '../../../shared/skeleton/skeleton.component';
import { EvalVendedorService, MiRuge } from '../../../services/eval-vendedor.service';
import { HorarioCambio, HorarioReglas, HorariosService, estadoDiaAsesor } from '../../../services/horarios.service';
import { manejaKommo } from '../../../shared/asesores';
import { DiaEntrada, LLAVE_GESTION, calcularGestionMes, laborableSinHorario, pctGestionTexto, realVacio } from '../../../shared/gestion-mes';
import { ultimoDiaEvaluacion } from '../../../shared/semana-evaluacion';
import {
  CatRuge, NIVELES_RUGE, NivelRuge, RUGE_DESDE, ResultadoRuge, calcularRuge, categoriasDeTienda, semanasDelMesRuge,
  temporadaRuge, textoEstadoRuge,
} from '../../../shared/ruge-categorias';

/** Monto neto y motos del vendedor en un mes (lo calcula Mi Panel con la regla de los bonos). */
export type ResultadoMesFn = (anio: number, mes: number) => { monto: number; motos: number } | null;

interface MesRuge {
  anio: number; mes: number; clave: string; cerrado: boolean;
  tienda: string; nota: number | null; semanas: number; semanasConNota: number; semanasSinNota: number; semanasEnCurso: number;
  gestion: number | null; diasGestion: number;
  cats: ResultadoRuge[];
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** Primer día que cuenta (el 1 de enero es feriado). */
const INICIO_DIA = '2027-01-02';
const normNombre = (v: string) => (v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const p2 = (n: number) => String(n).padStart(2, '0');
const hoyIso = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };

/**
 * Ruge Realzza en Mi Panel (vendedores Realzza, desde enero 2027):
 * tu categoría del mes en ventas (solo Chiclayo) y en motos, cuánto falta para el siguiente nivel
 * y qué requisito te frena (gestión 90 %, nota semanal), tus insignias y diplomas de los meses
 * cerrados, y un reconocimiento apenas alcanzas un nivel (la insignia, el diploma y el bono se
 * confirman al cierre, con la nota y la gestión). Cálculo: shared/ruge-categorias.ts.
 */
@Component({
  selector: 'app-mi-ruge',
  standalone: true,
  imports: [CommonModule, MatIconModule, SkeletonComponent],
  templateUrl: './mi-ruge.component.html',
  styleUrl: './mi-ruge.component.css',
})
export class MiRugeComponent implements OnChanges {
  private srv = inject(EvalVendedorService);
  private horarios = inject(HorariosService);

  @Input() vendedor = '';
  @Input() resultadoMes: ResultadoMesFn | null = null;
  /** Sube cuando Mi Panel termina de cargar las ventas. */
  @Input() version = 0;

  readonly NIVELES = NIVELES_RUGE;
  readonly pctGestion = pctGestionTexto;
  readonly llave = Math.round(LLAVE_GESTION * 100);
  readonly textoEstado = textoEstadoRuge;

  abierto = true;
  cargando = false;
  error = '';
  actual: MesRuge | null = null;
  private datosActual: MiRuge | null = null;
  private horariosMes = new Map<string, { reglas: HorarioReglas | null; cambios: HorarioCambio[] }>();

  // Mis logros (meses cerrados desde enero 2027)
  logrosAbierto = false;
  cargandoLogros = false;
  logrosListos = false;
  cerrados: MesRuge[] = [];

  // Reconocimiento emergente
  recon: { cat: CatRuge; nivel: NivelRuge; valor: number } | null = null;

  get empezo(): boolean { return hoyIso() >= INICIO_DIA; }
  get mostrar(): boolean { return `${new Date().getFullYear()}-${p2(new Date().getMonth() + 1)}` >= RUGE_DESDE; }
  get cabecera(): string {
    const h = new Date();
    return `Temporada ${Math.floor(h.getMonth() / 3) + 1}: ${temporadaRuge(h.getMonth() + 1)} · ${MESES[h.getMonth()]} ${h.getFullYear()}`;
  }

  ngOnChanges(c: SimpleChanges): void {
    if (!this.mostrar || !this.vendedor) return;
    if (c['vendedor']) this.cargar();
    else if (c['version'] && this.datosActual) this.recalcular();
  }

  async cargar(): Promise<void> {
    const h = new Date();
    this.cargando = true; this.error = '';
    try {
      this.datosActual = await this.traer(h.getFullYear(), h.getMonth() + 1);
      this.recalcular();
    } catch (e) { console.error(e); this.error = 'No se pudo calcular tu categoría.'; }
    finally { this.cargando = false; }
  }

  private recalcular(): void {
    if (!this.datosActual) return;
    this.actual = this.armarMes(this.datosActual, false);
    this.cerrados = this.cerrados.map(m => ({ ...m }));   // las ventas pudieron llegar después
    this.revisarReconocimiento();
  }

  private async traer(anio: number, mes: number): Promise<MiRuge> {
    const d = await lastValueFrom(this.srv.miRuge(anio, mes));
    if ((d.tienda || 'REALZZA') === 'REALZZA' && !this.horariosMes.has(`${anio}-${mes}`)) {
      const sede = 'REALZZA CHICLAYO';
      const [reglas, cambios] = await Promise.all([
        lastValueFrom(this.horarios.obtenerReglas(sede, anio, mes)).catch(e => { console.error(e); return null; }),
        lastValueFrom(this.horarios.obtenerCambios(sede, anio, mes)).catch(e => { console.error(e); return [] as HorarioCambio[]; }),
      ]);
      this.horariosMes.set(`${anio}-${mes}`, { reglas, cambios: cambios || [] });
    }
    return d;
  }

  /** Mismo cálculo que Evaluación de Vendedores: gestión del mes + promedio de notas semanales. */
  private armarMes(d: MiRuge, cerrado: boolean): MesRuge {
    const { anio, mes } = d;
    const tienda = d.tienda || 'REALZZA';
    const hoy = d.hoy || hoyIso();
    const yo = normNombre(this.vendedor);
    // Gestión del mes: días laborables de Horarios (Chiclayo) o lunes a sábado (Piura / Lima).
    const porFecha = new Map(d.gestion.filter(g => normNombre(g.asesor) === yo).map(g => [g.fecha, g]));
    const diasMes = new Date(anio, mes, 0).getDate();
    const fin = `${anio}-${p2(mes)}-${p2(diasMes)}`, hasta = fin < hoy ? fin : hoy;
    const hor = this.horariosMes.get(`${anio}-${mes}`);
    const dias: DiaEntrada[] = [];
    for (let dia = 1; dia <= diasMes; dia++) {
      const fecha = `${anio}-${p2(mes)}-${p2(dia)}`;
      if (fecha > hasta) break;
      if (fecha < INICIO_DIA) continue;
      const g = porFecha.get(fecha);
      const real = g ? { llamadas: g.llamadas || 0, agenda: g.agenda || 0, market: g.market || 0, kommo: g.kommo || 0, publicaciones: g.publicaciones || 0 } : realVacio();
      const laborable = tienda === 'REALZZA' && hor?.reglas
        ? estadoDiaAsesor(this.vendedor, new Date(anio, mes - 1, dia), hor.reglas, hor.cambios) === 'trabaja'
        : laborableSinHorario(fecha, real);
      dias.push({ fecha, laborable, real, pendPub: g?.publicacionesPend || 0 });
    }
    const gm = dias.length ? calcularGestionMes(dias, hoy, manejaKommo(this.vendedor)) : null;
    // Nota: promedio de las semanas del mes; una semana ya vencida sin nota deja la categoría Pendiente.
    const semanas = semanasDelMesRuge(anio, mes);
    const notaDe = new Map(d.notas.map(n => [n.semana, n.nota]));
    const vencidas = semanas.filter(s => ultimoDiaEvaluacion(s.lunes) < hoy);
    const enCurso = semanas.filter(s => s.lunes <= hoy && ultimoDiaEvaluacion(s.lunes) >= hoy);
    const notas = semanas.map(s => notaDe.get(s.lunes)).filter((n): n is number => n != null);
    const nota = notas.length ? Math.round(notas.reduce((a, b) => a + b, 0) / notas.length * 100) / 100 : null;
    const semanasSinNota = vencidas.filter(s => notaDe.get(s.lunes) == null).length;
    const res = this.resultadoMes?.(anio, mes) || { monto: 0, motos: 0 };
    const entrada = { monto: res.monto, motos: res.motos, nota, semanasSinNota, gestion: gm?.pct ?? null };
    return {
      anio, mes, clave: `${anio}-${p2(mes)}`, cerrado, tienda, nota, semanas: semanas.length, semanasSinNota,
      semanasConNota: semanas.filter(s => notaDe.get(s.lunes) != null).length,
      semanasEnCurso: enCurso.length, gestion: gm?.pct ?? null, diasGestion: gm?.diasContados || 0,
      cats: categoriasDeTienda(tienda).map(c => calcularRuge(c, entrada)),
    };
  }

  // ── Presentación ──
  nombreCat(c: CatRuge): string { return c === 'ventas' ? 'Ventas' : 'Motos'; }
  valorTexto(r: ResultadoRuge): string {
    return r.cat === 'ventas' ? `S/ ${Math.round(r.valor).toLocaleString('es-PE')}` : `${r.valor} ${r.valor === 1 ? 'moto' : 'motos'}`;
  }
  metaTexto(r: ResultadoRuge): string {
    if (!r.siguiente) return '';
    return r.cat === 'ventas' ? ` de S/ ${r.siguiente.nivel.desde.toLocaleString('es-PE')}` : ` de ${r.siguiente.nivel.desde}`;
  }
  faltaTexto(r: ResultadoRuge): string {
    if (!r.siguiente) return 'Llegaste al nivel más alto. ¡Mantenlo!';
    const f = r.siguiente.falta;
    return r.cat === 'ventas'
      ? `Te faltan S/ ${f.toLocaleString('es-PE')} para ${r.siguiente.nivel.nombre}`
      : `Te ${f === 1 ? 'falta 1 moto' : `faltan ${f} motos`} para ${r.siguiente.nivel.nombre}`;
  }
  /** Nivel que alcanza el resultado (para la imagen y el "Vas en…"). */
  nivelResultado(r: ResultadoRuge): NivelRuge | null { return r.porResultado ? this.NIVELES[r.cat][r.porResultado - 1] : null; }
  imagen(clave: string): string { return `img/ruge/leon-${clave}.webp`; }
  insignia(clave: string): string { return `img/ruge/insignia-${clave}.svg`; }
  rango(n: NivelRuge, i: number, cat: CatRuge): string {
    const sig = this.NIVELES[cat][i + 1];
    if (cat === 'ventas') return sig ? `desde S/ ${n.desde.toLocaleString('es-PE')}` : `S/ ${n.desde.toLocaleString('es-PE')} a más`;
    return sig ? `${n.desde} a ${sig.desde - 1}` : `${n.desde} a más`;
  }
  textoNota(m: MesRuge): string {
    if (m.nota == null) return m.semanasEnCurso ? 'Tu jefe te evalúa esta semana' : 'Aún no tienes nota';
    if (m.nota < 3) return 'Bajo 3.0: no alcanza ningún nivel';
    const cubre = m.cats.map(r => (r.porNota ? this.NIVELES[r.cat][r.porNota - 1].nombre : '')).filter(Boolean);
    return `Cubre hasta ${cubre.join(' y ')}`;
  }
  gestionOk(m: MesRuge): boolean { return m.gestion != null && m.gestion >= LLAVE_GESTION - 1e-9; }
  /** Lo que frena cada categoría, en palabras. */
  frenos(m: MesRuge, r: ResultadoRuge): string[] {
    const out: string[] = [];
    if (r.frena.includes('gestion')) out.push(m.gestion == null
      ? `Tu gestión empieza a contar el ${m.clave === '2027-01' ? '2 de enero' : 'primer día laborable'}: necesitas ${this.llave}% o más.`
      : `Tu gestión va en ${this.pctGestion(m.gestion)}: necesitas ${this.llave}% o más.`);
    if (m.semanasSinNota) out.push(`Falta tu nota de ${m.semanasSinNota === 1 ? '1 semana' : m.semanasSinNota + ' semanas'}: pídele a tu jefe que te evalúe.`);
    if (m.nota != null && m.nota < 3) out.push('Tu nota está bajo 3.0: con ella no hay categoría.');
    else if (r.porNota && r.porNota < r.porResultado) {
      const n = this.NIVELES[r.cat][r.porResultado - 1];
      out.push(`Tu resultado ya es ${n.nombre}, pero tu nota solo cubre ${this.NIVELES[r.cat][r.porNota - 1].nombre}: ${n.nombre} pide ${n.nota.toFixed(1)}.`);
    } else if (r.siguiente && m.nota != null && m.nota < r.siguiente.nivel.nota - 1e-9)
      out.push(`Para ${r.siguiente.nivel.nombre} también debes subir tu nota a ${r.siguiente.nivel.nota.toFixed(1)}.`);
    return out;
  }
  estadoMes(m: MesRuge, r: ResultadoRuge): string {
    if (r.estado === 'gana') return m.cerrado ? `${r.nivel!.nombre} · bono S/ ${r.bono}` : `Hoy serías ${r.nivel!.nombre} · bono S/ ${r.bono}`;
    return this.textoEstado(r);
  }

  // ── Reconocimiento apenas alcanza un nivel (una vez por nivel, categoría y mes) ──
  private claveVisto(c: CatRuge, m: MesRuge) { return `ruge-visto|${normNombre(this.vendedor)}|${m.clave}|${c}`; }
  private revisarReconocimiento(): void {
    const m = this.actual;
    if (!m || !this.empezo || this.recon) return;
    for (const r of m.cats) {
      if (!r.porResultado) continue;
      const visto = Number(localStorage.getItem(this.claveVisto(r.cat, m)) || 0);
      if (r.porResultado > visto) { this.recon = { cat: r.cat, nivel: this.NIVELES[r.cat][r.porResultado - 1], valor: r.valor }; return; }
    }
  }
  cerrarRecon(verFalta = false): void {
    if (this.recon && this.actual) localStorage.setItem(this.claveVisto(this.recon.cat, this.actual), String(this.recon.nivel.n));
    this.recon = null;
    if (verFalta) { this.abierto = true; setTimeout(() => document.getElementById('mi-ruge')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); }
    else this.revisarReconocimiento();
  }
  reconValor(): string {
    if (!this.recon) return '';
    const mes = MESES[new Date().getMonth()];
    return this.recon.cat === 'ventas'
      ? `Ya vendiste S/ ${Math.round(this.recon.valor).toLocaleString('es-PE')} en ${mes}.`
      : `Ya vendiste ${this.recon.valor} motos en ${mes}.`;
  }

  // ── Mis logros: insignias ganadas y diplomas (meses cerrados) ──
  async abrirLogros(): Promise<void> {
    this.logrosAbierto = !this.logrosAbierto;
    if (!this.logrosAbierto || this.cargandoLogros || this.logrosListos) return;
    const h = new Date();
    const meses: { a: number; m: number }[] = [];
    const [ia, im] = RUGE_DESDE.split('-').map(Number);
    for (let d = new Date(ia, im - 1, 1); d < new Date(h.getFullYear(), h.getMonth(), 1); d.setMonth(d.getMonth() + 1)) meses.push({ a: d.getFullYear(), m: d.getMonth() + 1 });
    this.cargandoLogros = true;
    try {
      const out: MesRuge[] = [];
      for (const x of meses) out.push(this.armarMes(await this.traer(x.a, x.m), true));
      this.cerrados = out.reverse();
      this.logrosListos = true;
    } catch (e) { console.error(e); this.error = 'No se pudieron cargar tus logros.'; }
    finally { this.cargandoLogros = false; }
  }
  vecesGanada(c: CatRuge, n: number): number { return this.cerrados.filter(m => m.cats.some(r => r.cat === c && r.nivel?.n === n)).length; }
  get catsTienda(): CatRuge[] { return categoriasDeTienda(this.actual?.tienda); }
  get diplomas(): { m: MesRuge; r: ResultadoRuge }[] {
    return this.cerrados.flatMap(m => m.cats.filter(r => r.nivel).map(r => ({ m, r })));
  }
  mesTexto(m: MesRuge): string { return `${MESES[m.mes - 1]} ${m.anio}`; }
  nombreTienda(t: string): string { return t === 'REALZZA PIURA' ? 'Realzza Piura' : t === 'REALZZA LIMA' ? 'Realzza Lima' : 'Realzza Chiclayo'; }

  /** Diploma en una ventana limpia para imprimir o guardar como PDF. */
  diploma(m: MesRuge, r: ResultadoRuge): void {
    if (!r.nivel) return;
    const w = window.open('', '_blank', 'width=1100,height=800');
    if (!w) { this.error = 'Permite las ventanas emergentes para descargar tu diploma.'; return; }
    const esc = (s: string) => s.replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c] as string));
    const base = location.origin + '/';
    const detalle = `${r.cat === 'ventas' ? 'con S/ ' + Math.round(r.valor).toLocaleString('es-PE') + ' en ventas' : 'con ' + r.valor + ' motos'}, nota ${m.nota?.toFixed(1) ?? '—'} y gestión de ${this.pctGestion(m.gestion)}`;
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Diploma ${esc(r.nivel.nombre)} — ${esc(this.mesTexto(m))}</title>
      <link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;800&display=swap" rel="stylesheet">
      <style>@page{size:A4 landscape;margin:0}body{margin:0;font-family:Figtree,Arial,sans-serif;color:#10295c;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .d{box-sizing:border-box;width:297mm;height:210mm;padding:18mm 22mm;border:10px solid #10295c;outline:3px solid #f47c20;outline-offset:-22px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;background:#fff}
      .e{letter-spacing:.2em;text-transform:uppercase;color:#c4570c;font-weight:800;font-size:15px}h1{font-size:54px;margin:8px 0 6px}
      .a{font-size:18px;color:#545e6f}.n{font-size:40px;font-weight:800;margin:10px 0;border-bottom:2px solid #e3e9f2;padding:0 40px 6px}
      .t{font-size:19px;max-width:190mm;line-height:1.5}.i{width:150px;height:150px;margin:14px 0}
      .f{display:flex;gap:120px;margin-top:18px;font-size:14px;color:#545e6f}.f span{border-top:1px solid #10295c;padding-top:6px;min-width:180px}</style></head><body>
      <div class="d"><div class="e">Ruge Realzza · Temporada ${esc(temporadaRuge(m.mes))}</div><h1>Diploma de categoría</h1>
      <div class="a">Se otorga a</div><div class="n">${esc(this.vendedor)}</div>
      <div class="t">por alcanzar la categoría <b>${esc(r.nivel.nombre)}</b> en ${r.cat} en ${esc(this.mesTexto(m))}, ${esc(this.nombreTienda(m.tienda))}, ${esc(detalle)}.</div>
      <img class="i" src="${base}img/ruge/insignia-${r.nivel.clave}.svg" alt="">
      <div class="f"><span>Jefatura de tienda</span><span>Gerencia</span></div></div></body></html>`);
    w.document.close();
    setTimeout(() => { w.focus(); w.print(); }, 900);
  }
}
