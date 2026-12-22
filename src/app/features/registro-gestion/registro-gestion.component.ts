import { Component, EventEmitter, inject, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../services/auth.service';
import { AvisoHorarioComponent } from '../../shared/aviso-horario/aviso-horario.component';
import { MSG_FUERA_DE_HORARIO, fueraDeHorarioRegistro } from '../../shared/horario-registro';
import { SedeConfigService, sedeAbierta } from '../../services/sede-config.service';
import { CapSedesService } from '../../services/cap-sedes.service';
import { RegistroGestionService, GestionPayload, GestionRealzzaPayload, GestionCallPayload } from '../../services/registro-gestion.service';
import { ASESORES_CALL } from '../../shared/asesores';
import { asesorGestion, esGestorTiendaRealzza, sedeRealzzaDeUsuario, tiendaFijaRealzza } from '../../shared/canal-usuario';
import { DX_COMMON_MODULES } from '../dx_common_modules';
import DataSource from 'devextreme/data/data_source';
import { AsesorRealzza, cargarAsesoresRealzza, fuenteAgrupada } from '../../shared/asesores-realzza-agrupados';
import type { AgendaPendiente } from '../mi-panel/mis-agendamientos/mis-agendamientos.component';

// ── Catálogos (fáciles de editar) ──────────────────────────────────────────────
const TIPOS_GESTION = ['ENTREGA DE CARTA', 'LLAMADA TELEFONICA'];

const MOTIVOS_CONTACTO_FORM = [
  'compromiso de compra', 'Cotización en seguimiento/mas adelante',
  'Visitara tienda', 'Se programo visita a domicilio',
];
const MOTIVOS_CONTACTO_DETALLE = [
  'Atención al cliente', 'Precio elevado', 'cambio de domicilio', 'Servicio tecnico',
  'Sin trabajo-Sin liquidez', 'Notificacion con familiar', 'Fuera de zona',
  'No aplica por políticas de crédito', 'Ya compro en el mes',
];
const MOTIVOS_CONTACTO_FIN = ['Venta cerrada', 'fallecido', 'No desea -sin razón', 'Política FEM'];
const MOTIVOS_CONTACTO = [
  'Venta cerrada', ...MOTIVOS_CONTACTO_FORM, ...MOTIVOS_CONTACTO_DETALLE, 'fallecido', 'No desea -sin razón', 'Política FEM',
];

const MOTIVOS_NO_CONTACTO = [
  'No contesta-Se mensajeo wsp', 'Numero equivocado', 'Carta bajo puerta',
  'Celular suspendido-no existe', 'Celular apagado-Se mensajeo wsp', 'Política FEM',
];

const PRODUCTOS = [
  'REFRIGERADORA', 'COCINA', 'LAVADORA', 'CONGELADORA', 'TELEVISOR', 'EQUIPO SONIDO',
  'LAPTOP', 'IMPRESORA', 'TELEFONO CELULAR', 'MOTOCICLETA', 'MOTOTAXI', 'JUEGO MUEBLES',
  'JUEGO COMEDOR', 'MELAMINA', 'CAMA', 'COLCHON', 'CAMA + COLCHON', 'PEQUEÑOS ARTEFACTOS',
  'MOTO', 'MOTO CARGUERA',
];

// ── Catálogos Realzza (del formulario de campo) ──────────────────────────────
const RZ_TIPO_BASE = ['BBDD', 'KOMMO', 'TIENDA', 'REFERIDOS', 'BRILLA', 'BBDD KOMMO', 'RECURRENTES NO ASIGNADOS', 'MARKET PLACE', 'MARKET PLACE PRESUPUESTO', 'EFECTIVA', 'BBDD EFECTIVA', 'REDES SSENDA'];
const RZ_MEDIO = ['WHATSAPP', 'LLAMADA', 'MENSAJE DE TEXTO'];
const RZ_RESULTADO = ['INTERESADO', 'NO INTERESADO', 'NO ATENDIBLE', 'TERCERO RELACIONADO'];
const RZ_PRODUCTOS = ['REFRIGERADORA', 'COCINA', 'LAVADORA', 'CONGELADORA', 'TELEVISOR', 'EQUIPO SONIDO', 'LAPTOP', 'IMPRESORA', 'TELEFONO CELULAR', 'MOTOCICLETA', 'MOTOTAXI', 'MOTO CARGUERA', 'MOTO ELECTRICA', 'JUEGO MUEBLES', 'JUEGO COMEDOR', 'MELANIMA', 'CAMA', 'COLCHON', 'CAMA + COLCHON', 'PEQUEÑOS ARTEFACTOS'];
const RZ_MOTIVO_INTERES = ['VENTA DERIVADA PARA CIERRE A SEDE', 'CONSULTARÁ - AGENDAR PARA RESPUESTA (INTERNO)', 'VENTA NO CONCRETADA'];
const RZ_MOTIVO_AGENDAMIENTO = ['VISITARÁ TIENDA', 'ENVIARÁ CATALOGO', 'INTERÉS A FUTURO'];
const RZ_MOTIVO_NO_CIERRE = ['MUY CARO', 'FALTA DE STOCK O DISPONIBILIDAD DE PRODUCTO', 'DESISTIO DE LA COMPRA (CAMBIO DE OPINION EL TITULAR)', 'NO CALIFICA (PROBLEMAS CREDITICIOS O REQUISITOS)', 'INCONTACTABLE POSTERIOR AL INTERES (DEJO DE CONTESTAR)', 'FALTA DE INICIAL'];
const RZ_MOTIVO_NO_INTERES = ['ATENCIÓN POST VENTA', 'SERVICIO TÉCNICO NO ATENDIDO', 'YA COMPRÓ EN EL MES', 'PRECIO ALTO', 'NO EXPLICA - SIN RAZON', 'CORTA LLAMADA', 'FUERA DE ZONA'];
const RZ_MOTIVO_NO_ATENDIBLE = ['CAMBIO DE ZONA/DOMICILIO DE ATENCIÓN', 'MUERTE', 'RECHAZADO CRÉDITOS'];
const RZ_MOTIVOS_TERCERO = ['LE DEJARÁ MENSAJE - VOLVER A LLAMAR', 'SE OBTUVO NÚMERO DE TITULAR', 'NO DA INFORMACIÓN - NEGATIVA'];
const RZ_MOTIVO_NO_CONTACTO = ['NO CONTESTA', 'NÚMERO EQUIVOCADO', 'CELULAR SUPENDIDO - NO EXISTE', 'CELULAR APAGADO'];
// Motivos de tercero relacionado que llevan a agendar re-llamada (sección 10).
const RZ_TERCERO_CON_AGENDA = ['LE DEJARÁ MENSAJE - VOLVER A LLAMAR', 'SE OBTUVO NÚMERO DE TITULAR'];

// ── Catálogos Call Center (comparte varios con Realzza) ──────────────────────
const CALL_SEDES = ['Motupe', 'Olmos', 'Ferreñafe', 'Jayanca', 'Mochumi', 'Morrope', 'Lambayeque', 'Oyotun', 'Cayalti', 'Chongoyape', 'La Victoria', 'Realzza', 'KOMMO', 'MARKET PLACE'];
const CALL_TIPO_CLIENTE = ['DORMIDO', 'VIGENTE', 'NO VIGENTE', 'LOVER A', 'LOVER B', 'CANCELADO', 'REENGANCHE', 'NUEVO', 'BRILLA', 'EFECTIVA', 'SORTEO - LA VICTORIA', 'AFILIACIONES'];
const CALL_MEDIO = ['WHATSAPP', 'LLAMADA', 'MENSAJE DE TEXTO', 'INSTAGRAM', 'FACEBOOK', 'TIKTOK'];
const CALL_PRODUCTOS = ['REFRIGERADORA', 'VISICOOLER', 'COCINA', 'LAVADORA', 'CONGELADORA', 'TELEVISOR', 'EQUIPO SONIDO', 'LAPTOP', 'IMPRESORA', 'TELEFONO CELULAR', 'MOTOCICLETA', 'MOTOTAXI', 'JUEGO MUEBLES', 'JUEGO COMEDOR', 'MELANIMA', 'CAMA', 'COLCHON', 'CAMA + COLCHON', 'PEQUEÑOS ARTEFACTOS', 'MOTO CARGUERA'];
const CALL_MOTIVO_INTERES = ['VENTA DERIVADA PARA CIERRE A SEDE', 'VISITARÁ TIENDA', 'SE ENVIÓ A ASESOR VISITA A DOMICILIO', 'CONSULTARÁ - AGENDAR PARA RESPUESTA (INTERNO)', 'VENTA NO CONCRETADA'];
// Estos motivos de interés llevan a GESTIÓN DERIVACIÓN (fecha/hora/comentario).
const CALL_MOTIVO_DERIVACION = ['VENTA DERIVADA PARA CIERRE A SEDE', 'VISITARÁ TIENDA', 'SE ENVIÓ A ASESOR VISITA A DOMICILIO'];

type PasoCall =
  | 'callDni' | 'callCelular' | 'callSede' | 'callKommo' | 'callTipoCliente' | 'callEstado'
  | 'callNoContacto' | 'callMedioResultado' | 'callInteres' | 'callDerivacion' | 'callAgendamiento'
  | 'callNoConcretada' | 'callNoInteres' | 'callNoAtendible' | 'callTercero' | 'callTerceroAgenda' | 'callResumen';

interface CallModelo {
  asesor: string;
  dni_cliente: string;
  celular_gestionado: string;
  sede: string;
  kommo: string;
  tipo_cliente: string;
  estado_gestion: string;
  medio_primer_contacto: string;
  resultado_gestion: string;
  producto_interes: string;
  motivo_interes: string;
  motivo_agendamiento: string;
  fecha_interes_agendamiento: string; hora_interes_agendamiento: string; comentario_agendamiento: string;
  fecha_interes_derivacion: string; hora_interes_derivacion: string; comentario_derivacion: string;
  motivo_no_interes: string; comentario_no_interes: string;
  motivo_no_atendible: string; comentario_no_atendible: string;
  motivos_tercero_relacionado: string; fecha_rellamada: string; hora_rellamada: string; numero_titular_actual: string;
  motivo_no_contacto: string;
  motivo_no_cierre: string; comentario_venta_no_concretada: string;
}

type Paso =
  | 'dni' | 'sede' | 'asesor' | 'tipo' | 'resultado'
  | 'motivoContacto' | 'motivoNoContacto' | 'formulario' | 'detalle' | 'resumen'
  // Realzza:
  | 'rzDni' | 'rzCelular' | 'rzTipoBase' | 'rzEstado' | 'rzNoContacto'
  | 'rzMedioResultado' | 'rzInteres' | 'rzDerivacion' | 'rzAgendamiento'
  | 'rzNoConcretada' | 'rzNoInteres' | 'rzNoAtendible' | 'rzTercero' | 'rzTerceroAgenda' | 'rzResumen'
  // Call Center:
  | PasoCall;

interface RzModelo {
  asesor: string;
  dni_cliente: string;
  celular_gestionado: string;
  tipo_base: string;
  estado_gestion: string;
  medio_primer_contacto: string;
  resultado_gestion: string;
  producto_interes: string;
  motivo_interes: string;
  motivo_agendamiento: string;
  fecha_interes_agendamiento: string; hora_interes_agendamiento: string; comentario_agendamiento: string;
  fecha_interes_derivacion: string; hora_interes_derivacion: string; comentario_derivacion: string;
  motivo_no_interes: string; comentario_no_interes: string;
  motivo_no_atendible: string; comentario_no_atendible: string;
  motivos_tercero_relacionado: string; fecha_rellamada: string; hora_rellamada: string; numero_titular_actual: string;
  motivo_no_contacto: string;
  motivo_no_cierre: string; comentario_venta_no_concretada: string;
}

interface Modelo {
  dni_cliente: string;
  celular_gestionado: string;   // número al que realmente se llamó/gestionó (obligatorio, todas las gestiones)
  sede: string;                // nombre de la sede
  sedeKey: string;             // clave normalizada (para el CAP)
  asesor: string;
  tipo_gestion: string;
  resultado: string;
  motivo_contacto: string;
  motivo_no_contacto: string;
  fecha_compromiso: string;
  valor_venta: string | number;   // <input type=number> enlaza como número
  producto_interes: string;
  detalle_contacto: string;
  celular_actualizado: string;
  detalle_no_desea: string;
  detalle_politica_fem: string;
}

@Component({
  selector: 'app-registro-gestion',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, ...DX_COMMON_MODULES, AvisoHorarioComponent],
  templateUrl: './registro-gestion.component.html',
  styleUrls: ['./registro-gestion.component.css'],
})
export class RegistroGestionComponent implements OnInit {
  private auth = inject(AuthService);
  /** Tiendas Realzza: desde las 21:00 (Lima) no se registra (el servidor también lo bloquea). */
  get horaCerrada(): boolean { return fueraDeHorarioRegistro(this.auth.getUsuario()); }
  private sedeCfg = inject(SedeConfigService);
  private cap = inject(CapSedesService);
  private api = inject(RegistroGestionService);

