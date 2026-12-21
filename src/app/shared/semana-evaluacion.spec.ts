import { diasSemanaEvaluacion, letraDia, nombreDia, ultimoDiaEvaluacion } from './semana-evaluacion';

describe('semana de evaluación con feriados', () => {
  it('la semana del 21-dic no cuenta el 25 y llega al domingo 27', () => {
    const d = diasSemanaEvaluacion('2026-12-21');
    expect(d).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-26', '2026-12-27']);
    expect(d.map(letraDia).join('')).toBe('LMXJSD');
    expect(nombreDia(ultimoDiaEvaluacion('2026-12-21'))).toBe('domingo');
  });
  it('la semana del 28-dic no cuenta el 1-ene y llega al domingo 3', () => {
    expect(ultimoDiaEvaluacion('2026-12-28')).toBe('2027-01-03');
    expect(diasSemanaEvaluacion('2026-12-28')).not.toContain('2027-01-01');
  });
  it('una semana normal va de lunes a sábado', () => {
    expect(diasSemanaEvaluacion('2027-01-04').map(letraDia).join('')).toBe('LMXJVS');
    expect(nombreDia(ultimoDiaEvaluacion('2027-01-04'))).toBe('sábado');
  });
});
