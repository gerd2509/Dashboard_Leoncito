import { Component, inject, OnInit } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { lastValueFrom } from 'rxjs';
import { CargaVentasService } from '../../services/carga-ventas.service';
import { SedeConfigService } from '../../services/sede-config.service';
import { CapSedesService } from '../../services/cap-sedes.service';
import { DX_COMMON_MODULES } from '../dx_common_modules';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { CargaComponent } from '../../shared/skeleton/carga.component';
import { aniosDisponibles } from '../../shared/anios';
import { cuentaOperacion, esReductora } from '../../shared/cierre-mes';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AvisoErrorComponent } from '../../shared/aviso-error/aviso-error.component';

interface FilaGeneral {
  sede: string; sedeNorm: string; color: string;
  propio: number; aliado: number; total: number; meta: number; pct: number;
}
interface FilaMotos {
  sede: string; sedeNorm: string; color: string;
  propioOps: number; propioMonto: number; aliadoOps: number; aliadoMonto: number;
  totalOps: number; totalMonto: number; meta: number; pct: number;
}

@Component({
  selector: 'app-avance-metas',
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, CargaComponent, AvisoErrorComponent],
  templateUrl: './avance-metas.component.html',
  styleUrl: './avance-metas.component.css'
})
export class AvanceMetasComponent implements OnInit {
  private ventas = inject(CargaVentasService);
  protected sedeConfig = inject(SedeConfigService);
  private cap = inject(CapSedesService);
  private snack = inject(MatSnackBar);

  form: UntypedFormGroup;
  isLoading = false;
  /** Partes que no se pudieron cargar (se avisa en rojo en vez de mostrar "sin datos"). */
  errorCarga = '';
  private secuencia = 0;   // descarta respuestas de una consulta anterior (cambio rápido de mes)
  /** Mes y año con los que se armaron las tablas: las metas se guardan para ESE mes. */
  private periodo = { anio: 0, mes: 0 };

  anios = aniosDisponibles();
  meses = [
    { v: 0, t: 'Todo el año' }, { v: 1, t: 'Enero' }, { v: 2, t: 'Febrero' }, { v: 3, t: 'Marzo' },
    { v: 4, t: 'Abril' }, { v: 5, t: 'Mayo' }, { v: 6, t: 'Junio' }, { v: 7, t: 'Julio' },
    { v: 8, t: 'Agosto' }, { v: 9, t: 'Septiembre' }, { v: 10, t: 'Octubre' }, { v: 11, t: 'Noviembre' }, { v: 12, t: 'Diciembre' },
  ];

  general: FilaGeneral[] = [];
  motos: FilaMotos[] = [];
  totGen = { propio: 0, aliado: 0, total: 0, meta: 0, pct: 0 };
  totMot = { ops: 0, monto: 0, meta: 0, pct: 0 };

  // Realzza por fuente generadora (tipo_base) + sedes por fuente (derivación).
  realzza: { fuente: string; meta: number; neto: number; pct: number }[] = [];
  totRz = { meta: 0, neto: 0, pct: 0 };
  sedesFuente: { sede: string; sedeNorm: string; color: string; cuotaTotal: number; total: number; pct: number; fuentes: { fuente: string; neto: number; cuota: number; pct: number }[] }[] = [];

  // Por vendedor (nivel de madurez editable + meta + avance leoncito/aliados), por sede.
  vendedores: { sede: string; sedeNorm: string; color: string; filas: { vendedor: string; redes: number; trad: number; meta: number; leoncito: number; aliados: number; total: number; pct: number }[]; tot: { leoncito: number; aliados: number; meta: number; total: number; pct: number; redesProm: number; tradProm: number } }[] = [];
  // Resumen POR SEDE (consolida la tabla de vendedores): madurez = promedio, avance = suma.
  porSede: { sede: string; sedeNorm: string; color: string; redesProm: number; tradProm: number; meta: number; leoncito: number; aliados: number; total: number; pct: number }[] = [];
  totFuente = { neto: 0, cuota: 0, pct: 0 };   // gran total del cuadro Sedes por fuente

