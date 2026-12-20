export type Canal = 'LEONCITO' | 'REALZZA';

/**
 * Canal de KOMMO que le corresponde a un usuario según su rol/canal/sede:
 *  - admin  → '' (ve TODO: Leoncito + Realzza).
 *  - Realzza (rol/canal/sede que incluye "realzza") → 'REALZZA'.
 *  - resto (Call/Leoncito) → 'LEONCITO'.
 * Se usa para acotar el Registro KOMMO (qué puede registrar) y Gestión Kommo
 * (qué puede ver/editar): Call solo Leoncito, Realzza solo Realzza.
 */
// Módulos que revelan que el usuario maneja un canal (para decidir su vista de KOMMO).
const MODS_REALZZA = ['gestion-campo', 'ventas-campo', 'actividad-realzza', 'control-supervisor', 'gestion-supervisor', 'registro-supervisor', 'cierre'];
const MODS_CALL = ['gestion-sede', 'control-gestion-sede', 'gestion-call-sedes', 'control-call-sedes', 'atribucion-call', 'ventas-sedes'];

export function canalDeUsuario(u: any): '' | Canal {
  const rol = (u?.rol || '').toString().toLowerCase();
  if (rol === 'admin') return '';
  // Caso especial BRENDA: trabajó como Leoncito (Call) en KOMMO/gestión HASTA agosto-2026.
  // DESDE septiembre-2026 pasa a Realzza → se respeta su canal real (ya no se fuerza a Call).
  const ident = [(u?.usuario || ''), (u?.nombre || ''), (u?.vendedor || '')].join(' ').toUpperCase();
  if ((ident.includes('BERNAL BAZAN BRENDA') || ident.includes('CC_BRENDA')) && new Date() < new Date(2026, 8, 1)) return 'LEONCITO';
  // Canal explícito del usuario (Call/Realzza) manda SIEMPRE, aunque su sede esté
  // guardada como "todas" (normal en Call: no está atado a una sede física).
  const canalU = (u?.canal || '').toString().trim().toLowerCase();
  if (canalU === 'realzza') return 'REALZZA';
  if (canalU === 'call') return 'LEONCITO';
  // Supervisor/gerente GENERAL (sede "Todas", sin canal propio) → ve AMBOS canales
  // (Leoncito + Realzza), igual que admin.
  if ((u?.sede || '').toString().trim().toLowerCase() === 'todas') return '';
  // Por PERMISOS propios: si tiene módulos de AMBOS canales → ve los dos (como Henry).
  // Solo de Realzza → REALZZA; solo de Call → LEONCITO.
  const mods = Array.isArray(u?.modulos) ? u.modulos : null;
  if (mods && mods.length) {
    const tR = mods.some((m: string) => MODS_REALZZA.includes(m));
    const tC = mods.some((m: string) => MODS_CALL.includes(m));
    if (tR && tC) return '';
    if (tR && !tC) return 'REALZZA';
    if (tC && !tR) return 'LEONCITO';
  }
  const campos = [rol, (u?.canal || ''), (u?.sede || '')].join(' ').toLowerCase();
  if (campos.includes('realzza')) return 'REALZZA';
  return 'LEONCITO';
}

/**
 * Gerente o supervisor de TODAS las sedes cuyos módulos son mayormente de Realzza (jefe
 * Realzza general): su marca y vista son Realzza. Chiclayo/Piura/Lima ya se detectan por sede.
 */
export function esGerenteRealzzaGeneral(u: any): boolean {
  const rol = (u?.rol || '').toString().toLowerCase();
  if (rol !== 'gerente' && rol !== 'supervisor') return false;
  if ((u?.sede || '').toString().trim().toLowerCase() !== 'todas') return false;
  const mods: string[] = Array.isArray(u?.modulos) ? u.modulos : [];
  return mods.filter(m => MODS_REALZZA.includes(m)).length > mods.filter(m => MODS_CALL.includes(m)).length;
}

