// PROVISIONAL (se borra con esta carpeta): reconoce la gestión de agendamientos pasados.
const AGENDAR = 'CONSULTARÁ - AGENDAR PARA RESPUESTA (INTERNO)';
const dig = (v: any) => (v ?? '').toString().replace(/\D/g, '');
const limpio = (v: any) => (v ?? '').toString().toUpperCase().trim();

/** 'dd/mm/aaaa hh:mm:ss' o 'aaaa-mm-dd' → aaaammdd (0 si no es fecha). */
function diaNum(v: any): number {
  const s = (v ?? '').toString().trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return +m[3] * 10000 + +m[2] * 100 + +m[1];
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? +m[1] * 10000 + +m[2] * 100 + +m[3] : 0;
}
function segundos(v: any): number {
  const m = (v ?? '').toString().match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  return m ? +m[1] * 3600 + +m[2] * 60 + +(m[3] || 0) : 0;
}

/** DNI y celular del cliente, con las columnas de Gestión Realzza o de KOMMO. */
export function clavesCliente(r: any): string[] {
  const dni = dig(r['DNI CLIENTE REALZZA'] || r['DNI CLIENTE']);
  const cel = dig(r['CELULAR GESTIONADO REALZZA'] || r['CELULAR GESTIONADO']);
  const k: string[] = [];
  if (dni.length >= 6 && /[1-9]/.test(dni)) k.push('d' + dni);
  if (cel.length >= 9 && /[1-9]/.test(cel)) k.push('c' + cel.slice(-9));
  return k;
}

/**
 * Devuelve una función que dice si un registro es gestión de un agendamiento pasado: el ÚLTIMO
 * agendamiento que ese mismo asesor hizo a ese cliente (DNI o celular), en un día anterior,
 * estaba programado para antes del día del registro. Si estaba programado para ese día o
 * después, es trabajo al día y sí cuenta.
 */
export function detectorAtrasados(filas: any[]): (r: any) => boolean {
  const idx = new Map<string, { dia: number; seg: number; limite: number }[]>();
  for (const r of filas) {
    if (limpio(r['MOTIVO INTERÉS']) !== AGENDAR) continue;
    const dia = diaNum(r['Marca temporal']);
    if (!dia) continue;
    const ag = { dia, seg: segundos(r['Marca temporal']), limite: diaNum(r['FECHA DE INTERÉS AGENDAMIENTO']) || dia };
    for (const c of clavesCliente(r)) {
      const k = `${limpio(r['ASESOR REALZZA'])}|${c}`;
      if (!idx.has(k)) idx.set(k, []);
      idx.get(k)!.push(ag);
    }
  }
  return (r: any) => {
    const dia = diaNum(r['Marca temporal']);
    let ultimo: { dia: number; seg: number; limite: number } | null = null;
    for (const c of clavesCliente(r)) {
      for (const ag of idx.get(`${limpio(r['ASESOR REALZZA'])}|${c}`) || []) {
        if (ag.dia < dia && (!ultimo || ag.dia > ultimo.dia || (ag.dia === ultimo.dia && ag.seg > ultimo.seg))) ultimo = ag;
      }
    }
    return !!ultimo && ultimo.limite < dia;
  };
}
