import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

/** Proveedores comunes de las pruebas: HTTP de prueba (NUNCA llama al servidor real)
 *  y animaciones desactivadas. Uso: `providers: PROVEEDORES_PRUEBA` en configureTestingModule. */
export const PROVEEDORES_PRUEBA = [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()];
