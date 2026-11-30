import { apiClient } from "../../../services/apiClient";
import { comoLista, llamar } from "../../gestion_acompaniamiento/services/errores";

// Contrato de la HU-13: iniciativas en el nivel máximo de madurez (M9 / TRL 9), elegibles para
// propiedad intelectual. Solo lectura para admin, coordinador, dirección y tutor.
// Cada elemento: { id_iniciativa, nombre, descripcion, tipo, origen_academico, detalle_origen,
//   sector_tecnologico, nivel_madurez, etapa_actual, estado, radicado, fecha_postulacion,
//   fecha_actualizacion, elegible_patente,
//   autor: { id_usuario, nombre, correo } | null,
//   convocatoria: { id_convocatoria, nombre, categoria, periodo } | null,
//   proyecto: { id_proyecto, nombre_proyecto, estado, coordinador, tutor } | null,
//   equipo: { id_equipo, nombre_equipo, estudiante_lider } | null }
export async function getEmprendimientosMadurezMaxima() {
  const data = await llamar(() => apiClient.get("/emprendimientos/madurez-maxima/"));
  return comoLista(data);
}
