import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { Subject, of } from 'rxjs';
import { debounceTime, distinctUntilChanged, switchMap, catchError } from 'rxjs/operators';
import { AuthService } from '../services/auth.service';
import { BrandService, Brand } from '../services/brand.service';
import { LionIconComponent } from '../shared/lion-icon/lion-icon.component';
import { LoginMascotaComponent } from './login-mascota/login-mascota.component';
import { nombreCorto } from '../shared/asesores';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, LionIconComponent, LoginMascotaComponent],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css'
})
export class LoginComponent implements OnInit, OnDestroy {
  usuario = '';
  password = '';
  mostrarPassword = false;
  cargando = false;
  error = '';
  transicion = false;         // splash de bienvenida tras el login
  nombreBienvenida = '';

  // Forzar cambio de contraseña en el primer ingreso.
  forzarCambio = false;
  nuevaPass = '';
  nuevaPass2 = '';
  cambiandoPass = false;
  errorCambio = '';
  private datosSesion: any = null;   // datos del login, se guardan tras cambiar la clave

  // ── Olvidé mi contraseña ──
  recuperar: '' | 'pedir' | 'enviada' | 'codigo' | 'lista' = '';
  recUsuario = '';
  recCodigo = '';
  recNueva = '';
  recNueva2 = '';
  recError = '';
  recCargando = false;

  // Marca mostrada en el panel izquierdo (cambia según el usuario que se escribe).
  // brandConocida = false → aún no se identificó al usuario (se ven ambas marcas,
  // como ahora); true → se detectó una sola marca (Leoncito o Realzza), con su tienda
  // (Piura/Lima) si aplica. No cambia colores ni interfaz, solo qué se muestra.
  brand: Brand;
  brandConocida = false;
  storeLabel = '';
  // El admin no pertenece a una sola tienda: ve ambas marcas (como el estado neutral),
  // tanto en el panel izquierdo como en el splash de bienvenida.
  adminDual = false;
  private usuario$ = new Subject<string>();

  // Mascota: con el usuario identificado se muestra el cachorro de su marca jugando con su
  // logo; sin identificar (o admin) se muestran los dos cachorros dándose la mano.
  get esRealzza(): boolean {
    return this.brandConocida && this.brand.id === 'realzza';
  }
  get mascotaModo(): 'duo' | 'leoncito' | 'realzza' {
    if (!this.brandConocida) return 'duo';
    return this.esRealzza ? 'realzza' : 'leoncito';
  }
  focoUsuario = false;    // el cachorro voltea hacia el formulario
  focoPassword = false;   // el cachorro cierra los ojos
  cubSalta = false;

  saltarCub(): void {
    if (this.cubSalta) return;
    this.cubSalta = true;
    setTimeout(() => (this.cubSalta = false), 750);
  }

  particles = Array.from({ length: 35 }, () => ({
    left: `${Math.random() * 100}%`,
    top: `${Math.random() * 110}%`,
    width: `${1 + Math.random() * 3}px`,
    height: `${1 + Math.random() * 3}px`,
    'animation-delay': `${Math.random() * 8}s`,
    'animation-duration': `${5 + Math.random() * 8}s`,
    opacity: `${0.15 + Math.random() * 0.6}`,
  }));

  constructor(private auth: AuthService, private brandSvc: BrandService) {
    this.brand = this.brandSvc.default;
  }

  ngOnInit(): void {
    // Detecta la marca según el usuario escrito (con debounce). Si el backend
    // aún no expone /auth/marca, hace fallback silencioso a la marca por defecto.
    this.usuario$
      .pipe(
        debounceTime(450),
        distinctUntilChanged(),
        switchMap(u => {
          const nombre = u.trim();
          if (!nombre) return of(null);
          return this.auth.getMarca(nombre).pipe(catchError(() => of(null)));
        })
      )
      .subscribe(res => {
        const admin = this.esAdmin(res);
        this.brandConocida = !!res && !admin;
        this.brand = (res && !admin) ? this.brandSvc.fromUsuario(res) : this.brandSvc.default;
        this.storeLabel = (res && !admin) ? this.brandSvc.storeLabel(res) : '';
      });
  }

  private esAdmin(u: any): boolean {
    return (u?.rol || '').toString().trim().toLowerCase() === 'admin';
  }

  ngOnDestroy(): void {
    this.usuario$.complete();
  }

  /** Disparado en cada cambio del campo usuario. */
  onUsuarioChange(valor: string): void {
    this.usuario$.next(valor);
  }