  /** Atender un agendamiento desde Mi Panel: precarga al cliente y avisa al guardar. */
  @Input() agendamiento: AgendaPendiente | null = null;
  @Output() registrado = new EventEmitter<void>();
  /** Fuera de horario (21:00): el aviso pide cerrar la ventana de registro de Mi Panel. */
  @Output() cerrar = new EventEmitter<void>();

  readonly tipos = TIPOS_GESTION;
  readonly motivosContacto = MOTIVOS_CONTACTO;
  readonly motivosNoContacto = MOTIVOS_NO_CONTACTO;
  readonly productos = PRODUCTOS;

  // Catálogos Realzza expuestos al template
  readonly rzTipoBase = RZ_TIPO_BASE;
  readonly rzMedio = RZ_MEDIO;
  readonly rzResultado = RZ_RESULTADO;
  readonly rzProductos = RZ_PRODUCTOS;
  readonly rzMotivoInteres = RZ_MOTIVO_INTERES;
  readonly rzMotivoAgendamiento = RZ_MOTIVO_AGENDAMIENTO;
  readonly rzMotivoNoCierre = RZ_MOTIVO_NO_CIERRE;
  readonly rzMotivoNoInteres = RZ_MOTIVO_NO_INTERES;
  readonly rzMotivoNoAtendible = RZ_MOTIVO_NO_ATENDIBLE;
  readonly rzMotivosTercero = RZ_MOTIVOS_TERCERO;
  readonly rzMotivoNoContacto = RZ_MOTIVO_NO_CONTACTO;

  // Catálogos Call (comparte varios con Realzza)
  // Las sedes cerradas ya no se ofrecen para registrar (siguen en el histórico).
  readonly callSedes = CALL_SEDES.filter(s => sedeAbierta(s));
  readonly callTipoCliente = CALL_TIPO_CLIENTE;
  readonly callMedio = CALL_MEDIO;
  readonly callResultado = RZ_RESULTADO;
  readonly callProductos = CALL_PRODUCTOS;
  readonly callMotivoInteres = CALL_MOTIVO_INTERES;
  readonly callMotivoAgendamiento = RZ_MOTIVO_AGENDAMIENTO;
  readonly callMotivoNoCierre = RZ_MOTIVO_NO_CIERRE;
  readonly callMotivoNoInteres = RZ_MOTIVO_NO_INTERES;
  readonly callMotivoNoAtendible = RZ_MOTIVO_NO_ATENDIBLE;
  readonly callMotivosTercero = RZ_MOTIVOS_TERCERO;
  readonly callMotivoNoContacto = RZ_MOTIVO_NO_CONTACTO;

