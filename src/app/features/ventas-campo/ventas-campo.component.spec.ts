import { PROVEEDORES_PRUEBA } from '../../../testing/proveedores-prueba';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { VentasCampoComponent } from './ventas-campo.component';

describe('VentasCampoComponent', () => {
  let component: VentasCampoComponent;
  let fixture: ComponentFixture<VentasCampoComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [VentasCampoComponent],
      providers: PROVEEDORES_PRUEBA
    })
    .compileComponents();

    fixture = TestBed.createComponent(VentasCampoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
