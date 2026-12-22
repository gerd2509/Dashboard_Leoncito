import { Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { SHARED_MATERIAL_IMPORTS } from '../common_imports';
import { DX_COMMON_MODULES } from '../dx_common_modules';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from '../../services/auth.service';
import { AvisoHorarioComponent } from '../../shared/aviso-horario/aviso-horario.component';
import { MSG_FUERA_DE_HORARIO, fueraDeHorarioRegistro } from '../../shared/horario-registro';
import { GestionKommoService, GestionKommo } from '../../services/gestion-kommo.service';
import { ASESORES_CALL } from '../../shared/asesores';
import { canalDeUsuario, asesorGestion, esGestorTiendaRealzza, sedeRealzzaDeUsuario, Canal } from '../../shared/canal-usuario';
import { CapSedesService } from '../../services/cap-sedes.service';
import { sedeAbierta } from '../../services/sede-config.service';
import DataSource from 'devextreme/data/data_source';
import { AsesorRealzza, cargarAsesoresRealzza, fuenteAgrupada } from '../../shared/asesores-realzza-agrupados';
import type { AgendaPendiente } from '../mi-panel/mis-agendamientos/mis-agendamientos.component';

// Modelo del formulario (todos string para el binding de DevExtreme).
interface FormKommo {
  canal: string; tienda: string; estado_gestion: string; resultado_gestion: string; market_place: string; mk_presupuesto: string;
  tipo_cliente: string; dni_cliente: string; celular_gestionado: string; nombre_cliente: string;
  asesor: string; sede: string; fecha_lead_asignado: string;
  motivo_no_contacto: string; producto_interes: string; motivo_interes: string;
  fecha_interes_agend: string; hora_interes_agend: string; comentario_agend: string;
  fecha_interes_deriv: string; hora_interes_deriv: string; comentario_deriv: string;
  motivo_agendamiento: string; motivo_no_atendible: string; comentario_na: string;
  motivo_no_interes: string; comentario_adicional: string;
  motivo_no_cierre: string; comentario_venta_no_concretada: string;
}
function blankForm(canal: Canal): FormKommo {
  return {
    canal, tienda: canal, estado_gestion: '', resultado_gestion: '', market_place: 'NO', mk_presupuesto: 'NO',
    tipo_cliente: '', dni_cliente: '', celular_gestionado: '', nombre_cliente: '', asesor: '', sede: '', fecha_lead_asignado: '',
    motivo_no_contacto: '', producto_interes: '', motivo_interes: '', fecha_interes_agend: '', hora_interes_agend: '', comentario_agend: '',
    fecha_interes_deriv: '', hora_interes_deriv: '', comentario_deriv: '',
    motivo_agendamiento: '', motivo_no_atendible: '', comentario_na: '', motivo_no_interes: '', comentario_adicional: '',
    motivo_no_cierre: '', comentario_venta_no_concretada: '',
  };
}

/**
 * Registro de Gestión KOMMO (Leoncito + Realzza) → escribe directo a la BD
 * (tabla gestion_kommo), reemplazando el Google Form. El canal disponible se
 * limita según el rol: Call registra Leoncito, Realzza registra Realzza, admin
 * puede ambos. Para VER/EDITAR los registros está el módulo Gestión Kommo.
 */
@Component({
  selector: 'app-registro-kommo',
  standalone: true,
  imports: [...SHARED_MATERIAL_IMPORTS, ...DX_COMMON_MODULES, AvisoHorarioComponent],
  templateUrl: './registro-kommo.component.html',
  styleUrl: './registro-kommo.component.css',
})
export class RegistroKommoComponent implements OnInit {
  private auth = inject(AuthService);
  /** Tiendas Realzza: desde las 21:00 (Lima) no se registra (el servidor también lo bloquea). */
  get horaCerrada(): boolean { return fueraDeHorarioRegistro(this.auth.getUsuario()); }
  private srv = inject(GestionKommoService);
  private snack = inject(MatSnackBar);
  private cap = inject(CapSedesService);

  /** Atender un agendamiento desde Mi Panel: precarga al cliente y avisa al guardar. */
  @Input() agendamiento: AgendaPendiente | null = null;
  @Output() registrado = new EventEmitter<void>();
  /** Fuera de horario (21:00): el aviso pide cerrar la ventana de registro de Mi Panel. */
  @Output() cerrar = new EventEmitter<void>();

  // Opciones (valores reales de la data KOMMO).
  readonly estados = ['CONTACTO', 'NO CONTACTO'];
  readonly resultados = ['INTERESADO', 'NO INTERESADO', 'NO ATENDIBLE'];
  readonly tiposCliente = ['NUEVO', 'DORMIDO', 'VIGENTE', 'NO VIGENTE', 'AFILIACIONES', 'REENGANCHE'];
  readonly siNo = ['SI', 'NO'];
  readonly productos = ['REFRIGERADORA', 'VISICOOLER', 'COCINA', 'LAVADORA', 'CONGELADORA', 'TELEVISOR',
    'EQUIPO SONIDO', 'LAPTOP', 'IMPRESORA', 'TELEFONO CELULAR', 'MOTOCICLETA', 'MOTOTAXI', 'JUEGO MUEBLES',
    'JUEGO COMEDOR', 'MELANIMA', 'CAMA', 'COLCHON', 'CAMA + COLCHON', 'PEQUEÑOS ARTEFACTOS', 'MOTO CARGUERA',
    'MOTOCICLETA'];
  // MOTIVO INTERÉS ramifica: agendamiento / derivación / venta no concretada.
  readonly motivosInteres = ['VISITARÁ TIENDA', 'CONSULTARÁ - AGENDAR PARA RESPUESTA (INTERNO)',
    'VENTA DERIVADA PARA CIERRE A SEDE', 'SE ENVIÓ A ASESOR VISITA A DOMICILIO', 'VENTA NO CONCRETADA'];
  readonly motivosAgend = ['VISITARÁ TIENDA', 'ENVIARÁ CATALOGO', 'INTERÉS A FUTURO'];
  readonly motivosNoInteres = ['ATENCIÓN POST VENTA', 'SERVICIO TÉCNICO NO ATENDIDO', 'YA COMPRÓ EN EL MES',
    'PRECIO ALTO', 'NO EXPLICA - SIN RAZON', 'CORTA LLAMADA', 'FUERA DE ZONA'];
  readonly motivosNoAtendible = ['CON AFECTACION', 'RECHAZADO CRÉDITOS', 'FUERA DE ZONA'];
  readonly motivosNoContacto = ['NO CONTESTA', 'NÚMERO EQUIVOCADO', 'CELULAR SUPENDIDO - NO EXISTE', 'CELULAR APAGADO'];
  readonly motivosNoCierre = ['MUY CARO', 'FALTA DE STOCK O DISPONIBILIDAD DE PRODUCTO',
    'DESISTIO DE LA COMPRA (CAMBIO DE OPINION EL TITULAR)', 'NO CALIFICA (PROBLEMAS CREDITICIOS O REQUISITOS)',
    'INCONTACTABLE POSTERIOR AL INTERES (DEJO DE CONTESTAR)', 'FALTA DE INICIAL'];
  // Las sedes cerradas (Chongoyape, Jayanca, Cayaltí, Oyotún) ya no se ofrecen para registrar.
  readonly sedes = ['Lambayeque', 'Realzza', 'Realzza Piura', 'Realzza Lima', 'Fuera de Zona', 'Ferreñafe', 'Chongoyape', 'La Victoria',
    'Olmos', 'Jayanca', 'Cayalti', 'Motupe', 'Mochumi', 'Morrope', 'Oyotun'].filter(s => sedeAbierta(s));

  private readonly asesoresCall = ASESORES_CALL.map(a => a.nombre).sort();
  // Admin / jefatura general: asesores de las 3 tiendas (Maestro CAP), agrupados por tienda.
  private asesoresRz: AsesorRealzza[] = [];
  fuenteRz: DataSource | null = null;
  /** Combo agrupado por tienda (Realzza sin tienda fija). */
  get agrupado(): boolean { return this.canal === 'REALZZA' && !this.gestorTienda && !this.esVendedor; }
  // Gerente/supervisor de Piura/Lima: elige entre los asesores de su CAP (no es fijo).
  private asesoresGestor: string[] = [];
  get asesores(): string[] {
    if (this.canal !== 'REALZZA') return this.asesoresCall;
    return this.esVendedor ? (this.asesorFijo ? [this.asesorFijo] : []) : this.asesoresGestor;
  }
  /** Al elegir un asesor de la lista agrupada, la sede pasa a ser la de su tienda. */
  elegirAsesor(): void {
    this.touched();
    if (!this.agrupado || this.sedeFijoRealzza) return;
    const a = this.asesoresRz.find(x => x.nombre === (this.f.asesor || '').trim().toUpperCase());
    if (a) this.f.sede = a.sede === 'REALZZA PIURA' ? 'Realzza Piura' : a.sede === 'REALZZA LIMA' ? 'Realzza Lima' : 'Realzza';
  }

  // Gating por rol: qué canal(es) puede registrar este usuario.
  readonly scope = canalDeUsuario(this.auth.getUsuario());   // '' (admin/ambos) | 'LEONCITO' | 'REALZZA'
  get puedeElegirCanal(): boolean { return this.scope === ''; }
  get canalesPermitidos(): Canal[] { return this.scope ? [this.scope] : ['LEONCITO', 'REALZZA']; }

  // Si el usuario es un vendedor (no admin), su asesor es fijo (predeterminado del
  // login) y no se elige. El admin sí lo elige del combo.
  readonly gestorTienda = esGestorTiendaRealzza(this.auth.getUsuario());
  get esVendedor(): boolean { return this.scope !== '' && !this.gestorTienda; }
  readonly asesorFijo = this.esVendedor ? asesorGestion(this.auth.getUsuario()) : '';
  // Sede fija para un vendedor Realzza (Chiclayo/Piura/Lima según su login) — igual que
  // el asesor, no se elige. Los de Leoncito/sede siguen escogiendo su sede del combo.
  readonly sedeFijoRealzza = (this.scope === 'REALZZA' && (this.esVendedor || this.gestorTienda)) ? sedeRealzzaDeUsuario(this.auth.getUsuario()) : '';

  canal: Canal = 'LEONCITO';
  guardando = false;
  hoy = new Date();
  f: FormKommo = blankForm('LEONCITO');

  // Pickers de fecha/hora (dx-date-box trabaja con Date; se convierten a string al registrar).
  fechaLead: Date | null = null;
  fechaAgend: Date | null = null; horaAgend: Date | null = null;
  fechaDeriv: Date | null = null; horaDeriv: Date | null = null;

  ngOnInit(): void {
    this.canal = this.canalesPermitidos[0];
    this.resetForm();
    if (this.agendamiento) this.precargar(this.agendamiento);
    if (this.gestorTienda) this.cap.vendedoresActivos(sedeRealzzaDeUsuario(this.auth.getUsuario())).then(l => this.asesoresGestor = l);
    else if (this.canalesPermitidos.includes('REALZZA')) cargarAsesoresRealzza(this.cap).then(l => { this.asesoresRz = l; this.fuenteRz = fuenteAgrupada(l); });
  }

  get registrador(): string { return this.auth.getUsuario()?.nombre ?? ''; }

  setCanal(c: Canal): void {
    if (this.canal === c || !this.canalesPermitidos.includes(c)) return;
    this.canal = c;
    this.resetForm();
  }

  private resetForm(): void {
    this.f = blankForm(this.canal);
    this.f.asesor = this.asesorFijo;   // vendedor → asesor predeterminado; admin → vacío (lo elige)
    if (this.canal === 'REALZZA' && this.sedeFijoRealzza) this.f.sede = this.sedeFijoRealzza;
    this.fechaLead = this.fechaAgend = this.horaAgend = this.fechaDeriv = this.horaDeriv = null;
    this.intento = false;   // form limpio → sin marcas rojas hasta la próxima interacción
  }

  /** Datos del cliente del agendamiento; el estado y el resultado los pone el asesor. */
  private precargar(a: AgendaPendiente): void {
    const p = a.previo;
    Object.assign(this.f, {
      dni_cliente: a.dni, celular_gestionado: a.celular, nombre_cliente: a.cliente, producto_interes: a.producto,
      tipo_cliente: p['tipo_cliente'] || '', market_place: p['market_place'] || 'NO', mk_presupuesto: p['mk_presupuesto'] || 'NO',
      sede: this.f.sede || p['sede'] || '',
    });
    const m = (p['fecha_lead_asignado'] || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) this.fechaLead = new Date(+m[3], +m[2] - 1, +m[1]);
  }

  private fmtFecha(d: Date | null): string {
    return d ? `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}` : '';
  }
  private fmtHora(d: Date | null): string {
    return d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '';
  }

  soloNumeros(campo: 'dni_cliente' | 'celular_gestionado', max: number): void {
    this.f[campo] = (this.f[campo] ?? '').toString().replace(/\D/g, '').slice(0, max);
    this.intento = true;   // el usuario ya escribió → habilita el marcado en rojo
  }

  /** Primera interacción con el form: a partir de aquí se pintan en rojo los campos inválidos. */
  touched(): void { this.intento = true; }

  // ── Visibilidad de campos según el flujo del form KOMMO ──
  get esContacto(): boolean { return this.f.estado_gestion === 'CONTACTO'; }
  get esNoContacto(): boolean { return this.f.estado_gestion === 'NO CONTACTO'; }
  get esInteresado(): boolean { return this.esContacto && this.f.resultado_gestion === 'INTERESADO'; }
  get esNoAtendible(): boolean { return this.esContacto && this.f.resultado_gestion === 'NO ATENDIBLE'; }
  get esNoInteresado(): boolean { return this.esContacto && this.f.resultado_gestion === 'NO INTERESADO'; }
  // INTERESADO → MOTIVO INTERÉS ramifica: agendamiento / derivación / venta no concretada.
  get muestraAgend(): boolean {
    return this.esInteresado && ['VISITARÁ TIENDA', 'CONSULTARÁ - AGENDAR PARA RESPUESTA (INTERNO)'].includes(this.f.motivo_interes);
  }
  get muestraDeriv(): boolean {
    return this.esInteresado && ['VENTA DERIVADA PARA CIERRE A SEDE', 'SE ENVIÓ A ASESOR VISITA A DOMICILIO'].includes(this.f.motivo_interes);
  }
  get muestraNoCierre(): boolean {
    return this.esInteresado && this.f.motivo_interes === 'VENTA NO CONCRETADA';
  }

  // ── Validez por campo (para marcar en rojo el que esté mal) ──
  // `intento` se activa al pulsar Registrar: hasta entonces no se pinta nada de rojo
  // (para no mostrar el form todo rojo al abrirlo vacío).
  intento = false;
  get invAsesor(): boolean { return !this.f.asesor; }
  // DNI o celular: basta con uno de los dos (en Kommo / Market Place el cliente muchas
  // veces no da DNI). Si se llena, debe tener el formato correcto.
  get sinIdentificacion(): boolean { return !this.f.dni_cliente && !this.f.celular_gestionado; }
  get invDni(): boolean { return this.sinIdentificacion || (!!this.f.dni_cliente && !/^\d{8}$/.test(this.f.dni_cliente)); }
  get invCelular(): boolean { return this.sinIdentificacion || (!!this.f.celular_gestionado && !/^\d{9}$/.test(this.f.celular_gestionado)); }
  get invEstado(): boolean { return !this.f.estado_gestion; }
  get invResultado(): boolean { return this.esContacto && !this.f.resultado_gestion; }
  get invNoContacto(): boolean { return this.esNoContacto && !this.f.motivo_no_contacto; }

  private get errores(): string[] {
    const e: string[] = [];
    if (this.invAsesor) e.push('Selecciona el asesor.');
    if (this.sinIdentificacion) e.push('Ingresa el DNI o el celular del cliente (al menos uno).');
    else {
      if (this.invDni) e.push('El DNI debe tener 8 dígitos.');
      if (this.invCelular) e.push('El celular debe tener 9 dígitos.');
    }
    if (this.invEstado) e.push('Selecciona el estado de gestión.');
    if (this.invResultado) e.push('Selecciona el resultado de gestión.');
    if (this.invNoContacto) e.push('Indica el motivo de no contacto.');
    return e;
  }
  get formValido(): boolean { return this.errores.length === 0; }
  /** Primer campo faltante (para la pista junto al botón deshabilitado). */
  get primerError(): string { return this.errores[0] || ''; }

  registrar(): void {
    if (this.horaCerrada) { this.toast(MSG_FUERA_DE_HORARIO, true); return; }
    const errs = this.errores;
    if (errs.length) { this.toast(errs[0], true); return; }
    // Fecha/hora de los pickers → strings del form (d/m/aaaa · HH:mm).
    this.f.fecha_lead_asignado = this.fmtFecha(this.fechaLead);
    this.f.fecha_interes_agend = this.fmtFecha(this.fechaAgend);
    this.f.hora_interes_agend = this.fmtHora(this.horaAgend);
    this.f.fecha_interes_deriv = this.fmtFecha(this.fechaDeriv);
    this.f.hora_interes_deriv = this.fmtHora(this.horaDeriv);
    // El producto precargado solo se guarda si el cliente sigue interesado.
    if (this.agendamiento && !this.esInteresado) this.f.producto_interes = '';
    this.guardando = true;
    const payload: Partial<GestionKommo> = { ...(this.f as any), canal: this.canal, tienda: this.canal, registrado_por: this.registrador };
    this.srv.registrar(payload).subscribe({
      next: () => {
        this.guardando = false;
        this.toast('✔ Gestión registrada correctamente.');
        if (this.agendamiento) { this.registrado.emit(); return; }
        const asesor = this.f.asesor, sede = this.f.sede;   // conserva para el siguiente
        this.resetForm();
        this.f.asesor = asesor; this.f.sede = sede;
      },
      error: (e) => { this.guardando = false; this.toast(e?.error?.fueraDeHorario ? MSG_FUERA_DE_HORARIO : '❌ No se pudo registrar (revisa el servidor).', true); },
    });
  }

  private toast(msg: string, error = false): void {
    this.snack.open(msg, 'OK', {
      duration: error ? 5000 : 3000,
      horizontalPosition: 'end', verticalPosition: 'top',
      panelClass: error ? 'toast-error' : 'toast-ok',
    });
  }
}