  sedes: { key: string; nombre: string }[] = [];
  asesores: string[] = [];
  cargandoAsesores = false;

  // Canal del formulario según el login: 'realzza', 'call' o 'sede' (piso, el actual).
  canal: 'sede' | 'realzza' | 'call' = 'sede';

  // Admin/supervisor (no vendedor): puede ELEGIR el canal y el asesor a nombre de quien registra.
  elegirCanal = false;
  readonly asesoresCall = ASESORES_CALL.map(a => a.nombre).sort();
  // Chiclayo/Piura/Lima: ambos salen del Maestro CAP (ya no hay lista hardcodeada).
  asesoresChiclayo: string[] = [];
  rzGestor = false;                 // gerente/supervisor de Piura/Lima: asesores de su CAP
  asesoresGestor: string[] = [];
  get asesoresRealzzaVista(): string[] { return this.rzGestor ? this.asesoresGestor : this.asesoresChiclayo; }
  // Admin / jefatura general: asesores de las 3 tiendas agrupados; la sede sale de la tienda del asesor.
  asesoresRz: AsesorRealzza[] = [];
  fuenteRz: DataSource | null = null;
  get rzAgrupado(): boolean { return this.elegirCanal && !this.rzGestor; }
  get rzSedeLabel(): string {
    if (this.rzAgrupado) {
      const a = this.asesoresRz.find(x => x.nombre === (this.rz.asesor || '').trim().toUpperCase());
      if (a) return a.sede;
    }
    return sedeRealzzaDeUsuario(this.auth.getUsuario());
  }
  get asesorActual(): string { return this.canal === 'call' ? this.call.asesor : this.rz.asesor; }

  modelo: Modelo = this.modeloVacio();
  rz: RzModelo = this.rzVacio();
  call: CallModelo = this.callVacio();
  pasoIndex = 0;
  guardando = false;
  guardado = false;
  error = '';
  sedeFija = false;   // true cuando la sede sale del login (no se pregunta)
  asesorFijo = false; // true cuando el asesor sale del login (vendedor de sede) → no se elige

  ngOnInit(): void {
    this.iniciar();
    if (this.agendamiento) this.precargar(this.agendamiento);
  }

  /** Datos del cliente del agendamiento; el estado y el resultado los pone el asesor. */
  private precargar(a: AgendaPendiente): void {
    const p = a.previo, cliente = { dni_cliente: a.dni, celular_gestionado: a.celular };
    if (this.canal === 'call') {
      Object.assign(this.call, cliente, { sede: p['sede'] || '', kommo: p['kommo'] || '', tipo_cliente: p['tipo_cliente'] || '' });
    } else {
      Object.assign(this.rz, cliente, { tipo_base: p['tipo_base'] || '' });
    }
  }

  private alGuardar(): void {
    this.guardando = false;
    if (this.agendamiento) this.registrado.emit();
    else this.guardado = true;
  }

  private iniciar(): void {
    this.sedes = this.sedeCfg.getSedesConGestionCall().filter(s => this.sedeCfg.sedeAbierta(s.key)).sort((a, b) => a.nombre.localeCompare(b.nombre));
    const u = this.auth.getUsuario();
    const key = this.sedeCfg.normalizar(u?.sede ?? '');
    const rol = (u?.rol || '').toString().toLowerCase();
    const canalU = (u?.canal || '').toString().toLowerCase();

    // El asesor de la gestión SIEMPRE sale del login (nombre canónico = vendedor,
    // con override de Brenda), no de `u.nombre` (que puede diferir/tener typos y por
    // eso Mi Panel no encontraba las gestiones de Brenda/Aurora).
    const asesor = asesorGestion(u);

    // El canal del vendedor se detecta por su `canal` (o sede) — igual que en KOMMO —,
    // no solo por la sede (p.ej. KAREN es Call con sede 'todas'). El admin sí elige.
    const ident = [(u?.nombre || ''), (u?.vendedor || '')].join(' ').toUpperCase();
    if (rol !== 'admin') {
      // BRENDA: hasta ago-2026 registraba como Call; desde sep-2026 pasa a Realzza
      // (mismo corte que su override en KOMMO / Mi Panel / Cierre). Solo ella.
      if (ident.includes('BERNAL BAZAN BRENDA') && new Date() < new Date(2026, 8, 1)) {
        this.canal = 'call';
        this.call.asesor = asesor;
        return;
      }
      // Realzza → solo formulario Realzza; el asesor sale del login (vendedor).
      // 'key' incluye 'realzzapiura'/'realzzalima' (tiendas nuevas), no solo 'realzza'.
      if (canalU === 'realzza' || key === 'realzza' || key.includes('realzza')) {
        this.canal = 'realzza';
        if (esGestorTiendaRealzza(u)) {
          // Gerente/supervisor de tienda: elige a sus asesores (CAP de su tienda).
          this.rzGestor = true;
          this.cap.vendedoresActivos(tiendaFijaRealzza(u)).then(l => this.asesoresGestor = l);
        } else {
          this.rz.asesor = asesor;
        }
        return;
      }
      // Call Center → solo formulario Call; el asesor sale del login.
      if (canalU === 'call' || key === 'call') {
        this.canal = 'call';
        this.call.asesor = asesor;
        return;
      }
      // Vendedor de SEDE → bloqueado al formulario Sede, a su propio nombre (igual que
      // Call/Realzza): no muestra tabs ni pregunta el asesor. (Call/Realzza ya retornaron
      // arriba, así que cualquier `vendedor` que llegue aquí es de sede.)
      if (rol === 'vendedor') {
        this.canal = 'sede';
        this.asesorFijo = true;
        this.cap.cargar();
        if (key && key !== 'todas' && this.sedes.some(s => s.key === key)) {
          this.sedeFija = true;
          this.seleccionarSede(this.sedes.find(x => x.key === key)!);   // ⚠ esto limpia modelo.asesor (parte síncrona)
        }
        // El asesor se fija DESPUÉS de seleccionarSede (que lo resetea a '').
        this.modelo.asesor = asesor || (u?.nombre || '').toString();
        return;
      }
    }

    // Admin/supervisor (o vendedor de sede sin canal Call/Realzza): asesores del CAP;
    // sede del login si es concreta. Puede ELEGIR el canal (Sede/Call/Realzza) y
    // registrar a nombre de un asesor.
    this.elegirCanal = true;
    this.canal = 'sede';
    this.cap.cargar();
    this.cap.vendedoresActivos('REALZZA CHICLAYO').then(l => this.asesoresChiclayo = l.slice().sort());
    cargarAsesoresRealzza(this.cap).then(l => { this.asesoresRz = l; this.fuenteRz = fuenteAgrupada(l); });
    if (key && key !== 'todas' && this.sedes.some(s => s.key === key)) {
      this.sedeFija = true;
      this.seleccionarSede(this.sedes.find(x => x.key === key)!);
    }
  }

  /** Cambia el canal manualmente (solo admin/supervisor) y reinicia el wizard. */
  setCanalManual(c: 'sede' | 'realzza' | 'call'): void {
    if (!this.elegirCanal || this.canal === c) return;
    this.canal = c;
    this.pasoIndex = 0;
    this.error = '';
    this.intento = false;
    this.modelo = this.modeloVacio();
    this.rz = this.rzVacio();
    this.call = this.callVacio();
  }

