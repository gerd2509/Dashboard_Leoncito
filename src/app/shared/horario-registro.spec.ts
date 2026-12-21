import { esUsuarioTiendaRealzza, fueraDeHorarioRegistro, horaLima } from './horario-registro';

// Tiendas Realzza: el registro cierra a las 21:00 hora de Lima (UTC-5) y reabre a medianoche.
describe('horario de registro (tiendas Realzza)', () => {
  const lima = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 20, h + 5, m));
  const vendPiura = { rol: 'vendedor', sede: 'realzzapiura' };

  it('calcula la hora de Lima sin importar la zona del equipo', () => {
    expect(horaLima(lima(20, 59))).toBe(20);
    expect(horaLima(lima(21, 0))).toBe(21);
    expect(horaLima(lima(0, 0))).toBe(0);
  });

  it('asesores, vendedores y jefaturas de Chiclayo, Piura y Lima son de tienda Realzza', () => {
    for (const sede of ['realzzachiclayo', 'realzzapiura', 'realzzalima']) {
      expect(esUsuarioTiendaRealzza({ rol: 'vendedor', sede })).withContext(sede).toBeTrue();
      expect(esUsuarioTiendaRealzza({ rol: 'supervisor', sede })).withContext(sede).toBeTrue();
    }
  });

  it('no aplica al administrador, a "todas" las sedes ni a las sedes de piso', () => {
    expect(esUsuarioTiendaRealzza({ rol: 'admin', sede: 'realzzachiclayo' })).toBeFalse();
    expect(esUsuarioTiendaRealzza({ rol: 'gerente', sede: 'todas' })).toBeFalse();
    expect(esUsuarioTiendaRealzza({ rol: 'vendedor', sede: 'ferrenafe' })).toBeFalse();
    expect(esUsuarioTiendaRealzza({ rol: 'gerente', sedes: ['realzzapiura', 'olmos'] })).toBeFalse();
  });

  it('cerrado desde las 21:00 hasta la medianoche', () => {
    expect(fueraDeHorarioRegistro(vendPiura, lima(20, 59))).toBeFalse();
    expect(fueraDeHorarioRegistro(vendPiura, lima(21, 0))).toBeTrue();
    expect(fueraDeHorarioRegistro(vendPiura, lima(23, 59))).toBeTrue();
    expect(fueraDeHorarioRegistro(vendPiura, lima(0, 0))).toBeFalse();
  });
});
