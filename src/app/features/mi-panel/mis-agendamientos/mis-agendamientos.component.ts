import { Component, EventEmitter, OnInit, Output, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Workbook } from 'exceljs';
import * as FileSaver from 'file-saver';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../services/auth.service';
import { PermissionsService } from '../../../services/permissions.service';
import { SHARED_MATERIAL_IMPORTS } from '../../common_imports';
import { SkeletonComponent } from '../../../shared/skeleton/skeleton.component';
import { DX_COMMON_MODULES } from '../../dx_common_modules';
import { RegistroGestionComponent } from '../../registro-gestion/registro-gestion.component';
import { RegistroKommoComponent } from '../../registro-kommo/registro-kommo.component';

/** Agendamiento pendiente (GET /mis-agendamientos). */
export interface AgendaPendiente {
  id: string; fuente: 'GESTIÓN' | 'KOMMO' | 'MARKET PLACE';
  dni: string; celular: string; cliente: string; producto: string; motivo: string; comentario: string;
  fecha: string; hora: string; sinFecha: boolean; agendado: string;
  dias: number;                        // > 0 atrasado · 0 hoy · < 0 próximo
  previo: Record<string, string | null>;
}
export interface ResumenAgenda { hoy: number; atrasados: number; anteriores: number; }
type Vista = 'hoy' | 'atrasados' | 'proximos';

/** Atrasados que se muestran primero; los más antiguos del mes quedan en "Ver los demás". */
const DIAS_RECIENTES = 7;
const POR_PAGINA = 30;

/**
 * "Mis agendamientos" de Mi Panel (Realzza y Call): lo que el asesor tiene por atender.
 * Un cliente sale de la lista solo cuando se registra su gestión (o si ya compró): no hay
 * botón de "marcar atendido" a propósito. La regla está en el servidor.
 */
@Component({
  selector: 'app-mis-agendamientos',
  standalone: true,
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, SkeletonComponent, RegistroGestionComponent, RegistroKommoComponent],
  templateUrl: './mis-agendamientos.component.html',
  styleUrl: './mis-agendamientos.component.css',
})
export class MisAgendamientosComponent implements OnInit {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private permisos = inject(PermissionsService);

  /** Conteos tras cada carga (Mi Panel los usa en su alerta de inicio). */
  @Output() resumen = new EventEmitter<ResumenAgenda>();
  /** Se registró una gestión desde aquí (Mi Panel refresca sus contadores del día). */
  @Output() registrado = new EventEmitter<void>();

  abierto = true;
  cargando = false;
  error = false;
  vista: Vista = 'hoy';
  verAnteriores = false;
  limite = POR_PAGINA;

  hoy: AgendaPendiente[] = [];
  recientes: AgendaPendiente[] = [];    // atrasados de los últimos 7 días
  anteriores: AgendaPendiente[] = [];   // atrasados más antiguos
  proximos: AgendaPendiente[] = [];

  atendiendo: AgendaPendiente | null = null;

  /** Pantalla táctil sin mouse (celular/tablet): solo ahí sirve el enlace de llamada. */
  readonly esTelefono = typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;
  copiado = '';   // id del agendamiento cuyo número se acaba de copiar
  async copiar(a: AgendaPendiente): Promise<void> {
    try { await navigator.clipboard.writeText(a.celular); }
    catch { window.prompt('Copia el número:', a.celular); return; }
    this.copiado = a.id;
    setTimeout(() => { if (this.copiado === a.id) this.copiado = ''; }, 2000);
  }

  ngOnInit(): void { this.cargar(true); }

  cargar(inicial = false): void {
    this.cargando = true;
    this.error = false;
    this.http.get<{ hoy: string; rows: AgendaPendiente[] }>(`${environment.gestionBase || environment.apiBase}/mis-agendamientos`).subscribe({
      next: r => {
        const filas = (r?.rows || []).map(x => ({ ...x, hora: this.horaLaboral(x.hora) }));
        const porHora = (a: AgendaPendiente, b: AgendaPendiente) => (a.hora || '99').localeCompare(b.hora || '99');
        this.hoy = filas.filter(x => x.dias === 0).sort(porHora);
        // Atrasados: solo los pactados para el mes en curso (pedido del usuario).
        const mes = r.hoy.slice(0, 7);
        const atrasados = filas.filter(x => x.dias > 0 && x.fecha.slice(0, 7) === mes).sort((a, b) => a.dias - b.dias || porHora(a, b));
        this.recientes = atrasados.filter(x => x.dias <= DIAS_RECIENTES);
        this.anteriores = atrasados.filter(x => x.dias > DIAS_RECIENTES);
        this.proximos = filas.filter(x => x.dias < 0).sort((a, b) => b.dias - a.dias || porHora(a, b));
        if (inicial && !this.hoy.length && atrasados.length) this.vista = 'atrasados';
        this.cargando = false;
        this.resumen.emit({ hoy: this.hoy.length, atrasados: this.recientes.length, anteriores: this.anteriores.length });
      },
      error: () => { this.cargando = false; this.error = true; },
    });
  }

