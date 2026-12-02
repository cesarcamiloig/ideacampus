// Informe de trayectoria para acreditación (HU-22).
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

function tablaDatos(version) {
  const filas = filasDeVersion(version)
    .map((f) => `<tr><th>${esc(f.etiqueta)}</th><td>${esc(f.valor)}</td></tr>`)
    .join("");
  return `<table class="datos"><tbody>${filas}</tbody></table>`;
}

function tablaCambios(cambios) {
  if (!cambios?.length) return `<p class="suave">No se registraron cambios.</p>`;
  const filas = cambios
    .map(
      (c) =>
        `<tr><td class="fecha">${esc(formatFechaHora(c.fecha) || "Sin fecha")}</td><td>${esc(textoFrase(c))}</td><td>${esc(
          c.autor || "No registrado",
        )}</td></tr>`,
    )
    .join("");
  return `<table class="cambios"><thead><tr><th>Fecha</th><th>Cambio</th><th>Hecho por</th></tr></thead><tbody>${filas}</tbody></table>`;
}

function seccionPeriodo(periodo, indice) {
  const resultado = infoResultado(periodo.resultado);
  const fechas = [
    periodo.fecha_vinculacion && `Vinculado el ${formatFecha(periodo.fecha_vinculacion)}`,
    periodo.fecha_cierre && `Cerrado el ${formatFecha(periodo.fecha_cierre)}`,
  ]
    .filter(Boolean)
    .join(" · ");

  let estado = "";
  if (periodo.es_actual) estado = `<p class="nota">Periodo en curso: su estado es el vigente (ver "Estado actual").</p>`;
  else if (periodo.evidencia) estado = `<h4>Cómo terminó en ${esc(periodoCorto(periodo))}</h4>${tablaDatos(periodo.evidencia)}`;
  else if (periodo.fecha_cierre && periodo.resultado !== null && periodo.resultado !== undefined)
    estado = `<p class="nota">No se conserva registro de cómo terminó este periodo.</p>`;

  return `
    <section class="periodo">
      <p class="rotulo">Periodo ${indice + 1}${periodo.es_actual ? " · actual" : ""}</p>
      <h3>${esc(periodo.nombre || periodoCorto(periodo))} <span class="resultado">${esc(resultado.texto)}</span></h3>
      <p class="suave">${esc(rangoPeriodo(periodo))}${fechas ? ` · ${esc(fechas)}` : ""}</p>
      ${resultado.explicacion ? `<p>${esc(resultado.explicacion)}</p>` : ""}
      ${estado}
      <h4>Cambios del periodo (${periodo.cambios?.length || 0})</h4>
      ${tablaCambios(periodo.cambios)}
    </section>`;
}

const ESTILOS = `
  @page { size: letter; margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", system-ui, -apple-system, sans-serif; color: #0f172a; font-size: 11px; line-height: 1.45; margin: 0; }
  header { border-bottom: 3px solid #c81e1e; padding-bottom: 10px; margin-bottom: 14px; }
  .marca { color: #c81e1e; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; font-size: 10px; margin: 0; }
  h1 { font-size: 18px; margin: 4px 0 2px; }
  h2 { font-size: 15px; margin: 0 0 4px; }
  h3 { font-size: 13px; margin: 2px 0; }
  h4 { font-size: 11px; margin: 10px 0 4px; text-transform: uppercase; letter-spacing: .05em; color: #475569; }
  p { margin: 4px 0; }
  .suave { color: #64748b; }
  .rotulo { color: #c81e1e; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; font-size: 9px; margin: 0; }
  .resumen { font-size: 12px; font-weight: 600; }
  .indicadores { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 10px 0 4px; }
  .indicadores div { border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 8px; }
  .indicadores b { display: block; font-size: 14px; }
  .indicadores span { color: #64748b; font-size: 9px; text-transform: uppercase; letter-spacing: .05em; }
  section { margin-top: 16px; }
  .periodo { border-top: 1px solid #e2e8f0; padding-top: 10px; break-inside: avoid-page; }
  .resultado { font-size: 10px; font-weight: 600; border: 1px solid #0f172a; border-radius: 999px; padding: 1px 8px; margin-left: 6px; vertical-align: middle; }
  .nota { background: #f8fafc; border-left: 3px solid #c81e1e; padding: 6px 8px; }
  table { width: 100%; border-collapse: collapse; margin-top: 4px; }
  th, td { text-align: left; vertical-align: top; padding: 4px 6px; border-bottom: 1px solid #e2e8f0; }
  .datos th { width: 36%; color: #475569; font-weight: 600; }
  .cambios thead th { background: #f1f5f9; font-size: 9px; text-transform: uppercase; letter-spacing: .05em; color: #475569; }
  .cambios .fecha { white-space: nowrap; width: 24%; color: #475569; }
  tr { break-inside: avoid; }
  footer { margin-top: 20px; border-top: 1px solid #e2e8f0; padding-top: 8px; color: #64748b; font-size: 9px; }
`;

export function construirInforme({ datos, generadoPor }) {
  const ind = indicadoresTrayectoria(datos);
  const periodos = datos.periodos || [];
  const sinPeriodo = datos.cambios_sin_periodo || [];
  const ahora = new Date().toLocaleString("es-CO", { dateStyle: "long", timeStyle: "short" });
  const madurez =
    ind.avanceMadurez === null
      ? "Sin nivel"
      : ind.avanceMadurez === 0
        ? `Sin cambios (${ind.madurezActual})`
        : `${ind.avanceMadurez >= 0 ? "+" : ""}${ind.avanceMadurez} (${ind.madurezInicial} → ${ind.madurezActual})`;

  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<title>Trayectoria - ${esc(datos.nombre)}</title>
<style>${ESTILOS}</style></head>
<body>
  <header>
    <p class="marca">GENNOVA · Universidad Francisco de Paula Santander</p>
    <h1>Informe de trayectoria por periodos académicos</h1>
    <h2>${esc(datos.nombre)}</h2>
    <p class="suave">Generado el ${esc(ahora)}${generadoPor ? ` por ${esc(generadoPor)}` : ""}</p>
  </header>

  <p class="resumen">${esc(resumenTrayectoria(periodos))}</p>
  <div class="indicadores">
    <div><span>Periodos</span><b>${ind.periodos}</b>${ind.desde ? `desde ${esc(ind.desde)}` : ""}</div>
    <div><span>Cambios registrados</span><b>${ind.cambios}</b></div>
    <div><span>Tutores</span><b>${ind.tutores}</b></div>
    <div><span>Avance de madurez</span><b>${esc(madurez)}</b></div>
  </div>

  <section>
    <p class="rotulo">Estado actual</p>
    <h3>Cómo está hoy</h3>
    ${tablaDatos(datos.vigente)}
  </section>

  ${periodos.map(seccionPeriodo).join("")}

  ${
    sinPeriodo.length
      ? `<section class="periodo"><p class="rotulo">Sin periodo</p><h3>Cambios sin periodo académico</h3>
         <p>Se hicieron cuando no había ningún periodo académico al cual asociarlos.</p>${tablaCambios(sinPeriodo)}</section>`
      : ""
  }

  <footer>
    "Cómo terminó" es una foto histórica tomada al cerrar cada periodo y no se modifica después.
    El estado actual corresponde al momento en que se generó este informe.
  </footer>
</body></html>`;
}

// Imprime el informe desde un iframe oculto: el usuario elige "Guardar como PDF" en el diálogo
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
  iframe.srcdoc = construirInforme({ datos, generadoPor });
  document.body.appendChild(iframe);
}
