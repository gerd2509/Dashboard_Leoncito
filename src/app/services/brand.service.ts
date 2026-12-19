import { Injectable } from '@angular/core';
import { esGerenteRealzzaGeneral, tiendaFijaRealzza } from '../shared/canal-usuario';

export type BrandId = 'leoncito' | 'realzza';

export interface Brand {
  id: BrandId;
  nombre: string;   // Texto de marca: 'LEONCITO'
  emoji: string;    // Mascota/ícono: '🦁'
  rgb: string;      // Color de acento en formato R,G,B para usar en rgba(var(--..), a)
}

const BRANDS: Record<BrandId, Brand> = {
  leoncito: { id: 'leoncito', nombre: 'LEONCITO', emoji: '🦁', rgb: '240,116,32' },
  // Realzza nació de Leoncito: mismo leoncito pero en blanco (filtro CSS .emoji-blanco)
  realzza:  { id: 'realzza',  nombre: 'REALZZA',  emoji: '🦁', rgb: '26,95,173'  },
};

@Injectable({ providedIn: 'root' })
export class BrandService {

  /** Marca por defecto cuando aún no se conoce al usuario. */
  get default(): Brand { return BRANDS.leoncito; }

  byId(id: BrandId): Brand { return BRANDS[id]; }

  /** Resuelve la marca según la sede: cualquier sede Realzza (Chiclayo, Piura, Lima) → Realzza. */
  fromSede(sede: string | null | undefined): Brand {
    return this.normalizar(sede).includes('realzza') ? BRANDS.realzza : BRANDS.leoncito;
  }

  /** Marca del usuario: por su sede, o por ser jefe Realzza general (sede 'todas'). */
  fromUsuario(u: any): Brand {
    return (this.fromSede(u?.sede).id === 'realzza' || esGerenteRealzzaGeneral(u)) ? BRANDS.realzza : BRANDS.leoncito;
  }

  /** Distintivo de tienda Realzza a mostrar junto a la marca: 'PIURA'/'LIMA'; '' para
   *  Chiclayo, Leoncito o cuando aún no se conoce la sede (no cambia colores ni interfaz,
   *  solo un texto adicional para diferenciar las 3 tiendas Realzza). */
  storeLabel(u: any): string {
    const t = tiendaFijaRealzza(u);
    return t && t !== 'REALZZA' ? t.replace('REALZZA ', '') : '';
  }

  /** Acepta una marca/sede textual (lo que devuelva el backend) y la mapea a una marca. */
  fromValor(valor: string | null | undefined): Brand {
    const v = this.normalizar(valor);
    if (v.includes('realzza')) return BRANDS.realzza;
    if (v === 'leoncito') return BRANDS.leoncito;
    return this.fromSede(valor);
  }

  private normalizar(v: string | null | undefined): string {
    return (v ?? '')
      .toLowerCase()
      .trim()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/ñ/g, 'n')
      .replace(/[^a-z0-9]/g, '');
  }
}
