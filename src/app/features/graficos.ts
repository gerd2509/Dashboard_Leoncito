import Chart from "devextreme/viz/chart";
import Popup from "devextreme/ui/popup";
import { currentTheme, registerTheme } from "devextreme/viz/themes";
import { registerPalette } from "devextreme/viz/palette";

// ═══════════════════════════════════════════════════════════════════════════════════════════
// Presentación común de TODOS los gráficos y popups (se activa desde main.ts).
//  1) Tema: colores, letras, barras redondeadas, cuadrícula tenue. Lo que un gráfico define en
//     su plantilla sigue mandando sobre el tema.
//  2) Ajuste: si las barras/puntos no entran con sus etiquetas, el gráfico se hace más ancho que
//     su tarjeta y se desliza de costado (o las cifras van en vertical) en vez de encimarse.
//  3) Popups: siempre con la X para cerrar.
// ═══════════════════════════════════════════════════════════════════════════════════════════

const TINTA = "#1E3A5F";
const SUAVE = "#4A6A88";
const LINEA = "#E4EDF6";
const LETRA = "Roboto, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

// Seis colores que se distinguen entre sí también con daltonismo, empezando por el azul de marca.
const COLORES = ["#1A5FAD", "#F2762E", "#159E8C", "#E5A000", "#7A4FC2", "#E0568F"];

const etiqueta = {
    backgroundColor: "rgba(255,255,255,0.85)",
    font: { color: TINTA, size: 12, weight: 600, family: LETRA },
};
const eje = {
    color: "#CCDAEE",
    grid: { color: LINEA },
    tick: { color: "#CCDAEE" },
    label: { font: { color: SUAVE, size: 12, family: LETRA } },
    title: { font: { color: SUAVE, size: 12, weight: 600, family: LETRA } },
};
const comun = {
    defaultPalette: "Soft Blue",
    font: { color: SUAVE, family: LETRA },
    title: { font: { color: TINTA, size: 16, weight: 700, family: LETRA } },
    legend: { font: { color: SUAVE, size: 12, family: LETRA }, markerSize: 12, columnItemSpacing: 14 },
    tooltip: {
        color: "#FFFFFF", cornerRadius: 8, paddingLeftRight: 12, paddingTopBottom: 8,
        border: { color: "#B9CCE2" }, font: { color: TINTA, size: 13, family: LETRA },
    },
};
// ── Ajuste de ancho ─────────────────────────────────────────────────────────────────────────
const CHICA = "(max-width: 1024px), (hover: none) and (pointer: coarse)";
const ANCHO_MAX = 6000;
const ALTO_PISTA = 18; // renglón "Desliza para ver todo" (.graf-desliza::after en movil.css)

interface Estado { clave: string; leyenda?: any; orienta?: any; titulo?: any; altoCss?: string; encima?: any; }
const estados = new WeakMap<object, Estado>();

/** Largo de la etiqueta más larga de la serie, en px (da igual si está en vertical). */
function largoEtiqueta(serie: any): number {
    let max = 0;
    for (const p of serie.getPoints?.() ?? []) {
        for (const l of [p.getLabel?.()].flat()) {
            if (!l?.isVisible?.()) continue;
            const r = l.getBoundingRect?.();
            if (r) max = Math.max(max, r.width, r.height);
        }
    }
    return max;
}