  // ── Flujo de pasos (dinámico según respuestas) ──
  get pasos(): Paso[] {
    if (this.canal === 'realzza') return this.pasosRealzza();
    if (this.canal === 'call') return this.pasosCall();
    // Si la sede es fija (del login) no se pregunta la sede; si el asesor es fijo
    // (vendedor de sede) tampoco se pregunta el asesor.
    let p: Paso[] = this.sedeFija
      ? ['dni', 'asesor', 'tipo', 'resultado']
      : ['dni', 'sede', 'asesor', 'tipo', 'resultado'];
    if (this.asesorFijo) p = p.filter(s => s !== 'asesor');
    if (this.modelo.resultado === 'CONTACTO') {
      p.push('motivoContacto');
      if (MOTIVOS_CONTACTO_FORM.includes(this.modelo.motivo_contacto)) p.push('formulario');
      else if (MOTIVOS_CONTACTO_DETALLE.includes(this.modelo.motivo_contacto)) p.push('detalle');
    } else if (this.modelo.resultado === 'NO CONTACTO') {
      p.push('motivoNoContacto');
    }
    p.push('resumen');
    return p;
  }
  get pasoActual(): Paso { return this.pasos[this.pasoIndex]; }
  get totalPasos(): number { return this.pasos.length; }
  get esUltimo(): boolean { return this.pasoIndex === this.pasos.length - 1; }

  // ── Flujo Realzza (ramificación del formulario de campo) ──
  private pasosRealzza(): Paso[] {
    const p: Paso[] = ['rzDni', 'rzCelular', 'rzTipoBase', 'rzEstado'];
    const m = this.rz;
    if (m.estado_gestion === 'NO CONTACTO') {
      p.push('rzNoContacto');
    } else if (m.estado_gestion === 'CONTACTO') {
      p.push('rzMedioResultado');
      if (m.resultado_gestion === 'INTERESADO') {
        p.push('rzInteres');
        if (m.motivo_interes === 'VENTA DERIVADA PARA CIERRE A SEDE') p.push('rzDerivacion');
        else if (m.motivo_interes === 'CONSULTARÁ - AGENDAR PARA RESPUESTA (INTERNO)') p.push('rzAgendamiento');
        else if (m.motivo_interes === 'VENTA NO CONCRETADA') p.push('rzNoConcretada');
      } else if (m.resultado_gestion === 'NO INTERESADO') p.push('rzNoInteres');
      else if (m.resultado_gestion === 'NO ATENDIBLE') p.push('rzNoAtendible');
      else if (m.resultado_gestion === 'TERCERO RELACIONADO') {
        p.push('rzTercero');
        if (RZ_TERCERO_CON_AGENDA.includes(m.motivos_tercero_relacionado)) p.push('rzTerceroAgenda');
      }
    }
    p.push('rzResumen');
    return p;
  }

  // Reset en cascada al cambiar decisiones Realzza.
  onRzEstadoChange(): void {
    this.rz.medio_primer_contacto = ''; this.rz.resultado_gestion = ''; this.rz.motivo_no_contacto = '';
    this.limpiarRzContacto();
  }
  onRzResultadoChange(): void { this.limpiarRzContacto(); }
  onRzMotivoInteresChange(): void { this.limpiarRzMotivoInteres(); }
  onRzTerceroChange(): void { this.rz.fecha_rellamada = ''; this.rz.hora_rellamada = ''; this.rz.numero_titular_actual = ''; }

  private limpiarRzContacto(): void {
    this.rz.producto_interes = ''; this.rz.motivo_interes = '';
    this.rz.motivo_no_interes = ''; this.rz.comentario_no_interes = '';
    this.rz.motivo_no_atendible = ''; this.rz.comentario_no_atendible = '';
    this.rz.motivos_tercero_relacionado = '';
    this.limpiarRzMotivoInteres();
    this.onRzTerceroChange();
  }
  private limpiarRzMotivoInteres(): void {
    this.rz.motivo_agendamiento = '';
    this.rz.fecha_interes_agendamiento = ''; this.rz.hora_interes_agendamiento = ''; this.rz.comentario_agendamiento = '';
    this.rz.fecha_interes_derivacion = ''; this.rz.hora_interes_derivacion = ''; this.rz.comentario_derivacion = '';
    this.rz.motivo_no_cierre = ''; this.rz.comentario_venta_no_concretada = '';
  }

  private pasoValidoRz(): boolean {
    const m = this.rz;
    switch (this.pasoActual) {
      case 'rzDni': return /^\d{8}$/.test(m.dni_cliente);
      case 'rzCelular': return /^\d{9}$/.test(m.celular_gestionado);
      case 'rzTipoBase': return !!m.tipo_base;
      case 'rzEstado': return !!m.estado_gestion;
      case 'rzNoContacto': return !!m.motivo_no_contacto;
      case 'rzMedioResultado': return !!m.medio_primer_contacto && !!m.resultado_gestion;
      case 'rzInteres': return !!m.producto_interes && !!m.motivo_interes;
      case 'rzDerivacion': return !!m.fecha_interes_derivacion && !!m.hora_interes_derivacion && m.comentario_derivacion.trim().length > 0;
      case 'rzAgendamiento': return !!m.motivo_agendamiento && !!m.fecha_interes_agendamiento && !!m.hora_interes_agendamiento && m.comentario_agendamiento.trim().length > 0;
      case 'rzNoConcretada': return !!m.motivo_no_cierre && m.comentario_venta_no_concretada.trim().length > 0;
      case 'rzNoInteres': return !!m.motivo_no_interes && m.comentario_no_interes.trim().length > 0;
      case 'rzNoAtendible': return !!m.motivo_no_atendible && m.comentario_no_atendible.trim().length > 0;
      case 'rzTercero': return !!m.motivos_tercero_relacionado;
      case 'rzTerceroAgenda': return !!m.fecha_rellamada && !!m.hora_rellamada && /^\d{9}$/.test(m.numero_titular_actual);
      case 'rzResumen': return true;
      default: return true;
    }
  }

  rzDniInvalido(): boolean { const d = this.rz.dni_cliente ?? ''; return d.length > 0 && !/^\d{8}$/.test(d); }
  rzCelInvalido(): boolean { const c = this.rz.celular_gestionado ?? ''; return c.length > 0 && !/^\d{9}$/.test(c); }
  rzTitularInvalido(): boolean { const c = this.rz.numero_titular_actual ?? ''; return c.length > 0 && !/^\d{9}$/.test(c); }

  // ── Flujo Call Center (ramificación del formulario de call) ──
  private pasosCall(): Paso[] {
    const p: Paso[] = ['callDni', 'callCelular', 'callSede', 'callKommo', 'callTipoCliente', 'callEstado'];
    const m = this.call;
    if (m.estado_gestion === 'NO CONTACTO') {
      p.push('callNoContacto');
    } else if (m.estado_gestion === 'CONTACTO') {
      p.push('callMedioResultado');
      if (m.resultado_gestion === 'INTERESADO') {
        p.push('callInteres');
        if (CALL_MOTIVO_DERIVACION.includes(m.motivo_interes)) p.push('callDerivacion');
        else if (m.motivo_interes === 'CONSULTARÁ - AGENDAR PARA RESPUESTA (INTERNO)') p.push('callAgendamiento');
        else if (m.motivo_interes === 'VENTA NO CONCRETADA') p.push('callNoConcretada');
      } else if (m.resultado_gestion === 'NO INTERESADO') p.push('callNoInteres');
      else if (m.resultado_gestion === 'NO ATENDIBLE') p.push('callNoAtendible');
      else if (m.resultado_gestion === 'TERCERO RELACIONADO') {
        p.push('callTercero');
        if (RZ_TERCERO_CON_AGENDA.includes(m.motivos_tercero_relacionado)) p.push('callTerceroAgenda');
      }
    }
    p.push('callResumen');
    return p;
  }

  onCallEstadoChange(): void {
    this.call.medio_primer_contacto = ''; this.call.resultado_gestion = ''; this.call.motivo_no_contacto = '';
    this.limpiarCallContacto();
  }
  onCallResultadoChange(): void { this.limpiarCallContacto(); }
  onCallMotivoInteresChange(): void { this.limpiarCallMotivoInteres(); }
  onCallTerceroChange(): void { this.call.fecha_rellamada = ''; this.call.hora_rellamada = ''; this.call.numero_titular_actual = ''; }

