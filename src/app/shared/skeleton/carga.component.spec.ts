import { CargaComponent } from './carga.component';

describe('CargaComponent: silueta o barra', () => {
  let c: CargaComponent;
  const pasa = (visible: boolean, clave: unknown) => { c.visible = visible; c.clave = clave; c.ngOnChanges(); };
  beforeEach(() => { c = new CargaComponent(); });

  it('la primera carga y un filtro distinto van con silueta; el mismo filtro, con barra', () => {
    pasa(true, [2026, 12]); expect(c.nueva).toBeTrue();
    pasa(false, [2026, 12]);
    pasa(true, [2026, 12]); expect(c.nueva).toBeFalse();
    pasa(false, [2026, 12]);
    pasa(true, [2026, 11]); expect(c.nueva).toBeTrue();
  });
  it('si el filtro cambia durante la carga, la siguiente va con silueta', () => {
    pasa(true, 'a'); pasa(true, 'b'); pasa(false, 'b');
    pasa(true, 'b'); expect(c.nueva).toBeTrue();
  });
  it('cambiar el filtro sin cargar no afecta al volver al mismo', () => {
    pasa(true, 'a'); pasa(false, 'a'); pasa(false, 'b'); pasa(false, 'a');
    pasa(true, 'a'); expect(c.nueva).toBeFalse();
  });
  it('sin clave siempre es silueta', () => {
    pasa(true, undefined); pasa(false, undefined); pasa(true, undefined); expect(c.nueva).toBeTrue();
  });
  it('lee la forma', () => {
    c.forma = 'kpis:5 tabla:9:7 grafico';
    expect(c.bloques).toEqual([{ tipo: 'kpis', n: 5, columnas: 6 }, { tipo: 'tabla', n: 9, columnas: 7 }, { tipo: 'grafico', n: 4, columnas: 6 }]);
    expect(c.soloKpis).toBeFalse();
  });
});
