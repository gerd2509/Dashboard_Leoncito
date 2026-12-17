# Mapa del proyecto — Dashboard Leoncito / Realzza

Este documento es el punto de partida para entender **cómo funciona el sistema** y **qué consulta usa cada pantalla**,
para no repetir procesos ni consultas al agregar algo nuevo.

- Detalle ruta por ruta (generado automáticamente): [MAPA-CONSULTAS.md](MAPA-CONSULTAS.md)
- Para regenerarlo después de agregar o cambiar endpoints: `node scripts/mapa-consultas.js`
- Tiempos medidos el 17/12/2026: [mapa-tiempos.tsv](mapa-tiempos.tsv). Columnas: estado, ms en frío, ms en caliente, KB, filas, url. Se midieron **antes** de las mejoras de ese día.

---

## 1. Arquitectura

```
Navegador (Angular + DevExtreme)            Render: static site "Dashboard_Leoncito"
   │  JWT en cada petición (auth.interceptor)
   ▼
api-unificada (Express, 1 solo servicio)    Render: srv-da3jeaijnfac73cn0j4g · local: docker compose (puerto 3000)
   ├─ /sheets   → usuarios, permisos, CAP, gestión Call/Realzza, horarios, asistencia, hojas Google
   ├─ /ventas   → ventas (piso), ventas_call/realzza/sedes, margen, atribución, leads Kommo, reportes
   ├─ /gestion  → gestión de sedes, KOMMO, supervisor, cierre diario, cronograma, push, logística, evaluación
   └─ /aula     → Aula Virtual
   │
   ├─ Supabase Postgres (TODOS los datos operativos)      ← local usa la MISMA BD (no escribir pruebas)
   ├─ Google Sheets (CAP histórico, post-venta, formularios antiguos de sedes)
   ├─ API de Kommo (2 cuentas: Chiclayo y Piura/Lima)
   └─ Web Push (avisos del cronograma)
```

**Seguridad (en el servidor, nunca solo en el frontend):**
- `aplicarReglas` (`_security.js`) controla las **escrituras** por rol y módulo.
- `aplicarAlcance` (`_alcance.js`) controla las **lecturas**: está denegado por defecto y filtra las filas según el asesor, la sede o la tienda de quien consulta.
- **Todo endpoint nuevo necesita su entrada en `aplicarAlcance`; si no, responde 403.**

## 2. Dónde vive cada dato

| Dato | Tabla / fuente | Quién escribe | Quién lee (principal) |
|---|---|---|---|
| Gestión Call | `gestion_call` | Registro de Gestión (POST /sheets/gestion-call) | Cierre, Mi Panel, Agendamientos, Embudos, Avance Cartera, Seguimiento 1-3-5-7 |
| Gestión Realzza | `gestion_realzza` | Registro de Gestión | Cierre, Agendamientos campo, Control Supervisor, Actividad Realzza |
| Gestión KOMMO / Market Place | `gestion_kommo` | Registro KOMMO / Market Place | Cierre, Embudo MP, Maduración, Agendamientos KOMMO |
| Gestión de sedes (llamadas/cartas) | `gestion` | Sincronizar (hoja `sedes`) | Control/Cierre Gestión Sede, Mi Panel, Avance Cartera |
| Call de sedes | tabla de call-sedes | Sincronizar | Control Call Sedes, Embudos, Evolución de Registros |
| Derivaciones de sedes | `gestion_sedes_deriv` | Formulario de derivaciones | Atribución, Gestión Derivaciones |
| Ventas de piso | `ventas` (+ `margen_ventas`) | Carga de Ventas (Excel) | Ventas Sedes, Pizarra, Reporte Global, Avance Metas, Bonos |
| Ventas Call / Realzza / Sedes | `ventas_call`, `ventas_realzza`, `ventas_sedes` | Atribución (cruzar/consolidar) | Ventas Realzza, Comparativo, Mi Panel, Categorías |
| CAP (asesores) | `cap_asesores` (respaldo: hoja CAP) | Maestro CAP | Casi todo (nombres, sedes, canal) |
| Leads Kommo | `leads_kommo_realzza`, `leads_kommo_call` | Sync con la API de Kommo | Maduración, Listado Kommo, Embudos |
| Supervisor | `control_supervisor` | Registro Supervisor | Control Supervisor |
| Cierre diario Realzza | `cierre_diario_realzza` | Plantilla de Cierre | Reporte de objetivos, push de las 8:30 p.m. |
| Cronograma (checks) | `cronograma_realzza_marcas` | Cronograma (jefaturas) | Cronograma (en cualquier equipo), Pulso |

