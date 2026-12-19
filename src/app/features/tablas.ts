import DataGrid from "devextreme/ui/data_grid";

// ═══════════════════════════════════════════════════════════════════════════════════════════
// Celular / tablet: en TODAS las tablas queda fija la columna que identifica la fila al
// deslizar de costado. Un solo criterio (elegirColumna) para las grillas DevExtreme y para las
// tablas HTML. En laptop no hace nada.
//   · Asesor/vendedor si la tabla lo tiene (aunque no sea la primera columna).
//   · Si no, la primera columna cuando es una categoría: marca, semana, sede, entidad, tipo…
//   · En listados que empiezan por fecha, código o DNI y no tienen asesor: el cliente.
// Se activa desde main.ts. OJO: no dejar llamadas sueltas a nivel de archivo; el compilador de
// producción las descarta (por eso al inicio funcionaba en desarrollo y no en la web publicada).
// ═══════════════════════════════════════════════════════════════════════════════════════════

const TABLET = "(max-width: 1024px), (hover: none) and (pointer: coarse)";
const CELULAR = "(max-width: 768px)";
const ANCHO_CELULAR = 112;

const normal = (t: unknown) => String(t ?? "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[_\s]+/g, " ").trim().toLowerCase();

const esAsesor = (t: string) => /\b(asesora?|vendedora?)\b/.test(t) && !/^(est|tipo|venta|total|dni|cant|n°|#)/.test(t);
const esPersona = (t: string) => /\b(nombre|cliente)\b/.test(t) && !/\b(tipo|dni|doc|documento|celular|telefono|conformidad|estado)\b/.test(t);
const noIdentifica = (t: string) => /^(#|n°|id|cv|mes|origen|estado)?$|fecha|hora|codigo|temporal|timestamp|creado|solicitado|^marca temporal|^id\b|idventa|^estado|\bdni\b|\bdoc\b|documento|celular/.test(t);

/** Índice de la columna que identifica la fila, según los títulos en orden. */
export function elegirColumna(titulos: unknown[]): number {
    const t = titulos.map(normal);
    if (!t.length || esAsesor(t[0]) || esPersona(t[0])) return 0;
    const asesor = t.findIndex(esAsesor);
    if (asesor > 0 && (asesor <= 3 || noIdentifica(t[0]))) return asesor;
    if (!noIdentifica(t[0])) return 0;
    const persona = t.findIndex(esPersona);
    if (persona > 0) return persona;
    return /^(#|n°)?$/.test(t[0]) && /^[a-z]{3,}/.test(t[1] ?? "") ? 1 : 0;
}

// ── Grillas DevExtreme ──────────────────────────────────────────────────────────────────────
function fijarEnGrilla(columnas: any[]): void {
    if (!matchMedia(TABLET).matches) return;
    const celular = matchMedia(CELULAR).matches;
    const visibles = columnas.filter(c => c.visible !== false && c.ownerBand === undefined && !c.type && !(c.groupIndex >= 0));
    if (visibles.length < 3) return;
    const col = visibles[elegirColumna(visibles.map(c => c.caption || c.dataField))];
    // Solo una fija: dos columnas fijas no dejan espacio para ver el resto.
    for (const c of visibles) if (c !== col && c.fixed && (celular || c.fixedPosition !== "right")) c.fixed = false;
    col.fixed = true;
    col.fixedPosition = "left";
    if (!celular) {
        if (!col.width) col.minWidth = Math.max(col.minWidth ?? 0, 130);
        return;
    }
    col.minWidth = undefined;
    col.width = ANCHO_CELULAR;
    if (!/mv-fija/.test(col.cssClass ?? "")) col.cssClass = `${col.cssClass ?? ""} mv-fija`.trim();
}

// ── Tablas HTML ─────────────────────────────────────────────────────────────────────────────
const AJENAS = ".dx-datagrid, .dx-scheduler, .dx-calendar, .mat-calendar, table.cal";
const MAX_FILAS = 800;

const opaco = (c: string) => !/^(transparent|rgba\(.*,\s*0(\.\d+)?\))$/.test(c);

/** Fondo sólido detrás de la celda (la celda fija no puede dejar ver lo que pasa por debajo). */
function fondoDe(celda: HTMLElement): string {
    for (let e: HTMLElement | null = celda.parentElement; e; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (opaco(s.backgroundColor)) return s.backgroundColor;
    }
    return "#fff";
}

/** Celda que ocupa la columna `idx` en cada fila, teniendo en cuenta rowspan y colspan. */
function celdasDeColumna(filas: HTMLTableRowElement[], idx: number): HTMLTableCellElement[] {
    const ocupadas: number[] = [], res: HTMLTableCellElement[] = [];
    let seccion: Element | null = null;
    for (const fila of filas) {
        if (fila.parentElement !== seccion) { seccion = fila.parentElement; ocupadas.length = 0; }
        let col = 0;
        const nuevas: [number, number][] = [];
        for (const celda of Array.from(fila.cells)) {
            while (ocupadas[col] > 0) col++;
            if (col === idx && celda.colSpan === 1) res.push(celda);
            for (let k = 0; k < celda.colSpan; k++) nuevas.push([col + k, celda.rowSpan]);
            col += celda.colSpan;
            if (col > idx && celda.rowSpan === 1 && !ocupadas.length) break;
        }
        for (let k = 0; k < ocupadas.length; k++) if (ocupadas[k] > 0) ocupadas[k]--;
        for (const [c, n] of nuevas) if (n > 1) ocupadas[c] = n - 1;
        while (ocupadas.length && !(ocupadas[ocupadas.length - 1] > 0)) ocupadas.pop();
    }
    return res;
}

function fijarEnTabla(tabla: HTMLTableElement): void {
    const cabecera = tabla.tHead?.rows[0];
    if (!cabecera || !tabla.offsetWidth || tabla.closest(AJENAS)) return;
    const titulos: string[] = [];
    for (const th of Array.from(cabecera.cells)) for (let k = 0; k < th.colSpan; k++) titulos.push(th.textContent ?? "");
    if (titulos.length < 3) return;
    const filas = Array.from(tabla.rows).slice(0, MAX_FILAS);
    const celdas = celdasDeColumna(filas, elegirColumna(titulos));
    const nuevas = celdas.filter(c => !c.classList.contains("mv-col"));
    if (nuevas.length) {
        // Primero se lee todo y después se escribe, para no recalcular la página en cada celda.
        const datos = nuevas.map(c => {
            const s = getComputedStyle(c);
            return { propia: s.position === "sticky" && s.left !== "auto", fondo: opaco(s.backgroundColor) || s.backgroundImage !== "none" ? "" : fondoDe(c) };
        });
        nuevas.forEach((c, i) => {
            c.classList.add("mv-col");
            if (datos[i].propia) return; // el módulo ya la fija a su manera
            c.classList.add("mv-col-fija");
            if (datos[i].fondo) c.style.backgroundColor = datos[i].fondo;
        });
    }
    // Se angosta solo si la tabla no entra en la pantalla.
    tabla.classList.add("mv-tabla");
    const padre = tabla.parentElement;
    if (!padre || tabla.classList.contains("mv-angosta")) return;
    let caja: HTMLElement | null = padre;
    while (caja && !/auto|scroll/.test(getComputedStyle(caja).overflowX)) caja = caja.parentElement;
    if (!caja || caja.classList.contains("contenido")) caja = padre;
    if (tabla.offsetWidth <= caja.clientWidth + 4) return;
    tabla.classList.add("mv-angosta");
    if (caja === padre) padre.classList.add("mv-desliza"); // por si el módulo no le puso deslizamiento
}

function vigilarTablas(): void {
    if (typeof MutationObserver !== "function") return;
    let espera: ReturnType<typeof setTimeout> | undefined;
    const revisar = () => {
        espera = undefined;
        if (!matchMedia(TABLET).matches) return;
        document.querySelectorAll<HTMLTableElement>("table").forEach(fijarEnTabla);
    };
    const pedir = () => { espera ??= setTimeout(revisar, 120); };
    new MutationObserver(pedir).observe(document.body, { childList: true, subtree: true });
    addEventListener("resize", pedir);
}

export function configurarTablas(): void {
    DataGrid.defaultOptions({ options: { customizeColumns: fijarEnGrilla } });
    vigilarTablas();
}
