import { apiClient } from "../../../services/apiClient";
import { getConvocatorias, getConvocatoriaById } from "./convocatoriaService";

const STORAGE_PREFIX = "ideacampus:postulaciones:";

// ==========================================
// Gestión de Postulaciones e Iniciativas
// ==========================================

/**
 * Normaliza un objeto devuelto por el backend /iniciativas/ al formato
 * consumido por la interfaz de usuario de expedientes y postulaciones.
 */
function normalizarIniciativaParaUI(item) {
  const anio = item.fecha_postulacion ? new Date(item.fecha_postulacion).getFullYear() : new Date().getFullYear();
  const radicado = item.radicado || `UFPS-POST-${anio}-${String(item.id_iniciativa ?? "").padStart(4, "0")}`;

  return {
    id: `ini-${item.id_iniciativa}`,
    id_iniciativa: item.id_iniciativa,
    radicado,
    fecha_radicacion: item.fecha_postulacion || new Date().toISOString(),
    estado: item.estado || "pendiente", // 'pendiente' | 'en_revision' | 'aprobada' | 'aceptada' | 'rechazada'
    tiene_equipo: Boolean(item.tiene_equipo),
    equipo_id: item.equipo_id || null,
    equipo_nombre: item.equipo_nombre || null,
    // { id_proyecto, tiene_tutor, tiene_evaluador, mentores_asignados } o null si aún no hay proyecto
    proyecto: item.proyecto || null,
    // Solo datos reales del backend: si falta uno queda vacío y la interfaz no inventa nada
    convocatoria: {
      id_convocatoria: item.convocatoria,
      nombre: item.convocatoria_nombre || null,
      categoria: item.convocatoria_categoria || null,
      periodo_nombre: item.periodo_nombre || null,
    },
    iniciativa: {
      titulo: item.nombre,
      categoria: item.sector_tecnologico || null,
      resumen_ejecutivo: item.descripcion || "",
      problema_solucion: item.descripcion || "",
      trl_inicial: item.etapa_actual || null,
      impacto_esperado: null,
    },
    origen_academico: {
      tipo: item.origen_academico || null,
      asignatura_nombre: item.detalle_origen || "",
      descripcion_origen: item.detalle_origen || "",
    },
    equipo: {
      lider: {
        id_usuario: item.usuario,
        nombre: item.usuario_nombre || "",
        correo: item.usuario_correo || "",
        rol: "Líder de Iniciativa",
      },
      integrantes: [],
    },
    documentacion: {
      archivos: (item.documentos || []).map((doc) => ({
        id: doc.id_documento,
        nombre: doc.nombre_original || "documento_adjunto.pdf",
        tamanio: doc.tamano_bytes ? `${(doc.tamano_bytes / (1024 * 1024)).toFixed(2)} MB` : "PDF",
        url: doc.url_archivo,
      })),
    },
    declaracion_veracidad: true,
    declaracion_autor: true,
  };
}

/**
 * Obtiene las convocatorias abiertas disponibles para que los estudiantes postulen.
 */
export async function getConvocatoriasAbiertas(params = {}) {
  try {
    const data = await getConvocatorias({ estado: "abierta", ...params });
    if (Array.isArray(data)) {
      return data;
    }
    if (data && Array.isArray(data.results)) {
      return data.results;
    }
    return [];
  } catch (err) {
    console.error("Error al obtener convocatorias abiertas:", err.message);
    throw err;
  }
}

/**
 * Obtiene las postulaciones realizadas por el estudiante actual desde el backend.
 * Usa /iniciativas/mias/ y no el listado general: si el usuario también tiene un rol
 * de gestión (admin, coordinador...), el listado general le devolvería todas las iniciativas.
 */
export async function getMisPostulaciones(usuario) {
  const usuarioId = usuario?.id_usuario || (typeof usuario === "string" || typeof usuario === "number" ? usuario : "default");
  const key = `${STORAGE_PREFIX}${usuarioId}`;

  try {
    const remoteData = await apiClient.get("/iniciativas/mias/");
    const lista = Array.isArray(remoteData) ? remoteData : remoteData?.results || [];
    const normalizadas = lista.map(normalizarIniciativaParaUI);
    localStorage.setItem(key, JSON.stringify(normalizadas));
    return normalizadas;
  } catch (err) {
    console.warn("No se pudo conectar a /iniciativas/mias/, verificando caché local:", err?.message);
    // Fallback a almacenamiento local SOLO si hubo error de conexión
    try {
      const local = localStorage.getItem(key);
      if (local) {
        return JSON.parse(local);
      }
    } catch (storageErr) {
      console.error("Error leyendo postulaciones locales:", storageErr);
    }
    return [];
  }
}