  private metas: Record<string, number> = {};
  // Asesoras VIGENTES (ACTIVO) del Maestro CAP por sede (solo Lambayeque/Ferreñafe) → filtra la tabla de vendedores.
  private capActivos: Record<string, string[]> = {};
  private rzRows: any[] = [];                            // filas del /ventas-realzza/modulo (para vendedor CALL)
  private sedeNetoTotal: Record<string, number> = {};   // neto REAL por sede (créditos + motos, del endpoint con netting)
  private rzSinTipo = 0;                                 // neto de las NC "sin tipo" de Realzza (no se muestra, pero suma al total)
  private readonly SEDES_FUENTE = ['lambayeque', 'ferrenafe'];   // sedes con derivación/atribución
  // Créditos/Motos: las 3 tiendas Realzza por separado + Lambayeque y Ferreñafe.
  private readonly SEDES_MOSTRAR = ['realzza', 'realzzapiura', 'realzzalima', 'lambayeque', 'ferrenafe'];

  private readonly coloresSede: Record<string, string> = {
    motupe: '#1565C0', olmos: '#00695C', ferrenafe: '#6A1B9A', jayanca: '#E65100',
    mochumi: '#2E7D32', morrope: '#AD1457', lambayeque: '#283593', oyotun: '#558B2F',
    cayalti: '#00838F', chongoyape: '#4E342E', realzza: '#455A64', realzzapiura: '#00796B', realzzalima: '#8D6E63',
  };

  constructor(private fb: UntypedFormBuilder) {
    // Por defecto el mes en curso (las metas son mensuales).
    this.form = this.fb.group({ anio: [new Date().getFullYear()], mes: [new Date().getMonth() + 1] });
  }

  async ngOnInit() { await this.cargar(); }

  /** "Todo el año": no hay meta anual, así que no se edita ni se compara. */
  get anual(): boolean { return !this.periodo.mes; }

  // ── Metas por mes ──
  // Clave guardada: '<AAAA-MM>:<clave base>' (p. ej. '2026-12:general:lambayeque'). Si el mes
  // no tiene la suya se usa la del último mes anterior que sí tenga y, si no hay ninguna, la
  // clave antigua sin mes (las metas que ya existían). Así cambiar la meta de un mes no
  // reescribe la de los meses pasados.
  private prefijoMes(anio: number, mes: number): string { return `${anio}-${String(mes).padStart(2, '0')}`; }
  private meta(base: string): number {
    const { anio, mes } = this.periodo;
    if (!mes) return 0;
    const propia = this.metas[`${this.prefijoMes(anio, mes)}:${base}`];
    if (propia !== undefined) return propia;
    const actual = this.prefijoMes(anio, mes);
    let mejor = '';
    for (const k of Object.keys(this.metas)) {
      const m = /^(\d{4}-\d{2}):(.+)$/.exec(k);
      if (m && m[2] === base && m[1] < actual && m[1] > mejor) mejor = m[1];
    }
    if (mejor) return this.metas[`${mejor}:${base}`] || 0;
    return this.metas[base] || 0;
  }
  private guardarMeta(base: string, valor: number): void {
    const { anio, mes } = this.periodo;
    if (!mes) return;   // en "Todo el año" no se edita
    const clave = `${this.prefijoMes(anio, mes)}:${base}`;
    this.metas[clave] = valor;
    this.ventas.guardarMetaAvance(clave, valor).subscribe({
      error: () => this.snack.open('No se pudo guardar la meta. Vuelve a escribirla cuando tengas conexión.', 'OK',
        { duration: 5000, panelClass: 'toast-error' }),
    });
  }
  /** Texto del % de avance: en "Todo el año" no hay meta → guion. */
  pctTxt(p: number): string { return this.anual ? '–' : `${p}%`; }