  private limpiarCallContacto(): void {
    this.call.producto_interes = ''; this.call.motivo_interes = '';
    this.call.motivo_no_interes = ''; this.call.comentario_no_interes = '';
    this.call.motivo_no_atendible = ''; this.call.comentario_no_atendible = '';
    this.call.motivos_tercero_relacionado = '';
    this.limpiarCallMotivoInteres();
    this.onCallTerceroChange();
  }
  private limpiarCallMotivoInteres(): void {
    this.call.motivo_agendamiento = '';
    this.call.fecha_interes_agendamiento = ''; this.call.hora_interes_agendamiento = ''; this.call.comentario_agendamiento = '';
    this.call.fecha_interes_derivacion = ''; this.call.hora_interes_derivacion = ''; this.call.comentario_derivacion = '';
    this.call.motivo_no_cierre = ''; this.call.comentario_venta_no_concretada = '';
  }

  private pasoValidoCall(): boolean {
    const m = this.call;
    switch (this.pasoActual) {
      case 'callDni': return /^\d{8}$/.test(m.dni_cliente);
      case 'callCelular': return /^\d{9}$/.test(m.celular_gestionado);
      case 'callSede': return !!m.sede;
      case 'callKommo': return !!m.kommo;
      case 'callTipoCliente': return !!m.tipo_cliente;
      case 'callEstado': return !!m.estado_gestion;
      case 'callNoContacto': return !!m.motivo_no_contacto;
      case 'callMedioResultado': return !!m.medio_primer_contacto && !!m.resultado_gestion;
      case 'callInteres': return !!m.producto_interes && !!m.motivo_interes;
      case 'callDerivacion': return !!m.fecha_interes_derivacion && !!m.hora_interes_derivacion && m.comentario_derivacion.trim().length > 0;
      case 'callAgendamiento': return !!m.motivo_agendamiento && !!m.fecha_interes_agendamiento && !!m.hora_interes_agendamiento && m.comentario_agendamiento.trim().length > 0;
      case 'callNoConcretada': return !!m.motivo_no_cierre && m.comentario_venta_no_concretada.trim().length > 0;
      case 'callNoInteres': return !!m.motivo_no_interes && m.comentario_no_interes.trim().length > 0;
      case 'callNoAtendible': return !!m.motivo_no_atendible && m.comentario_no_atendible.trim().length > 0;
      case 'callTercero': return !!m.motivos_tercero_relacionado;
      case 'callTerceroAgenda': return !!m.fecha_rellamada && !!m.hora_rellamada && /^\d{9}$/.test(m.numero_titular_actual);
      case 'callResumen': return true;
      default: return true;
    }
  }

  callDniInvalido(): boolean { const d = this.call.dni_cliente ?? ''; return d.length > 0 && !/^\d{8}$/.test(d); }
  callCelInvalido(): boolean { const c = this.call.celular_gestionado ?? ''; return c.length > 0 && !/^\d{9}$/.test(c); }
  callTitularInvalido(): boolean { const c = this.call.numero_titular_actual ?? ''; return c.length > 0 && !/^\d{9}$/.test(c); }

  // ── Selección de sede → cargar asesores activos del CAP ──
  async seleccionarSede(s: { key: string; nombre: string }): Promise<void> {
    this.modelo.sede = s.nombre;
    this.modelo.sedeKey = s.key;
    this.modelo.asesor = '';
    this.cargandoAsesores = true;
    try {
      this.asesores = await this.cap.vendedoresActivos(s.key);
    } finally {
      this.cargandoAsesores = false;
    }
  }

  // Reset de campos aguas abajo cuando cambia una decisión.
  onResultadoChange(): void {
    this.modelo.motivo_contacto = '';
    this.modelo.motivo_no_contacto = '';
    this.limpiarCondicionales();
  }
  onMotivoContactoChange(): void { this.limpiarCondicionales(); }
  onMotivoNoContactoChange(): void { this.limpiarCondicionales(); }
  private limpiarCondicionales(): void {
    this.modelo.fecha_compromiso = '';
    this.modelo.valor_venta = '';
    this.modelo.producto_interes = '';
    this.modelo.detalle_contacto = '';
    this.modelo.celular_actualizado = '';
    this.modelo.detalle_no_desea = '';
    this.modelo.detalle_politica_fem = '';
  }

  // ── Sanitizado y validación ──
  /** Deja solo dígitos y recorta al máximo indicado (para DNI/celular). */
  soloNum(v: string, max: number): string {
    this.intento = true;   // el usuario ya escribió → habilita el marcado en rojo
    return (v ?? '').toString().replace(/\D/g, '').slice(0, max);
  }
  dniInvalido(): boolean {
    const d = (this.modelo.dni_cliente ?? '').toString();
    return d.length > 0 && !/^\d{8}$/.test(d);
  }
  celularInvalido(): boolean {
    const c = (this.modelo.celular_actualizado ?? '').toString();
    return c.length > 0 && !/^\d{9}$/.test(c);
  }
  /** Celular Gestionado: obligatorio en TODA gestión (a diferencia de "Celular actualizado",
   *  que solo aplica cuando el motivo de contacto cae en la categoría "detalle"). */
  celularGestionadoInvalido(): boolean {
    const c = (this.modelo.celular_gestionado ?? '').toString();
    return c.length > 0 && !/^\d{9}$/.test(c);
  }

  // ── Marcado en rojo del campo inválido + pista del primer faltante ──
  // El rojo aparece solo tras la 1ª interacción (`intento`) para no abrir el form todo en rojo.
  intento = false;
  touched(): void { this.intento = true; }
  private d8(v: string): boolean { return /^\d{8}$/.test(v || ''); }
  private d9(v: string): boolean { return /^\d{9}$/.test(v || ''); }
  private t(v: any): boolean { return `${v ?? ''}`.trim().length > 0; }
  // "Bad" = no cumple el mínimo (vacío o formato incorrecto) → para el borde rojo.
  get sDniBad(): boolean { return !this.d8(this.modelo.dni_cliente); }
  get sCelGestBad(): boolean { return !this.d9(this.modelo.celular_gestionado); }
  get rzDniBad(): boolean { return !this.d8(this.rz.dni_cliente); }
  get rzCelBad(): boolean { return !this.d9(this.rz.celular_gestionado); }
  get callDniBad(): boolean { return !this.d8(this.call.dni_cliente); }
  get callCelBad(): boolean { return !this.d9(this.call.celular_gestionado); }