function ajustar(chart: any): void {
    const host: HTMLElement | undefined = chart.element?.();
    if (!host?.offsetWidth) return;
    const series: any[] = (chart.getAllSeries?.() ?? []).filter((s: any) => s.isVisible());
    const categorias = new Set(series.flatMap(s => (s.getPoints() as any[]).map(p => String(p.originalArgument)))).size;
    const st = estados.get(chart) ?? { clave: "" };
    estados.set(chart, st);
    if (!categorias) return;

    const chica = matchMedia(CHICA).matches;
    const css = getComputedStyle(host);
    const anchoHost = host.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
    const barras = series.filter(s => /bar/i.test(s.type));
    const lineas = series.filter(s => !/bar/i.test(s.type));
    const pilas = new Set(barras.map((s, i) => /stacked/i.test(s.type) ? `p${s.stack ?? ""}` : `b${i}`)).size;

    let ancho: number | undefined, alto: number | undefined, vertical = false;
    if (chart.option("rotated")) {
        const necesita = Math.round(categorias * (Math.max(1, pilas) * 22 + 10) + 90);
        const base = host.classList.contains("graf-alto") ? 0 : host.clientHeight;
        if (necesita > base) alto = necesita;
    } else {
        const largoB = Math.max(0, ...barras.map(largoEtiqueta));
        const apiladas = barras.some(s => /stacked/i.test(s.type));
        const util = anchoHost - 60;
        let paso = 0;
        if (pilas) {
            const acostada = pilas * (largoB + 8) + 12;
            const tope = chica ? (pilas === 1 ? 5 : 2) : 1;
            vertical = !apiladas && largoB > 24 && categorias * acostada > util * tope;
            paso = vertical || !largoB ? pilas * (largoB ? 22 : 14) + 12 : acostada;
        }
        if (lineas.length) {
            const largoL = Math.max(0, ...lineas.map(largoEtiqueta));
            paso = Math.max(paso, largoL ? (chica ? Math.min(largoL + 6, 72) : Math.min(largoL, 40)) : 24);
        }
        if (chica && !vertical) { // que el nombre de cada categoría se lea sin inclinarse (hasta 62 px)
            const nombre = Math.max(...series.flatMap(s => (s.getPoints() as any[]).map(p => String(p.originalArgument).length)));
            if (nombre <= 12) paso = Math.max(paso, Math.min(nombre * 7 + 6, 62));
        }
        const necesita = Math.round((categorias * paso + 60) / 10) * 10;
        if (necesita > anchoHost * 1.03) ancho = Math.min(necesita, ANCHO_MAX);
    }

    const mixto = pilas > 0 && lineas.length > 0;
    const clave = [ancho, alto, vertical, mixto, ancho ? `${host.offsetWidth}x${host.offsetHeight}` : 0].join("|");
    if (clave === st.clave) return;
    const primera = !st.clave;
    st.clave = clave;
    if (primera) {
        st.leyenda = chart.option("legend.horizontalAlignment");
        st.orienta = chart.option("legend.orientation");
        st.titulo = chart.option("title.horizontalAlignment");
        st.encima = chart.option("resolveLabelOverlapping");
        st.altoCss = host.style.height;
        if (!ancho && !alto && !vertical && !mixto) return;
    }

    host.classList.toggle("graf-desliza", !!ancho);
    host.classList.toggle("graf-alto", !!alto);
    host.style.setProperty("--graf-ancho", `${ancho ?? 0}px`);
    host.style.setProperty("--graf-vista", `${Math.round(anchoHost)}px`);
    const enPopup = !!host.closest(".dx-overlay-content, .modal, .rg-detalle-modal");
    if (!enPopup) host.style.height = alto ? `${alto + 20}px` : st.altoCss ?? "";
    const altoDentro = host.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - ALTO_PISTA;

    chart.beginUpdate();
    chart.option("size", { width: ancho, height: alto ?? (ancho ? altoDentro : undefined) });
    chart.option("commonSeriesSettings.label.rotationAngle", vertical ? -90 : 0);
    // Apilar las cifras las mandaba sobre la barra cuando van en vertical o hay barras con línea.
    chart.option("resolveLabelOverlapping", vertical || mixto ? "none" : st.encima);
    if (pilas && !Array.isArray(chart.option("valueAxis"))) chart.option("valueAxis.maxValueMargin", vertical ? 0.55 : 0.16);
    // Con el gráfico más ancho que la pantalla, leyenda y título arrancan a la vista.
    chart.option("legend.horizontalAlignment", ancho ? "left" : st.leyenda);
    chart.option("legend.orientation", ancho ? "horizontal" : st.orienta);
    chart.option("title.horizontalAlignment", ancho ? "left" : st.titulo);
    chart.endUpdate();
}

/** Se llama desde main.ts. No dejar estas llamadas sueltas en el archivo: el compilador de
 *  producción las descarta y solo funcionarían en desarrollo. */
export function configurarGraficos(): void {
    for (const p of ["Soft Blue", "Soft Pastel", "Soft", "Pastel", "Office", "Material", "Harmony Light", "Ocean", "Violet"]) {
        registerPalette(p, { simpleSet: COLORES, accentColor: COLORES[0] });
    }

    registerTheme({
        name: "generic.leoncito",
        chart: {
            ...comun,
            resolveLabelOverlapping: "stack",
            commonSeriesSettings: {
                // En las líneas la cifra va sobre el color de su serie (se sabe de cuál es).
                label: { font: { size: 12, weight: 600, family: LETRA } },
                bar: { cornerRadius: 4, label: etiqueta },
                stackedbar: { label: etiqueta },
                area: { label: etiqueta },
                splinearea: { label: etiqueta },
                line: { width: 2.5 },
                spline: { width: 2.5 },
            },
            commonAxisSettings: eje,
            // Los nombres se inclinan en vez de ocultarse uno por medio.
            argumentAxis: { label: { overlappingBehavior: "rotate", rotationAngle: -45 } },
            valueAxis: { maxValueMargin: 0.16 }, // aire arriba para que la cifra no caiga sobre la barra
        },
        pie: { ...comun, commonSeriesSettings: { label: etiqueta } },
    }, "generic.light");
    currentTheme("generic.leoncito");

    Chart.defaultOptions({
        options: {
            onInitialized: (e: any) => {
                const chart = e.component;
                chart.on("done", () => ajustar(chart));
                // Con el dedo, arrastrar debe deslizar la página o el gráfico, no hacer zoom.
                if (matchMedia(CHICA).matches) chart.on("done", () => {
                    if (chart.option("zoomAndPan.argumentAxis") && chart.option("zoomAndPan.argumentAxis") !== "none") chart.option("zoomAndPan.argumentAxis", "none");
                });
                if (typeof ResizeObserver !== "function") return;
                const ro = new ResizeObserver(() => ajustar(chart));
                ro.observe(chart.element());
                chart.on("disposing", () => ro.disconnect());
            },
        },
    } as any);

    // ── Popups ──────────────────────────────────────────────────────────────────────────────────
    // DevExtreme solo pone la X por defecto en computadora; en celular había que tocar afuera.
    Popup.defaultOptions({ options: { showCloseButton: true } });
}
