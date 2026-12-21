/**
 * Cierre de registros a las 21:00 (hora de Lima) para las tiendas Realzza (Chiclayo, Piura,
 * Lima). Mismo criterio que el servidor (api-unificada/services/_security.js), que es quien
 * realmente bloquea: aquí solo se avisa y se deshabilita el botón.
 *  · Aplica a usuarios cuya sede es SOLO de Realzza (asesores, vendedores, supervisores,
 *    jefes de tienda). No aplica al administrador ni a los usuarios de "todas" las sedes.
 *  · Cerrado desde las 21:00 hasta la medianoche; al día siguiente se vuelve a registrar.
 */
export const HORA_CIERRE_REGISTRO = 21;
export const MSG_FUERA_DE_HORARIO = 'El registro cierra a las 9:00 p. m. Ya no es posible registrar hoy; podrás hacerlo de nuevo mañana.';

export function horaLima(fecha: Date = new Date()): number {
  const h = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Lima', hour: '2-digit', hour12: false }).format(fecha);
  return parseInt(h, 10) % 24;
}

const claveSede = (s: any): string =>
  String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

export function esUsuarioTiendaRealzza(u: any): boolean {
  if (!u || String(u.rol ?? '').toLowerCase() === 'admin') return false;
  const lista = Array.isArray(u.sedes) && u.sedes.length ? u.sedes : String(u.sede ?? '').split(',');
  const sedes = lista.map(claveSede).filter(Boolean);
  return sedes.length > 0 && sedes.every((s: string) => s.startsWith('realzza'));
}

export function fueraDeHorarioRegistro(u: any, fecha: Date = new Date()): boolean {
  return esUsuarioTiendaRealzza(u) && horaLima(fecha) >= HORA_CIERRE_REGISTRO;
}