  /** Muchas horas se registran en formato de 12 h sin a. m./p. m. ("03:30" = 3:30 p. m.): de
   *  12 a 7 de la madrugada no se atiende, así que se leen como tarde. */
  private horaLaboral(h: string): string {
    const n = parseInt(h, 10);
    return h && n < 8 ? `${n + 12}${h.slice(2)}` : h;
  }

  get atrasadosTotal(): number { return this.recientes.length + this.anteriores.length; }
  /** Todo lo de la pestaña (es lo que se exporta). */
  get filas(): AgendaPendiente[] {
    if (this.vista === 'hoy') return this.hoy;
    if (this.vista === 'proximos') return this.proximos;
    return this.verAnteriores ? [...this.recientes, ...this.anteriores] : this.recientes;
  }
  get visibles(): AgendaPendiente[] { return this.filas.slice(0, this.limite); }
  porId = (_: number, a: AgendaPendiente) => a.id;

  ver(v: Vista): void { this.vista = v; this.limite = POR_PAGINA; }
  mas(): void { this.limite += POR_PAGINA; }

  cuando(a: AgendaPendiente): string {
    if (a.dias === 0) return a.hora ? this.hora12(a.hora) : 'Hoy';
    if (a.dias === -1) return 'Mañana';
    return a.dias > 0 ? `${a.dias} ${a.dias === 1 ? 'día' : 'días'}` : `En ${-a.dias} días`;
  }
  hora12(h: string): string {
    if (!h) return '';
    const n = +h.slice(0, 2);
    return `${n % 12 || 12}${h.slice(2)} ${n < 12 ? 'a. m.' : 'p. m.'}`;
  }
  dmy(iso: string): string { return iso.slice(0, 10).split('-').reverse().join('/'); }
  pactado(a: AgendaPendiente): string {
    return a.sinFecha ? `Sin fecha pactada · agendado el ${this.dmy(a.agendado)}`
      : [this.dmy(a.fecha), this.hora12(a.hora)].filter(Boolean).join(' · ');
  }

  // ── Atender: abre el mismo formulario de registro, con los datos del cliente ──
  puedeAtender(a: AgendaPendiente): boolean {
    const u = this.auth.getUsuario();
    return this.permisos.canAccess(a.fuente === 'GESTIÓN' ? 'registro-gestion' : 'registro-kommo', u?.rol ?? '', u?.sede ?? '', u?.modulos);
  }
  atender(a: AgendaPendiente): void { this.atendiendo = a; }
  alRegistrar(): void {
    this.atendiendo = null;
    this.cargar();
    this.registrado.emit();
  }

  async exportar(): Promise<void> {
    const filas = this.filas;
    if (!filas.length) return;
    const titulo = { hoy: 'Hoy', atrasados: 'Atrasados', proximos: 'Próximos' }[this.vista];
    const libro = new Workbook();
    const hoja = libro.addWorksheet(titulo, { views: [{ state: 'frozen', ySplit: 1 }] });
    hoja.columns = [
      { header: 'FECHA PACTADA', key: 'fecha', width: 16 }, { header: 'HORA', key: 'hora', width: 12 },
      { header: 'DÍAS DE ATRASO', key: 'dias', width: 16 }, { header: 'CLIENTE', key: 'cliente', width: 36 },
      { header: 'DNI', key: 'dni', width: 12 }, { header: 'CELULAR', key: 'celular', width: 13 },
      { header: 'PRODUCTO', key: 'producto', width: 24 }, { header: 'MOTIVO', key: 'motivo', width: 22 },
      { header: 'COMENTARIO', key: 'comentario', width: 60 }, { header: 'ORIGEN', key: 'fuente', width: 15 },
      { header: 'AGENDADO EL', key: 'agendado', width: 18 },
    ];
    filas.forEach(a => hoja.addRow({
      ...a, fecha: a.sinFecha ? 'SIN FECHA' : this.dmy(a.fecha), hora: this.hora12(a.hora), dias: Math.max(a.dias, 0),
      agendado: `${this.dmy(a.agendado)} ${a.agendado.slice(11)}`,
    }));
    const cab = hoja.getRow(1);
    cab.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cab.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A5FAD' } }; });
    hoja.getColumn('comentario').alignment = { wrapText: true, vertical: 'top' };
    hoja.autoFilter = { from: 'A1', to: 'K1' };
    const f = new Date();
    const dia = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
    FileSaver.saveAs(new Blob([await libro.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      `Mis-agendamientos-${titulo}-${dia}.xlsx`);
  }
}
