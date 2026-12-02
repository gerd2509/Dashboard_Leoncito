import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export type EstadoPush = 'no-soportado' | 'ios-instalar' | 'bloqueado' | 'inactivo' | 'activo';

/**
 * Notificaciones PUSH del cronograma de reportes: registra el service worker (sw-push.js),
 * suscribe este dispositivo y lo guarda en el servidor, que es quien manda los avisos a
 * cada hora (así suenan aunque la plataforma esté cerrada o la sesión vencida).
 */
@Injectable({ providedIn: 'root' })
export class PushService {
  private http = inject(HttpClient);
  private url = `${environment.gestionBase || environment.apiBase}/push`;

  private get esIOS(): boolean { return /iphone|ipad|ipod/i.test(navigator.userAgent); }
  private get instalada(): boolean {
    return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;
  }
  get soportado(): boolean {
    return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  async estado(): Promise<EstadoPush> {
    if (!this.soportado) return this.esIOS && !this.instalada ? 'ios-instalar' : 'no-soportado';
    if (Notification.permission === 'denied') return 'bloqueado';
    const sub = await this.suscripcionActual();
    return sub && Notification.permission === 'granted' ? 'activo' : 'inactivo';
  }

  private async registro(): Promise<ServiceWorkerRegistration> {
    const r = await navigator.serviceWorker.register('/sw-push.js');
    await navigator.serviceWorker.ready;
    return r;
  }
  async suscripcionActual(): Promise<PushSubscription | null> {
    if (!this.soportado) return null;
    const r = await navigator.serviceWorker.getRegistration('/sw-push.js') || await navigator.serviceWorker.getRegistration();
    return r ? r.pushManager.getSubscription() : null;
  }

  /** Pide permiso, suscribe el dispositivo y lo guarda en el servidor. */
  async activar(): Promise<EstadoPush> {
    if (!this.soportado) return this.estado();
    const permiso = await Notification.requestPermission();
    if (permiso !== 'granted') return permiso === 'denied' ? 'bloqueado' : 'inactivo';
    const reg = await this.registro();
    const { clave } = await lastValueFrom(this.http.get<{ clave: string }>(`${this.url}/clave-publica`));
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: this.base64ABytes(clave) as BufferSource });
    await lastValueFrom(this.http.post(`${this.url}/suscribir`, { subscription: sub.toJSON() }));
    return 'activo';
  }

  /** Re-envía la suscripción al servidor (al iniciar sesión), por si cambió el usuario. */
  async refrescar(): Promise<void> {
    try {
      if (!this.soportado || Notification.permission !== 'granted') return;
      const sub = await this.suscripcionActual();
      if (sub) await lastValueFrom(this.http.post(`${this.url}/suscribir`, { subscription: sub.toJSON() }));
    } catch { /* sin conexión */ }
  }

  async desactivar(): Promise<void> {
    const sub = await this.suscripcionActual();
    if (!sub) return;
    try { await lastValueFrom(this.http.post(`${this.url}/desuscribir`, { endpoint: sub.endpoint })); } catch { /* igual se quita local */ }
    await sub.unsubscribe();
  }

  async probar(): Promise<string> {
    const sub = await this.suscripcionActual();
    if (!sub) return 'Este dispositivo no tiene los avisos activados.';
    const r: any = await lastValueFrom(this.http.post(`${this.url}/prueba`, { endpoint: sub.endpoint }));
    return r?.message || 'Aviso enviado.';
  }

  suscripciones() { return this.http.get<any[]>(`${this.url}/suscripciones`); }

  private base64ABytes(b64: string): Uint8Array {
    const pad = '='.repeat((4 - (b64.length % 4)) % 4);
    const s = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
}