## 3. Reglas para consultas nuevas (para no repetir errores)

1. **Filtrar en el servidor (SQL), no en el navegador.** Si la pantalla muestra un día o un mes, el endpoint recibe `desde/hasta`, `anio/mes` o `fecha` y la consulta usa `WHERE` sobre esa fecha. Nunca bajes 90 días o un año completo para filtrar después.
2. **Traer solo lo que se muestra:**
   - si la pantalla muestra totales, el endpoint devuelve totales (`GROUP BY`), no filas;
   - si muestra filas, que sean solo las columnas que usa.

   Ejemplo: `margen-ventas?realzza=1` pasó de 13,5 MB a 710 KB.
3. **Caché del servidor:** las lecturas pesadas que son iguales para todos se envuelven en `cached(clave, req.query.fresh, …)`, con una vigencia de 5 minutos. Cada escritura limpia la caché.
4. **Caché del navegador:** para datos que se reutilizan al cambiar de módulo (CAP, metas), usa `CacheService.getOrFetch`.
5. **Indicador de carga siempre:** usa `<app-loading-overlay>` desde el primer instante hasta terminar *también el cálculo*, no solo la descarga. Mientras carga, oculta la tabla anterior.
6. **Error ≠ cero:** si una petición falla, muestra "no se pudo cargar". Un `catchError(() => of([]))` silencioso deja la pantalla en S/ 0, como pasó en Ventas Realzza.
7. **Reutilizar antes de crear:** revisa [MAPA-CONSULTAS.md](MAPA-CONSULTAS.md) para ver si ya existe un endpoint con esos datos, y agrégale un parámetro en vez de duplicarlo.
8. **Seguridad:** cada ruta nueva lleva su regla de alcance, y el usuario se toma del JWT, nunca del cuerpo ni de la query.

## 4. Puntos pesados medidos (17/12/2026, antes de las mejoras)

| Consulta | Pantalla | Tamaño | Frío | Estado |
|---|---|---|---|---|
| `/sheets/gestion-realzza` sin fechas (90 días) | Agendamientos campo, Control Supervisor | 33,7 MB | 18–40 s | ✅ Agendamientos: `?agendaDia` → 18 KB / 1,5 s · ⏳ Supervisor (P1) |
| `/sheets/gestion-call` sin fechas (90 días) | Agendamientos Call, Agendamientos KOMMO (Call) | 9,1 MB | 17 s | ✅ `?agendaDia` → 8 KB / 1,9 s |
| `/gestion/gestion-kommo` sin fechas | Control Supervisor | 9,6 MB | 16 s | ⏳ P1 |
| `/ventas/margen-ventas?anio` (todas las sedes) | Ventas Realzza | 13,5 MB | 14 s | ✅ `?realzza=1` → 710 KB / 2 s |
| `/ventas/ventas?anio` (año completo) | Ventas Sedes | 18,5 MB | 42 s | ⏳ P3 |
| `/ventas/ventas-realzza/modulo?anio` | Ventas Realzza | 1,5 MB | 23 s | ⚠️ Caché a 5 min (antes 60 s) · ⏳ P4 |
| `/gestion/gestion` (sedes, 17 días) | Gestión/Control/Cierre Sede, Mi Panel | 11,6 MB | 8,5 s | ⏳ P2 |
| `/sheets/gestion-realzza` del mes | Cierre de Gestión, Mi Panel | 7 MB | 2,7 s | ⏳ P5 |
| `/sheets/data/postVenta` (hoja Google completa) | Post-venta, Cierre | 7,5 MB | 3,4 s | ⏳ P7 |
| `/ventas/productos` | Logística | 3 KB | 16 s | ⏳ P6 |