/**
 * Obtiene todas las iniciativas registradas (para uso de coordinadores y administradores).
 */
export async function getTodasLasIniciativas() {
  try {
    const remoteData = await apiClient.get("/iniciativas/");
    const lista = Array.isArray(remoteData) ? remoteData : remoteData?.results || [];
    return lista.map(normalizarIniciativaParaUI);
  } catch (err) {
    console.error("Error al obtener todas las iniciativas:", err);
    throw err;
  }
}

/**
 * Cambia el estado de una iniciativa (aprobada, rechazada, etc.) por parte del coordinador o admin.
 */
export async function cambiarEstadoIniciativa(idIniciativa, nuevoEstado, idCoordinador = null) {
  const id = String(idIniciativa).replace(/^ini-/, "");
  const payload = { estado: nuevoEstado };
  if (idCoordinador) {
    payload.id_coordinador = idCoordinador;
  }
  const response = await apiClient.patch(`/iniciativas/${id}/cambiar-estado/`, payload);
  return normalizarIniciativaParaUI(response);
}

/**
 * Lista los coordinadores activos que pueden asignarse al proyecto al aprobar una iniciativa.
 */
export async function getCoordinadores() {
  const data = await apiClient.get("/iniciativas/coordinadores/");
  return Array.isArray(data) ? data : [];
}

/**
 * Registra una nueva postulación de iniciativa a una convocatoria abierta (HU-03).
 * Soporta carga real de archivo PDF mediante multipart/form-data.
 */
export async function registrarPostulacion(postulacionData, usuario, convocatoria) {
  const formData = new FormData();
  if (postulacionData instanceof FormData) {
    for (const [campo, valor] of postulacionData.entries()) {
      formData.append(campo, valor);
    }
  } else {
    // Solo lo que escribió el estudiante: nada de valores por defecto inventados. Si falta un
    // campo obligatorio, el backend responde 400 y el formulario muestra el error.
    const campos = {
      convocatoria: postulacionData.convocatoria || postulacionData.id_convocatoria,
      nombre: (postulacionData.nombre || postulacionData.titulo || "").trim().slice(0, 150),
      descripcion: (postulacionData.descripcion || postulacionData.resumen_ejecutivo || "").trim(),
      tipo: postulacionData.tipo,
      origen_academico: postulacionData.origen_academico,
      detalle_origen: (postulacionData.detalle_origen || postulacionData.asignatura_nombre || "").trim().slice(0, 150),
      sector_tecnologico: (postulacionData.sector_tecnologico || postulacionData.categoria || "").trim().slice(0, 100),
      etapa_actual: (postulacionData.etapa_actual || postulacionData.trl_inicial || "").trim().slice(0, 50),
    };
    Object.entries(campos).forEach(([campo, valor]) => {
      if (valor !== undefined && valor !== null && valor !== "") formData.append(campo, valor);
    });

    if (postulacionData.documento_adjunto instanceof File) {
      formData.append("documento_adjunto", postulacionData.documento_adjunto);
    } else if (postulacionData.archivo_file instanceof File) {
      formData.append("documento_adjunto", postulacionData.archivo_file);
    } else if (Array.isArray(postulacionData.archivos)) {
      const rawFileObj = postulacionData.archivos.find((a) => a.file instanceof File);
      if (rawFileObj) {
        formData.append("documento_adjunto", rawFileObj.file);
      }
    }
  }

  const createdIni = await apiClient.post("/iniciativas/", formData);
  const uiPostulacion = normalizarIniciativaParaUI(createdIni);

  const usuarioId = usuario?.id_usuario || "default";
  const key = `${STORAGE_PREFIX}${usuarioId}`;
  try {
    const anteriores = JSON.parse(localStorage.getItem(key) || "[]");
    localStorage.setItem(key, JSON.stringify([uiPostulacion, ...anteriores]));
  } catch (error) {
    console.error("No se pudo guardar el comprobante de la iniciativa localmente:", error);
  }

  return uiPostulacion;
}

export async function descargarDocumentoIniciativa(idIniciativa) {
  return apiClient.download(`/iniciativas/${idIniciativa}/documento/`);
}

/**
 * Cancela una postulación previa local si está en estado inicial.
 */
export async function cancelarPostulacion(radicado, usuarioId) {
  const key = `${STORAGE_PREFIX}${usuarioId || "default"}`;
  try {
    const actual = localStorage.getItem(key);
    if (!actual) return false;
    let lista = JSON.parse(actual);
    lista = lista.filter((p) => p.radicado !== radicado);
    localStorage.setItem(key, JSON.stringify(lista));
    return true;
  } catch {
    return false;
  }
}

