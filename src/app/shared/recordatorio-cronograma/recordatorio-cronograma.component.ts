import { Component, EventEmitter, HostListener, Input, NgZone, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { lastValueFrom, Subscription } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { CierreDiarioService, CorteCronograma, CRONOGRAMA_REALZZA } from '../../services/cierre-diario.service';
import { esJefaturaRealzza } from '../canal-usuario';
import { FERIADOS_EVALUACION } from '../semana-evaluacion';
import { PushService } from '../../services/push.service';

/** Lo que ya se avisó hoy en este navegador, para no repetirlo. */
interface EstadoDia { avisados: string[]; posponer: Record<string, number>; }

/**
 * Aviso por hora del CRONOGRAMA DIARIO de reportes para las jefaturas de Realzza. Es una tarjeta
 * discreta en la esquina: los reportes se marcan en el Panel de Supervisión (su primera pantalla),
 * así que ahí no aparece. También recibe el toque de las notificaciones del celular.
 */
@Component({
  selector: 'app-recordatorio-cronograma',
  standalone: true,
  imports: [CommonModule],
  template: `
  @if (aviso; as c) {
    <section class="rc" role="alert">
      <button type="button" class="rc-x" (click)="aviso = null" aria-label="Cerrar">✕</button>
      <b>{{ faltan === 1 ? 'Falta 1 reporte' : 'Faltan ' + faltan + ' reportes' }} · {{ hora(c) }}</b>
      <p>{{ c.titulo }}</p>
      <div>
        <button type="button" class="rc-ok" (click)="abrir(c)">{{ c.cierre ? 'Llenar plantilla' : 'Ir a mi panel' }}</button>
        <button type="button" class="rc-sec" (click)="posponer(c)">En 10 minutos</button>
      </div>
    </section>
  }`,
  styles: [`
    .rc { position: fixed; right: 18px; bottom: 18px; z-index: 9000; width: min(330px, calc(100vw - 36px)); box-sizing: border-box; padding: 16px 18px;
      border-radius: 18px; background: #fff; color: #1B2A49; border: 1px solid #DCE6F3; box-shadow: 0 16px 44px rgba(16, 41, 92, .24); font-size: 14.5px; animation: rcSube .3s ease both; }
    .rc b { display: block; padding-right: 28px; font-size: 16px; color: #10295C; } .rc p { margin: 2px 0 14px; color: #5B6B86; }
    .rc div { display: flex; gap: 8px; } .rc button { font-family: inherit; cursor: pointer; border: 0; }
    .rc-x { position: absolute; top: 8px; right: 8px; width: 36px; height: 36px; border-radius: 10px; background: none; color: #5B6B86; font-size: 14px; }
    .rc-ok, .rc-sec { min-height: 42px; border-radius: 12px; padding: 0 14px; font-size: 14px; font-weight: 600; }
    .rc-ok { flex: 1; background: #1A5FAD; color: #fff; } .rc-sec { background: #E8F1FC; color: #154E90; }
    .rc button:focus-visible { outline: 3px solid #7DB6F0; outline-offset: 2px; }
    @keyframes rcSube { from { opacity: 0; transform: translateY(16px); } }
    @media (prefers-reduced-motion: reduce) { .rc { animation: none; } }
  `],
})
export class RecordatorioCronogramaComponent implements OnInit, OnDestroy {
  @Output() abrirModulo = new EventEmitter<string>();
  /** Pantalla abierta: en el panel no hace falta avisar. */
  @Input() set moduloActivo(m: string) { this.enPanel = m === 'panel-supervisor'; if (this.enPanel) this.aviso = null; }

  private auth = inject(AuthService);
  private push = inject(PushService);
  private srv = inject(CierreDiarioService);
  private zone = inject(NgZone);
  private timer: ReturnType<typeof setInterval> | null = null;
  private sub?: Subscription;
  private enPanel = false;
  private revisando = false;

  aviso: CorteCronograma | null = null;
  faltan = 0;
  private alMensajeSW = (e: MessageEvent) => {
    if (e.data?.tipo === 'aviso-push') this.zone.run(() => this.abrirAviso(e.data.aviso));
  };

  private get aplica(): boolean { return esJefaturaRealzza(this.auth.getUsuario()); }

  ngOnInit(): void {
    if (typeof window === 'undefined') return;
    // Desde Plantilla de Cierre → Cronograma: ver el aviso de una hora o ir al panel.
    this.sub = this.srv.abrirCronograma$.subscribe(id => {
      const c = CRONOGRAMA_REALZZA.find(x => x.id === id);
      if (c) this.mostrar(c, c.items.length); else this.abrirModulo.emit('panel-supervisor');
    });
    // Aviso push tocado: con la app cerrada llega en la URL (main.ts lo guarda); con la app
    // abierta, el service worker manda un mensaje.
    if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', this.alMensajeSW);
    const pend = sessionStorage.getItem('aviso_push_pend');
    if (pend) { sessionStorage.removeItem('aviso_push_pend'); setTimeout(() => this.abrirAviso(pend), 800); }
    if (!this.aplica) return;
    this.push.refrescar();
    setTimeout(() => this.revisar(), 3000);
    this.zone.runOutsideAngular(() => { this.timer = setInterval(() => this.zone.run(() => this.revisar()), 30_000); });
  }
  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.sub?.unsubscribe();
    if ('serviceWorker' in navigator) navigator.serviceWorker.removeEventListener('message', this.alMensajeSW);
  }
  @HostListener('document:visibilitychange')
  alVolver(): void { if (document.visibilityState === 'visible' && this.aplica) this.revisar(); }

  private abrirAviso(id: string | null): void {
    if (this.auth.getUsuario()) this.abrirModulo.emit(id === 'h20' ? 'cierre-diario-realzza' : 'panel-supervisor');
  }

  // ───────── Estado del día y hora ─────────
  private get fechaHoy(): string {
    const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  private get clave(): string { return `crono_aviso_${this.auth.getUsuario()?.nombre || 'x'}_${this.fechaHoy}`; }
  private leer(): EstadoDia {
    try { return { avisados: [], posponer: {}, ...JSON.parse(localStorage.getItem(this.clave) || '{}') }; } catch { return { avisados: [], posponer: {} }; }
  }
  private guardar(e: EstadoDia): void { try { localStorage.setItem(this.clave, JSON.stringify(e)); } catch { /* lleno */ } }
  private get soloLima(): boolean {
    const sedes = this.auth.sedesUsuario().map(x => (x || '').toString().toLowerCase()).filter(x => x.includes('realzza'));
    return sedes.length > 0 && sedes.every(x => x.includes('lima'));
  }
  private horaDe(c: CorteCronograma): string { return this.soloLima && c.horaLima ? c.horaLima : c.hora; }
  hora(c: CorteCronograma): string {
    const [h, m] = this.horaDe(c).split(':').map(Number);
    return `${h > 12 ? h - 12 : h}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`;
  }

  /** Cada 30 s: si hay un corte de la última hora sin completar y no se avisó, muestra la tarjeta. */
  private async revisar(): Promise<void> {
    if (this.aviso || this.enPanel || this.revisando) return;
    if (FERIADOS_EVALUACION.includes(this.fechaHoy)) return;   // feriado: no se mide, no hay avisos
    const d = new Date(), ahora = d.getHours() * 60 + d.getMinutes();
    const min = (c: CorteCronograma) => { const [h, m] = this.horaDe(c).split(':').map(Number); return h * 60 + m; };
    const c = [...CRONOGRAMA_REALZZA].reverse().find(x => min(x) <= ahora);
    if (!c || ahora - min(c) > 60) return;
    const e = this.leer(), pos = e.posponer[c.id];
    if (e.avisados.includes(c.id) && !(pos && Date.now() >= pos)) return;
    this.revisando = true;
    try {
      const marcas = await lastValueFrom(this.srv.leerMarcasCronograma(this.fechaHoy)).catch(() => []);
      const hechos = new Set((marcas || []).filter(m => m.hecho && m.corte === c.id).map(m => Number(m.item))).size;
      if (!e.avisados.includes(c.id)) e.avisados.push(c.id);
      delete e.posponer[c.id];
      this.guardar(e);
      if (hechos < c.items.length && !this.enPanel) this.mostrar(c, c.items.length - hechos);
    } finally { this.revisando = false; }
  }

  // ───────── Acciones ─────────
  private mostrar(c: CorteCronograma, faltan: number): void { this.aviso = c; this.faltan = faltan; this.sonar(); }
  abrir(c: CorteCronograma): void { this.aviso = null; this.abrirModulo.emit(c.cierre ? 'cierre-diario-realzza' : 'panel-supervisor'); }
  posponer(c: CorteCronograma): void {
    const e = this.leer();
    e.posponer[c.id] = Date.now() + 10 * 60_000;
    this.guardar(e); this.aviso = null;
  }

  private sonar(): void {
    try {
      const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      [[660, 0], [880, 0.18], [990, 0.36]].forEach(([f, t]) => {
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.frequency.value = f; o.type = 'sine';
        g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.16);
        o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.18);
      });
      setTimeout(() => ctx.close(), 900);
    } catch { /* sin audio */ }
  }
}
