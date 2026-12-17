# Mapa de consultas (generado)

> Generado por `scripts/mapa-consultas.js` el 2026-12-17. No editar a mano: regenerar.
> Frío = 1ª llamada (sin caché); Caliente = 2ª llamada inmediata. Medido en local contra la BD real, solo lectura.

## /sheets (usuarios, CAP, gestión Call/Realzza, horarios, hojas Google)

| Método | Ruta | Pantallas que la usan | Fecha | Caché | Frío | Caliente | Tamaño | Filas |
|---|---|---|---|---|---|---|---|---|
| GET | `/sheets/capacidad/:sheetName` | control-gestion-sede | ✘ | ✔ |  |  |  |  |
| GET | `/sheets/data/:sheetName` | — | ✘ | ✔ |  |  |  |  |
| POST | `/sheets/auth/login` | login |  |  |  |  |  |  |
| POST | `/sheets/auth/cambiar-password` | login |  |  |  |  |  |  |
| POST | `/sheets/auth/recuperar` | login |  |  |  |  |  |  |
| POST | `/sheets/auth/recuperar/cambiar` | login |  |  |  |  |  |  |
| GET | `/sheets/usuarios/recuperaciones` | seguridad | ✘ |  | 279 ms | 208 ms | 0KB | 0 |
| POST | `/sheets/usuarios/recuperaciones/:id/codigo` | seguridad |  |  |  |  |  |  |
| POST | `/sheets/usuarios/recuperaciones/:id/rechazar` | seguridad |  |  |  |  |  |  |
| GET | `/sheets/auth/marca` | login | ✘ |  |  |  |  |  |
| POST | `/sheets/maps/optimizar` | gps-ruta |  |  |  |  |  |  |
| GET | `/sheets/usuarios` | — | ✘ |  | 449 ms | 212 ms | 36KB | 84 |
| POST | `/sheets/usuarios` | — |  |  | 449 ms | 212 ms | 36KB | 84 |
| GET | `/sheets/usuarios/bulk-cap` | seguridad | ✘ |  | 205 ms | 6 ms | 0KB |  |
| POST | `/sheets/usuarios/bulk-cap` | seguridad |  |  | 205 ms | 6 ms | 0KB |  |
| PUT | `/sheets/usuarios/:id` | agendamientos-campo, agendamientos-kommo, agendamientos, cierre-gestion, concrecion-cartera, control-supervisor, gestion-supervisor, gestion-kommo, logistica, maestro-cap, pago-bonos, seguridad |  |  |  |  |  |  |
| PATCH | `/sheets/usuarios/:id/estado` | seguridad |  |  |  |  |  |  |
| DELETE | `/sheets/usuarios/:id` | control-supervisor, gestion-supervisor, gestion-kommo, logistica, maestro-cap, pago-bonos, seguridad |  |  |  |  |  |  |
| PATCH | `/sheets/usuarios/:id/modulos` | seguridad |  |  |  |  |  |  |
| GET | `/sheets/permisos` | dashboard | ✘ |  | 199 ms | 193 ms | 1KB |  |
| PUT | `/sheets/permisos` | seguridad |  |  | 199 ms | 193 ms | 1KB |  |
| POST | `/sheets/permisos/revocar-aula-virtual` | — |  |  |  |  |  |  |
| POST | `/sheets/gestion-sedes-deriv/sync` | atribucion-call, gestion-derivaciones-sede |  |  |  |  |  |  |
| GET | `/sheets/gestion-sedes-deriv` | cierre-gestion-sedes, gestion-derivaciones-sede, mi-panel | ✔ | ✔ | 482 ms | 193 ms | 62KB | 131 |
| POST | `/sheets/gestion-sedes-deriv` | registro-derivaciones |  |  | 482 ms | 193 ms | 62KB | 131 |
| PUT | `/sheets/gestion-sedes-deriv/:id` | gestion-derivaciones-sede |  |  |  |  |  |  |
| DELETE | `/sheets/gestion-sedes-deriv/:id` | gestion-derivaciones-sede |  |  |  |  |  |  |
| POST | `/sheets/cap/sync` | — |  |  |  |  |  |  |
| GET | `/sheets/cap` | — | ✘ | ✔ | 967 ms | 220 ms | 26KB | 116 |
| GET | `/sheets/cap/meta` | maestro-cap | ✘ | ✔ | 585 ms | 603 ms | 2KB |  |
| GET | `/sheets/cap/sedes` | maestro-cap, bonos-aliados | ✘ | ✔ | 178 ms | 191 ms | 2KB | 13 |
| POST | `/sheets/cap/sedes` | maestro-cap |  |  | 178 ms | 191 ms | 2KB | 13 |
| PUT | `/sheets/cap/sedes/:id` | maestro-cap |  |  |  |  |  |  |
| DELETE | `/sheets/cap/sedes/:id` | maestro-cap |  |  |  |  |  |  |
| POST | `/sheets/asistencia` | registro-asistencia |  |  | 449 ms | 195 ms | 31KB | 117 |
| GET | `/sheets/asistencia` | cierre-diario-realzza, control-supervisor, gestion-supervisor, registro-supervisor, gestion-kommo, logistica, pago-bonos, registro-asistencia, seguridad | ✔ |  | 449 ms | 195 ms | 31KB | 117 |
| GET | `/sheets/cap/supervisores` | — | ✘ | ✔ | 210 ms | 201 ms | 1KB | 19 |
| POST | `/sheets/cap/supervisores` | maestro-cap |  |  | 210 ms | 201 ms | 1KB | 19 |
| PUT | `/sheets/cap/supervisores/:id` | maestro-cap |  |  |  |  |  |  |
| DELETE | `/sheets/cap/supervisores/:id` | maestro-cap |  |  |  |  |  |  |
| GET | `/sheets/cap/gerentes` | maestro-cap | ✘ | ✔ | 181 ms | 187 ms | 1KB | 13 |
| POST | `/sheets/cap/gerentes` | maestro-cap |  |  | 181 ms | 187 ms | 1KB | 13 |
| PUT | `/sheets/cap/gerentes/:id` | maestro-cap |  |  |  |  |  |  |
| DELETE | `/sheets/cap/gerentes/:id` | maestro-cap |  |  |  |  |  |  |
| POST | `/sheets/cap` | — |  |  | 967 ms | 220 ms | 26KB | 116 |
| PUT | `/sheets/cap/:id` | agendamientos-campo, agendamientos-kommo, agendamientos, cierre-gestion, concrecion-cartera, control-supervisor, gestion-supervisor, gestion-kommo, logistica, maestro-cap, pago-bonos, seguridad |  |  |  |  |  |  |
| GET | `/sheets/horarios/reglas` | cierre-gestion, horarios | ✔ | ✔ | 206 ms | 5 ms | 0KB |  |
| PUT | `/sheets/horarios/reglas` | horarios |  |  | 206 ms | 5 ms | 0KB |  |
| GET | `/sheets/horarios/cambios` | cierre-gestion, horarios | ✔ | ✔ | 7 ms | 6 ms | 0KB |  |
| POST | `/sheets/horarios/cambios` | horarios |  |  | 7 ms | 6 ms | 0KB |  |
| DELETE | `/sheets/horarios/cambios/:id` | horarios |  |  |  |  |  |  |
| DELETE | `/sheets/cap/:id` | control-supervisor, gestion-supervisor, gestion-kommo, logistica, maestro-cap, pago-bonos, seguridad |  |  |  |  |  |  |
| GET | `/sheets/gestion-sedes-deriv/live` | — | ✘ |  | 1.2 s | 351 ms | 38KB | 185 |
| POST | `/sheets/gestion-realzza` ⚠️ | registro-gestion |  |  | 18.2 s | 40.0 s | 33704KB | 37128 |
| GET | `/sheets/gestion-realzza` ⚠️ | agendamientos-campo, control-supervisor, gestion-campo-realzza | ✔ |  | 18.2 s | 40.0 s | 33704KB | 37128 |
| PUT | `/sheets/gestion-realzza/:id` | gestion-campo-realzza |  |  |  |  |  |  |
| DELETE | `/sheets/gestion-realzza/:id` | gestion-campo-realzza |  |  |  |  |  |  |
| POST | `/sheets/gestion-realzza/match` | — |  |  |  |  |  |  |
| POST | `/sheets/gestion-call` ⚠️ | registro-gestion |  |  | 16.9 s | 5.5 s | 9136KB | 9841 |
| GET | `/sheets/gestion-call` ⚠️ | agendamientos-kommo, agendamientos, gestion-contact-x-hora | ✔ |  | 16.9 s | 5.5 s | 9136KB | 9841 |
| PUT | `/sheets/gestion-call/:id` | gestion-contact-x-hora |  |  |  |  |  |  |
| DELETE | `/sheets/gestion-call/:id` | gestion-contact-x-hora |  |  |  |  |  |  |
| POST | `/sheets/gestion-call/migrar-brenda-realzza` | — |  |  |  |  |  |  |
| POST | `/sheets/gestion-call/migrar-call-a-realzza-nov` | — |  |  |  |  |  |  |
| POST | `/sheets/gestion-call/match` | — |  |  |  |  |  |  |

