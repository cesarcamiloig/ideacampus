import { apiClient } from "../../../services/apiClient";
import { llamar } from "../../gestion_acompaniamiento/services/errores";
import { trayectoriaDePrueba } from "./trayectoriaDatosPrueba";

// Mientras el backend de la HU-22 no esté integrado, la pantalla se alimenta con datos de prueba
// que tienen la misma forma que la respuesta real. Al integrar: poner en false y borrar trayectoriaDatosPrueba.js.
const USAR_DATOS_DE_PRUEBA = true;

// Trayectoria por periodos académicos (HU-22). Solo Dirección del Programa y admin.
// GET /iniciativas/{id}/trayectoria/ o /proyectos/{id}/trayectoria/ (misma respuesta, sin parámetros).
// No confundir con getTrayectoria de registroAvanceService.js: aquel es el avance por etapas (HU-19).
export async function getTrayectoria({ idIniciativa, idProyecto, nombre }) {
  if (USAR_DATOS_DE_PRUEBA) {
    await new Promise((resolver) => setTimeout(resolver, 400));
    return trayectoriaDePrueba({ idIniciativa, idProyecto, nombre });
  }
  const ruta = idIniciativa ? `/iniciativas/${idIniciativa}` : `/proyectos/${idProyecto}`;
  return llamar(() => apiClient.get(`${ruta}/trayectoria/`));
}
