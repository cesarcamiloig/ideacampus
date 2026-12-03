import { apiClient } from "../../../services/apiClient";

export async function fetchEstudiantes(filtro = "") {
  const query = filtro.trim() ? `?nombre=${encodeURIComponent(filtro.trim())}` : "";
  const estudiantes = await apiClient.get(`/estudiantes-disponibles/${query}`);
  return estudiantes.map(({ id_usuario, nombre, correo }) => ({
    id: id_usuario,
    nombre,
    correo,
  }));
}

export async function registerEquipo(equipo) {
  return apiClient.post("/equipos/crear/", equipo);
}

export async function obtenerMiEquipo() {
  return apiClient.get("/equipos/mi-equipo/");
}

export async function actualizarEquipo(idEquipo, datos) {
  return apiClient.patch(`/equipos/${idEquipo}/`, datos);
}

export async function eliminarMiembro(idEquipo, idUsuario) {
  return apiClient.delete(`/equipos/${idEquipo}/miembros/${idUsuario}/`);
}

export async function agregarMiembro(idEquipo, idUsuario) {
  return apiClient.post(`/equipos/${idEquipo}/miembros/`, { id_usuario: idUsuario });
}

export async function eliminarEquipo(idEquipo) {
  if (idEquipo) {
    return apiClient.delete(`/equipos/${idEquipo}/`);
  }
  return apiClient.delete("/equipos/mi-equipo/");
}

export async function obtenerMisIniciativasAprobadas() {
  try {
    const data = await apiClient.get("/iniciativas/mis-aprobadas/");
    return Array.isArray(data) ? data : data?.results || [];
  } catch {
    try {
      // Solo las del usuario de la sesión, aunque también tenga roles de gestión
      const data = await apiClient.get("/iniciativas/mias/");
      const lista = Array.isArray(data) ? data : data?.results || [];
      const estadosAprobados = ["aprobada", "aprobado", "aceptada", "aceptado", "validada", "validado"];
      return lista.filter(
        (i) => estadosAprobados.includes((i.estado || "").toLowerCase().trim()) && !i.tiene_equipo
      );
    } catch {
      return [];
    }
  }
}
// El integrante se sale de su equipo y queda desvinculado: sus actividades pendientes pasan al líder.
// El líder y el titular de la iniciativa no pueden (responde 400 con el motivo).
// { message, actividades_reasignadas }
export async function salirDelEquipo() {
  return apiClient.post("/equipos/mi-equipo/salir/");
}