## /ventas (ventas, margen, atribución, leads Kommo, reportes)

| Método | Ruta | Pantallas que la usan | Fecha | Caché | Frío | Caliente | Tamaño | Filas |
|---|---|---|---|---|---|---|---|---|
| POST | `/ventas/ventas/import` | — |  |  |  |  |  |  |
| GET | `/ventas/ventas/estado` | — | ✘ |  | 4.7 s | 1.0 s | 0KB |  |
| GET | `/ventas/ventas` ⚠️ | avance-cartera, comparativo-cartera-ventas, concrecion-cartera, bonos-aliados, pizarra-metas, ventas-sedes, mi-panel | ✔ | ✔ | 41.9 s | 500 ms | 18566KB | 22165 |
| GET | `/ventas/ventas/compras-previas` | avance-cartera | ✔ | ✔ | 1.5 s | 4 ms | 14KB | 347 |
| GET | `/ventas/ventas/evolutivo` | ventas-sedes | ✘ | ✔ | 1.8 s | 11 ms | 235KB | 2497 |
| POST | `/ventas/${ruta}/import` | — |  |  |  |  |  |  |
| GET | `/ventas/${ruta}/estado` | — | ✘ |  |  |  |  |  |
| GET | `/ventas/${ruta}` | — | ✔ | ✔ |  |  |  |  |
| POST | `/ventas/ventas-call/cruzar` | — |  |  |  |  |  |  |
| GET | `/ventas/ventas-call/buscar` | — | ✔ |  | 2 ms | 2 ms | 0KB | 0 |
| GET | `/ventas/ventas-call/atribucion` | — | ✔ |  | 619 ms | 208 ms | 1KB | 2 |
| PUT | `/ventas/ventas-call/:codigo` | — |  |  |  |  |  |  |
| POST | `/ventas/ventas-call/consolidar` | — |  |  |  |  |  |  |
| POST | `/ventas/ventas-realzza/cruzar` | — |  |  |  |  |  |  |
| GET | `/ventas/ventas-realzza/atribucion` | — | ✔ |  | 3.9 s | 322 ms | 58KB | 73 |
| GET | `/ventas/ventas-realzza/buscar` | — | ✔ |  | 3 ms | 2 ms | 0KB | 0 |
| GET | `/ventas/ventas-realzza/por-cc` | mi-panel | ✘ |  | 1 ms | 2 ms | 0KB | 0 |
| PUT | `/ventas/ventas-realzza/:codigo` | — |  |  |  |  |  |  |
| POST | `/ventas/ventas-realzza/consolidar` | — |  |  |  |  |  |  |
| POST | `/ventas/ventas-sedes/cruzar` | atribucion-call |  |  |  |  |  |  |
| GET | `/ventas/ventas-sedes/atribucion` | atribucion-call, avance-metas, embudos-gestion | ✔ | ✔ | 380 ms | 4 ms | 0KB |  |
| GET | `/ventas/ventas-sedes/buscar` | atribucion-call | ✔ | ✔ | 3 ms | 3 ms | 0KB | 0 |
| PUT | `/ventas/ventas-sedes/:codigo` | atribucion-call |  |  |  |  |  |  |
| GET | `/ventas/ventas-sedes/sueldo` | mi-panel | ✔ | ✔ | 2 ms | 3 ms | 0KB |  |
| GET | `/ventas/meta-sede` | maestro-metas-sede | ✔ | ✔ | 3.1 s | 2.9 s | 1KB | 13 |
| POST | `/ventas/meta-sede` | maestro-metas-sede |  |  | 3.1 s | 2.9 s | 1KB | 13 |
| DELETE | `/ventas/meta-sede/:id` | — |  |  |  |  |  |  |
| GET | `/ventas/meta-tipo-base` | maestro-metas-sede, avance-metas, ventas-campo | ✔ | ✔ | 589 ms | 392 ms | 1KB | 12 |
| POST | `/ventas/meta-tipo-base` | maestro-metas-sede |  |  | 589 ms | 392 ms | 1KB | 12 |
| DELETE | `/ventas/meta-tipo-base/:id` | — |  |  |  |  |  |  |
| GET | `/ventas/ventas-realzza/modulo` ⚠️ | avance-metas, comparativo-ventas, embudos-gestion, listado-kommo-realzza, pago-bonos, seguimiento-135, ventas-campo | ✔ | ✔ | 23.5 s | 45 ms | 1489KB | 2310 |
| GET | `/ventas/ventas-realzza/motos-vendedor` | evaluacion-vendedor | ✔ | ✔ | 1.3 s | 8 ms | 7KB | 87 |
| GET | `/ventas/ventas-realzza/ventas-cliente` | cierre-gestion | ✔ | ✔ | 690 ms | 525 ms | 21KB | 71 |
| GET | `/ventas/ventas-realzza/motos-fuente` ⚠️ | cierre-gestion | ✔ | ✔ | 5.6 s | 10 ms | 1KB | 18 |
| GET | `/ventas/ventas-realzza/evolutivo` | ventas-campo | ✘ | ✔ | 2.3 s | 2.0 s | 1KB | 19 |
| POST | `/ventas/${ruta}/import` | — |  |  |  |  |  |  |
| POST | `/ventas/${ruta}/sync-kommo` | — |  |  |  |  |  |  |
| GET | `/ventas/${ruta}/sync-kommo/estado` | — | ✘ |  |  |  |  |  |
| GET | `/ventas/${ruta}/inicio-cuenta` | — | ✘ |  |  |  |  |  |
| GET | `/ventas/${ruta}/listado` | — | ✔ |  |  |  |  |  |
| GET | `/ventas/${ruta}/estado` | — | ✘ |  |  |  |  |  |
| GET | `/ventas/${ruta}` | — | ✔ |  |  |  |  |  |
| GET | `/ventas/${ruta}/detalle` | — | ✔ |  |  |  |  |  |
| GET | `/ventas/${ruta}/por-asesor` | — | ✔ |  |  |  |  |  |
| POST | `/ventas/leads-kommo-realzza/auditoria/sortear` | listado-kommo-realzza |  |  |  |  |  |  |
| GET | `/ventas/leads-kommo-realzza/auditoria/lotes` | listado-kommo-realzza | ✔ | ✔ | 469 ms | 208 ms | 0KB | 0 |
| GET | `/ventas/leads-kommo-realzza/auditoria/lotes/:id` | listado-kommo-realzza | ✘ | ✔ |  |  |  |  |
| POST | `/ventas/leads-kommo-realzza/auditoria/lotes/:id/sincronizar` | listado-kommo-realzza |  |  |  |  |  |  |
| PUT | `/ventas/leads-kommo-realzza/auditoria/leads/:id` | listado-kommo-realzza |  |  |  |  |  |  |
| DELETE | `/ventas/leads-kommo-realzza/auditoria/leads/:id` | listado-kommo-realzza |  |  |  |  |  |  |
| POST | `/ventas/margen-ventas/import` | — |  |  |  |  |  |  |
| GET | `/ventas/margen-ventas/estado` ⚠️ | — | ✘ |  | 9.3 s | 514 ms | 0KB |  |
| GET | `/ventas/margen-ventas` | pizarra-metas, ventas-campo, ventas-sedes | ✔ | ✔ | 947 ms | 9 ms | 226KB | 482 |
| GET | `/ventas/productos` ⚠️ | — | ✘ | ✔ | 16.1 s | 7 ms | 3KB | 50 |
| GET | `/ventas/avance-sedes` | avance-metas | ✔ | ✔ | 2.2 s | 6 ms | 2KB | 22 |
| GET | `/ventas/avance-vendedor` | avance-metas | ✔ | ✔ | 2.1 s | 10 ms | 8KB | 76 |
| GET | `/ventas/reporte-global` | reporte-global | ✔ | ✔ | 2.4 s | 8 ms | 5KB | 30 |
| GET | `/ventas/reporte-global-detalle` | reporte-global | ✔ | ✔ | 7 ms | 5 ms | 0KB | 0 |
| GET | `/ventas/reporte-global-motos` | reporte-global | ✔ | ✔ | 1.1 s | 4 ms | 7KB | 42 |
| GET | `/ventas/margen-linea-sede` | reporte-global | ✔ | ✔ | 213 ms | 8 ms | 5KB | 58 |
| GET | `/ventas/margen-producto` | ventas-x-tipo-producto | ✔ | ✔ | 2.4 s | 13 ms | 44KB | 281 |
| GET | `/ventas/ventas-linea-asesor` | evolutivo-asesor, ventas-linea | ✔ | ✔ | 1.5 s | 205 ms | 15KB | 188 |
| GET | `/ventas/metas-avance` | avance-cartera, avance-metas | ✘ | ✔ | 438 ms | 206 ms | 11KB |  |
| PUT | `/ventas/metas-avance` | avance-cartera, avance-metas |  |  | 438 ms | 206 ms | 11KB |  |
| GET | `/ventas/cartera-mensual/meses` | concrecion-cartera | ✘ |  | 979 ms | 218 ms | 0KB | 6 |
| GET | `/ventas/cartera-mensual` | concrecion-cartera | ✔ |  | 2.8 s | 7.4 s | 2299KB | 18387 |
| POST | `/ventas/cartera-mensual/import` | concrecion-cartera |  |  |  |  |  |  |
| GET | `/ventas/cartera-mensual/snapshot` | concrecion-cartera | ✔ |  | 212 ms | 193 ms | 0KB | 0 |
| POST | `/ventas/cartera-mensual/snapshot` | concrecion-cartera |  |  | 212 ms | 193 ms | 0KB | 0 |
| GET | `/ventas/health` | — | ✘ |  |  |  |  |  |