  async cargar(): Promise<void> {
    const sec = ++this.secuencia;
    const vigente = () => sec === this.secuencia;
    this.isLoading = true;
    this.errorCarga = '';
    const fallas: string[] = [];
    const { anio, mes } = this.form.value;
    this.periodo = { anio, mes: mes || 0 };
    // 1) Créditos + Motos por sede (endpoint con netting)
    try {
      const [rows, metas] = await Promise.all([
        lastValueFrom(this.ventas.obtenerAvanceSedes(anio, mes || undefined)),
        lastValueFrom(this.ventas.obtenerMetasAvance()),
      ]);
      if (!vigente()) return;
      this.metas = metas || {};
      this.construir(rows || []);
    } catch (e) {
      if (!vigente()) return;
      console.error('Error avance sedes:', e); this.general = []; this.motos = []; this.recalcTotales(); fallas.push('créditos y motos');
    }
    // 2) Realzza por tipo_base (neto vs meta_tipo_base)
    try {
      const [rz, metasTb] = await Promise.all([
        lastValueFrom(this.ventas.obtenerVentasRealzzaModulo(anio)),
        lastValueFrom(this.ventas.getMetaTipoBaseAnio(anio)),
      ]);
      if (!vigente()) return;
      this.rzRows = rz || [];
      this.construirRealzza(rz || [], metasTb || [], anio, mes);
    } catch (e) {
      if (!vigente()) return;
      console.error('Error realzza:', e); this.realzza = []; this.rzRows = []; this.recalcRz(); fallas.push('Realzza por fuente');
    }
    // 3) Sedes por fuente generadora (atribución por derivación; Lambayeque + Ferreñafe)
    try {
      const porSede = await Promise.all(this.SEDES_FUENTE.map(s =>
        lastValueFrom(this.ventas.listarAtribucionSede(s, anio, mes || undefined))));
      if (!vigente()) return;
      this.construirSedesFuente(porSede, anio, mes);
    } catch (e) {
      if (!vigente()) return;
      console.error('Error sedes fuente:', e); this.sedesFuente = []; this.recalcTotFuente(); fallas.push('sedes por fuente');
    }
    // 4) Por vendedor (Realzza / Lambayeque / Ferreñafe) — solo asesores VIGENTES (ACTIVO) del Maestro CAP.
    try {
      const [vr, capL, capF] = await Promise.all([
        lastValueFrom(this.ventas.obtenerAvanceVendedor(anio, mes || undefined)),
        this.cap.vendedoresActivos('lambayeque').catch(() => [] as string[]),
        this.cap.vendedoresActivos('ferrenafe').catch(() => [] as string[]),
      ]);
      if (!vigente()) return;
      // Solo Lambayeque/Ferreñafe se filtran por CAP. Realzza queda con su lógica original (CALL + asesoras con ventas).
      this.capActivos = { lambayeque: capL, ferrenafe: capF };
      this.construirVendedores(vr || [], anio, mes);
    } catch (e) {
      if (!vigente()) return;
      console.error('Error vendedores:', e); this.vendedores = []; this.porSede = []; fallas.push('vendedores');
    }
    if (fallas.length) this.errorCarga = `No se pudo cargar: ${fallas.join(', ')}. Revisa tu conexión e inténtalo de nuevo.`;
    this.isLoading = false;
  }