Los índices de la BD están bien: `marca_temporal`, DNI, sede, año/mes. La lentitud viene del **volumen que se manda al navegador**, no de búsquedas sin índice.

## 5. Mejoras

### Hechas (17/12/2026)
- Ventas Realzza: el margen se pide solo para Realzza (13,5 MB → 710 KB).
- Caché de lecturas de ventas: de 60 s a 5 min. Con 60 s casi toda visita llegaba en frío.
- Agendamientos (Call, Realzza y KOMMO-Call): `?agendaDia` devuelve solo los agendados del día y sus seguimientos (MB → KB).
- Cierre de Gestión → Atención de agendamientos: indicador de carga visible durante la descarga y el cruce; la tabla anterior se oculta mientras carga.
- Cronograma: los checks se leen del servidor y se ven en cualquier equipo.

### Hechas (17/12/2026, segunda tanda)

| # | Mejora | Resultado |
|---|---|---|
| P1 | Control Supervisor: `?ctrlDesde/ctrlHasta` → el servidor trae solo la gestión (Realzza + KOMMO) de los DNI controlados en el rango, con todo su historial | ~43 MB → 2,8 MB |
| P2 | Gestión de sedes: `?sedekeys=` en `/gestion/gestion`; Gestión Sede y Cierre Gestión Sedes piden solo la sede elegida | 1 sede: 11,7 MB → 1,4 MB |
| P3 | Ventas Sedes: `?campos=lite` en `/ventas` y `?lite=1` en `/margen-ventas` (solo columnas usadas) | ventas 18,5 → 11,4 MB · margen 13,5 → 5,4 MB (gzip: ~1,2 MB) |
| P4 | CTE `per`/`nc_orig` como `MATERIALIZED`. Postgres re-escaneaba ventas por cada NC. Afecta a todos los reportes con refacturación | SQL de `/ventas-realzza/modulo`: 19 s → 0,25 s |
| P5 | Cierre de Gestión: si el mes ya está cargado (< 1 h), "Actualizar" trae solo lo de hoy o recalcula; no vuelve a bajar el mes | Cambiar de día ya no descarga el mes |
| P6 | `/ventas/productos`: con la lista fría responde la búsqueda en SQL (~1 s) y calienta la lista en segundo plano | 16 s → ~1 s |
| P8 | Precalentado de caché al arrancar y cada 4 min (Lima 8:00–21:00), solo en Render (`RENDER`/`PRECALENTAR`) | 1ª visita tras desplegar ya no espera (16,8 s al arrancar) |
| P9 | Ventas Realzza: si una parte no carga, muestra aviso + "Reintentar" en vez de S/ 0 | — |
| — | La caché de ventas pasó de 60 s a 5 min | — |

**Medición en producción:** Render (Oregon) y Supabase (us-west-2) están en la misma región. Los tiempos medidos desde local exageran el traslado BD→servidor. Las consultas en sí tardan milisegundos; lo que pesaba era el volumen.

### Pendientes / por decidir

| # | Tema | Estado |
|---|---|---|
| P7 | **Post-venta**: lee la hoja Google completa (14.486 filas). La hoja **no recibe respuestas desde el 31/08/2026**, y su fecha viene en formato mes/día/año. | Decidir si el módulo sigue en uso antes de migrarlo |
| P10 | Formato compacto en gestión: con gzip la respuesta ya viaja ~25× más chica (7 MB → 254 KB); poco beneficio extra. | Descartado por ahora |
| P11 | Índice duplicado `idx_gestion_sede` (el código crea `ix_gestion_sede`): `DROP INDEX IF EXISTS public.idx_gestion_sede;` | Falta la confirmación del usuario para ejecutarlo en producción |
| — | Otros módulos con `.catch(() => [])` silencioso (patrón P9) | Aplicar el aviso a medida que se toquen |
