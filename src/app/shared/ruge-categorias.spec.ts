import { calcularRuge, categoriasDeTienda, semanasDelMesRuge } from './ruge-categorias';

const base = { monto: 0, motos: 0, nota: 3.6, semanasSinNota: 0, gestion: 0.94 };

describe('Ruge Realzza: categorías', () => {
  it('la categoría es el menor entre resultado y nota (ejemplos de la presentación)', () => {
    expect(calcularRuge('ventas', { ...base, monto: 75000, nota: 4.1, gestion: 0.93 }).nivel?.nombre).toBe('Plata');
    expect(calcularRuge('ventas', { ...base, monto: 75000, nota: 3.2, gestion: 0.92 }).nivel?.nombre).toBe('Bronce');
    expect(calcularRuge('motos', { ...base, motos: 15, nota: 4.2, gestion: 0.95 }).nivel?.nombre).toBe('Turbo');
    expect(calcularRuge('motos', { ...base, motos: 12, nota: 3.8, gestion: 0.92 }).nivel?.nombre).toBe('Aceleración');
    expect(calcularRuge('ventas', { ...base, monto: 135000, nota: 4.6, gestion: 0.91 }).bono).toBe(500);
  });

  it('sin gestión de 90 %, con nota menor a 3.0 o con una semana sin evaluar no hay categoría', () => {
    const g = calcularRuge('ventas', { ...base, monto: 75000, nota: 3.8, gestion: 0.85 });
    expect(g.nivel).toBeNull(); expect(g.estado).toBe('sin-gestion');
    expect(calcularRuge('motos', { ...base, motos: 9, nota: 2.9 }).estado).toBe('nota-baja');
    expect(calcularRuge('motos', { ...base, motos: 9, semanasSinNota: 1 }).estado).toBe('pendiente');
    expect(calcularRuge('motos', { ...base, motos: 3 }).estado).toBe('sin-resultado');
    expect(calcularRuge('ventas', { ...base, monto: 49998 }).porResultado).toBe(0);
    expect(calcularRuge('ventas', { ...base, monto: 49999 }).porResultado).toBe(1);
  });

  it('indica cuánto falta para el siguiente nivel y qué frena', () => {
    const r = calcularRuge('ventas', { ...base, monto: 84500, nota: 3.7, gestion: 0.93 });
    expect(r.siguiente?.nivel.nombre).toBe('Oro');
    expect(r.siguiente?.falta).toBe(15500);
    expect(r.siguiente?.notaFalta).toBe(0.3);
    expect(calcularRuge('motos', { ...base, motos: 9, nota: 3.2 }).frena).toContain('nota');
  });

  it('Piura y Lima solo motos; semanas por su jueves', () => {
    expect(categoriasDeTienda('REALZZA')).toEqual(['ventas', 'motos']);
    expect(categoriasDeTienda('REALZZA PIURA')).toEqual(['motos']);
    const s = semanasDelMesRuge(2027, 1);
    expect(s[0].lunes).toBe('2027-01-04');
    expect(s.length).toBe(4);
  });
});
