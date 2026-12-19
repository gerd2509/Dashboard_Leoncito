import { DxAutocompleteModule, DxBarGaugeModule, DxBoxModule, DxButtonModule, DxChartModule, DxCheckBoxModule, DxCircularGaugeModule, DxDataGridModule, DxDateBoxModule, DxDropDownBoxModule, DxListModule, DxLoadPanelModule, DxNumberBoxModule, DxPieChartModule, DxPopupModule, DxRadioGroupModule, DxSchedulerModule, DxSelectBoxModule, DxSparklineModule, DxTagBoxModule, DxTemplateModule, DxTextAreaModule, DxTextBoxModule, DxValidatorModule } from "devextreme-angular";
import { DxiValidationRuleModule, DxoSummaryModule, DxoValueAxisModule } from "devextreme-angular/ui/nested";
import DataGrid from "devextreme/ui/data_grid";
import "./graficos"; // tema y ajuste común de gráficos y popups

// ── Celular / tablet: la PRIMERA columna queda fija al deslizar la tabla de costado ──────────
// Solo si identifica la fila (asesor, vendedor, sede, tipo…). En los listados que empiezan por
// fecha o estado (Gestión, Agendamientos) pasa adelante y queda fija la del asesor; los que
// empiezan por código no cambian. En celular además se angosta y el nombre baja de línea, para no
// comerse la pantalla. Aplica a todas las grillas; una que defina su propio customizeColumns manda.
const PANTALLA_CHICA = "(max-width: 1024px), (hover: none) and (pointer: coarse)";
const IDENTIFICA_FILA = /asesor|vendedor|supervisor|nombre|^sede$|tienda|entidad|semana|^tipo|^linea|^marca$|^contacto$|^fuente$|^usuario$/i;
const ANCHO_FIJA_CELULAR = 122;
const esFecha = (c: any) => /^date/.test(c.dataType ?? "") || /fecha|hora|temporal/i.test(String(c.caption ?? ""));

function fijarPrimeraColumna(columnas: any[]): void {
    if (typeof matchMedia !== "function" || !matchMedia(PANTALLA_CHICA).matches) return;
    const visibles = columnas.filter(c => c.visible !== false && c.ownerBand === undefined && !c.type);
    let col = visibles.find(c => c.fixed && c.fixedPosition !== "right") ?? visibles[0];
    if (col && (esFecha(col) || /^estado|^marca/i.test(String(col.dataField ?? "")))) {
        const asesor = visibles.find(c => !esFecha(c) && /asesor|vendedor/i.test(String(c.dataField ?? c.caption ?? "")));
        if (asesor && (esFecha(visibles[0]) || col.fixed)) { // las fijas se dibujan primero
            col.fixed = false;
            col = asesor;
        }
    }
    if (!col || (!col.fixed && (esFecha(col) || !IDENTIFICA_FILA.test(String(col.dataField ?? col.caption ?? ""))))) return;
    col.fixed = true;
    col.fixedPosition = "left";
    if (window.innerWidth > 768 && !col.width) col.minWidth = Math.max(col.minWidth ?? 0, 130);
    if (window.innerWidth > 768 || visibles.length < 3) return;
    col.minWidth = undefined;
    col.width = ANCHO_FIJA_CELULAR;
    if (!/mv-fija/.test(col.cssClass ?? "")) col.cssClass = `${col.cssClass ?? ""} mv-fija`.trim();
}
DataGrid.defaultOptions({ options: { customizeColumns: fijarPrimeraColumna } });

export const DX_COMMON_MODULES = [
    DxDataGridModule,
    DxCheckBoxModule,
    DxSelectBoxModule,
    DxTextBoxModule,
    DxTextAreaModule,
    DxDateBoxModule,
    DxNumberBoxModule,
    DxTemplateModule,
    DxDropDownBoxModule,
    DxRadioGroupModule,
    DxValidatorModule,
    DxiValidationRuleModule,
    DxAutocompleteModule,
    DxListModule,
    DxCircularGaugeModule,
    DxBarGaugeModule,
    DxLoadPanelModule,
    DxoSummaryModule,
    DxChartModule,
    DxoValueAxisModule,
    DxPopupModule,
    DxTagBoxModule,
    DxSchedulerModule,
    DxBoxModule,
    DxPieChartModule,
    DxButtonModule,
    DxSparklineModule
]