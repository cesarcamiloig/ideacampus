// Datos de prueba de la trayectoria por periodos (HU-22), con la forma exacta del contrato del backend.
// Solo se usan mientras USAR_DATOS_DE_PRUEBA esté activo en trayectoriaService.js.
// Recorre los casos de la guía: periodo antes de ser proyecto, periodo cerrado con foto,
// periodo actual sin foto, cambios del sistema (id_autor null) y cambios sin periodo.

const persona = (id_usuario, nombre, correo) => ({ id_usuario, nombre, correo });

const ESTUDIANTE = persona(6, "Laura Gómez", "lauragomez@ufps.edu.co");
const INTEGRANTE = persona(7, "Andrés Ruiz", "andresruiz@ufps.edu.co");
const COORDINADOR = persona(3, "Carlos Pérez", "carlosperez@ufps.edu.co");
const EVALUADOR = persona(1, "Marta Rincón", "martarincon@ufps.edu.co");
const TUTOR_ANTERIOR = persona(4, "Ana Torres", "anatorres@ufps.edu.co");
const TUTOR = persona(5, "Jorge Castillo", "jorgecastillo@ufps.edu.co");
const MENTOR = persona(8, "Luis Mendoza", "luismendoza@empresa.co");

function foto({ nombre, idIniciativa, idProyecto, tutor, mentores, notaHito1, madurez, etapa, actividades, registros }) {
  const nota1 = notaHito1 === null ? null : notaHito1.toFixed(2);
  return {
    proyecto: {
      id_proyecto: idProyecto,
      nombre,
      descripcion: "Plataforma para conectar productores locales con tiendas de barrio.",
      estado: "activo",
      coordinador: COORDINADOR,
      evaluador: EVALUADOR,
      tutor,
      mentores,
    },
    iniciativa: {
      id_iniciativa: idIniciativa,
      nombre,
      descripcion: "Plataforma para conectar productores locales con tiendas de barrio.",
      tipo: "emprendimiento",
      origen_academico: "asignatura",
      detalle_origen: "Análisis y Diseño de Sistemas",
      sector_tecnologico: "software",
      etapa_actual: etapa,
      estado: "aprobada",
      titular: ESTUDIANTE,
    },
    equipo: { nombre: "Los Pioneros", lider: ESTUDIANTE, miembros: [ESTUDIANTE, INTEGRANTE] },
    notas: {
      // Con hitos sin calificar, el backend los cuenta como 0 en la nota global
      nota_global: nota1 === null ? null : (Number(nota1) * 0.6).toFixed(2),
      parcial: true,
      hitos_evaluados: nota1 === null ? 0 : 1,
      hitos_totales: 2,
      hitos: [
        { numero_hito: 1, nombre: "Validación del problema", ponderacion: "60.00", nota: nota1, evaluado: nota1 !== null },
        { numero_hito: 2, nombre: "Prototipo funcional", ponderacion: "40.00", nota: null, evaluado: false },
      ],
    },
    evaluaciones: nota1 === null ? [] : [
      {
        hito: "Validación del problema",
        numero_hito: 1,
        evaluador: EVALUADOR,
        nota_final: nota1,
        comentario: "Buen avance en la validación con usuarios.",
        criterios: [],
      },
    ],
    madurez: { nivel: madurez, criterio_cumplido: null, fecha: null },
    evidencias: [{ id: 1, titulo: "Entrevistas a productores", hito: "Validación del problema" }],
    actividades: actividades,
    registros_avance: registros,
  };
}

function cambio(fecha, categoria, campo, valor_anterior, valor_nuevo, autor = COORDINADOR) {
  return {
    fecha,
    categoria,
    campo,
    valor_anterior,
    valor_nuevo,
    id_autor: autor ? autor.id_usuario : null,
    autor: autor ? autor.nombre : "Sistema",
  };
}

