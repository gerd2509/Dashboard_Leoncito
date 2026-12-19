import { detectorAtrasados } from './atrasados';
import { MedicionProvisionalComponent, ConteoDiaAsesor } from './medicion-provisional.component';

describe('MedicionProvisionalComponent', () => {
  const uno = (real: number[], laborable = true, kommo = true): ConteoDiaAsesor => ({
    nombre: 'A', completo: 'A', laborable, atrasados: 0,
    real: { llamadas: real[0], agenda: real[1], market: real[2], kommo: real[3] },
    aplica: { llamadas: true, agenda: true, market: true, kommo },
  });
  const medir = (dias: Record<number, ConteoDiaAsesor>) => {
    const c = new MedicionProvisionalComponent();
    c.contarDia = f => [dias[f.getDate()]];
    return (c as any).armar(Object.keys(dias).map(Number))[0];
  };

  it('cada meta cuenta hasta 100 % y con 2 KOMMO cumple', () => {
    const f = medir({ 19: uno([60, 5, 5, 2]), 21: uno([15, 5, 5, 5]) });
    expect(f.celdas.llamadas.pct).toBeCloseTo(0.75);
    expect(f.celdas.kommo.pct).toBe(1);
    expect(f.pct).toBeCloseTo(0.9375);
  });
  it('no cuenta descansos ni el 25 sin gestión', () => {
    const f = medir({ 20: uno([9, 0, 0, 0], false), 22: uno([30, 5, 5, 2]), 25: uno([0, 0, 0, 0]) });
    expect(f.dias).toBe(1);
    expect(f.pct).toBe(1);
  });
  it('sin KOMMO promedia 3 metas', () => {
    expect(medir({ 19: uno([30, 5, 0, 0], true, false) }).pct).toBeCloseTo(2 / 3);
  });

  const fila = (ts: string, dni: string, cel = '', agenda = '', asesor = 'ANA') => ({ 'Marca temporal': ts, 'ASESOR REALZZA': asesor,
    'DNI CLIENTE': dni, 'CELULAR GESTIONADO': cel, 'FECHA DE INTERÉS AGENDAMIENTO': agenda,
    'MOTIVO INTERÉS': agenda ? 'CONSULTARÁ - AGENDAR PARA RESPUESTA (INTERNO)' : '' });
  it('descuenta solo los agendamientos pasados del mismo asesor', () => {
    const es = detectorAtrasados([
      fila('10/12/2026 9:00:00', '11111111', '', '15/12/2026'),
      fila('28/11/2026 9:00:00', '22222222', '999888777', '30/11/2026'),
      fila('18/12/2026 9:00:00', '33333333', '', '19/12/2026'),
      fila('1/12/2026 9:00:00', '44444444', '', '5/12/2026'), fila('6/12/2026 9:00:00', '44444444', '', '21/12/2026'),
      fila('19/12/2026 8:00:00', '55555555', '', '19/12/2026'),
    ]);
    expect(es(fila('19/12/2026 10:00:00', '11111111'))).toBe(true);
    expect(es(fila('19/12/2026 10:00:00', '', '51999888777'))).toBe(true);
    expect(es(fila('19/12/2026 10:00:00', '33333333'))).toBe(false);   // era para hoy
    expect(es(fila('19/12/2026 10:00:00', '44444444'))).toBe(false);   // se reagendó a futuro
    expect(es(fila('19/12/2026 10:00:00', '55555555'))).toBe(false);   // se agendó hoy mismo
    expect(es(fila('19/12/2026 10:00:00', '11111111', '', '', 'BETO'))).toBe(false);
    expect(es(fila('19/12/2026 10:00:00', '66666666'))).toBe(false);
  });
});
