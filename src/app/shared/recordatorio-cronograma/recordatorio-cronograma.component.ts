import { Component, EventEmitter, HostListener, NgZone, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { CierreDiarioService, CorteCronograma, CRONOGRAMA_REALZZA } from '../../services/cierre-diario.service';
import { canalDeUsuario, esGerenteRealzzaGeneral } from '../canal-usuario';
import { EstadoPush, PushService } from '../../services/push.service';

interface EstadoDia { visto: boolean; avisados: string[]; hechos: Record<string, number[]>; posponer?: Record<string, number>; }
type EstadoCorte = 'hecho' | 'actual' | 'atrasado' | 'pendiente';

/**
 * Recordatorios del CRONOGRAMA DIARIO de reportes (gestión, ventas y cierre) para las
 * jefaturas de Realzza (gerentes y supervisores). Al entrar en el día se muestra el
 * cronograma completo; a cada hora de corte salta un aviso grande con lo que hay que
 * enviar (con check de lo ya enviado). Todo se lleva en el navegador (localStorage, por
 * día); el cierre de las 8:00 p.m. lleva directo a la Plantilla de Cierre.
 */
@Component({
  selector: 'app-recordatorio-cronograma',
  standalone: true,
  imports: [CommonModule],
  template: `
  @if (aplica || forzado) {
    <!-- Botón flotante -->
    @if (!panel && !aviso) {
      <button type="button" class="rc-fab" (click)="abrirPanel()" title="Cronograma de reportes del día">
        <span class="rc-fab-ico">📋</span>
        <span class="rc-fab-txt">
          <b>{{ hechosTotales }}/{{ totalItems }}</b>
          <small>{{ proximo ? 'Próximo: ' + proximo.etiqueta : 'Día completo' }}</small>
        </span>
        @if (pendientesAtrasados) { <span class="rc-badge">{{ pendientesAtrasados }}</span> }
      </button>
    }

    <!-- Panel del día -->
    @if (panel) {
      <div class="rc-fondo" (click)="cerrarPanel()">
        <section class="rc-card ancho" role="dialog" aria-modal="true" aria-labelledby="rc-tit" (click)="$event.stopPropagation()">
          <header class="rc-cab">
            <div>
              <span class="rc-de">{{ fechaLarga }}</span>
              <h2 id="rc-tit">Cronograma de reportes del día</h2>
              <p class="rc-sub">Gestión, avance de ventas, video de exhibición, LIVE por asesor y plantilla de cierre</p>
            </div>
            <button type="button" class="rc-x" (click)="cerrarPanel()" aria-label="Cerrar">✕</button>
          </header>

          @if (aplica && estadoPush !== 'activo') {
            <div class="rc-push">
              <span class="rc-push-ico">📲</span>
              <div class="rc-push-txt">
                @switch (estadoPush) {
                  @case ('ios-instalar') { <b>En iPhone:</b> toca <b>Compartir → Agregar a inicio</b> y abre la plataforma desde ese ícono para activar los avisos. }
                  @case ('bloqueado') { <b>Los avisos están bloqueados.</b> Habilítalos en los permisos del sitio (candado junto a la dirección) y vuelve a intentar. }
                  @case ('no-soportado') { Este navegador no permite avisos. Usa Chrome en Android o la app instalada en iPhone. }
                  @default { <b>Activa los avisos en este celular</b> para que suene a cada hora aunque la pantalla esté bloqueada o la sesión se haya cerrado. }
                }
              </div>
              @if (estadoPush === 'inactivo') { <button type="button" class="rc-link" (click)="activarPush()" [disabled]="pushOcupado">Activar</button> }
            </div>
          }
          @if (pushMsg) { <p class="rc-push-msg">{{ pushMsg }}</p> }

          <div class="rc-progreso">
            <span class="rc-prog-bar"><i [style.width.%]="totalItems ? hechosTotales / totalItems * 100 : 0"></i></span>
            <b>{{ hechosTotales }} de {{ totalItems }} reportes enviados</b>
          </div>

          <ol class="rc-linea">
            @for (c of cortes; track c.id) {
              <li class="rc-corte" [ngClass]="estado(c)">
                <div class="rc-hora">
                  <span class="rc-punto">{{ estado(c) === 'hecho' ? '✓' : c.orden }}</span>
                  <b>{{ etiquetaDe(c) }}</b>
                  <span class="rc-chip">{{ textoEstado(c) }}</span>
                </div>
                <div class="rc-cuerpo">
                  <div class="rc-tit-corte">{{ c.titulo }} <small>· {{ c.items.length }} {{ c.items.length === 1 ? 'reporte' : 'reportes' }}</small></div>
                  <ul class="rc-items">
                    @for (it of c.items; track $index) {
                      <li><label><input type="checkbox" [checked]="hecho(c, $index)" (change)="marcar(c, $index)"><span>{{ it }}</span></label></li>
                    }
                  </ul>
                  <p class="rc-obj">🎯 {{ c.objetivo }}</p>
                  @if (c.cierre) { <button type="button" class="rc-link" (click)="irACierre()">Llenar plantilla de cierre →</button> }
                </div>
              </li>
            }
          </ol>

          <footer class="rc-pie">
            @if (estadoPush === 'activo') {
              <span class="rc-push-ok">✓ Avisos activados en este dispositivo</span>
              <button type="button" class="rc-sec" (click)="probarPush()" [disabled]="pushOcupado">Probar aviso</button>
            } @else if (estadoPush === 'inactivo') {
              <button type="button" class="rc-sec" (click)="activarPush()" [disabled]="pushOcupado">📲 Activar avisos en este celular</button>
            }
            <button type="button" class="rc-ok" (click)="cerrarPanel()">Entendido</button>
          </footer>
        </section>
      </div>
    }

    <!-- Aviso de la hora -->
    @if (aviso; as c) {
      <div class="rc-fondo">
        <section class="rc-card" role="alertdialog" aria-modal="true" aria-labelledby="rc-av-tit">
          <header class="rc-cab">
            <div>
              <span class="rc-de">⏰ Es hora de enviar · {{ etiquetaDe(c) }}</span>
              <h2 id="rc-av-tit">{{ c.titulo }}</h2>
            </div>
          </header>
          <p class="rc-sub">Marca lo que ya enviaste:</p>
          <ul class="rc-items grande">
            @for (it of c.items; track $index) {
              <li><label><input type="checkbox" [checked]="hecho(c, $index)" (change)="marcar(c, $index)"><span>{{ it }}</span></label></li>
            }
          </ul>
          <p class="rc-obj">🎯 {{ c.objetivo }}</p>
          <div class="rc-acciones">
            @if (c.cierre) {
              <button type="button" class="rc-ok" (click)="irACierre()">Llenar plantilla de cierre</button>
            } @else {
              <button type="button" class="rc-ok" (click)="todoEnviado(c)">Listo, todo enviado</button>
            }
            <button type="button" class="rc-sec" (click)="posponer(c)">Recordar en 10 min</button>
            <button type="button" class="rc-sec" (click)="cerrarAviso()">Cerrar</button>
          </div>
        </section>
      </div>
    }
  }`,
  styles: [`
    .rc-fab { position: fixed; right: 18px; bottom: 18px; z-index: 9000; display: flex; align-items: center; gap: 10px;
      border: 0; border-radius: 30px; padding: 8px 16px 8px 10px; cursor: pointer; color: #fff;
      background: linear-gradient(135deg, #10295C, #1A5FAD); box-shadow: 0 8px 24px rgba(11, 26, 58, .35); font-family: inherit; }
    .rc-fab-ico { font-size: 22px; }
    .rc-fab-txt { display: flex; flex-direction: column; align-items: flex-start; line-height: 1.15; }
    .rc-fab-txt b { font-size: 15px; } .rc-fab-txt small { font-size: 11px; color: #CFE0FA; }
    .rc-badge { position: absolute; top: -6px; right: -4px; background: #E5484D; color: #fff; border-radius: 10px; font-size: 11px; font-weight: 800; padding: 1px 6px; }
    .rc-fondo { position: fixed; inset: 0; z-index: 10000; display: grid; place-items: center; padding: 16px;
      background: rgba(7, 14, 32, .72); backdrop-filter: blur(4px); animation: rcFade .2s ease both; }
    .rc-card { width: min(560px, 100%); max-height: calc(100vh - 32px); overflow: auto; border-radius: 24px; padding: 22px;
      background: linear-gradient(160deg, #10295C 0%, #0B1A3A 70%); color: #fff; box-shadow: 0 30px 80px rgba(0,0,0,.45);
      animation: rcEntra .4s cubic-bezier(.2,1.3,.4,1) both; }
    .rc-card.ancho { width: min(820px, 100%); }
    .rc-cab { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
    .rc-de { font-size: 13px; color: #B8C8E6; text-transform: capitalize; }
    .rc-card h2 { margin: 4px 0 0; font-size: 24px; line-height: 1.15; font-weight: 800; }
    .rc-sub { margin: 6px 0 0; color: #B8C8E6; font-size: 14px; }
    .rc-x { background: rgba(255,255,255,.1); border: 0; color: #fff; width: 34px; height: 34px; border-radius: 50%; cursor: pointer; font-size: 16px; flex: none; }
    .rc-progreso { display: flex; align-items: center; gap: 12px; margin: 16px 0 6px; font-size: 14px; }
    .rc-prog-bar { flex: 1; height: 8px; border-radius: 4px; background: rgba(255,255,255,.15); overflow: hidden; }
    .rc-prog-bar i { display: block; height: 100%; background: #3DDC97; border-radius: 4px; transition: width .3s; }
    .rc-linea { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
    .rc-corte { display: grid; grid-template-columns: 170px 1fr; gap: 14px; padding: 12px 14px; border-radius: 16px;
      background: rgba(255,255,255,.06); border-left: 4px solid rgba(255,255,255,.2); }
    .rc-corte.actual { background: rgba(255, 211, 77, .13); border-left-color: #FFD34D; }
    .rc-corte.atrasado { border-left-color: #E5484D; }
    .rc-corte.hecho { opacity: .72; border-left-color: #3DDC97; }
    .rc-hora { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }
    .rc-punto { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; font-size: 13px;
      background: rgba(255,255,255,.15); }
    .hecho .rc-punto { background: #3DDC97; color: #0B1A3A; }
    .actual .rc-punto { background: #FFD34D; color: #0B1A3A; }
    .rc-hora b { font-size: 15px; }
    .rc-chip { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 10px; background: rgba(255,255,255,.12); color: #DCE6F7; }
    .actual .rc-chip { background: #FFD34D; color: #0B1A3A; }
    .atrasado .rc-chip { background: #E5484D; color: #fff; }
    .hecho .rc-chip { background: #3DDC97; color: #0B1A3A; }
    .rc-tit-corte { font-weight: 800; font-size: 15px; } .rc-tit-corte small { font-weight: 500; color: #B8C8E6; }
    .rc-items { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
    .rc-items label { display: flex; gap: 8px; align-items: flex-start; cursor: pointer; font-size: 14px; line-height: 1.35; color: #DCE6F7; }
    .rc-items input { margin-top: 3px; width: 16px; height: 16px; accent-color: #3DDC97; flex: none; }
    .rc-items input:checked + span { text-decoration: line-through; color: #8FA3C4; }
    .rc-items.grande { margin-top: 12px; gap: 8px; }
    .rc-items.grande label { font-size: 17px; padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,.07); }
    .rc-items.grande input { width: 20px; height: 20px; }
    .rc-obj { margin: 8px 0 0; font-size: 12.5px; color: #9FB3D6; }
    .rc-link { margin-top: 8px; background: #FFD34D; color: #0B1A3A; border: 0; border-radius: 10px; padding: 7px 12px; font-weight: 800; cursor: pointer; }
    .rc-push { display: flex; gap: 12px; align-items: center; margin-top: 14px; padding: 12px 14px; border-radius: 14px;
      background: rgba(255, 211, 77, .16); border: 1px solid rgba(255, 211, 77, .5); }
    .rc-push-ico { font-size: 26px; } .rc-push-txt { flex: 1; font-size: 14px; line-height: 1.4; color: #FFF3C4; }
    .rc-push .rc-link { margin-top: 0; }
    .rc-push-msg { margin: 8px 0 0; font-size: 13px; color: #3DDC97; }
    .rc-push-ok { align-self: center; font-size: 13px; color: #3DDC97; font-weight: 700; margin-right: auto; }
    .rc-pie, .rc-acciones { display: flex; gap: 10px; justify-content: flex-end; flex-wrap: wrap; margin-top: 18px; }
    .rc-ok { min-height: 46px; border: 0; border-radius: 14px; background: #FFD34D; color: #0B1A3A; font-size: 16px; font-weight: 800; cursor: pointer; padding: 0 20px; }
    .rc-acciones .rc-ok { flex: 1 1 100%; }
    .rc-sec { min-height: 42px; border: 1px solid rgba(255,255,255,.3); border-radius: 14px; background: transparent; color: #fff; font-size: 14px; font-weight: 700; cursor: pointer; padding: 0 16px; }
    .rc-ok:focus-visible, .rc-sec:focus-visible, .rc-fab:focus-visible { outline: 3px solid #5AB6F2; outline-offset: 3px; }
    @keyframes rcFade { from { opacity: 0; } }
    @keyframes rcEntra { from { opacity: 0; transform: translateY(24px) scale(.95); } }
    @media (max-width: 640px) { .rc-corte { grid-template-columns: 1fr; } .rc-fab-txt small { display: none; } }
    @media (prefers-reduced-motion: reduce) { .rc-fondo, .rc-card { animation: none; } }
  `],
})
export class RecordatorioCronogramaComponent implements OnInit, OnDestroy {
  @Output() abrirModulo = new EventEmitter<string>();

  private auth = inject(AuthService);
  private push = inject(PushService);
  private srv = inject(CierreDiarioService);
  private zone = inject(NgZone);
  private timer: any = null;
  private sub?: Subscription;

  readonly cortes = CRONOGRAMA_REALZZA;
  readonly totalItems = CRONOGRAMA_REALZZA.reduce((a, c) => a + c.items.length, 0);
  panel = false;
  aviso: CorteCronograma | null = null;
  forzado = false;              // abierto a mano (vista previa) por alguien que no es jefatura Realzza
  ahora = new Date();
  estadoDia: EstadoDia = { visto: false, avisados: [], hechos: {} };
  puedeNotificar = typeof window !== 'undefined' && 'Notification' in window;
  estadoPush: EstadoPush = 'inactivo';
  pushOcupado = false;
  pushMsg = '';
  private alMensajeSW = (e: MessageEvent) => {
    if (e.data?.tipo === 'aviso-push') this.zone.run(() => this.abrirAviso(e.data.aviso));
  };

  /** Solo jefaturas (gerente / supervisor) de Realzza. */
  get aplica(): boolean {
    const u: any = this.auth.getUsuario();
    if (!u) return false;
    const rol = (u.rol || '').toString().toLowerCase();
    if (rol !== 'gerente' && rol !== 'supervisor') return false;
    return canalDeUsuario(u) === 'REALZZA' || esGerenteRealzzaGeneral(u);
  }

  ngOnInit(): void {
    if (typeof window === 'undefined') return;
    this.cargarEstado();
    this.sub = this.srv.abrirCronograma$.subscribe(id => {
      this.forzado = true;
      this.cargarEstado();
      const c = id ? this.cortes.find(x => x.id === id) : null;
      if (c) { this.aviso = c; this.sonar(); } else this.panel = true;
    });
    // Aviso push tocado: con la app cerrada llega en la URL (main.ts lo guarda); con la app
    // abierta, el service worker manda un mensaje.
    if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', this.alMensajeSW);
    const pend = sessionStorage.getItem('aviso_push_pend');
    if (pend) { sessionStorage.removeItem('aviso_push_pend'); setTimeout(() => this.abrirAviso(pend), 800); }
    if (!this.aplica) return;
    this.push.refrescar();
    this.push.estado().then(e => this.estadoPush = e).catch(() => {});
    this.traerMarcas();
    // Al entrar en el día: cronograma completo (una vez por día)
    setTimeout(() => { if (!this.estadoDia.visto) this.panel = true; this.revisar(); }, 3000);
    this.zone.runOutsideAngular(() => {
      this.timer = setInterval(() => this.zone.run(() => this.revisar()), 30_000);
    });
  }
  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer); this.sub?.unsubscribe();
    if ('serviceWorker' in navigator) navigator.serviceWorker.removeEventListener('message', this.alMensajeSW);
  }

  /** Abre lo que corresponde al aviso tocado: cierre → plantilla; otro corte → su aviso; 'panel' → el día. */
  private abrirAviso(id: string | null): void {
    if (!this.auth.getUsuario()) return;
    if (id === 'h20') { this.irACierre(); return; }
    this.cargarEstado(); this.traerMarcas(); this.ahora = new Date();
    if (!this.aplica) this.forzado = true;
    const c = id ? this.cortes.find(x => x.id === id) : null;
    this.panel = false; this.aviso = null;
    if (c) this.aviso = c; else this.panel = true;
  }

  async activarPush(): Promise<void> {
    this.pushOcupado = true; this.pushMsg = '';
    try {
      this.estadoPush = await this.push.activar();
      if (this.estadoPush === 'activo') this.pushMsg = '¡Listo! Este celular sonará a cada hora del cronograma.';
    } catch { this.pushMsg = 'No se pudo activar. Revisa tu conexión e intenta otra vez.'; }
    finally { this.pushOcupado = false; }
  }
  async probarPush(): Promise<void> {
    this.pushOcupado = true;
    try { this.pushMsg = await this.push.probar(); } catch { this.pushMsg = 'No se pudo enviar la prueba.'; }
    finally { this.pushOcupado = false; }
  }

  @HostListener('document:visibilitychange')
  alVolver(): void { if (document.visibilityState === 'visible' && this.aplica) { this.traerMarcas(); this.revisar(); } }

  // ───────── estado por día (localStorage) ─────────
  private get clave(): string {
    const d = new Date(); const p = (n: number) => String(n).padStart(2, '0');
    const u: any = this.auth.getUsuario();
    return `crono_rz_${u?.usuario || 'x'}_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  private cargarEstado(): void {
    try { this.estadoDia = { visto: false, avisados: [], hechos: {}, ...JSON.parse(localStorage.getItem(this.clave) || '{}') }; }
    catch { this.estadoDia = { visto: false, avisados: [], hechos: {} }; }
  }
  private guardar(): void { try { localStorage.setItem(this.clave, JSON.stringify(this.estadoDia)); } catch { /* lleno */ } }

  // ───────── tiempo ─────────
  private min(hhmm: string): number { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; }
  private get minAhora(): number { return this.ahora.getHours() * 60 + this.ahora.getMinutes(); }

  /** Cada 30 s: si llegó la hora de un corte (y no se avisó hoy), salta el aviso. */
  private revisar(): void {
    const antes = this.clave;
    this.ahora = new Date();
    if (this.clave !== antes) { this.cargarEstado(); this.traerMarcas(); }    // cambió el día
    if (this.aviso || this.panel) return;
    const m = this.minAhora;
    // El corte vigente = el último cuya hora ya pasó (y no han pasado más de 60 min).
    const vigente = [...this.cortes].reverse().find(c => this.min(this.horaDe(c)) <= m);
    if (!vigente || m - this.min(this.horaDe(vigente)) > 60) return;
    if (this.completo(vigente)) return;
    const pos = this.estadoDia.posponer?.[vigente.id];
    if (this.estadoDia.avisados.includes(vigente.id) && !(pos && Date.now() >= pos)) return;
    if (!this.estadoDia.avisados.includes(vigente.id)) this.estadoDia.avisados.push(vigente.id);
    if (this.estadoDia.posponer) delete this.estadoDia.posponer[vigente.id];
    this.guardar();
    this.aviso = vigente;
    this.sonar();
    this.notificar(vigente);
  }

  estado(c: CorteCronograma): EstadoCorte {
    if (this.completo(c)) return 'hecho';
    const m = this.minAhora; const i = this.cortes.indexOf(c);
    const sig = this.cortes[i + 1];
    if (m >= this.min(this.horaDe(c)) && (!sig || m < this.min(this.horaDe(sig)))) return 'actual';
    if (m >= this.min(this.horaDe(c))) return 'atrasado';
    return 'pendiente';
  }
  textoEstado(c: CorteCronograma): string {
    return { hecho: 'Enviado', actual: 'Ahora', atrasado: 'Pendiente', pendiente: 'Más tarde' }[this.estado(c)];
  }
  get proximo(): CorteCronograma | undefined { return this.cortes.find(c => this.min(this.horaDe(c)) > this.minAhora); }

  /** ¿Las tiendas del usuario son SOLO Lima? (ahí algunos cortes tienen otra hora). */
  private get soloLima(): boolean {
    const sedes = this.auth.sedesUsuario().map(x => (x || '').toString().toLowerCase()).filter(x => x.includes('realzza'));
    return sedes.length > 0 && sedes.every(x => x.includes('lima'));
  }
  horaDe(c: CorteCronograma): string { return this.soloLima && c.horaLima ? c.horaLima : c.hora; }
  etiquetaDe(c: CorteCronograma): string { return this.soloLima && c.etiquetaLima ? c.etiquetaLima : c.etiqueta; }
  get pendientesAtrasados(): number { return this.cortes.filter(c => ['actual', 'atrasado'].includes(this.estado(c))).length; }
  get fechaLarga(): string { return this.ahora.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }); }

  // ───────── checks ─────────
  hecho(c: CorteCronograma, i: number): boolean { return (this.estadoDia.hechos[c.id] || []).includes(i); }
  completo(c: CorteCronograma): boolean { return c.items.every((_, i) => this.hecho(c, i)); }
  get hechosTotales(): number { return this.cortes.reduce((a, c) => a + c.items.filter((_, i) => this.hecho(c, i)).length, 0); }
  marcar(c: CorteCronograma, i: number): void {
    const l = new Set(this.estadoDia.hechos[c.id] || []);
    const hecho = !l.has(i);
    hecho ? l.add(i) : l.delete(i);
    this.estadoDia.hechos[c.id] = [...l];
    this.guardar();
    this.subirMarcas([{ corte: c.id, item: i, hecho }]);
  }
  todoEnviado(c: CorteCronograma): void {
    this.estadoDia.hechos[c.id] = c.items.map((_, i) => i);
    this.guardar(); this.aviso = null;
    this.subirMarcas(c.items.map((_, i) => ({ corte: c.id, item: i, hecho: true })));
  }

  // ───────── respaldo en el servidor (lo ve el administrador en Pulso comercial) ─────────
  private get fechaHoy(): string {
    const d = new Date(); const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  private subirMarcas(marcas: { corte: string; item: number; hecho: boolean }[]): void {
    if (!this.aplica || !marcas.length) return;
    this.srv.marcasCronograma(this.fechaHoy, marcas).subscribe({ error: () => { /* queda en el navegador; se reintenta al volver a entrar */ } });
  }
  /** Trae del servidor lo marcado hoy (en cualquier equipo/celular) y lo junta con lo de este
   *  navegador: el servidor manda; lo marcado aquí que aún no subió se conserva y se sube. */
  private traerMarcas(): void {
    if (!this.aplica) return;
    const clave = this.clave;
    this.srv.leerMarcasCronograma(this.fechaHoy).subscribe({
      next: rows => {
        if (this.clave !== clave) return;   // cambió el día mientras llegaba
        const enServidor = new Set((rows || []).map(r => `${r.corte}|${r.item}`));
        const hechos: Record<string, number[]> = {};
        const agregar = (c: string, i: number) => { const l = (hechos[c] ||= []); if (!l.includes(i)) l.push(i); };
        (rows || []).forEach(r => { if (r.hecho) agregar(r.corte, Number(r.item)); });
        const pendientes: { corte: string; item: number; hecho: boolean }[] = [];
        Object.entries(this.estadoDia.hechos || {}).forEach(([c, items]) => (items || []).forEach(i => {
          if (!enServidor.has(`${c}|${i}`)) { agregar(c, i); pendientes.push({ corte: c, item: i, hecho: true }); }
        }));
        this.estadoDia.hechos = hechos;
        this.guardar();
        this.subirMarcas(pendientes);
        if (this.aviso && !this.forzado && this.completo(this.aviso)) this.aviso = null;   // ya lo marcó en otro equipo
      },
      error: () => this.sincronizarMarcas(),
    });
  }

  /** Al entrar: sube lo que ya estaba marcado hoy en este navegador (por si se marcó sin conexión). */
  private sincronizarMarcas(): void {
    const marcas = Object.entries(this.estadoDia.hechos || {})
      .flatMap(([corte, items]) => (items || []).map(item => ({ corte, item, hecho: true })));
    this.subirMarcas(marcas);
  }

  // ───────── acciones ─────────
  abrirPanel(): void { this.cargarEstado(); this.traerMarcas(); this.ahora = new Date(); this.panel = true; }
  cerrarPanel(): void {
    this.panel = false;
    if (this.aplica && !this.estadoDia.visto) { this.estadoDia.visto = true; this.guardar(); }
    if (!this.aplica) this.forzado = false;
  }
  cerrarAviso(): void { this.aviso = null; if (!this.aplica) this.forzado = false; }
  posponer(c: CorteCronograma): void {
    this.estadoDia.posponer = { ...(this.estadoDia.posponer || {}), [c.id]: Date.now() + 10 * 60_000 };
    this.guardar(); this.aviso = null;
  }
  irACierre(): void {
    this.panel = false; this.aviso = null;
    if (this.aplica && !this.estadoDia.visto) { this.estadoDia.visto = true; this.guardar(); }
    this.abrirModulo.emit('cierre-diario-realzza');
  }

  /** Aviso del sistema operativo (si la pestaña está en segundo plano y hay permiso). */
  private notificar(c: CorteCronograma): void {
    try {
      // Con push activo el aviso ya lo manda el servidor: no duplicar.
      if (this.estadoPush === 'activo' || !this.puedeNotificar || Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
      const n = new Notification(`⏰ ${this.etiquetaDe(c)} — ${c.titulo}`, { body: c.items.join(' · '), tag: 'crono-' + c.id });
      n.onclick = () => { window.focus(); n.close(); };
    } catch { /* sin notificaciones */ }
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