  /** Primer campo faltante del canal activo (mismo orden que formOk) para la pista. */
  get primerError(): string {
    if (this.faltaAsesor) return 'Selecciona el asesor.';
    if (this.canal === 'realzza') {
      const m = this.rz;
      if (!this.d8(m.dni_cliente)) return 'El DNI debe tener 8 dígitos.';
      if (!this.d9(m.celular_gestionado)) return 'El celular debe tener 9 dígitos.';
      if (!m.tipo_base) return 'Selecciona el tipo de base.';
      if (!m.estado_gestion) return 'Selecciona el estado de gestión.';
      if (this.rzNoCont) return m.motivo_no_contacto ? '' : 'Indica el motivo de no contacto.';
      if (!m.medio_primer_contacto) return 'Selecciona el medio de primer contacto.';
      if (!m.resultado_gestion) return 'Selecciona el resultado de gestión.';
      if (this.rzInteres) {
        if (!m.producto_interes) return 'Selecciona el producto de interés.';
        if (!m.motivo_interes) return 'Selecciona el motivo de interés.';
        if (this.rzDeriv && !(m.fecha_interes_derivacion && m.hora_interes_derivacion && this.t(m.comentario_derivacion))) return 'Completa los datos de la derivación.';
        if (this.rzAgend && !(m.motivo_agendamiento && m.fecha_interes_agendamiento && m.hora_interes_agendamiento && this.t(m.comentario_agendamiento))) return 'Completa los datos del agendamiento.';
        if (this.rzNoConcret && !(m.motivo_no_cierre && this.t(m.comentario_venta_no_concretada))) return 'Completa el motivo de no cierre y el comentario.';
        return '';
      }
      if (this.rzNoInt && !(m.motivo_no_interes && this.t(m.comentario_no_interes))) return 'Completa el motivo de no interés y el comentario.';
      if (this.rzNoAtend && !(m.motivo_no_atendible && this.t(m.comentario_no_atendible))) return 'Completa el motivo de no atendible y el comentario.';
      if (this.rzTerc) {
        if (!m.motivos_tercero_relacionado) return 'Selecciona el motivo del tercero relacionado.';
        if (this.rzTercAgenda && !(m.fecha_rellamada && m.hora_rellamada && this.d9(m.numero_titular_actual))) return 'Completa la re-llamada y el número del titular.';
      }
      return '';
    }
    if (this.canal === 'call') {
      const m = this.call;
      if (!this.d8(m.dni_cliente)) return 'El DNI debe tener 8 dígitos.';
      if (!this.d9(m.celular_gestionado)) return 'El celular debe tener 9 dígitos.';
      if (!m.sede) return 'Selecciona la sede.';
      if (!m.kommo) return 'Indica si es KOMMO (SI/NO).';
      if (!m.tipo_cliente) return 'Selecciona el tipo de cliente.';
      if (!m.estado_gestion) return 'Selecciona el estado de gestión.';
      if (this.cNoCont) return m.motivo_no_contacto ? '' : 'Indica el motivo de no contacto.';
      if (!m.medio_primer_contacto) return 'Selecciona el medio de primer contacto.';
      if (!m.resultado_gestion) return 'Selecciona el resultado de gestión.';
      if (this.cInteres) {
        if (!m.producto_interes) return 'Selecciona el producto de interés.';
        if (!m.motivo_interes) return 'Selecciona el motivo de interés.';
        if (this.cDeriv && !(m.fecha_interes_derivacion && m.hora_interes_derivacion && this.t(m.comentario_derivacion))) return 'Completa los datos de la derivación.';
        if (this.cAgend && !(m.motivo_agendamiento && m.fecha_interes_agendamiento && m.hora_interes_agendamiento && this.t(m.comentario_agendamiento))) return 'Completa los datos del agendamiento.';
        if (this.cNoConcret && !(m.motivo_no_cierre && this.t(m.comentario_venta_no_concretada))) return 'Completa el motivo de no cierre y el comentario.';
        return '';
      }
      if (this.cNoInt && !(m.motivo_no_interes && this.t(m.comentario_no_interes))) return 'Completa el motivo de no interés y el comentario.';
      if (this.cNoAtend && !(m.motivo_no_atendible && this.t(m.comentario_no_atendible))) return 'Completa el motivo de no atendible y el comentario.';
      if (this.cTerc) {
        if (!m.motivos_tercero_relacionado) return 'Selecciona el motivo del tercero relacionado.';
        if (this.cTercAgenda && !(m.fecha_rellamada && m.hora_rellamada && this.d9(m.numero_titular_actual))) return 'Completa la re-llamada y el número del titular.';
      }
      return '';
    }
    const m = this.modelo;
    if (!this.d8(m.dni_cliente)) return 'El DNI debe tener 8 dígitos.';
    if (!this.d9(m.celular_gestionado)) return 'El celular gestionado debe tener 9 dígitos.';
    if (!m.sede) return 'Selecciona la sede.';
    if (!m.asesor) return 'Selecciona el asesor.';
    if (!m.tipo_gestion) return 'Selecciona el tipo de gestión.';
    if (!m.resultado) return 'Selecciona el resultado.';
    if (this.sNoContacto) {
      if (!m.motivo_no_contacto) return 'Indica el motivo de no contacto.';
      if (this.sPoliticaFem && !this.t(m.detalle_politica_fem)) return 'Completa el detalle (comentario) de "Política FEM".';
      return '';
    }
    if (this.sMotivoContacto) {
      if (!m.motivo_contacto) return 'Selecciona el motivo de contacto.';
      if (this.sFormulario && !(m.fecha_compromiso && this.t(m.valor_venta) && m.producto_interes)) return 'Completa fecha, valor y producto de interés.';
      if (this.sDetalle && !(this.t(m.detalle_contacto) && this.d9(m.celular_actualizado))) return 'Completa el detalle y el celular actualizado (9 dígitos).';
      if (this.sNoDesea && !this.t(m.detalle_no_desea)) return 'Completa el detalle (comentario) de "No desea -sin razón".';
      if (this.sPoliticaFem && !this.t(m.detalle_politica_fem)) return 'Completa el detalle (comentario) de "Política FEM".';
      return '';
    }
    return '';
  }

  pasoValido(): boolean {
    if (this.canal === 'realzza') return this.pasoValidoRz();
    if (this.canal === 'call') return this.pasoValidoCall();
    const m = this.modelo;
    switch (this.pasoActual) {
      case 'dni': return /^\d{8}$/.test((m.dni_cliente ?? '').toString());
      case 'sede': return !!m.sede;
      case 'asesor': return !!m.asesor;
      case 'tipo': return !!m.tipo_gestion;
      case 'resultado': return !!m.resultado;
      case 'motivoContacto': return !!m.motivo_contacto;
      case 'motivoNoContacto': return !!m.motivo_no_contacto;
      case 'formulario': return !!m.fecha_compromiso && `${m.valor_venta ?? ''}`.trim().length > 0 && !!m.producto_interes;
      case 'detalle': return m.detalle_contacto.trim().length > 0 && /^\d{9}$/.test((m.celular_actualizado ?? '').toString());
      case 'resumen': return (!this.sNoDesea || m.detalle_no_desea.trim().length > 0) && (!this.sPoliticaFem || m.detalle_politica_fem.trim().length > 0);
      default: return true;
    }
  }

  /** Admin/supervisor: falta elegir el asesor a nombre de quien se registra (Call/Realzza). */
  get faltaAsesor(): boolean {
    return (this.elegirCanal || this.rzGestor) && this.canal !== 'sede' && !this.asesorActual;
  }

  // ══ Visibilidad de secciones (formulario de UNA PÁGINA) ══
  // Sede
  get sMotivoContacto(): boolean { return this.modelo.resultado === 'CONTACTO'; }
  get sFormulario(): boolean { return MOTIVOS_CONTACTO_FORM.includes(this.modelo.motivo_contacto); }
  get sDetalle(): boolean { return MOTIVOS_CONTACTO_DETALLE.includes(this.modelo.motivo_contacto); }
  get sNoDesea(): boolean { return this.modelo.motivo_contacto === 'No desea -sin razón'; }
  // "Política FEM" existe como motivo tanto de contacto como de no contacto.
  get sPoliticaFem(): boolean { return this.modelo.motivo_contacto === 'Política FEM' || this.modelo.motivo_no_contacto === 'Política FEM'; }
  get sNoContacto(): boolean { return this.modelo.resultado === 'NO CONTACTO'; }
  // Realzza
  get rzNoCont(): boolean { return this.rz.estado_gestion === 'NO CONTACTO'; }
  get rzCont(): boolean { return this.rz.estado_gestion === 'CONTACTO'; }
  get rzInteres(): boolean { return this.rzCont && this.rz.resultado_gestion === 'INTERESADO'; }
  get rzDeriv(): boolean { return this.rzInteres && this.rz.motivo_interes === 'VENTA DERIVADA PARA CIERRE A SEDE'; }
  get rzAgend(): boolean { return this.rzInteres && this.rz.motivo_interes === 'CONSULTARÁ - AGENDAR PARA RESPUESTA (INTERNO)'; }
  get rzNoConcret(): boolean { return this.rzInteres && this.rz.motivo_interes === 'VENTA NO CONCRETADA'; }
  get rzNoInt(): boolean { return this.rzCont && this.rz.resultado_gestion === 'NO INTERESADO'; }
  get rzNoAtend(): boolean { return this.rzCont && this.rz.resultado_gestion === 'NO ATENDIBLE'; }
  get rzTerc(): boolean { return this.rzCont && this.rz.resultado_gestion === 'TERCERO RELACIONADO'; }
  get rzTercAgenda(): boolean { return this.rzTerc && RZ_TERCERO_CON_AGENDA.includes(this.rz.motivos_tercero_relacionado); }
  // Call
  get cNoCont(): boolean { return this.call.estado_gestion === 'NO CONTACTO'; }
  get cCont(): boolean { return this.call.estado_gestion === 'CONTACTO'; }
  get cInteres(): boolean { return this.cCont && this.call.resultado_gestion === 'INTERESADO'; }
  get cDeriv(): boolean { return this.cInteres && CALL_MOTIVO_DERIVACION.includes(this.call.motivo_interes); }
  get cAgend(): boolean { return this.cInteres && this.call.motivo_interes === 'CONSULTARÁ - AGENDAR PARA RESPUESTA (INTERNO)'; }
  get cNoConcret(): boolean { return this.cInteres && this.call.motivo_interes === 'VENTA NO CONCRETADA'; }
  get cNoInt(): boolean { return this.cCont && this.call.resultado_gestion === 'NO INTERESADO'; }
  get cNoAtend(): boolean { return this.cCont && this.call.resultado_gestion === 'NO ATENDIBLE'; }
  get cTerc(): boolean { return this.cCont && this.call.resultado_gestion === 'TERCERO RELACIONADO'; }
  get cTercAgenda(): boolean { return this.cTerc && RZ_TERCERO_CON_AGENDA.includes(this.call.motivos_tercero_relacionado); }