## /gestion (gestión sedes, KOMMO, supervisor, cierre diario, cronograma, logística, evaluación)

| Método | Ruta | Pantallas que la usan | Fecha | Caché | Frío | Caliente | Tamaño | Filas |
|---|---|---|---|---|---|---|---|---|
| POST | `/gestion/gestion` ⚠️ | — |  |  | 8.6 s | 4.7 s | 11661KB | 22465 |
| POST | `/gestion/gestion/sync-sedes` | — |  |  |  |  |  |  |
| GET | `/gestion/gestion` ⚠️ | — | ✔ | ✔ | 8.6 s | 4.7 s | 11661KB | 22465 |
| GET | `/gestion/evolucion` | — | ✔ |  | 1.5 s | 296 ms | 9KB |  |
| PUT | `/gestion/gestion/:id` | — |  |  |  |  |  |  |
| DELETE | `/gestion/gestion/:id` | — |  |  |  |  |  |  |
| POST | `/gestion/call-sedes/sync` | — |  |  |  |  |  |  |
| GET | `/gestion/call-sedes` | — | ✔ | ✔ | 469 ms | 212 ms | 34KB | 40 |
| POST | `/gestion/call-sedes` | — |  |  | 469 ms | 212 ms | 34KB | 40 |
| PUT | `/gestion/call-sedes/:id` | — |  |  |  |  |  |  |
| DELETE | `/gestion/call-sedes/:id` | — |  |  |  |  |  |  |
| POST | `/gestion/control-supervisor` | — |  |  | 4.5 s | 2.8 s | 401KB | 941 |
| GET | `/gestion/control-supervisor` | — | ✔ |  | 4.5 s | 2.8 s | 401KB | 941 |
| PUT | `/gestion/control-supervisor/:id` | agendamientos-campo, agendamientos-kommo, agendamientos, cierre-gestion, concrecion-cartera, control-supervisor, gestion-supervisor, gestion-kommo, logistica, maestro-cap, pago-bonos, seguridad |  |  |  |  |  |  |
| DELETE | `/gestion/control-supervisor/:id` | control-supervisor, gestion-supervisor, gestion-kommo, logistica, maestro-cap, pago-bonos, seguridad |  |  |  |  |  |  |
| POST | `/gestion/gestion-kommo` ⚠️ | — |  |  | 16.4 s | 12.7 s | 9567KB | 9062 |
| GET | `/gestion/gestion-kommo` ⚠️ | — | ✔ |  | 16.4 s | 12.7 s | 9567KB | 9062 |
| POST | `/gestion/gestion-kommo/lead-match` | — |  |  |  |  |  |  |
| GET | `/gestion/cierre-diario/sugerido` | cierre-diario-realzza | ✔ |  | 515 ms | 412 ms | 0KB |  |
| GET | `/gestion/cierre-diario` | — | ✔ |  | 828 ms | 187 ms | 19KB | 32 |
| POST | `/gestion/cierre-diario` | — |  |  | 828 ms | 187 ms | 19KB | 32 |
| POST | `/gestion/cronograma/marcas` | recordatorio-cronograma |  |  | 6 ms | 4 ms | 0KB |  |
| GET | `/gestion/cronograma/marcas` | recordatorio-cronograma | ✔ | ✔ | 6 ms | 4 ms | 0KB |  |
| GET | `/gestion/gestion-kommo/embudo-mp` | embudo-market-place | ✔ |  | 1.8 s | 1.9 s | 609KB | 1227 |
| GET | `/gestion/gestion-kommo/ventas-mp` | embudo-market-place | ✔ |  | 2.5 s | 1.7 s | 9KB | 18 |
| PUT | `/gestion/gestion-kommo/:id` | agendamientos-campo, agendamientos-kommo, agendamientos, cierre-gestion, concrecion-cartera, control-supervisor, gestion-supervisor, gestion-kommo, logistica, maestro-cap, pago-bonos, seguridad |  |  |  |  |  |  |
| DELETE | `/gestion/gestion-kommo/:id` | control-supervisor, gestion-supervisor, gestion-kommo, logistica, maestro-cap, pago-bonos, seguridad |  |  |  |  |  |  |
| POST | `/gestion/gestion-cobranza` | — |  |  | 347 ms | 1.4 s | 0KB |  |
| GET | `/gestion/gestion-cobranza` | — | ✔ | ✔ | 347 ms | 1.4 s | 0KB |  |
| POST | `/gestion/entregas` | — |  |  | 1.7 s | 186 ms | 0KB | 0 |
| GET | `/gestion/entregas` | — | ✔ | ✔ | 1.7 s | 186 ms | 0KB | 0 |
| PATCH | `/gestion/entregas/entregar` | logistica |  |  |  |  |  |  |
| PATCH | `/gestion/entregas/reprogramar` | logistica |  |  |  |  |  |  |
| PATCH | `/gestion/entregas/asignar-vehiculo` | logistica |  |  |  |  |  |  |
| PATCH | `/gestion/entregas/asignar-almacenero` | logistica |  |  |  |  |  |  |
| PUT | `/gestion/entregas/:id` | agendamientos-campo, agendamientos-kommo, agendamientos, cierre-gestion, concrecion-cartera, control-supervisor, gestion-supervisor, gestion-kommo, logistica, maestro-cap, pago-bonos, seguridad |  |  |  |  |  |  |
| DELETE | `/gestion/entregas/:id` | control-supervisor, gestion-supervisor, gestion-kommo, logistica, maestro-cap, pago-bonos, seguridad |  |  |  |  |  |  |
| POST | `/gestion/productos-inventario/bulk` | logistica |  |  |  |  |  |  |
| GET | `/gestion/productos-inventario` | — | ✘ |  | 422 ms | 209 ms | 24KB | 390 |
| DELETE | `/gestion/productos-inventario/:id` | logistica |  |  |  |  |  |  |
| GET | `/gestion/bonos-manuales` | — | ✔ |  | 374 ms | 201 ms | 0KB | 0 |
| POST | `/gestion/bonos-manuales` | — |  |  | 374 ms | 201 ms | 0KB | 0 |
| PUT | `/gestion/bonos-manuales/:id` | agendamientos-campo, agendamientos-kommo, agendamientos, cierre-gestion, concrecion-cartera, control-supervisor, gestion-supervisor, gestion-kommo, logistica, maestro-cap, pago-bonos, seguridad |  |  |  |  |  |  |
| DELETE | `/gestion/bonos-manuales/:id` | control-supervisor, gestion-supervisor, gestion-kommo, logistica, maestro-cap, pago-bonos, seguridad |  |  |  |  |  |  |
| GET | `/gestion/recordatorios/mios` | recordatorio-pulso | ✘ |  | 5 ms | 3 ms | 0KB |  |
| POST | `/gestion/recordatorios/:id/visto` | recordatorio-pulso |  |  |  |  |  |  |
| GET | `/gestion/recordatorios/stream` | — | ✘ | ✔ |  |  |  |  |
| GET | `/gestion/cartera-piso/meses` | tendencia-cartera | ✘ | ✔ | 394 ms | 208 ms | 1KB | 6 |
| GET | `/gestion/cartera-piso/:anio/:mes` | tendencia-cartera | ✘ | ✔ |  |  |  |  |
| PUT | `/gestion/cartera-piso/:anio/:mes` | cierre-diario-realzza, evaluacion-vendedor, limpieza-bbdd, tendencia-cartera, recordatorio-cronograma |  |  |  |  |  |  |
| DELETE | `/gestion/cartera-piso/:anio/:mes` | tendencia-cartera |  |  |  |  |  |  |
| GET | `/gestion/health` | — | ✘ |  |  |  |  |  |
| GET | `/gestion/push/clave-publica` | cierre-diario-realzza, recordatorio-cronograma | ✘ |  |  |  |  |  |
| POST | `/gestion/push/suscribir` | cierre-diario-realzza, recordatorio-cronograma |  |  |  |  |  |  |
| POST | `/gestion/push/desuscribir` | cierre-diario-realzza |  |  |  |  |  |  |
| POST | `/gestion/push/prueba` | cierre-diario-realzza, recordatorio-cronograma |  |  |  |  |  |  |
| GET | `/gestion/push/suscripciones` | cierre-diario-realzza | ✘ |  |  |  |  |  |
| GET | `/gestion/eval-vendedor` | evaluacion-vendedor | ✔ |  | 2.9 s | 1.5 s | 3KB |  |
| POST | `/gestion/eval-vendedor` | cierre-diario-realzza, evaluacion-vendedor, limpieza-bbdd, tendencia-cartera, recordatorio-cronograma |  |  | 2.9 s | 1.5 s | 3KB |  |
| GET | `/gestion/eval-soporte` | evaluacion-vendedor | ✔ |  | 203 ms | 195 ms | 0KB | 0 |
| POST | `/gestion/eval-soporte` | evaluacion-vendedor |  |  | 203 ms | 195 ms | 0KB | 0 |
| DELETE | `/gestion/eval-soporte/:id` | evaluacion-vendedor |  |  |  |  |  |  |