  private totSeccion(filas: { leoncito: number; aliados: number; meta: number; total: number; redes: number; trad: number }[]) {
    const leoncito = filas.reduce((s, f) => s + f.leoncito, 0), aliados = filas.reduce((s, f) => s + f.aliados, 0);
    const meta = filas.reduce((s, f) => s + f.meta, 0), total = filas.reduce((s, f) => s + f.total, 0);
    const cr = filas.filter(f => f.redes > 0), ct = filas.filter(f => f.trad > 0);   // promedio de lo ingresado
    const redesProm = cr.length ? Math.round(cr.reduce((s, f) => s + f.redes, 0) / cr.length * 10) / 10 : 0;
    const tradProm = ct.length ? Math.round(ct.reduce((s, f) => s + f.trad, 0) / ct.length * 10) / 10 : 0;
    return { leoncito, aliados, meta, total, pct: meta > 0 ? Math.round((total / meta) * 100) : 0, redesProm, tradProm };
  }
  private sincronizarPorSede(): void {
    this.porSede = this.vendedores.map(s => ({
      sede: s.sede, sedeNorm: s.sedeNorm, color: s.color,
      redesProm: s.tot.redesProm, tradProm: s.tot.tradProm, meta: s.tot.meta,
      leoncito: s.tot.leoncito, aliados: s.tot.aliados, total: s.tot.total, pct: s.tot.pct,
    }));
  }
  /** Nombre canónico para cruzar CAP ↔ ventas (mayúsculas, sin tildes, espacios colapsados). */
  private canon(s: any): string {
    return (s || '').toString().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  }
  private mkFila(vendedor: string, norm: string, o: { leoncito: number; aliados: number }) {
    const meta = this.meta('metavend:' + norm + ':' + vendedor);
    const total = o.leoncito + o.aliados;
    return {
      vendedor, redes: this.meta('madredes:' + norm + ':' + vendedor), trad: this.meta('madtrad:' + norm + ':' + vendedor),
      meta, leoncito: o.leoncito, aliados: o.aliados, total, pct: meta > 0 ? Math.round((total / meta) * 100) : 0,
    };
  }
  private filasVendedor(vm: Map<string, { leoncito: number; aliados: number }>, norm: string) {
    const activos = this.capActivos[norm];
    // Realzza (y fallback si el CAP no carga): comportamiento original → todos los vendedores con ventas (incluye CALL / SIN DERIVACIÓN).
    if (!activos || !activos.length) {
      return [...vm.entries()].map(([v, o]) => this.mkFila(v, norm, o)).sort((a, b) => b.total - a.total);
    }
    // Lambayeque / Ferreñafe: lista COMPLETA de asesoras VIGENTES (ACTIVO) del CAP, con sus ventas (0 si no vendieron
    // este periodo). Así no se cae ninguna activa —p.ej. Perlita— y no aparecen las que renunciaron.
    const vmCanon = new Map([...vm.entries()].map(([k, v]) => [this.canon(k), v]));
    return activos
      .map(v => this.mkFila(v, norm, vmCanon.get(this.canon(v)) || { leoncito: 0, aliados: 0 }))
      .sort((a, b) => b.total - a.total);
  }

  // Realzza: misma lógica de Ventas Realzza → CALL (tipo_base='CALL') y "SIN DERIVACIÓN" son
  // vendedores propios; el resto va al asesor. Neto con netting (bruto − NC arrastradas).
  private buildVendedoresRealzza(rows: any[], anio: number, mes: number) {
    const bruto = new Map<string, number>(), nc = new Map<string, number>();
    for (const r of rows) {
      const tb = (r.tipo_base || '').toString().trim().toUpperCase();
      const esCall = tb === 'CALL';
      const esSinDeriv = !!r.sin_derivacion && !esCall && !r.extranjero && !r.asesor_manual;
      const vend = esCall ? 'CALL' : (esSinDeriv ? 'SIN DERIVACIÓN' : (r.vendedor || 'SIN VENDEDOR').toString().trim().toUpperCase());
      const clase = (r.entidad || '').toString().trim().toUpperCase() === 'LEONCITO' ? 'PROPIO' : 'ALIADO';
      const key = vend + '|' + clase;
      const monto = Number(r.monto_consolidado) || 0;
      if (monto <= 0) continue;
      // Venta en su mes (congelada) y NC/incautación en su mes de afectación: igual que Ventas Realzza.
      if (this.ventaEnPeriodo(r, anio, mes)) bruto.set(key, (bruto.get(key) || 0) + monto);
      if (this.restaEnPeriodo(r, anio, mes)) nc.set(key, (nc.get(key) || 0) + monto);
    }
    const vm = new Map<string, { leoncito: number; aliados: number }>();
    new Set([...bruto.keys(), ...nc.keys()]).forEach(key => {
      const [vend, clase] = key.split('|');
      const neto = Math.round((bruto.get(key) || 0) - (nc.get(key) || 0));
      if (!vm.has(vend)) vm.set(vend, { leoncito: 0, aliados: 0 });
      const o = vm.get(vend)!;
      if (clase === 'PROPIO') o.leoncito += neto; else o.aliados += neto;
    });
    const filas = this.filasVendedor(vm, 'realzza');
    return filas.length ? { sede: 'Realzza', sedeNorm: 'realzza', color: this.color('realzza'), filas, tot: this.totSeccion(filas) } : null;
  }

