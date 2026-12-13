import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { SedeConfigService } from './sede-config.service';

export interface ModuleConfig {
  key: string;
  label: string;
  grupo?: string;
  sedeScoped?: boolean;
}

// ─── Perfiles de acceso ───────────────────────────────────────────────────────
// Un PERFIL agrupa sedes del mismo tipo/canal. La sede concreta sale del LOGIN
// (usuario.sede) y se mapea a un perfil; los permisos se definen por rol+perfil,
// NO por rol+sede. Así, agregar una sede Call nueva NO toca Seguridad.
export interface Perfil {
  key: string;     // 'call' | 'realzza'
  label: string;   // 'Sedes Call'
  detalle: string; // ayuda para la UI
}

export const PERFILES: Perfil[] = [
  { key: 'call',    label: 'Sedes Call', detalle: 'Ferreñafe, Olmos, Motupe… (+ supervisión "Todas")' },
  { key: 'realzza', label: 'Realzza',    detalle: 'Campo / Tienda Realzza' },
  { key: 'zona',    label: 'Gerencia por Zona', detalle: 'Solo Control Gestión Sede, de su zona (Centro/Norte/Sur)' },
];

// Roles configurables en la matriz (admin es acceso total, no configurable).
export const ROLES_CONFIGURABLES = ['gerente', 'supervisor', 'vendedor', 'jefe_almacen', 'chofer', 'almacenero'];

