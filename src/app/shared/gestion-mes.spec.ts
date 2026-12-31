import { calcularGestionMes, laborableSinHorario, pctGestionTexto, claseGestion, realVacio } from './gestion-mes';

// publicaciones = 2 por defecto: las pruebas de antes siguen midiendo solo las otras metas.
const r = (llamadas: number, agenda: number, market: number, kommo: number, publicaciones = 2) => ({ llamadas, agenda, market, kommo, publicaciones });

describe('Gestión del mes (Evaluación de Vendedores)', () => {
  it('cada meta topa en 100 % y se promedian metas y días', () => {
    const g = calcularGestionMes([
      { fecha: '2027-01-04', laborable: true, real: r(60, 5, 5, 2) },   // 100 %
      { fecha: '2027-01-05', laborable: true, real: r(15, 0, 5, 2) },   // (50+0+100+100+100)/5 = 70 % (5 metas desde ene-2027)
    ], '2027-01-10', true);
    expect(g.diasContados).toBe(2);
    expect(g.pct!).toBeCloseTo(0.85, 4);
    expect(g.metas.llamadas.diasOk).toBe(1);
  });
  it('sin KOMMO se mide con 3 metas', () => {
    const g = calcularGestionMes([{ fecha: '2027-01-04', laborable: true, real: r(30, 5, 5, 0) }], '2027-01-10', false);
    expect(g.pct).toBe(1);
    expect(g.metas.kommo.aplica).toBeFalse();
  });
  it('descanso y feriado sin gestión no cuentan; feriado con gestión sí', () => {
    const g = calcularGestionMes([
      { fecha: '2026-12-24', laborable: false, real: realVacio() },
      { fecha: '2026-12-25', laborable: true, real: realVacio() },
      { fecha: '2026-12-26', laborable: true, real: r(30, 5, 5, 2) },
    ], '2026-12-31', true);
    expect(g.dias.map(d => d.estado)).toEqual(['descanso', 'feriado', 'cuenta']);
    expect(g.pct).toBe(1);
    const h = calcularGestionMes([{ fecha: '2026-12-25', laborable: false, real: r(3, 0, 0, 0) }], '2026-12-31', true);
    expect(h.dias[0].estado).toBe('descanso');
  });
  it('el día en curso no cuenta, salvo que sea el único', () => {
    const g = calcularGestionMes([
      { fecha: '2027-01-04', laborable: true, real: r(30, 5, 5, 2) },
      { fecha: '2027-01-05', laborable: true, real: realVacio() },
    ], '2027-01-05', true);
    expect(g.pct).toBe(1);
    const solo = calcularGestionMes([{ fecha: '2027-01-04', laborable: true, real: r(15, 0, 0, 0) }], '2027-01-04', true);
    expect(solo.diasContados).toBe(1);
  });
  it('Piura/Lima: domingo solo con gestión; texto sin redondear hacia arriba', () => {
    expect(laborableSinHorario('2027-01-10', realVacio())).toBeFalse();
    expect(laborableSinHorario('2027-01-10', r(1, 0, 0, 0))).toBeTrue();
    expect(laborableSinHorario('2027-01-11', realVacio())).toBeTrue();
    expect(pctGestionTexto(0.896)).toBe('89%');
    expect(claseGestion(0.9)).toBe('gm-ok');
    expect(claseGestion(null)).toBe('gm-nd');
  });
  it('publicaciones MP: 5ª meta desde el 2-ene-2027 (antes no cuenta)', () => {
    const dic = calcularGestionMes([{ fecha: '2026-12-29', laborable: true, real: r(30, 5, 5, 2, 0) }], '2026-12-31', true);
    expect(dic.pct).toBe(1);
    expect(dic.metas.publicaciones.aplica).toBeFalse();
    const ene = calcularGestionMes([
      { fecha: '2027-01-04', laborable: true, real: r(30, 5, 5, 2, 1) },   // (4 + 0.5) / 5 = 90 %
      { fecha: '2027-01-05', laborable: true, real: r(30, 5, 5, 2, 0), pendPub: 2 },   // pendientes no suman: 80 %
    ], '2027-01-10', true);
    expect(ene.pct!).toBeCloseTo(0.85, 4);
    expect(ene.metas.publicaciones.aplica).toBeTrue();
    expect(ene.metas.publicaciones.real).toBe(1);
  });
  it('mes que cruza el inicio: la meta se promedia solo en los días que aplica', () => {
    const g = calcularGestionMes([
      { fecha: '2027-01-01', laborable: true, real: r(30, 5, 5, 2, 0) },   // antes del inicio: 4 metas
      { fecha: '2027-01-02', laborable: true, real: r(30, 5, 5, 2, 2) },
    ], '2027-01-10', true);
    expect(g.pct).toBe(1);
    expect(g.metas.publicaciones.diasOk).toBe(1);
  });
});