  private construirVendedores(vr: { sede: string; vendedor: string; clase: string; neto: number }[], anio: number, mes: number): void {
    const out: any[] = [];
    // Realzza: por el módulo (con lógica CALL / sin derivación).
    const rzSec = this.buildVendedoresRealzza(this.rzRows, anio, mes);
    if (rzSec) out.push(rzSec);
    // Lambayeque + Ferreñafe: del endpoint /avance-vendedor (ya neto).
    const bySede = new Map<string, Map<string, { leoncito: number; aliados: number }>>();
    for (const r of vr) {
      let norm = this.normSede(r.sede);
      if (norm.includes('realzza')) continue;   // Realzza va por el módulo
      if (norm !== 'lambayeque' && norm !== 'ferrenafe') continue;
      if (!bySede.has(norm)) bySede.set(norm, new Map());
      const vm = bySede.get(norm)!;
      const v = (r.vendedor || '').trim(); if (!v) continue;
      if (!vm.has(v)) vm.set(v, { leoncito: 0, aliados: 0 });
      const o = vm.get(v)!;
      if (r.clase === 'PROPIO') o.leoncito += r.neto; else o.aliados += r.neto;
    }
    for (const norm of ['lambayeque', 'ferrenafe']) {
      const vm = bySede.get(norm); if (!vm) continue;
      const filas = this.filasVendedor(vm, norm);
      if (filas.length) out.push({ sede: this.sedeConfig.getConfig(norm)?.nombre ?? norm, sedeNorm: norm, color: this.color(norm), filas, tot: this.totSeccion(filas) });
    }
    this.vendedores = out;
    this.sincronizarPorSede();
  }

  onMadurez(sec: { sedeNorm: string; filas: any[]; tot: any }, fila: { vendedor: string; redes: number; trad: number }, tipo: 'redes' | 'trad', valor: any): void {
    const v = Math.max(0, Math.min(10, Number(valor) || 0));   // escala 1..10
    if (tipo === 'redes') fila.redes = v; else fila.trad = v;
    sec.tot = this.totSeccion(sec.filas);
    this.sincronizarPorSede();
    this.guardarMeta((tipo === 'redes' ? 'madredes:' : 'madtrad:') + sec.sedeNorm + ':' + fila.vendedor, v);
  }
  onMetaVendedor(sec: { sedeNorm: string; filas: any[]; tot: any }, fila: { vendedor: string; meta: number; total: number; pct: number }, valor: any): void {
    fila.meta = Number(valor) || 0;
    fila.pct = fila.meta > 0 ? Math.round((fila.total / fila.meta) * 100) : 0;
    sec.tot = this.totSeccion(sec.filas);
    this.sincronizarPorSede();
    this.guardarMeta('metavend:' + sec.sedeNorm + ':' + fila.vendedor, fila.meta);
  }

  /** La venta cuenta en su mes de VENTA aunque después se anule (mes cerrado no cambia). */
  private ventaEnPeriodo(r: any, anio: number, mes: number): boolean {
    return Number(r.anio_cv) === anio && (!mes || Number(r.mes_cv) === mes);
  }
  /** La NC / incautación resta en su mes de AFECTACIÓN, aunque la venta sea de otro mes o año. */
  private restaEnPeriodo(r: any, anio: number, mes: number): boolean {
    if (!esReductora(r.estado_venta)) return false;
    const conAf = Number(r.anio_af) > 0 && Number(r.mes_af) > 0;
    const a = Number(conAf ? r.anio_af : r.anio_cv), m = Number(conAf ? r.mes_af : r.mes_cv);
    return a === anio && (!mes || m === mes);
  }

