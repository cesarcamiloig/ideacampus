import { apiClient } from "../../../services/apiClient";
import { llamar } from "../../gestion_acompaniamiento/services/errores";

// Trayectoria por periodos académicos (HU-22). Solo Dirección del Programa y admin.
// GET /iniciativas/{id}/trayectoria/ o /proyectos/{id}/trayectoria/ (misma respuesta, sin parámetros).
// Se prefiere la de iniciativas: funciona aunque la iniciativa no tenga proyecto (p. ej. rechazada).
// No confundir con getTrayectoria de registroAvanceService.js: aquel es el avance por etapas (HU-19).
export async function getTrayectoria({ idIniciativa, idProyecto }) {
  const ruta = idIniciativa ? `/iniciativas/${idIniciativa}` : `/proyectos/${idProyecto}`;
  return llamar(() => apiClient.get(`${ruta}/trayectoria/`));
}
