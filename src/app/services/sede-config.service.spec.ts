import { sedeAbierta } from './sede-config.service';

// Sedes cerradas desde el 1-nov-2026 (chongoyape, oyotun, cayalti, jayanca): se ocultan en
// formularios y vistas de hoy, pero siguen visibles en fechas anteriores (histórico).
describe('sedeAbierta', () => {
  const antes = new Date(2026, 9, 31);
  const despues = new Date(2026, 10, 1);

  it('una sede cerrada sigue abierta antes de su fecha de cierre', () => {
    expect(sedeAbierta('chongoyape', antes)).toBeTrue();
  });

  it('una sede cerrada no está abierta desde su fecha de cierre', () => {
    for (const s of ['chongoyape', 'oyotun', 'cayalti', 'jayanca']) {
      expect(sedeAbierta(s, despues)).withContext(s).toBeFalse();
    }
  });

  it('acepta el nombre con mayúsculas, tildes o espacios', () => {
    expect(sedeAbierta('Oyotún', despues)).toBeFalse();
    expect(sedeAbierta(' CAYALTI ', despues)).toBeFalse();
  });

  it('las sedes activas siempre están abiertas', () => {
    expect(sedeAbierta('Ferreñafe', despues)).toBeTrue();
    expect(sedeAbierta('lambayeque', new Date(2030, 0, 1))).toBeTrue();
  });
});