  /** Neto por clave: ventas del periodo − NC/incautaciones afectadas en el periodo. */
  private netoPorClave(rows: any[], clave: (r: any) => string, anio: number, mes: number): Map<string, { neto: number; ops: number }> {
    const bruto = new Map<string, { m: number; o: number }>(); const rest = new Map<string, number>();
    for (const r of rows) {
      const monto = Number(r.monto_consolidado) || 0;
      if (monto <= 0) continue;
      const k = (clave(r) || 'SIN DATO').toString().trim() || 'SIN DATO';
      if (this.ventaEnPeriodo(r, anio, mes)) {
        const b = bruto.get(k) || { m: 0, o: 0 };
        b.m += monto; if (cuentaOperacion(r)) b.o += 1;
        bruto.set(k, b);
      }
      if (this.restaEnPeriodo(r, anio, mes)) rest.set(k, (rest.get(k) || 0) + monto);
    }
    const out = new Map<string, { neto: number; ops: number }>();
    new Set([...bruto.keys(), ...rest.keys()]).forEach(k => {
      const b = bruto.get(k) || { m: 0, o: 0 };
      out.set(k, { neto: Math.round(b.m - (rest.get(k) || 0)), ops: b.o });
    });
    return out;
  }

  private construirRealzza(rows: any[], metasTb: any[], anio: number, mes: number): void {
    const metaMap = new Map<string, number>();
    for (const m of metasTb) {
      if (mes && Number(m.mes) !== mes) continue;
      const k = (m.tipo_base || '').toString().trim().toUpperCase();
      if (k) metaMap.set(k, (metaMap.get(k) || 0) + (Number(m.meta) || 0));
    }
    const netos = this.netoPorClave(rows, r => (r.tipo_base || 'SIN TIPO').toString().trim().toUpperCase(), anio, mes);
    // Las NC "sin tipo" NO se muestran pero SÍ restan del total (neto real).
    this.rzSinTipo = netos.get('SIN TIPO')?.neto || 0;
    this.realzza = [...new Set([...netos.keys(), ...metaMap.keys()])]
      .filter(k => k && k !== 'SIN TIPO')   // NC / sin tipo no se muestra
      .map(k => {
        const neto = netos.get(k)?.neto || 0;
        // Meta editable manual (metas_avance 'realzza:<tipo_base>') con default del maestro meta_tipo_base.
        const propia = this.meta('realzza:' + k);
        const meta = this.anual ? 0 : (propia || metaMap.get(k) || 0);
        return { fuente: k, meta, neto, pct: meta > 0 ? Math.round((neto / meta) * 100) : 0 };
      }).filter(f => f.neto !== 0 || f.meta > 0).sort((a, b) => b.neto - a.neto);
    this.recalcRz();
  }

  private recalcRz(): void {
    const meta = this.realzza.reduce((s, f) => s + f.meta, 0);
    const neto = this.realzza.reduce((s, f) => s + f.neto, 0) + this.rzSinTipo;   // + NC sin tipo
    this.totRz = { meta, neto, pct: meta > 0 ? Math.round((neto / meta) * 100) : 0 };
  }
  onMetaRealzza(f: { fuente: string; meta: number; neto: number; pct: number }, valor: any): void {
    f.meta = Number(valor) || 0;
    f.pct = f.meta > 0 ? Math.round((f.neto / f.meta) * 100) : 0;
    this.recalcRz();
    this.guardarMeta('realzza:' + f.fuente, f.meta);
  }