  // Validación total del formulario de una página.
  get formOk(): boolean {
    if (this.faltaAsesor) return false;
    const d8 = (v: string) => /^\d{8}$/.test(v || '');
    const d9 = (v: string) => /^\d{9}$/.test(v || '');
    const t = (v: any) => `${v ?? ''}`.trim().length > 0;
    if (this.canal === 'realzza') {
      const m = this.rz;
      if (!d8(m.dni_cliente) || !d9(m.celular_gestionado) || !m.tipo_base || !m.estado_gestion) return false;
      if (this.rzNoCont) return !!m.motivo_no_contacto;
      if (!m.medio_primer_contacto || !m.resultado_gestion) return false;
      if (this.rzInteres) {
        if (!m.producto_interes || !m.motivo_interes) return false;
        if (this.rzDeriv) return !!m.fecha_interes_derivacion && !!m.hora_interes_derivacion && t(m.comentario_derivacion);
        if (this.rzAgend) return !!m.motivo_agendamiento && !!m.fecha_interes_agendamiento && !!m.hora_interes_agendamiento && t(m.comentario_agendamiento);
        if (this.rzNoConcret) return !!m.motivo_no_cierre && t(m.comentario_venta_no_concretada);
        return true;
      }
      if (this.rzNoInt) return !!m.motivo_no_interes && t(m.comentario_no_interes);
      if (this.rzNoAtend) return !!m.motivo_no_atendible && t(m.comentario_no_atendible);
      if (this.rzTerc) { if (!m.motivos_tercero_relacionado) return false; return this.rzTercAgenda ? (!!m.fecha_rellamada && !!m.hora_rellamada && d9(m.numero_titular_actual)) : true; }
      return true;
    }
    if (this.canal === 'call') {
      const m = this.call;
      if (!d8(m.dni_cliente) || !d9(m.celular_gestionado) || !m.sede || !m.kommo || !m.tipo_cliente || !m.estado_gestion) return false;
      if (this.cNoCont) return !!m.motivo_no_contacto;
      if (!m.medio_primer_contacto || !m.resultado_gestion) return false;
      if (this.cInteres) {
        if (!m.producto_interes || !m.motivo_interes) return false;
        if (this.cDeriv) return !!m.fecha_interes_derivacion && !!m.hora_interes_derivacion && t(m.comentario_derivacion);
        if (this.cAgend) return !!m.motivo_agendamiento && !!m.fecha_interes_agendamiento && !!m.hora_interes_agendamiento && t(m.comentario_agendamiento);
        if (this.cNoConcret) return !!m.motivo_no_cierre && t(m.comentario_venta_no_concretada);
        return true;
      }
      if (this.cNoInt) return !!m.motivo_no_interes && t(m.comentario_no_interes);
      if (this.cNoAtend) return !!m.motivo_no_atendible && t(m.comentario_no_atendible);
      if (this.cTerc) { if (!m.motivos_tercero_relacionado) return false; return this.cTercAgenda ? (!!m.fecha_rellamada && !!m.hora_rellamada && d9(m.numero_titular_actual)) : true; }
      return true;
    }
    const m = this.modelo;
    if (!d8(m.dni_cliente) || !d9(m.celular_gestionado) || !m.sede || !m.asesor || !m.tipo_gestion || !m.resultado) return false;
    if (this.sNoContacto) {
      if (!m.motivo_no_contacto) return false;
      if (this.sPoliticaFem) return t(m.detalle_politica_fem);
      return true;
    }
    if (this.sMotivoContacto) {
      if (!m.motivo_contacto) return false;
      if (this.sFormulario) return !!m.fecha_compromiso && t(m.valor_venta) && !!m.producto_interes;
      if (this.sDetalle) return t(m.detalle_contacto) && d9(m.celular_actualizado);
      if (this.sNoDesea) return t(m.detalle_no_desea);
      if (this.sPoliticaFem) return t(m.detalle_politica_fem);
      return true;
    }
    return false;
  }

  siguiente(): void {
    if (this.faltaAsesor) { this.error = 'Selecciona el asesor.'; return; }
    if (!this.pasoValido()) { this.error = 'Completa este paso para continuar.'; return; }
    this.error = '';
    if (this.pasoIndex < this.pasos.length - 1) this.pasoIndex++;
  }
  atras(): void {
    this.error = '';
    if (this.pasoIndex > 0) this.pasoIndex--;
  }

