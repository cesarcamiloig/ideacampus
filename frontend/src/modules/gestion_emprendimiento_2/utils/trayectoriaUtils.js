// Utilidades de la trayectoria por periodos académicos (HU-22).
// Recordatorio del contrato: `vigente` es el estado real al consultar; `periodos[].evidencia`
// es solo la foto histórica al cerrar cada periodo y nunca se usa como dato actual.

// Valores en minúscula del backend que necesitan tilde o un texto más claro
const NOMBRES_VALOR = {
  en_revision: "En revisión",
  ideacion: "Ideación",
  validacion: "Validación",
  prototipo: "Prototipo",
  emprendimiento: "Emprendimiento",
  innovacion: "Innovación",
  asignatura: "Asignatura",
  semillero: "Semillero",
  trabajo_de_grado: "Trabajo de grado",
};

// "en_revision" → "En revisión"; "tutor_asignado" → "Tutor asignado"
export function textoLegible(valor) {
  const clave = String(valor ?? "").trim();
  if (NOMBRES_VALOR[clave.toLowerCase()]) return NOMBRES_VALOR[clave.toLowerCase()];
  const texto = clave.replace(/_/g, " ");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// Etiqueta corta del periodo para textos y la línea de semestres: "PER-2026-2" → "2026-2".
// El id completo sigue usándose como clave; el nombre largo ("Ciclo 2026-II") va en los títulos.
export function periodoCorto(periodo) {
  return String(periodo?.id_periodo ?? "").replace(/^PER-/i, "") || periodo?.nombre || "Periodo";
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

// texto: distintivo corto; explicacion: qué significa, en palabras, para quien no conoce el sistema
const RESULTADOS = {
  en_curso: {
    texto: "En curso",
    tono: "oscuro",
    explicacion: "Es el periodo actual: los datos que ves son los de hoy.",
  },
  trasladado: {
    texto: "Continuó al siguiente periodo",
    tono: "gris",
    explicacion: "No alcanzó a aprobar en este periodo (o estaba en pausa) y siguió en el siguiente.",
  },
  aprobado: {
    texto: "Aprobado",
    tono: "rojo",
    explicacion: "Terminó el periodo con todos sus hitos evaluados y nota de 3.0 o más.",
  },
  finalizado: {
    texto: "Finalizado",
    tono: "oscuro",
    explicacion: "El proyecto ya estaba finalizado cuando se cerró el periodo.",
  },
  cancelado: {
    texto: "Cancelado",
    tono: "alerta",
    explicacion: "El proyecto estaba cancelado cuando se cerró el periodo.",
  },
};

const SIN_PROYECTO = {
  texto: "Antes de ser proyecto",
  tono: "contorno",
  explicacion: "La iniciativa aún no era proyecto: aquí solo aparecen los cambios de su postulación.",
};

export function infoResultado(resultado) {
  if (resultado === null || resultado === undefined) return SIN_PROYECTO;
  return RESULTADOS[resultado] || { texto: textoLegible(resultado), tono: "gris", explicacion: "" };
}

// Frase de una línea con el recorrido completo:
// "Se postuló en 2025-2, se convirtió en proyecto en 2026-1 y hoy sigue en curso en 2026-2."
export function resumenTrayectoria(periodos) {
  if (!periodos?.length) return "Todavía no está vinculada a ningún periodo académico.";
  const primero = periodos[0];
  const comoProyecto = periodos.find((p) => p.resultado !== null && p.resultado !== undefined);
  const actual = periodos.find((p) => p.es_actual);
  const ultimo = periodos[periodos.length - 1];

  const partes = [];
  partes.push(comoProyecto === primero ? `Empezó como proyecto en ${periodoCorto(primero)}` : `Se postuló en ${periodoCorto(primero)}`);
  if (comoProyecto && comoProyecto !== primero) partes.push(`se convirtió en proyecto en ${periodoCorto(comoProyecto)}`);

  let cierre;
  if (!comoProyecto) cierre = "aún no se ha convertido en proyecto";
  // Si el periodo actual es el mismo en el que se volvió proyecto, no se repite el nombre
  else if (actual) cierre = actual === comoProyecto ? "hoy sigue en curso" : `hoy sigue en curso en ${periodoCorto(actual)}`;
  else cierre = `su último periodo fue ${periodoCorto(ultimo)} (${infoResultado(ultimo.resultado).texto.toLowerCase()})`;

  const inicio = partes.join(", ");
  const total = `${periodos.length} ${periodos.length === 1 ? "periodo académico" : "periodos académicos"}`;
  return `Ha pasado por ${total}. ${inicio} y ${cierre}.`;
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

const ROLES_PROYECTO = { tutor: "tutor", evaluador: "evaluador", coordinador: "coordinador" };

// Convierte un cambio en una frase en español corriente.
// Devuelve partes ({ texto } normal o { valor } resaltado) para que la vista ponga en negrita los valores.
// Si el campo no se reconoce, cae en una forma genérica que sirve para cualquiera.
export function fraseCambio(cambio) {
  const { tipo, anterior, nuevo } = describirCambio(cambio);
  const campo = (cambio.campo || "").trim();
  const clave = campo.toLowerCase();
  const t = (texto) => ({ texto });
  const v = (valor) => ({ valor });

  if (cambio.categoria === "evaluacion") {
    const hito = campo.match(/hito\s+(\d+)/i)?.[1];
    const elHito = hito ? `el hito ${hito}` : "un hito";
    const delHito = hito ? `del hito ${hito}` : "de un hito";
    if (tipo === "asignado") return [t(`Se calificó ${elHito} con `), v(nuevo)];
    if (tipo === "quitado") return [t(`Se borró la nota ${delHito} (era `), v(anterior), t(")")];
    return [t(`La nota ${delHito} cambió de `), v(anterior), t(" a "), v(nuevo)];
  }

  if (cambio.categoria === "madurez") {
    if (tipo === "asignado") return [t("El nivel de madurez quedó en "), v(nuevo)];
    if (tipo === "quitado") return [t("Se quitó el nivel de madurez "), v(anterior)];
    const sube = Number(String(nuevo).replace(/\D/g, "")) > Number(String(anterior).replace(/\D/g, ""));
    return [t(`El nivel de madurez ${sube ? "subió" : "bajó"} de `), v(anterior), t(" a "), v(nuevo)];
  }

  if (clave === "proyecto creado") return [t("Se creó el proyecto "), v(nuevo ?? campo)];
  if (clave === "equipo creado") return [t("Se creó el equipo "), v(nuevo ?? "")];
  if (clave === "equipo disuelto") return [t("Se disolvió el equipo "), v(anterior ?? nuevo ?? "")];

  const rol = ROLES_PROYECTO[clave] || (cambio.categoria === "mentoria" ? "mentor" : null);
  if (rol) {
    if (tipo === "asignado") return [t("Se asignó a "), v(nuevo), t(` como ${rol}`)];
    if (tipo === "quitado") return [t("Se retiró a "), v(anterior), t(` como ${rol}`)];
    return [t(`Cambió el ${rol}: `), v(anterior), t(" → "), v(nuevo)];
  }

  if (clave === "integrante del equipo") {
    if (tipo === "asignado") return [v(nuevo), t(" se unió al equipo")];
    if (tipo === "quitado") return [v(anterior), t(" salió del equipo")];
  }
  if (clave === "líder del equipo" || clave === "lider del equipo") {
    if (tipo === "asignado") return [v(nuevo), t(" quedó como líder del equipo")];
    if (tipo === "cambiado") return [t("El liderazgo del equipo pasó de "), v(anterior), t(" a "), v(nuevo)];
  }

  // "Estado de la iniciativa" / "Estado del proyecto" / "Etapa actual"
  const sujeto = clave.startsWith("estado de la iniciativa")
    ? "La iniciativa"
    : clave === "estado del proyecto"
      ? "El proyecto"
      : clave === "etapa actual"
        ? "La etapa"
        : null;
  if (sujeto) {
    if (tipo === "asignado") return [t(`${sujeto} quedó en `), v(nuevo)];
    if (tipo === "cambiado") return [t(`${sujeto} pasó de `), v(anterior), t(" a "), v(nuevo)];
  }

  // Genérico: "Sector tecnológico: Software"; "Nombre del equipo: A → B"
  if (tipo === "asignado") return [t(`${campo}: `), v(nuevo)];
  if (tipo === "quitado") return [t(`${campo}: se quitó `), v(anterior)];
  return [t(`${campo}: `), v(anterior), t(" → "), v(nuevo)];
}

export function contarPorCategoria(cambios) {
  const conteo = {};
  cambios.forEach((c) => {
    conteo[c.categoria] = (conteo[c.categoria] || 0) + 1;
  });
  return conteo;
}

// Frase de un cambio como texto plano (para el informe descargable)
export function textoFrase(cambio) {
  return fraseCambio(cambio)
    .map((parte) => parte.texto ?? parte.valor ?? "")
    .join("");
}

// ---------------------------------------------------------------------------
// Indicadores rápidos de la trayectoria
// ---------------------------------------------------------------------------

const numeroNivel = (nivel) => Number(String(nivel ?? "").replace(/\D/g, ""));

export function indicadoresTrayectoria(datos) {
  const periodos = datos.periodos || [];
  const cambios = [...periodos.flatMap((p) => p.cambios || []), ...(datos.cambios_sin_periodo || [])];

  // Tutores distintos: los de los cambios, los de cada foto de cierre y el de hoy
  const tutores = new Set();
  cambios
    .filter((c) => c.categoria === "proyecto" && (c.campo || "").trim().toLowerCase() === "tutor")
    .forEach((c) => {
      if (c.valor_anterior) tutores.add(c.valor_anterior);
      if (c.valor_nuevo) tutores.add(c.valor_nuevo);
    });
  periodos.forEach((p) => p.evidencia?.proyecto?.tutor?.nombre && tutores.add(p.evidencia.proyecto.tutor.nombre));
  if (datos.vigente?.proyecto?.tutor?.nombre) tutores.add(datos.vigente.proyecto.tutor.nombre);

  // Madurez: del primer nivel conocido al de hoy
  const cambiosMadurez = cambios
    .filter((c) => c.categoria === "madurez")
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  const primeraFoto = periodos.find((p) => p.evidencia?.madurez?.nivel)?.evidencia.madurez.nivel;
  const madurezActual = datos.vigente?.madurez?.nivel || null;
  const madurezInicial =
    cambiosMadurez[0]?.valor_anterior || cambiosMadurez[0]?.valor_nuevo || primeraFoto || madurezActual;

  return {
    periodos: periodos.length,
    desde: periodos[0] ? periodoCorto(periodos[0]) : null,
    cambios: cambios.length,
    tutores: tutores.size,
    madurezInicial: madurezInicial ? String(madurezInicial).toUpperCase() : null,
    madurezActual: madurezActual ? String(madurezActual).toUpperCase() : null,
    avanceMadurez: madurezInicial && madurezActual ? numeroNivel(madurezActual) - numeroNivel(madurezInicial) : null,
  };
}

// ---------------------------------------------------------------------------
// Versiones: cada foto de cierre de periodo, más el estado de hoy
// ---------------------------------------------------------------------------

export function versionesDisponibles(datos) {
  const versiones = (datos.periodos || [])
    .filter((p) => p.evidencia)
    .map((p) => ({
      clave: `cierre-${p.id_periodo}`,
      etiqueta: `Cierre de ${periodoCorto(p)}`,
      detalle: formatFecha(p.fecha_cierre),
      datos: p.evidencia,
    }));
  versiones.push({ clave: "hoy", etiqueta: "Hoy", detalle: "estado vigente", datos: datos.vigente || {} });
  return versiones;
}

// Datos de una versión como filas comparables { clave, etiqueta, valor }
export function filasDeVersion(version) {
  const proyecto = version?.proyecto;
  const iniciativa = version?.iniciativa;
  const equipo = version?.equipo;
  const notas = version?.notas;
  const nombres = (lista, vacio) => (lista?.length ? lista.map((x) => x?.nombre).filter(Boolean).join(", ") : vacio);
  const nota = resumenNotas(notas);
  const actividades = version?.actividades;

  const filas = [
    ["estado_iniciativa", "Estado de la iniciativa", iniciativa?.estado ? textoLegible(iniciativa.estado) : "Sin estado"],
    ["estado_proyecto", "Estado del proyecto", proyecto?.estado ? textoLegible(proyecto.estado) : "Sin proyecto"],
    ["etapa", "Etapa", iniciativa?.etapa_actual ? textoLegible(iniciativa.etapa_actual) : "Sin etapa"],
    ["nota", "Nota global", notas ? `${nota.valor} (${nota.detalle.toLowerCase()})` : "Sin calificar"],
    ["madurez", "Nivel de madurez", version?.madurez?.nivel || "Sin nivel"],
    ["tutor", "Tutor", proyecto?.tutor?.nombre || "Sin asignar"],
    ["evaluador", "Evaluador", proyecto?.evaluador?.nombre || "Sin asignar"],
    ["coordinador", "Coordinador", proyecto?.coordinador?.nombre || "Sin asignar"],
    ["mentores", "Mentores", nombres(proyecto?.mentores, "Sin mentores")],
    ["equipo", "Equipo", equipo?.nombre || "Sin equipo"],
    ["lider", "Líder del equipo", equipo?.lider?.nombre || "Sin líder"],
    ["integrantes", "Integrantes", nombres(equipo?.miembros, "Sin integrantes")],
    ["actividades", "Actividades completadas", actividades?.total ? `${actividades.completadas ?? 0} de ${actividades.total}` : "Sin actividades"],
    ["evidencias", "Evidencias cargadas", String(version?.evidencias?.length ?? 0)],
    ["registros", "Registros de avance", String(version?.registros_avance ?? 0)],
  ];
  (notas?.hitos || []).forEach((hito) => {
    const nombre = hito.nombre && hito.nombre !== `Hito ${hito.numero_hito}` ? `: ${hito.nombre}` : "";
    filas.push([`hito-${hito.numero_hito}`, `Hito ${hito.numero_hito}${nombre}`, formatNota(hito.nota) ?? "Sin calificar"]);
  });
  return filas.map(([clave, etiqueta, valor]) => ({ clave, etiqueta, valor }));
}