  private construirSedesFuente(porSede: any[][], anio: number, mes: number): void {
    const out: any[] = [];
    this.SEDES_FUENTE.forEach((norm, i) => {
      // El endpoint /ventas-sedes/atribucion da la fuente resuelta en `fuente` pero el monto es
      // BRUTO (sin restar NC/incaut.). El neto REAL de la sede lo tenemos de /avance-sedes
      // (créditos + motos, con netting). Se toma ese neto como total y se ESCALA el desglose por
      // fuente proporcionalmente → el total cuadra exacto y las proporciones se conservan.
      const brutos = this.netoPorClave(porSede[i] || [], r => (r.fuente || r.atrib_fuente_sede || 'SIN FUENTE').toString().trim().toUpperCase() || 'SIN FUENTE', anio, mes);
      const fuentesBruto = [...brutos.entries()].map(([fuente, v]) => ({ fuente, bruto: v.neto })).filter(f => f.bruto > 0);
      const brutoTotal = fuentesBruto.reduce((s, f) => s + f.bruto, 0);
      const total = Math.round(this.sedeNetoTotal[norm] || 0);   // neto real (créditos + motos)
      const factor = brutoTotal > 0 ? total / brutoTotal : 0;
      // Cuota EDITABLE por cada fuente (clave 'fuente:<sede>:<fuente>'). El total de sede = suma.
      const fuentes = fuentesBruto.map(f => {
        const neto = Math.round(f.bruto * factor);
        const cuota = this.meta('fuente:' + norm + ':' + f.fuente);
        return { fuente: f.fuente, neto, cuota, pct: cuota > 0 ? Math.round((neto / cuota) * 100) : 0 };
      }).sort((a, b) => b.neto - a.neto);
      const cuotaTotal = fuentes.reduce((s, f) => s + f.cuota, 0);
      out.push({ sede: this.sedeConfig.getConfig(norm)?.nombre ?? norm, sedeNorm: norm, color: this.color(norm), cuotaTotal, total, pct: cuotaTotal > 0 ? Math.round((total / cuotaTotal) * 100) : 0, fuentes });
    });
    this.sedesFuente = out.filter(s => s.fuentes.length);
    this.recalcTotFuente();
  }
  private recalcTotFuente(): void {
    const neto = this.sedesFuente.reduce((s, x) => s + x.total, 0);
    const cuota = this.sedesFuente.reduce((s, x) => s + x.cuotaTotal, 0);
    this.totFuente = { neto, cuota, pct: cuota > 0 ? Math.round((neto / cuota) * 100) : 0 };
  }
  onMetaFuenteTipo(s: { sedeNorm: string; total: number; cuotaTotal: number; pct: number; fuentes: { neto: number; cuota: number; pct: number }[] }, f: { fuente: string; neto: number; cuota: number; pct: number }, valor: any): void {
    f.cuota = Number(valor) || 0;
    f.pct = f.cuota > 0 ? Math.round((f.neto / f.cuota) * 100) : 0;
    s.cuotaTotal = s.fuentes.reduce((a, x) => a + x.cuota, 0);
    s.pct = s.cuotaTotal > 0 ? Math.round((s.total / s.cuotaTotal) * 100) : 0;
    this.recalcTotFuente();
    this.guardarMeta('fuente:' + s.sedeNorm + ':' + f.fuente, f.cuota);
  }

  private color(norm: string): string { return this.coloresSede[norm] || '#1A5FAD'; }
  /** El campo `sede` de ventas viene como "SEDE RELENOR <NOMBRE>"; se normaliza y se le
   *  quita ese prefijo para matchear el config/color/meta (ej. → "lambayeque"). */
  private normSede(s: string): string { return this.sedeConfig.normalizar(s).replace(/^sederelenor/, ''); }
  /** Tienda Realzza de una venta: "SEDE REALZZA STORE" y "...CHICLAYO" = Chiclayo ('realzza',
   *  la clave de siempre), "...PIURA" y "...LIMA" = las tiendas nuevas. */
  private tiendaRealzza(norm: string): string {
    if (norm.includes('piura')) return 'realzzapiura';
    if (norm.includes('lima')) return 'realzzalima';
    return 'realzza';
  }

