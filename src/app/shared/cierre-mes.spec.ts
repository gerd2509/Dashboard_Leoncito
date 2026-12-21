import { afectadaMismoMes, cuentaOperacion, esReductora, sinRepetidas } from './cierre-mes';

// Regla "al cierre del mes": la venta cuenta en su mes de venta (CV) aunque luego se anule;
// la NC / incautación resta en su mes de afectación (AF); el N° de operaciones no cuenta la
// anulada en el MISMO mes ni la refacturación de una NC de un mes anterior.
describe('cierre-mes (reglas de ventas)', () => {
  const venta = (extra: any = {}) => ({ codigo_cv: 'CV1', estado_venta: 'FACTURADO', anio_cv: 2026, mes_cv: 11, anio_af: null, mes_af: null, ...extra });

  it('NC e incautación son reductoras; otros estados no', () => {
    expect(esReductora('NOTA DE CREDITO')).toBeTrue();
    expect(esReductora('incautacion')).toBeTrue();
    expect(esReductora('FACTURADO')).toBeFalse();
    expect(esReductora(null)).toBeFalse();
  });

  it('sin fecha de afectación se toma como mismo mes', () => {
    expect(afectadaMismoMes(venta())).toBeTrue();
  });

  it('afectación en otro mes (también al cruzar de año) no es mismo mes', () => {
    expect(afectadaMismoMes(venta({ anio_af: 2026, mes_af: 12 }))).toBeFalse();
    expect(afectadaMismoMes(venta({ anio_cv: 2026, mes_cv: 12, anio_af: 2027, mes_af: 1 }))).toBeFalse();
    expect(afectadaMismoMes(venta({ anio_af: 2026, mes_af: 11 }))).toBeTrue();
  });

  it('una venta normal cuenta como operación', () => {
    expect(cuentaOperacion(venta())).toBeTrue();
  });

  it('anulada en el MISMO mes no cuenta (NC, incautación, error, moras, anulado)', () => {
    for (const e of ['NOTA DE CREDITO', 'INCAUTACION', 'ERROR DEL SISTEMA', 'MORAS MAL COBRADAS', 'ANULADO']) {
      expect(cuentaOperacion(venta({ estado_venta: e, anio_af: 2026, mes_af: 11 }))).withContext(e).toBeFalse();
    }
  });

  it('anulada en un mes POSTERIOR sí cuenta en su mes de venta (mes cerrado no cambia)', () => {
    expect(cuentaOperacion(venta({ estado_venta: 'NOTA DE CREDITO', anio_af: 2026, mes_af: 12 }))).toBeTrue();
    expect(cuentaOperacion(venta({ estado_venta: 'INCAUTACION', anio_cv: 2026, mes_cv: 12, anio_af: 2027, mes_af: 2 }))).toBeTrue();
  });

  it('la refacturación nunca cuenta como operación nueva', () => {
    expect(cuentaOperacion(venta({ es_refacturacion: true }))).toBeFalse();
  });

  it('sinRepetidas quita la venta que llega dos veces al cruzar de año y conserva las sin código', () => {
    const filas = [{ codigo_cv: 'A' }, { codigo_cv: ' A ' }, { codigo_cv: 'B' }, { codigo_cv: '' }, { codigo_cv: '' }];
    expect(sinRepetidas(filas).map(f => f.codigo_cv)).toEqual(['A', 'B', '', '']);
  });
});
