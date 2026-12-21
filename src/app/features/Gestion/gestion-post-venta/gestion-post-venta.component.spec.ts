import { PROVEEDORES_PRUEBA } from '../../../../testing/proveedores-prueba';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { GestionPostVentaComponent } from './gestion-post-venta.component';

describe('GestionPostVentaComponent', () => {
  let component: GestionPostVentaComponent;
  let fixture: ComponentFixture<GestionPostVentaComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GestionPostVentaComponent],
      providers: PROVEEDORES_PRUEBA
    })
    .compileComponents();

    fixture = TestBed.createComponent(GestionPostVentaComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