  private construir(rows: { sede: string; clase: string; es_moto: boolean; neto: number; ops: number }[]): void {
    const gen = new Map<string, FilaGeneral>();
    const mot = new Map<string, FilaMotos>();
    const nombre = (norm: string) => norm === 'realzza' ? 'Realzza Chiclayo' : (this.sedeConfig.getConfig(norm)?.nombre ?? norm);
    this.sedeNetoTotal = {};

    for (const r of rows) {
      let norm = this.normSede(r.sede);
      if (norm.includes('realzza')) norm = this.tiendaRealzza(norm);   // Chiclayo / Piura / Lima
      // Neto REAL por sede (créditos + motos) para cuadrar el cuadro de fuente.
      if (norm) this.sedeNetoTotal[norm] = (this.sedeNetoTotal[norm] || 0) + (Number(r.neto) || 0);
      // Por ahora solo Realzza, Lambayeque y Ferreñafe (SEDES_MOSTRAR).
      if (!norm || !this.SEDES_MOSTRAR.includes(norm)) continue;
      // Créditos = TODOS los productos (créditos + motos) por ENTIDAD:
      //   propio = LEONCITO ; aliado = GLOBAL GO / BRILLA / EFECTIVA / etc. (≠ LEONCITO).
      let g = gen.get(norm);
      if (!g) { g = { sede: nombre(norm), sedeNorm: norm, color: this.color(norm), propio: 0, aliado: 0, total: 0, meta: this.meta('general:' + norm), pct: 0 }; gen.set(norm, g); }
      if (r.clase === 'PROPIO') g.propio += r.neto; else g.aliado += r.neto;
      // Motos = subconjunto (solo productos moto), mismo split por entidad.
      if (r.es_moto) {
        let f = mot.get(norm);
        if (!f) { f = { sede: nombre(norm), sedeNorm: norm, color: this.color(norm), propioOps: 0, propioMonto: 0, aliadoOps: 0, aliadoMonto: 0, totalOps: 0, totalMonto: 0, meta: this.meta('motos:' + norm), pct: 0 }; mot.set(norm, f); }
        if (r.clase === 'PROPIO') { f.propioOps += r.ops; f.propioMonto += r.neto; }
        else { f.aliadoOps += r.ops; f.aliadoMonto += r.neto; }
      }
    }

    this.general = [...gen.values()].map(f => { f.total = f.propio + f.aliado; f.pct = f.meta > 0 ? Math.round((f.total / f.meta) * 100) : 0; return f; })
      .sort((a, b) => b.total - a.total);
    // Motos: la META es en # de OPERACIONES → el % avance se calcula sobre total de operaciones.
    this.motos = [...mot.values()].map(f => { f.totalOps = f.propioOps + f.aliadoOps; f.totalMonto = f.propioMonto + f.aliadoMonto; f.pct = f.meta > 0 ? Math.round((f.totalOps / f.meta) * 100) : 0; return f; })
      .sort((a, b) => b.totalMonto - a.totalMonto);

    this.recalcTotales();
  }

  private recalcTotales(): void {
    this.totGen = this.general.reduce((s, f) => ({ propio: s.propio + f.propio, aliado: s.aliado + f.aliado, total: s.total + f.total, meta: s.meta + f.meta, pct: 0 }), { propio: 0, aliado: 0, total: 0, meta: 0, pct: 0 });
    this.totGen.pct = this.totGen.meta > 0 ? Math.round((this.totGen.total / this.totGen.meta) * 100) : 0;
    this.totMot = this.motos.reduce((s, f) => ({ ops: s.ops + f.totalOps, monto: s.monto + f.totalMonto, meta: s.meta + f.meta, pct: 0 }), { ops: 0, monto: 0, meta: 0, pct: 0 });
    this.totMot.pct = this.totMot.meta > 0 ? Math.round((this.totMot.ops / this.totMot.meta) * 100) : 0;   // % sobre # operaciones
  }

  // ── Edición de meta en la propia tabla ──
  onMetaGeneral(f: FilaGeneral, valor: any): void {
    f.meta = Number(valor) || 0;
    f.pct = f.meta > 0 ? Math.round((f.total / f.meta) * 100) : 0;
    this.recalcTotales();
    this.guardarMeta('general:' + f.sedeNorm, f.meta);
  }
  onMetaMotos(f: FilaMotos, valor: any): void {
    f.meta = Number(valor) || 0;   // meta en # de operaciones
    f.pct = f.meta > 0 ? Math.round((f.totalOps / f.meta) * 100) : 0;
    this.recalcTotales();
    this.guardarMeta('motos:' + f.sedeNorm, f.meta);
  }

  soles(n: number): string { return 'S/ ' + Math.round(n || 0).toLocaleString('es-PE'); }
  claseAvance(pct: number): string { return pct >= 100 ? 'ok' : pct >= 70 ? 'warn' : 'low'; }
}