  onLogin() {
    if (!this.usuario.trim() || !this.password.trim()) {
      this.error = 'Ingresa usuario y contraseña.';
      return;
    }
    this.cargando = true;
    this.error = '';
    this.saltarCub();

    this.auth.login(this.usuario.trim(), this.password.trim()).subscribe({
      next: (res: any) => {
        this.cargando = false;
        const datos = { nombre: res.nombre, rol: res.rol, sede: res.sede, sedes: res.sedes, vendedor: res.vendedor, canal: res.canal, modulos: res.modulos, token: res.token };
        // Primer ingreso con clave por defecto (DNI) → obliga a cambiarla antes de entrar.
        if (res.debeCambiarPassword) {
          this.datosSesion = datos;
          this.forzarCambio = true;
          return;
        }
        this.entrar(res.nombre, datos);
      },
      error: (err) => {
        this.cargando = false;
        // Bloqueo por intentos, baja en el CAP, etc.: se muestra el motivo que da el servidor.
        this.error = err?.error?.message
          || (err.status === 401 ? 'Usuario o contraseña incorrectos.' : 'Error de conexión. Intenta de nuevo.');
      }
    });
  }

  /** Muestra el splash de bienvenida y guarda la sesión. */
  private entrar(nombre: string, datos: any): void {
    this.nombreBienvenida = nombreCorto(nombre || '') || nombre || '';
    // Recalcula con los datos completos del login (rol/modulos incluidos) — más preciso
    // que la marca detectada mientras se escribía el usuario (que solo tenía la sede).
    this.adminDual = this.esAdmin(datos);
    this.brand = this.adminDual ? this.brandSvc.default : this.brandSvc.fromUsuario(datos);
    this.storeLabel = this.adminDual ? '' : this.brandSvc.storeLabel(datos);
    this.transicion = true;
    setTimeout(() => this.auth.guardarSesion(datos), 2000);
  }

  /** Mismas reglas que el servidor (que es quien decide). '' = válida. */
  private claveInvalida(nueva: string, repetida: string): string {
    const n = nueva || '';
    if (n.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
    if (!/[a-zA-ZñÑ]/.test(n) || !/\d/.test(n)) return 'Combina letras y números.';
    if (n !== repetida) return 'Las contraseñas no coinciden.';
    return '';
  }

  // ── Olvidé mi contraseña ──
  abrirRecuperar(): void {
    this.recUsuario = this.usuario.trim();
    this.recCodigo = this.recNueva = this.recNueva2 = this.recError = '';
    this.recuperar = 'pedir';
  }
  cerrarRecuperar(): void {
    if (this.recuperar === 'lista') { this.usuario = this.recUsuario.trim(); this.password = ''; this.error = ''; this.onUsuarioChange(this.usuario); }
    this.recCodigo = this.recNueva = this.recNueva2 = '';
    this.recuperar = '';
  }
  irACodigo(): void { this.recError = ''; this.recuperar = 'codigo'; }

  pedirRecuperacion(): void {
    if (this.recCargando) return;
    this.recError = '';
    if (!this.recUsuario.trim()) { this.recError = 'Escribe tu usuario.'; return; }
    this.recCargando = true;
    this.auth.solicitarRecuperacion(this.recUsuario.trim()).subscribe({
      next: () => { this.recCargando = false; this.recuperar = 'enviada'; },
      error: (err) => { this.recCargando = false; this.recError = err?.error?.message || 'No se pudo enviar. Intenta de nuevo.'; },
    });
  }

  cambiarConCodigo(): void {
    if (this.recCargando) return;
    this.recError = '';
    if (!this.recUsuario.trim()) { this.recError = 'Escribe tu usuario.'; return; }
    if (!this.recCodigo.trim()) { this.recError = 'Escribe el código que te dieron.'; return; }
    this.recError = this.claveInvalida(this.recNueva, this.recNueva2);
    if (this.recError) return;
    this.recCargando = true;
    this.auth.cambiarConCodigo(this.recUsuario.trim(), this.recCodigo.trim(), this.recNueva).subscribe({
      next: () => { this.recCargando = false; this.recuperar = 'lista'; },
      error: (err) => { this.recCargando = false; this.recError = err?.error?.message || 'No se pudo cambiar la contraseña.'; },
    });
  }

  /** Confirma la nueva contraseña (primer ingreso) y recién ahí entra. */
  confirmarCambio(): void {
    this.errorCambio = '';
    this.errorCambio = this.claveInvalida(this.nuevaPass, this.nuevaPass2);
    if (this.errorCambio) return;
    if (this.nuevaPass === this.password) { this.errorCambio = 'Elige una contraseña distinta a la actual.'; return; }
    this.cambiandoPass = true;
    this.auth.cambiarPassword(this.usuario.trim(), this.password.trim(), this.nuevaPass).subscribe({
      next: (res: any) => {
        this.cambiandoPass = false;
        this.forzarCambio = false;
        // El cambio cierra las sesiones anteriores: se entra con el token nuevo.
        if (res?.token) this.datosSesion.token = res.token;
        this.entrar(this.datosSesion?.nombre || '', this.datosSesion);
      },
      error: (err) => {
        this.cambiandoPass = false;
        this.errorCambio = err?.error?.message || 'No se pudo cambiar la contraseña.';
      },
    });
  }
}