// ─── Combinaciones Rol + Perfil (columnas de la matriz de Seguridad) ──────────
// Set FIJO y chico: NO crece al agregar sedes.
export interface RolPerfilCombinacion {
  key: string;    // 'gerente-call'
  label: string;  // 'Gerente — Sedes Call'
  rol: string;    // 'gerente'
  perfil: string; // 'call'
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const COMBINACIONES: RolPerfilCombinacion[] = PERFILES.flatMap(p =>
  ROLES_CONFIGURABLES.map(rol => ({
    key: `${rol}-${p.key}`,
    label: `${cap(rol)} — ${p.label}`,
    rol,
    perfil: p.key,
  }))
);

// ─── Todos los módulos del sistema ───────────────────────────────────────────
export const ALL_MODULES: ModuleConfig[] = [
  { key: 'mi-panel',                     label: 'Mi Panel (Vendedor)',          grupo: 'Vendedor' },
  { key: 'registro-asistencia',          label: 'Registro de Asistencia',       grupo: 'Vendedor' },
  { key: 'agendamientos',                label: 'Agendamientos — Call Center',  grupo: 'Agendamientos' },
  { key: 'agendamientos-campo',          label: 'Agendamientos — Realzza',      grupo: 'Agendamientos' },
  { key: 'agendamientos-kommo',          label: 'Agendamientos — Kommo',        grupo: 'Agendamientos' },
  { key: 'agendamientos-sedes',          label: 'Agendamientos — Sedes',        grupo: 'Agendamientos', sedeScoped: true },
  { key: 'gestion',                      label: 'Gestión — Call Center',        grupo: 'Gestión' },
  { key: 'gestion-campo',                label: 'Gestión — Realzza',            grupo: 'Gestión' },
  { key: 'gestion-post-venta',           label: 'Gestión — Post Venta',         grupo: 'Gestión' },
  { key: 'gestion-kommo',                label: 'Gestión — Kommo',              grupo: 'Gestión' },
  { key: 'registro-kommo',               label: 'Registro KOMMO',               grupo: 'Gestión' },
  { key: 'gestion-sede',                 label: 'Gestión Sede',                 grupo: 'Gestión', sedeScoped: true },
  { key: 'gestion-derivaciones-sede',    label: 'Gestión Derivaciones Sedes',   grupo: 'Gestión', sedeScoped: true },
  { key: 'gestion-call-sedes',           label: 'Gestión Call Sedes',           grupo: 'Gestión', sedeScoped: true },
  { key: 'registro-gestion',             label: 'Registro de Gestión',          grupo: 'Gestión', sedeScoped: true },
  { key: 'registro-market-place',        label: 'Registro Market Place',        grupo: 'Gestión', sedeScoped: true },
  { key: 'registro-derivaciones',        label: 'Registro Derivaciones',        grupo: 'Gestión', sedeScoped: true },
  { key: 'ventas',                       label: 'Ventas — Call Center',         grupo: 'Ventas' },
  { key: 'atribucion-call',              label: 'Atribución Ventas (Call/Realzza)', grupo: 'Ventas' },
  { key: 'ventas-campo',                 label: 'Ventas — Realzza',             grupo: 'Ventas' },
  { key: 'pago-bonos',                   label: 'Pago de Bonos',                grupo: 'Ventas' },
  { key: 'ventas-comparativo',           label: 'Ventas — Comparativo',         grupo: 'Ventas' },
  { key: 'evolucion-tipo-cliente',       label: 'Ventas — Evolutivo',           grupo: 'Ventas' },
  { key: 'avance-metas',                 label: 'Avance de Metas',              grupo: 'Ventas' },
  { key: 'reporte-global',               label: 'Reporte Global',               grupo: 'Ventas' },
  { key: 'ventas-linea',                 label: 'Ventas por Línea (Motos/Melamina)', grupo: 'Ventas' },
  { key: 'evolutivo-asesor',             label: 'Evolutivo por Asesor',         grupo: 'Ventas' },
  { key: 'listado-kommo-realzza',        label: 'Listado Kommo — Realzza',      grupo: 'Análisis' },
  { key: 'embudo-market-place',          label: 'Embudo Market Place — Realzza', grupo: 'Análisis' },
  { key: 'ventas-x-tipo-producto',       label: 'Ventas × Tipo de Producto',    grupo: 'Ventas' },
  { key: 'ventas-sedes',                 label: 'Ventas — Sedes',               grupo: 'Ventas', sedeScoped: true },
  { key: 'ventas-plazo-av',              label: 'Ventas Plazo AV',              grupo: 'Ventas' },
  { key: 'control-gestion-sede',         label: 'Control Gestión Sede',         grupo: 'Control & Sedes', sedeScoped: true },
  { key: 'cierre-gestion-sedes',         label: 'Cierre Gestión Sedes',         grupo: 'Control & Sedes', sedeScoped: true },
  { key: 'control-call-sedes',           label: 'Control Call Sedes',           grupo: 'Control & Sedes', sedeScoped: true },
  { key: 'evolucion-registros',          label: 'Evolución de Registros',       grupo: 'Control & Sedes', sedeScoped: true },
  { key: 'pizarra-metas',                label: 'Pizarra de Metas',             grupo: 'Control & Sedes', sedeScoped: true },
  { key: 'registro-supervisor',          label: 'Registro Supervisor — Realzza', grupo: 'Supervisión Realzza' },
  { key: 'control-supervisor',           label: 'Control Supervisor — Realzza',  grupo: 'Supervisión Realzza' },
  { key: 'gestion-supervisor',           label: 'Gestión Supervisor — Realzza',  grupo: 'Supervisión Realzza' },
  { key: 'actividad-realzza',            label: 'Actividad Realzza',            grupo: 'Supervisión Realzza' },
  { key: 'horarios',                     label: 'Horarios — Realzza Chiclayo',  grupo: 'Supervisión Realzza' },
  { key: 'cierre-diario-realzza',        label: 'Plantilla de Cierre — Realzza', grupo: 'Supervisión Realzza' },
  { key: 'evaluacion-vendedor',          label: 'Evaluación de Vendedores — Realzza', grupo: 'Supervisión Realzza' },
  { key: 'cierre',                       label: 'Cierre Gestión',               grupo: 'Análisis' },
  { key: 'avance-cartera',               label: 'Avance de Cartera',            grupo: 'Análisis' },
  { key: 'tendencia-cartera',            label: 'Tendencia de Cartera',         grupo: 'Análisis' },
  { key: 'embudos-gestion',              label: 'Embudos de Gestión',           grupo: 'Análisis' },
  { key: 'seguimiento-135',              label: 'Seguimiento 1-3-5-7',          grupo: 'Análisis' },
  { key: 'comparativo-cartera-ventas',   label: 'Comparativo Cartera Ventas Piso', grupo: 'Análisis' },
  { key: 'concrecion-cartera',           label: 'Concreción de Cartera por Sede', grupo: 'Análisis' },
  { key: 'post-venta',                   label: 'Post Venta — Análisis',        grupo: 'Análisis' },
  { key: 'maduracion-leads',             label: 'Maduración de Leads',          grupo: 'Análisis' },
  { key: 'aula-virtual',                 label: 'Aula Virtual',                 grupo: 'Capacitación' },
  { key: 'aula-virtual-admin',           label: 'Aula Virtual — Contenido',     grupo: 'Capacitación' },
  { key: 'conversor-csv',                label: 'Conversor CSV',                grupo: 'Herramientas' },
  { key: 'limpieza-bbdd',                label: 'Limpieza BBDD',                grupo: 'Herramientas' },
  { key: 'gps-ruta',                     label: 'Optimizar Rutas GPS',          grupo: 'Herramientas' },
  { key: 'logistica-registrar',          label: 'Registrar Entrega',            grupo: 'Logística', sedeScoped: true },
  { key: 'logistica-entregas',           label: 'Control de Entregas',          grupo: 'Logística', sedeScoped: true },
  { key: 'logistica-calendario',         label: 'Calendario de Entregas',       grupo: 'Logística', sedeScoped: true },
  { key: 'logistica-despacho',           label: 'Lista de Despacho',            grupo: 'Logística', sedeScoped: true },
  { key: 'logistica-rutas',              label: 'Ruta de Reparto',              grupo: 'Logística', sedeScoped: true },
  { key: 'logistica-inventario',         label: 'Inventario de Productos',      grupo: 'Logística' },
];

// ─── Permisos por defecto: clave = rol-perfil ─────────────────────────────────
// Exportados para usarlos como "presets" al asignar módulos en Seguridad.
export const CALL_MODULES = [
  'agendamientos-sedes', 'gestion-sede', 'gestion-derivaciones-sede', 'control-gestion-sede', 'cierre-gestion-sedes', 'gestion-call-sedes', 'control-call-sedes',
  'evolucion-registros',
  'ventas-sedes', 'pizarra-metas', 'avance-cartera', 'tendencia-cartera', 'embudos-gestion', 'registro-gestion',
  'comparativo-cartera-ventas', 'concrecion-cartera', 'maduracion-leads', 'registro-kommo', 'gestion-kommo', 'atribucion-call',
  'avance-metas', 'reporte-global', 'seguimiento-135', 'ventas-linea', 'evolutivo-asesor',
];
export const REALZZA_MODULES = [
  'agendamientos-campo', 'gestion-campo', 'ventas-campo', 'cierre', 'avance-cartera', 'embudos-gestion',
  'concrecion-cartera',
  'registro-supervisor', 'control-supervisor', 'gestion-supervisor', 'actividad-realzza', 'maduracion-leads',
  'registro-kommo', 'gestion-kommo', 'seguimiento-135', 'ventas-linea', 'evolutivo-asesor', 'listado-kommo-realzza', 'embudo-market-place',
  'registro-asistencia', 'horarios', 'cierre-diario-realzza',
];

// Perfil "zona": gerencia que SOLO ve Control Gestión Sede (limitado a su zona).
const ZONA_MODULES = ['control-gestion-sede', 'cierre-gestion-sedes'];
// Roles de LOGÍSTICA (por defecto ven su parte del módulo Logística).
const JEFE_ALMACEN_MODULES = ['logistica-registrar', 'logistica-entregas', 'logistica-despacho', 'logistica-calendario', 'logistica-rutas'];
const CHOFER_MODULES = ['logistica-despacho', 'logistica-rutas'];
const ALMACENERO_MODULES = ['logistica-registrar', 'logistica-despacho'];
// Rol vendedor: por defecto ve su panel personal + el formulario de registro.
const VENDEDOR_MODULES = ['mi-panel', 'registro-gestion', 'registro-market-place', 'registro-derivaciones'];

const DEFAULT_PERMISSIONS: Record<string, string[]> = {
  'gerente-call':       [...CALL_MODULES],
  'supervisor-call':    [...CALL_MODULES],
  'gerente-realzza':    [...REALZZA_MODULES],
  'supervisor-realzza': [...REALZZA_MODULES],
  'gerente-zona':       [...ZONA_MODULES],
  'supervisor-zona':    [...ZONA_MODULES],
  'vendedor-call':      [...VENDEDOR_MODULES],
  // Vendedor Realzza también registra KOMMO (no solo gestión/market place) y
  // marca su asistencia — se suma al set base.
  'vendedor-realzza':   [...VENDEDOR_MODULES, 'registro-kommo', 'registro-asistencia'],
  'vendedor-zona':      [...VENDEDOR_MODULES],
  // Logística (mismos módulos en cualquier perfil de sede).
  'jefe_almacen-call':  [...JEFE_ALMACEN_MODULES],
  'jefe_almacen-realzza': [...JEFE_ALMACEN_MODULES],
  'jefe_almacen-zona':  [...JEFE_ALMACEN_MODULES],
  'chofer-call':        [...CHOFER_MODULES],
  'chofer-realzza':     [...CHOFER_MODULES],
  'chofer-zona':        [...CHOFER_MODULES],
  'almacenero-call':    [...ALMACENERO_MODULES],
  'almacenero-realzza': [...ALMACENERO_MODULES],
  'almacenero-zona':    [...ALMACENERO_MODULES],
};

const STORAGE_KEY = 'gd_permissions_v42';

@Injectable({ providedIn: 'root' })
export class PermissionsService {

