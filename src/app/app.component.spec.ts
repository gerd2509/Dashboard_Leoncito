import { TestBed } from '@angular/core/testing';
import { AppComponent } from './app.component';
import { PROVEEDORES_PRUEBA } from '../testing/proveedores-prueba';

describe('AppComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: PROVEEDORES_PRUEBA,
    }).compileComponents();
  });

  it('se crea', () => {
    const fixture = TestBed.createComponent(AppComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });
});
