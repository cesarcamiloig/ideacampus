// Utilidades de la trayectoria por periodos académicos (HU-22).
// Recordatorio del contrato: `vigente` es el estado real al consultar; `periodos[].evidencia`
// es solo la foto histórica al cerrar cada periodo y nunca se usa como dato actual.

// "en_revision" → "En revision"
export function textoLegible(valor) {
  const texto = String(valor ?? "").replace(/_/g, " ").trim();
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// ---------------------------------------------------------------------------
// Fechas
// ---------------------------------------------------------------------------

// "AAAA-MM-DD" se interpreta como hora local: new Date("2026-01-15") en Colombia mostraría el 14
export function aFecha(valor) {
  if (!valor) return null;
  const texto = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? `${valor}T00:00:00` : valor;
  const fecha = new Date(texto);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

export function formatFecha(valor) {
  const fecha = aFecha(valor);
  return fecha ? fecha.toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" }) : null;
}

export function formatFechaHora(valor) {
  const fecha = aFecha(valor);
  return fecha
    ? fecha.toLocaleString("es-CO", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : null;
}

export function rangoPeriodo(periodo) {
  const inicio = formatFecha(periodo.fecha_inicio);
  const fin = formatFecha(periodo.fecha_fin);
  if (inicio && fin) return `${inicio} – ${fin}`;
  return inicio || fin || "Sin fechas registradas";
}

// ---------------------------------------------------------------------------
// Notas (llegan como texto: "4.60", "3.7" o null)
// ---------------------------------------------------------------------------

export function aNota(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

export function formatNota(valor) {
  const nota = aNota(valor);
  return nota === null ? null : nota.toFixed(2);
}

// Con parcial: true los hitos sin calificar cuentan como 0: no basta con nota_global >= 3
export function resumenNotas(notas) {
  const nota = aNota(notas?.nota_global);
  if (!notas || nota === null) return { valor: "Sin calificar", detalle: "Ningún hito evaluado todavía" };
  const evaluados = `${notas.hitos_evaluados ?? 0} de ${notas.hitos_totales ?? 0} hitos evaluados`;
  if (notas.parcial) return { valor: nota.toFixed(2), detalle: `Parcial · ${evaluados}` };
  return { valor: nota.toFixed(2), detalle: nota >= 3 ? "Aprobado por hitos" : "No alcanza 3.0" };
}

// ---------------------------------------------------------------------------
// Resultado del periodo y estado del proyecto (tonos de Distintivo: paleta UFPS)
// ---------------------------------------------------------------------------

const RESULTADOS = {
  en_curso: { texto: "En curso", tono: "oscuro" },
  trasladado: { texto: "Pasó al siguiente periodo", tono: "gris" },
  aprobado: { texto: "Aprobado", tono: "rojo" },
  finalizado: { texto: "Finalizado", tono: "oscuro" },
  cancelado: { texto: "Cancelado", tono: "alerta" },
};

export function infoResultado(resultado) {
  if (resultado === null || resultado === undefined) return { texto: "Antes de ser proyecto", tono: "contorno" };
  return RESULTADOS[resultado] || { texto: textoLegible(resultado), tono: "gris" };
}

const ESTADOS_PROYECTO = {
  activo: "rojo",
  pausado: "gris",
  finalizado: "oscuro",
  cancelado: "alerta",
};

export function tonoEstadoProyecto(estado) {
  return ESTADOS_PROYECTO[estado] || "gris";
}

// ---------------------------------------------------------------------------
// Cambios
// ---------------------------------------------------------------------------

export const CATEGORIAS = {
  iniciativa: "Iniciativa",
  proyecto: "Proyecto",
  equipo: "Equipo",
  mentoria: "Mentoría",
  evaluacion: "Evaluación",
  madurez: "Madurez",
};

export function etiquetaCategoria(categoria) {
  return CATEGORIAS[categoria] || textoLegible(categoria) || "Otro";
}

// Los valores llegan sin formato: notas como "3.7" o "3.70" y estados en minúscula
function formatValor(valor, categoria) {
  if (valor === null || valor === undefined) return null;
  if (categoria === "evaluacion") return formatNota(valor) ?? String(valor);
  if (/^M\d$/i.test(valor)) return String(valor).toUpperCase();
  return textoLegible(valor);
}

// null → valor: se asignó; valor → null: se quitó; valor → valor: se cambió
export function describirCambio(cambio) {
  const anterior = formatValor(cambio.valor_anterior, cambio.categoria);
  const nuevo = formatValor(cambio.valor_nuevo, cambio.categoria);
  if (anterior === null && nuevo !== null) return { tipo: "asignado", anterior, nuevo };
  if (anterior !== null && nuevo === null) return { tipo: "quitado", anterior, nuevo };
  return { tipo: "cambiado", anterior, nuevo };
}

export function contarPorCategoria(listas) {
  const conteo = {};
  listas.flat().forEach((c) => {
    conteo[c.categoria] = (conteo[c.categoria] || 0) + 1;
  });
  return conteo;
}