  // ── Guardar ──
  async guardar(): Promise<void> {
    if (this.horaCerrada) { this.error = MSG_FUERA_DE_HORARIO; return; }
    if (this.faltaAsesor) { this.error = 'Selecciona el asesor.'; return; }
    if (this.canal === 'realzza') { this.guardarRealzza(); return; }
    if (this.canal === 'call') { this.guardarCall(); return; }
    this.guardando = true;
    this.error = '';
    const m = this.modelo;
    const payload: GestionPayload = {
      registrado_por: this.auth.getUsuario()?.nombre ?? '',
      dni_cliente: m.dni_cliente.trim(),
      celular_gestionado: m.celular_gestionado.trim(),
      sede: m.sede,
      asesor: m.asesor,
      tipo_gestion: m.tipo_gestion,
      resultado: m.resultado,
      motivo_contacto: m.resultado === 'CONTACTO' ? m.motivo_contacto : '',
      motivo_no_contacto: m.resultado === 'NO CONTACTO' ? m.motivo_no_contacto : '',
      fecha_compromiso: m.fecha_compromiso || '',
      valor_venta: m.valor_venta || '',
      producto_interes: m.producto_interes || '',
      detalle_contacto: m.detalle_contacto || '',
      celular_actualizado: m.celular_actualizado || '',
      detalle_no_desea: m.detalle_no_desea || '',
      detalle_politica_fem: m.detalle_politica_fem || '',
    };
    this.api.registrar(payload).subscribe({
      next: () => this.alGuardar(),
      error: (e) => { this.guardando = false; this.error = e?.error?.fueraDeHorario ? MSG_FUERA_DE_HORARIO : 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.'; },
    });
  }

  // Guarda la gestión Realzza (POST /gestion-realzza).
  private guardarRealzza(): void {
    this.guardando = true;
    this.error = '';
    const m = this.rz;
    const payload: GestionRealzzaPayload = {
      asesor_realzza: m.asesor,
      dni_cliente: m.dni_cliente.trim(),
      estado_gestion: m.estado_gestion,
      // 'REALZZA PIURA'/'REALZZA LIMA' si el que registra es de esa sede; 'REALZZA' (como
      // siempre) para Chiclayo — mismo criterio que el asesor, tomado del login.
      sede: this.rzSedeLabel,   // admin: la tienda del asesor elegido
      tipo_base: m.tipo_base,
      celular_gestionado: m.celular_gestionado,
      medio_primer_contacto: m.medio_primer_contacto,
      resultado_gestion: m.resultado_gestion,
      producto_interes: m.producto_interes,
      motivo_interes: m.motivo_interes,
      motivo_agendamiento: m.motivo_agendamiento,
      fecha_interes_agendamiento: this.aFechaDMY(m.fecha_interes_agendamiento),
      hora_interes_agendamiento: m.hora_interes_agendamiento,
      comentario_agendamiento: m.comentario_agendamiento,
      fecha_interes_derivacion: this.aFechaDMY(m.fecha_interes_derivacion),
      hora_interes_derivacion: m.hora_interes_derivacion,
      comentario_derivacion: m.comentario_derivacion,
      motivo_no_interes: m.motivo_no_interes,
      comentario_no_interes: m.comentario_no_interes,
      motivo_no_atendible: m.motivo_no_atendible,
      comentario_no_atendible: m.comentario_no_atendible,
      motivos_tercero_relacionado: m.motivos_tercero_relacionado,
      fecha_rellamada: this.aFechaDMY(m.fecha_rellamada),
      hora_rellamada: m.hora_rellamada,
      numero_titular_actual: m.numero_titular_actual,
      motivo_no_contacto: m.motivo_no_contacto,
      motivo_no_cierre: m.motivo_no_cierre,
      comentario_venta_no_concretada: m.comentario_venta_no_concretada,
    };
    this.api.registrarRealzza(payload).subscribe({
      next: () => this.alGuardar(),
      error: (e) => { this.guardando = false; this.error = e?.error?.fueraDeHorario ? MSG_FUERA_DE_HORARIO : 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.'; },
    });
  }

  // 'yyyy-mm-dd' (input date) → 'd/m/yyyy' (formato de la hoja, que leen los otros módulos).
  private aFechaDMY(v: string): string {
    if (!v) return '';
    const [y, mo, d] = v.split('-');
    if (!y || !mo || !d) return v;
    return `${+d}/${+mo}/${y}`;
  }

  // Guarda la gestión Call Center (POST /gestion-call).
  private guardarCall(): void {
    this.guardando = true;
    this.error = '';
    const m = this.call;
    const payload: GestionCallPayload = {
      asesor_contact: m.asesor,
      dni_cliente: m.dni_cliente.trim(),
      estado_gestion: m.estado_gestion,
      sede: m.sede,
      kommo: m.kommo,
      tipo_cliente: m.tipo_cliente,
      celular_gestionado: m.celular_gestionado,
      medio_primer_contacto: m.medio_primer_contacto,
      resultado_gestion: m.resultado_gestion,
      producto_interes: m.producto_interes,
      motivo_interes: m.motivo_interes,
      motivo_agendamiento: m.motivo_agendamiento,
      fecha_interes_agendamiento: this.aFechaDMY(m.fecha_interes_agendamiento),
      hora_interes_agendamiento: m.hora_interes_agendamiento,
      comentario_agendamiento: m.comentario_agendamiento,
      fecha_interes_derivacion: this.aFechaDMY(m.fecha_interes_derivacion),
      hora_interes_derivacion: m.hora_interes_derivacion,
      comentario_derivacion: m.comentario_derivacion,
      motivo_no_interes: m.motivo_no_interes,
      comentario_no_interes: m.comentario_no_interes,
      motivo_no_atendible: m.motivo_no_atendible,
      comentario_no_atendible: m.comentario_no_atendible,
      motivos_tercero_relacionado: m.motivos_tercero_relacionado,
      fecha_rellamada: this.aFechaDMY(m.fecha_rellamada),
      hora_rellamada: m.hora_rellamada,
      numero_titular_actual: m.numero_titular_actual,
      motivo_no_contacto: m.motivo_no_contacto,
      motivo_no_cierre: m.motivo_no_cierre,
      comentario_venta_no_concretada: m.comentario_venta_no_concretada,
    };
    this.api.registrarCall(payload).subscribe({
      next: () => this.alGuardar(),
      error: (e) => { this.guardando = false; this.error = e?.error?.fueraDeHorario ? MSG_FUERA_DE_HORARIO : 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.'; },
    });
  }

  registrarOtra(): void {
    this.intento = false;   // form limpio → sin marcas rojas hasta la próxima interacción
    if (this.canal === 'realzza') {
      const asesor = this.rz.asesor;
      this.rz = this.rzVacio();
      this.rz.asesor = asesor;   // conserva el asesor del login
      this.pasoIndex = 0;
      this.guardado = false;
      this.error = '';
      return;
    }
    if (this.canal === 'call') {
      const asesor = this.call.asesor;
      this.call = this.callVacio();
      this.call.asesor = asesor;
      this.pasoIndex = 0;
      this.guardado = false;
      this.error = '';
      return;
    }
    const sede = this.modelo.sede, sedeKey = this.modelo.sedeKey, asesor = this.modelo.asesor;
    this.modelo = this.modeloVacio();
    // Conserva la sede y el ASESOR (para el vendedor de sede es fijo — su nombre debe
    // reaparecer, no salir a elegir); un registro nuevo arranca desde el DNI.
    this.modelo.sede = sede; this.modelo.sedeKey = sedeKey; this.modelo.asesor = asesor;
    this.pasoIndex = 0;   // siempre vuelve al DNI (cliente nuevo)
    this.guardado = false;
    this.error = '';
  }

  private rzVacio(): RzModelo {
    return {
      asesor: '', dni_cliente: '', celular_gestionado: '', tipo_base: '', estado_gestion: '',
      medio_primer_contacto: '', resultado_gestion: '', producto_interes: '', motivo_interes: '',
      motivo_agendamiento: '', fecha_interes_agendamiento: '', hora_interes_agendamiento: '', comentario_agendamiento: '',
      fecha_interes_derivacion: '', hora_interes_derivacion: '', comentario_derivacion: '',
      motivo_no_interes: '', comentario_no_interes: '', motivo_no_atendible: '', comentario_no_atendible: '',
      motivos_tercero_relacionado: '', fecha_rellamada: '', hora_rellamada: '', numero_titular_actual: '',
      motivo_no_contacto: '', motivo_no_cierre: '', comentario_venta_no_concretada: '',
    };
  }

  private callVacio(): CallModelo {
    return {
      asesor: '', dni_cliente: '', celular_gestionado: '', sede: '', kommo: '', tipo_cliente: '', estado_gestion: '',
      medio_primer_contacto: '', resultado_gestion: '', producto_interes: '', motivo_interes: '',
      motivo_agendamiento: '', fecha_interes_agendamiento: '', hora_interes_agendamiento: '', comentario_agendamiento: '',
      fecha_interes_derivacion: '', hora_interes_derivacion: '', comentario_derivacion: '',
      motivo_no_interes: '', comentario_no_interes: '', motivo_no_atendible: '', comentario_no_atendible: '',
      motivos_tercero_relacionado: '', fecha_rellamada: '', hora_rellamada: '', numero_titular_actual: '',
      motivo_no_contacto: '', motivo_no_cierre: '', comentario_venta_no_concretada: '',
    };
  }

  private modeloVacio(): Modelo {
    return {
      dni_cliente: '', celular_gestionado: '', sede: '', sedeKey: '', asesor: '', tipo_gestion: '', resultado: '',
      motivo_contacto: '', motivo_no_contacto: '', fecha_compromiso: '', valor_venta: '',
      producto_interes: '', detalle_contacto: '', celular_actualizado: '', detalle_no_desea: '', detalle_politica_fem: '',
    };
  }
}