export function trayectoriaDePrueba({ idIniciativa, idProyecto, nombre }) {
  const titulo = nombre || "Mercado Local Conectado";
  const idIni = idIniciativa ?? 1;
  const idProy = idProyecto ?? 1;

  return {
    id_iniciativa: idIni,
    id_proyecto: idProy,
    nombre: titulo,
    vigente: foto({
      nombre: titulo,
      idIniciativa: idIni,
      idProyecto: idProy,
      tutor: TUTOR,
      mentores: [],
      notaHito1: 4.6,
      madurez: "M3",
      etapa: "prototipo",
      actividades: { total: 8, completadas: 5 },
      registros: 6,
    }),
    periodos: [
      {
        id_periodo: "2025-2",
        nombre: "Periodo 2025-2",
        fecha_inicio: "2025-07-15",
        fecha_fin: "2025-12-15",
        resultado: null,
        fecha_vinculacion: null,
        fecha_cierre: "2026-01-15T13:00:00Z",
        es_actual: false,
        evidencia: null,
        cambios: [
          cambio("2025-11-03T15:10:00Z", "iniciativa", "Estado de la iniciativa", null, "radicada", ESTUDIANTE),
          cambio("2025-11-20T21:45:00Z", "iniciativa", "Estado de la iniciativa", "radicada", "en_revision"),
        ],
      },
      {
        id_periodo: "2026-1",
        nombre: "Periodo 2026-1",
        fecha_inicio: "2026-01-15",
        fecha_fin: "2026-06-30",
        resultado: "trasladado",
        fecha_vinculacion: "2026-01-20T15:00:00Z",
        fecha_cierre: "2026-07-15T13:00:00Z",
        es_actual: false,
        evidencia: foto({
          nombre: titulo,
          idIniciativa: idIni,
          idProyecto: idProy,
          tutor: TUTOR_ANTERIOR,
          mentores: [MENTOR],
          notaHito1: 3.85,
          madurez: "M1",
          etapa: "validacion",
          actividades: { total: 5, completadas: 3 },
          registros: 2,
        }),
        cambios: [
          cambio("2026-01-20T14:58:00Z", "iniciativa", "Estado de la iniciativa", "en_revision", "aprobada"),
          cambio("2026-01-20T15:00:00Z", "proyecto", "Proyecto creado", null, titulo),
          cambio("2026-01-20T15:00:00Z", "proyecto", "Coordinador", null, COORDINADOR.nombre),
          cambio("2026-01-22T10:00:00Z", "equipo", "Equipo creado", null, "Los Pioneros", ESTUDIANTE),
          cambio("2026-01-22T10:05:00Z", "equipo", "Integrante del equipo", null, INTEGRANTE.nombre, ESTUDIANTE),
          cambio("2026-02-02T16:20:00Z", "proyecto", "Tutor", null, TUTOR_ANTERIOR.nombre),
          cambio("2026-02-02T16:25:00Z", "proyecto", "Evaluador", null, EVALUADOR.nombre),
          cambio("2026-02-10T09:00:00Z", "mentoria", "Mentor", null, MENTOR.nombre),
          cambio("2026-03-10T14:30:00Z", "evaluacion", `Nota del hito 1 (${EVALUADOR.nombre})`, null, "3.85", EVALUADOR),
          cambio("2026-04-18T11:00:00Z", "madurez", "Nivel de madurez", "M0", "M1", EVALUADOR),
          cambio("2026-05-05T08:30:00Z", "iniciativa", "Etapa actual", "ideacion", "validacion", null),
        ],
      },
      {
        id_periodo: "2026-2",
        nombre: "Periodo 2026-2",
        fecha_inicio: "2026-07-15",
        fecha_fin: "2026-12-15",
        resultado: "en_curso",
        fecha_vinculacion: "2026-07-15T13:00:00Z",
        fecha_cierre: null,
        es_actual: true,
        evidencia: null,
        cambios: [
          cambio("2026-07-28T15:00:00Z", "mentoria", "Mentor", MENTOR.nombre, null),
          cambio("2026-08-04T10:15:00Z", "proyecto", "Tutor", TUTOR_ANTERIOR.nombre, TUTOR.nombre),
          cambio("2026-09-02T16:00:00Z", "evaluacion", `Nota del hito 1 (${EVALUADOR.nombre})`, "3.85", "4.6", EVALUADOR),
          cambio("2026-09-20T12:40:00Z", "madurez", "Nivel de madurez", "M1", "M3", EVALUADOR),
          cambio("2026-10-01T08:30:00Z", "iniciativa", "Etapa actual", "validacion", "prototipo", null),
        ],
      },
    ],
    cambios_sin_periodo: [
      cambio("2025-06-12T09:00:00Z", "iniciativa", "Sector tecnológico", null, "software", null),
    ],
  };
}