  private sedeCfg = inject(SedeConfigService);
  private http = inject(HttpClient);
  private root = environment.apiBase;

  readonly modules       = ALL_MODULES;
  readonly perfiles      = PERFILES;
  readonly combinaciones = COMBINACIONES;

  private permisos: Record<string, string[]>;

  constructor() {
    // Arranca con lo que haya en localStorage/defaults (disponible de inmediato);
    // luego `cargarDesdeBackend()` refresca desde Neon (fuente de verdad).
    this.permisos = this.cargarDesdeStorage();
  }

  /** Carga la matriz de permisos desde la BD (Neon). Se llama al iniciar el dashboard.
   *  Las claves que existan en la BD ganan; las que no, usan los defaults del código. */
  async cargarDesdeBackend(): Promise<void> {
    try {
      const dbMap = await firstValueFrom(this.http.get<Record<string, string[]>>(`${this.root}/permisos`));
      const merged = this.copiarDefaults();
      if (dbMap) for (const k of Object.keys(dbMap)) merged[k] = [...(dbMap[k] || [])];
      this.permisos = merged;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.permisos));
    } catch {
      // Sin backend: se queda con lo ya cargado (localStorage/defaults).
    }
  }

  private cargarDesdeStorage(): Record<string, string[]> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return this.copiarDefaults();
  }

  private copiarDefaults(): Record<string, string[]> {
    return Object.fromEntries(
      Object.entries(DEFAULT_PERMISSIONS).map(([k, v]) => [k, [...v]])
    );
  }

  // Mapea la sede del usuario (del login) a un PERFIL de acceso.
  // Realzza → 'realzza' (Chiclayo/Piura/Lima: 'realzza'/'realzzapiura'/'realzzalima',
  // por eso el startsWith y no un igual exacto — con exacto, Piura/Lima/Chiclayo caían
  // mal a 'call' cuando el usuario no tenía módulos personalizados). Todo lo demás
  // (sedes Call y 'todas') → 'call'.
  perfilDe(sede: string): string {
    const s = this.sedeCfg.normalizar(sede);
    if (s.startsWith('realzza')) return 'realzza';
    if (s === 'centro' || s === 'norte' || s === 'sur' || s === 'expansion') return 'zona';  // gerencia por zona
    return 'call';
  }

  // Clave de permisos: rol-perfil
  private buildKey(rol: string, sede: string): string {
    return `${rol}-${this.perfilDe(sede)}`;
  }

  canAccess(moduleKey: string, rol: string, sede: string, modulos?: string[] | null): boolean {
    if (rol === 'admin') return true;
    if (moduleKey === 'seguridad') return false;

    // Permisos POR USUARIO si están definidos; si no, cae al default por rol-perfil.
    const allowed = Array.isArray(modulos) ? modulos : (this.permisos[this.buildKey(rol, sede)] ?? []);
    if (!allowed.includes(moduleKey)) return false;

    const mod = ALL_MODULES.find(m => m.key === moduleKey);
    if (mod?.sedeScoped) {
      // Requiere tener una sede asignada — vale una sede específica (ve solo esa)
      // o 'todas' (ve todas las sedes vía selector en el componente).
      return !!sede;
    }
    return true;
  }

  /** Módulos por defecto (rol-perfil) — base para prellenar los permisos por usuario. */
  defaultPara(rol: string, sede: string): string[] {
    return [...(this.permisos[this.buildKey(rol, sede)] ?? [])];
  }

  getPermisos(): Record<string, string[]> {
    return Object.fromEntries(
      Object.entries(this.permisos).map(([k, v]) => [k, [...v]])
    );
  }

  /** Guarda la matriz en la BD (y en localStorage como caché). Devuelve el PUT. */
  setPermisos(nuevos: Record<string, string[]>): Observable<any> {
    this.permisos = Object.fromEntries(
      Object.entries(nuevos).map(([k, v]) => [k, [...v]])
    );
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.permisos));
    return this.http.put(`${this.root}/permisos`, this.permisos);
  }

  tieneAcceso(moduleKey: string, rol: string, sede: string): boolean {
    if (rol === 'admin') return true;
    return (this.permisos[this.buildKey(rol, sede)] ?? []).includes(moduleKey);
  }

  /** Restablece a los defaults del código y los persiste en la BD. */
  restablecerDefaults(): Observable<any> {
    this.permisos = this.copiarDefaults();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.permisos));
    return this.http.put(`${this.root}/permisos`, this.permisos);
  }
}