## /aula (Aula Virtual)

| Método | Ruta | Pantallas que la usan | Fecha | Caché | Frío | Caliente | Tamaño | Filas |
|---|---|---|---|---|---|---|---|---|
| GET | `/aula/admin/cursos` | aula-virtual-admin | ✘ |  | 1.9 s | 206 ms | 0KB | 1 |
| POST | `/aula/admin/cursos` | aula-virtual-admin |  |  | 1.9 s | 206 ms | 0KB | 1 |
| PUT | `/aula/admin/cursos/:id` | aula-virtual-admin |  |  |  |  |  |  |
| DELETE | `/aula/admin/cursos/:id` | aula-virtual-admin |  |  |  |  |  |  |
| GET | `/aula/admin/cursos/:id/lecciones` | aula-virtual-admin | ✘ |  |  |  |  |  |
| POST | `/aula/admin/lecciones` | aula-virtual-admin |  |  |  |  |  |  |
| PUT | `/aula/admin/lecciones/:id` | aula-virtual-admin |  |  |  |  |  |  |
| DELETE | `/aula/admin/lecciones/:id` | aula-virtual-admin |  |  |  |  |  |  |
| GET | `/aula/admin/lecciones/:id/preguntas` | aula-virtual-admin | ✘ |  |  |  |  |  |
| POST | `/aula/admin/preguntas` | aula-virtual-admin |  |  |  |  |  |  |
| PUT | `/aula/admin/preguntas/:id` | aula-virtual-admin |  |  |  |  |  |  |
| DELETE | `/aula/admin/preguntas/:id` | aula-virtual-admin |  |  |  |  |  |  |
| GET | `/aula/cursos` | aula-virtual | ✘ |  | 412 ms | 490 ms | 0KB | 1 |
| GET | `/aula/cursos/:id/lecciones` | aula-virtual | ✘ |  |  |  |  |  |
| GET | `/aula/lecciones/:id` | aula-virtual | ✘ |  |  |  |  |  |
| POST | `/aula/lecciones/:id/visto` | aula-virtual |  |  |  |  |  |  |
| GET | `/aula/lecciones/:id/examen` | aula-virtual | ✘ |  |  |  |  |  |
| POST | `/aula/lecciones/:id/examen` | aula-virtual |  |  |  |  |  |  |
| GET | `/aula/mi-progreso` | aula-virtual | ✘ |  | 3 ms | 3 ms | 0KB |  |
| GET | `/aula/ranking` | aula-virtual | ✘ |  | 194 ms | 203 ms | 0KB | 1 |
| GET | `/aula/admin/progreso` | aula-virtual-admin | ✘ |  | 425 ms | 410 ms | 0KB | 1 |
| GET | `/aula/admin/progreso/:vendedor` | aula-virtual-admin | ✘ |  |  |  |  |  |
| GET | `/aula/health` | — | ✘ |  |  |  |  |  |