/**
 * Nombre CANÓNICO del asesor para las GESTIONES: es el que guardan los registros
 * (Call/Realzza/KOMMO) y por el que Mi Panel filtra. Usa `vendedor` (identidad
 * estable) y NO `nombre` (que puede tener typos/variantes, p.ej. "Aurora Guilllen").
 * BRENDA se normaliza a "...NICOLL" (doble L) — su ortografía correcta, la misma
 * del CAP, usuarios.vendedor y sus ventas — para que empate con todo lo demás.
 */
export function asesorGestion(u: any): string {
  const v = (u?.vendedor || u?.nombre || '').toString().trim();
  if (v.toUpperCase().includes('BERNAL BAZAN BRENDA')) return 'BERNAL BAZAN BRENDA NICOLL';
  return v;
}

/**
 * Sede de Realzza a guardar en Registro de Gestión / Registro KOMMO para un vendedor
 * Realzza, según su login: 'realzzapiura'/'realzzalima' (sede-config.service.ts) →
 * "REALZZA PIURA"/"REALZZA LIMA"; cualquier otro caso (Chiclayo, histórico) → "REALZZA"
 * tal cual se guardaba antes de que existieran otras tiendas Realzza.
 */
export function sedeRealzzaDeUsuario(u: any): string {
  return tiendaFijaRealzza(u) || 'REALZZA';
}

/** Tienda Realzza fijada por el login ('REALZZA' = Chiclayo); '' para cuentas globales o de otra sede. */
export function tiendaFijaRealzza(u: any): '' | 'REALZZA' | 'REALZZA PIURA' | 'REALZZA LIMA' {
  const sede = (u?.sede || '').toString().trim().toLowerCase();
  if (sede === 'realzzapiura') return 'REALZZA PIURA';
  if (sede === 'realzzalima') return 'REALZZA LIMA';
  if (sede === 'realzzachiclayo') return 'REALZZA';
  return '';
}

/**
 * Gerente o supervisor de una tienda Realzza (Chiclayo/Piura/Lima): su vista se acota a esa
 * tienda y a los asesores de su CAP. Las cuentas globales (sede "todas") no entran aquí.
 */
export function esGestorTiendaRealzza(u: any): boolean {
  const rol = (u?.rol || '').toString().toLowerCase();
  return (rol === 'gerente' || rol === 'supervisor') && !!tiendaFijaRealzza(u);
}

/** Jefatura de Realzza (una tienda o general): ve el Panel de Supervisión, la Plantilla de Cierre y los avisos por hora. */
export function esJefaturaRealzza(u: any): boolean {
  const rol = (u?.rol || '').toString().toLowerCase();
  if (rol !== 'gerente' && rol !== 'supervisor') return false;
  return esGestorTiendaRealzza(u) || canalDeUsuario(u) === 'REALZZA' || esGerenteRealzzaGeneral(u);
}

/** Opciones de tienda Realzza para los filtros (Chiclayo = histórico, sin Piura/Lima). */
export const TIENDAS_REALZZA = [
  { value: 'REALZZA', viewValue: 'REALZZA CHICLAYO' },
  { value: 'REALZZA PIURA', viewValue: 'REALZZA PIURA' },
  { value: 'REALZZA LIMA', viewValue: 'REALZZA LIMA' },
] as const;

/** Tienda Realzza según la etiqueta de sede (venta o gestión): PIURA / LIMA; el resto = Chiclayo. */
export function tiendaDeSedeRealzza(sedeFila: any): 'REALZZA' | 'REALZZA PIURA' | 'REALZZA LIMA' {
  const s = (sedeFila ?? '').toString().toUpperCase();
  if (s.includes('PIURA')) return 'REALZZA PIURA';
  if (s.includes('LIMA')) return 'REALZZA LIMA';
  return 'REALZZA';
}

/** ¿La etiqueta de sede es de Realzza (Chiclayo, Piura o Lima)? */
export function esSedeRealzza(sedeFila: any): boolean {
  return (sedeFila ?? '').toString().toUpperCase().includes('REALZZA');
}

/** ¿La fila (campo SEDE) pertenece a la tienda elegida? 'REALZZA' = Chiclayo/histórico. */
export function enTiendaRealzza(sedeFila: any, tienda: string): boolean {
  if (!tienda || tienda === 'TODAS') return true;
  return tiendaDeSedeRealzza(sedeFila) === tienda;
}
