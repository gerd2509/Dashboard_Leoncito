import { pagoMotoEfectiva, pagoAlfin, resumenEfectiva, resumenAlfin } from './incentivos-aliados';

describe('incentivos-aliados', () => {
  it('Efectiva paga por tramo de MAF', () => {
    expect(pagoMotoEfectiva(3999)).toBe(0);
    expect(pagoMotoEfectiva(4000)).toBe(50);
    expect(pagoMotoEfectiva(5999)).toBe(50);
    expect(pagoMotoEfectiva(6000)).toBe(70);
    expect(pagoMotoEfectiva(9000)).toBe(100);
    const r = resumenEfectiva([3500, 4523, 7477, 9100]);
    expect(r.pago).toBe(220);
    expect(r.sinIncentivo).toBe(1);
  });

  it('Alfin: 1ª 150, 2ª 100, desde la 3ª 170 c/u; solo MAF > 3,000', () => {
    expect(pagoAlfin(0)).toBe(0);
    expect(pagoAlfin(1)).toBe(150);
    expect(pagoAlfin(2)).toBe(250);
    expect(pagoAlfin(4)).toBe(590);
    const r = resumenAlfin([3000, 4249, 10751]);
    expect(r.motos).toBe(2);
    expect(r.pago).toBe(250);
    expect(r.sinIncentivo).toBe(1);
  });
});