## Llamadas del frontend con ruta dinámica (no se pudieron cruzar automáticamente)

- GET `/sheets/cap/supervisores${q}` ← services/cap-sedes.service.ts · listarSupervisores()
- POST `/ventas/${this.pathDe(tipo)}/import` ← services/carga-ventas.service.ts · importar()
- GET `/ventas/${this.pathDe(tipo)}/estado` ← services/carga-ventas.service.ts · estado()
- GET `/ventas/${path}` ← services/carga-ventas.service.ts · obtenerVentasCanal()
- GET `/ventas/${path}` ← services/carga-ventas.service.ts · obtenerLeadsPorMes()
- GET `/ventas/${path}` ← services/carga-ventas.service.ts · obtenerLeadsPorDia()
- GET `/ventas/${path}/detalle` ← services/carga-ventas.service.ts · obtenerLeadsDetalle()
- POST `/ventas/leads-kommo-realzza/sync-kommo` ← services/carga-ventas.service.ts · sincronizarLeadsKommo()
- GET `/ventas/leads-kommo-realzza/sync-kommo/estado` ← services/carga-ventas.service.ts · estadoSyncLeadsKommo()
- GET `/ventas/leads-kommo-realzza/inicio-cuenta` ← services/carga-ventas.service.ts · obtenerInicioCuentaKommo()
- GET `/ventas/leads-kommo-realzza/listado` ← services/carga-ventas.service.ts · obtenerListadoLeadsKommo()
- GET `/ventas/${path}/por-asesor` ← services/carga-ventas.service.ts · obtenerLeadsPorAsesor()
- POST `/ventas/${this.atribBase(canal)}/cruzar` ← services/carga-ventas.service.ts · cruzarDerivacion()
- GET `/ventas/${this.atribBase(canal)}/atribucion` ← services/carga-ventas.service.ts · listarAtribucion()
- GET `/ventas/${this.atribBase(canal)}/buscar` ← services/carga-ventas.service.ts · buscarVenta()
- PUT `/ventas/${this.atribBase(canal)}/${codigo}` ← services/carga-ventas.service.ts · guardarAtribucion()
- POST `/ventas/${this.atribBase(canal)}/consolidar` ← services/carga-ventas.service.ts · consolidarVentas()
- POST `${environment.gestionBase || environment.apiBase}/call-sedes` ← services/registro-gestion.service.ts · registrarCallSede()
- POST `${environment.gestionBase || environment.apiBase}/gestion-cobranza` ← services/registro-gestion.service.ts · registrarCobranza()
- GET `${environment.gestionBase || environment.apiBase}/gestion-kommo` ← services/service-google.service.ts · getGestionKommo()
- POST `${environment.gestionBase || environment.apiBase}/gestion-kommo/lead-match` ← services/service-google.service.ts · leadMatchKommo()
- GET `${base}/gestion` ← services/service-google.service.ts · getGestionSedesDB()
- GET `${base}/evolucion` ← services/service-google.service.ts · getGestionSedesEvolucion()
- POST `${base}/gestion/sync-sedes` ← services/service-google.service.ts · sincronizarGestionSedes()
- PUT `${base}/gestion/${id}` ← services/service-google.service.ts · updateGestionSede()
- DELETE `${base}/gestion/${id}` ← services/service-google.service.ts · deleteGestionSede()
- GET `${base}/call-sedes` ← services/service-google.service.ts · getCallSedesDB()
- POST `${base}/call-sedes/sync` ← services/service-google.service.ts · sincronizarCallSedes()
