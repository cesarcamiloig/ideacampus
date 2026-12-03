// Informe de trayectoria para acreditación (HU-22), con el formato institucional de la UFPS
// (Programa de Ingeniería de Sistemas): encabezado con logo en cada página, pie con los datos del
// programa, tablas con encabezado azul y leyenda "Tabla N." en cursiva, letra serif.
// Arma un documento HTML independiente y abre el diálogo de impresión del navegador,
// donde se elige "Guardar como PDF". No necesita librerías ni endpoints nuevos.
import {
  filasDeVersion,
  formatFecha,
  formatFechaHora,
  indicadoresTrayectoria,
  infoResultado,
  periodoCorto,
  rangoPeriodo,
  resumenTrayectoria,
  textoFrase,
} from "./trayectoriaUtils";

function esc(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Numeración de tablas del documento ("Tabla 1.", "Tabla 2.", …)
function crearNumerador() {
  let n = 0;
  return (titulo) => `<p class="leyenda">Tabla ${++n}. ${esc(titulo)}</p>`;
}

function tablaDatos(version, leyenda, titulo) {
  const filas = filasDeVersion(version)
    .map((f) => `<tr><th scope="row">${esc(f.etiqueta)}</th><td>${esc(f.valor)}</td></tr>`)
    .join("");
  return `<table class="datos"><thead><tr><th>Dato</th><th>Valor</th></tr></thead><tbody>${filas}</tbody></table>${leyenda(titulo)}`;
}

function tablaCambios(cambios, leyenda, titulo) {
  if (!cambios?.length) return `<p class="suave">No se registraron cambios.</p>`;
  const filas = cambios
    .map(
      (c) =>
        `<tr><td class="fecha">${esc(formatFechaHora(c.fecha) || "Sin fecha")}</td><td>${esc(textoFrase(c))}</td><td>${esc(
          c.autor || "No registrado",
        )}</td></tr>`,
    )
    .join("");
  return `<table class="cambios"><thead><tr><th>Fecha</th><th>Cambio</th><th>Hecho por</th></tr></thead><tbody>${filas}</tbody></table>${leyenda(titulo)}`;
}

function tablaResumenPeriodos(periodos, leyenda) {
  if (!periodos.length) return `<p class="suave">La iniciativa todavía no está vinculada a ningún periodo académico.</p>`;
  const filas = periodos
    .map(
      (p) => `<tr>
        <td><b>${esc(periodoCorto(p))}</b>${p.es_actual ? " (actual)" : ""}<br><span class="suave">${esc(p.nombre || "")}</span></td>
        <td>${esc(rangoPeriodo(p))}</td>
        <td>${esc(infoResultado(p.resultado).texto)}</td>
        <td class="centro">${p.cambios?.length || 0}</td>
      </tr>`,
    )
    .join("");
  return `<table><thead><tr><th>Periodo</th><th>Fechas</th><th>Resultado</th><th class="centro">Cambios</th></tr></thead>
    <tbody>${filas}</tbody></table>${leyenda("Resumen de la trayectoria por periodo académico")}`;
}

function seccionPeriodo(periodo, indice, leyenda) {
  const corto = periodoCorto(periodo);
  const resultado = infoResultado(periodo.resultado);
  const fechas = [
    periodo.fecha_vinculacion && `vinculado el ${formatFecha(periodo.fecha_vinculacion)}`,
    periodo.fecha_cierre && `cerrado el ${formatFecha(periodo.fecha_cierre)}`,
  ]
    .filter(Boolean)
    .join(" · ");

  let estado = "";
  if (periodo.es_actual) estado = `<p class="nota">Periodo en curso: su estado es el vigente (ver sección 2).</p>`;
  else if (periodo.evidencia) estado = tablaDatos(periodo.evidencia, leyenda, `Cómo terminó la iniciativa en ${corto}`);
  else if (periodo.fecha_cierre && periodo.resultado !== null && periodo.resultado !== undefined)
    estado = `<p class="nota">No se conserva registro de cómo terminó este periodo.</p>`;

  return `
    <section class="periodo">
      <h3>3.${indice + 1}. ${esc(periodo.nombre || corto)}${periodo.es_actual ? " (periodo actual)" : ""}</h3>
      <p><b>Fechas:</b> ${esc(rangoPeriodo(periodo))}${fechas ? ` · ${esc(fechas)}` : ""}</p>
      <p><b>Resultado:</b> ${esc(resultado.texto)}.${resultado.explicacion ? ` ${esc(resultado.explicacion)}` : ""}</p>
      ${estado}
      ${tablaCambios(periodo.cambios, leyenda, `Cambios registrados en ${corto}`)}
    </section>`;
}

// Datos institucionales del pie de página (formato del Programa de Ingeniería de Sistemas)
const PIE = [
  "Avenida Gran Colombia No. 12 R Barrio Colsag",
  "Telephone (057) (7) 57776655 – www.ufps.edu.co, ugad@ufps.edu.co",
  "4piso AS- Ext 332 https://ingsistemas.cloud.ufps.edu.co/",
  "#AcreditaciónAltaCalidad #OrgulloIngenieríaDeSistemas #UFPS",
];

const AZUL = "#2F5496";

const ESTILOS = `
  @page {
    size: letter;
    margin: 12mm 18mm 14mm;
    @bottom-right { content: counter(page); font: 9pt Arial, sans-serif; color: #333; }
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { font-family: "Times New Roman", Times, serif; color: #000; font-size: 11pt; line-height: 1.35; }

  /* Encabezado y pie se repiten en cada página: thead/tfoot de la tabla que envuelve el documento */
  table.pagina { width: 100%; border-collapse: collapse; }
  table.pagina > thead > tr > td, table.pagina > tfoot > tr > td, table.pagina > tbody > tr > td { padding: 0; border: 0; }
  .encabezado { display: flex; align-items: center; gap: 12px; padding-bottom: 10px; margin-bottom: 14px; }
  .marca-ufps { display: flex; flex-direction: column; align-items: center; width: 118px; }
  .marca-ufps img { width: 40px; height: 40px; display: block; }
  .marca-ufps span { font: 700 7pt/1.05 Arial, sans-serif; color: #1f2937; text-align: center; margin-top: 3px; }
  .separador { width: 1px; align-self: stretch; background: #1f2937; }
  .programa { font: 11pt/1.1 Arial, sans-serif; color: #1f2937; }
  .pie { border-top: 1px solid #9ca3af; margin-top: 16px; padding-top: 6px; text-align: center; font: 7.5pt/1.3 Arial, sans-serif; color: #333; }

  h1 { font-size: 16pt; text-align: center; margin: 0 0 2px; }
  .subtitulo { text-align: center; font-style: italic; margin: 0 0 12px; }
  h2 { font-size: 12pt; text-transform: uppercase; margin: 18px 0 6px; }
  h3 { font-size: 11.5pt; margin: 14px 0 4px; }
  p { margin: 4px 0; text-align: justify; }
  .campo-proyecto { font-weight: 700; margin: 10px 0; }
  .campo-proyecto span { font-weight: 400; border-bottom: 1px solid #000; padding: 0 4px; }
  .suave { color: #4b5563; }
  .centro, table:not(.pagina) .centro { text-align: center; }

  /* Recuadro "antes de empezar" del formato institucional */
  .recuadro { background: #EDEDED; border: 1px solid #E69138; border-left: 4px solid #E69138; padding: 8px 12px; margin: 12px 0; }
  .recuadro .titulo { color: #7F4F00; font-weight: 700; text-transform: uppercase; margin: 0 0 4px; }
  .recuadro ul { margin: 4px 0 0 18px; padding: 0; }
  .recuadro li { margin: 2px 0; }

  table:not(.pagina) { width: 100%; border-collapse: collapse; margin: 8px 0 0; font-size: 10pt; }
  table:not(.pagina) th, table:not(.pagina) td { border: 1px solid #8c8c8c; padding: 4px 6px; text-align: left; vertical-align: top; }
  table:not(.pagina) thead th { background: ${AZUL}; color: #fff; font-weight: 700; }
  table.datos tbody th { background: #F2F2F2; font-weight: 700; width: 38%; }
  table.cambios .fecha { white-space: nowrap; width: 22%; }
  table.cambios td:last-child { width: 22%; }
  table:not(.pagina) tr { break-inside: avoid; }
  table:not(.pagina) thead { display: table-header-group; }
  .leyenda { text-align: center; font-style: italic; font-size: 10pt; margin: 3px 0 12px; }
  .nota { background: #F2F2F2; border-left: 3px solid ${AZUL}; padding: 6px 8px; }
  .periodo { break-inside: auto; }
`;

export function construirInforme({ datos, generadoPor, urlLogo = "/ufps-logo.png" }) {
  const ind = indicadoresTrayectoria(datos);
  const periodos = datos.periodos || [];
  const sinPeriodo = datos.cambios_sin_periodo || [];
  const leyenda = crearNumerador();
  const ahora = new Date().toLocaleString("es-CO", { dateStyle: "long", timeStyle: "short" });
  const madurez =
    ind.avanceMadurez === null
      ? "Sin nivel"
      : ind.avanceMadurez === 0
        ? `Sin cambios (${ind.madurezActual})`
        : `${ind.avanceMadurez >= 0 ? "+" : ""}${ind.avanceMadurez} (${ind.madurezInicial} → ${ind.madurezActual})`;

  const tablaDocumento = `<table><thead><tr><th>Campo</th><th>Descripción</th></tr></thead><tbody>
      <tr><th scope="row">Iniciativa</th><td>${esc(datos.nombre)}</td></tr>
      <tr><th scope="row">Identificadores</th><td>Iniciativa ${esc(datos.id_iniciativa)}${datos.id_proyecto ? ` · Proyecto ${esc(datos.id_proyecto)}` : " · Sin proyecto"}</td></tr>
      <tr><th scope="row">Generado</th><td>${esc(ahora)}${generadoPor ? ` por ${esc(generadoPor)}` : ""}</td></tr>
      <tr><th scope="row">Sistema</th><td>GENNOVA – Gestión de emprendimientos e innovación estudiantil</td></tr>
    </tbody></table>${leyenda("Datos del informe")}`;

  const tablaIndicadores = `<table><thead><tr><th>Periodos</th><th>Cambios registrados</th><th>Tutores</th><th>Avance de madurez</th></tr></thead>
    <tbody><tr>
      <td>${ind.periodos}${ind.desde ? ` (desde ${esc(ind.desde)})` : ""}</td>
      <td>${ind.cambios}</td>
      <td>${ind.tutores}</td>
      <td>${esc(madurez)}</td>
    </tr></tbody></table>${leyenda("Indicadores de la trayectoria")}`;

  const cuerpo = `
    <h1>Informe de Trayectoria por Periodos Académicos</h1>
    <p class="subtitulo">Trazabilidad y versionamiento longitudinal de la iniciativa para procesos de acreditación</p>
    <p class="campo-proyecto">NOMBRE DE LA INICIATIVA: <span>${esc(datos.nombre)}</span></p>
    ${tablaDocumento.replace("<table>", '<table class="datos">')}

    <div class="recuadro">
      <p class="titulo">Cómo leer este informe</p>
      <ul>
        <li>El <b>estado actual</b> (sección 2) es la información real de la iniciativa al generar el informe.</li>
        <li>Las tablas <b>"Cómo terminó"</b> son fotos históricas tomadas al cerrar cada periodo; no se modifican después.</li>
        <li>Cada <b>cambio</b> indica qué cambió, quién lo hizo y cuándo, agrupado por periodo académico.</li>
      </ul>
    </div>

    <h2>1. Resumen de la trayectoria</h2>
    <p>${esc(resumenTrayectoria(periodos))}</p>
    ${tablaIndicadores}

    <h2>2. Estado actual</h2>
    ${tablaDatos(datos.vigente, leyenda, "Estado actual de la iniciativa")}

    <h2>3. Trayectoria por periodos académicos</h2>
    ${tablaResumenPeriodos(periodos, leyenda)}
    ${periodos.map((p, i) => seccionPeriodo(p, i, leyenda)).join("")}

    ${
      sinPeriodo.length
        ? `<h2>4. Cambios sin periodo académico</h2>
           <p>Se hicieron cuando no había ningún periodo académico al cual asociarlos.</p>
           ${tablaCambios(sinPeriodo, leyenda, "Cambios sin periodo académico")}`
        : ""
    }`;

  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<title>Trayectoria - ${esc(datos.nombre)}</title>
<style>${ESTILOS}</style></head>
<body>
  <table class="pagina">
    <thead><tr><td>
      <div class="encabezado">
        <div class="marca-ufps">
          <img src="${esc(urlLogo)}" alt="UFPS">
          <span>Universidad Francisco<br>de Paula Santander</span>
        </div>
        <div class="separador"></div>
        <div class="programa">Programa de<br>Ingeniería de Sistemas</div>
      </div>
    </td></tr></thead>
    <tfoot><tr><td>
      <div class="pie">${PIE.map(esc).join("<br>")}</div>
    </td></tr></tfoot>
    <tbody><tr><td>${cuerpo}</td></tr></tbody>
  </table>
</body></html>`;
}

// Imprime el informe desde un iframe oculto: el usuario elige "Guardar como PDF" en el diálogo.
// El evento load del iframe espera al logo, así que la primera página ya sale con el encabezado completo.
export function descargarInforme({ datos, generadoPor }) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.tabIndex = -1;
  Object.assign(iframe.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });

  const quitar = () => iframe.remove();
  iframe.onload = () => {
    const ventana = iframe.contentWindow;
    if (!ventana) return quitar();
    ventana.onafterprint = () => setTimeout(quitar, 500);
    ventana.focus();
    ventana.print();
    // Respaldo por si el navegador no dispara afterprint
    setTimeout(quitar, 60000);
  };
  iframe.srcdoc = construirInforme({ datos, generadoPor, urlLogo: `${window.location.origin}/ufps-logo.png` });
  document.body.appendChild(iframe);
}
