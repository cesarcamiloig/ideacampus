import { useState } from "react";
import { FileUp, Link2, Loader2, Save } from "lucide-react";
import {
  AYUDA,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  CAMPO,
  Campo,
  ErrorGeneral,
  PanelLateral,
  Rotulo,
  claseOpcion,
} from "../../../components/ui";
import { actualizarEvidencia } from "../services/evidenciaService";

const EXTENSIONES = ["pdf", "docx", "pptx", "png", "jpg", "jpeg"];
const MAX_BYTES = 10 * 1024 * 1024;

function extension(nombre) {
  return (nombre.split(".").pop() || "").toLowerCase();
}

function errorDelServidor(err) {
  const data = err?.data;
  if (err?.status === 400 && data && typeof data === "object") {
    const textos = Object.values(data).flat().map(String);
    if (textos.length) return textos.join(" ");
  }
  return data?.error || err?.message || "No se pudo actualizar la evidencia.";
}

// Después de las observaciones del tutor, el estudiante corrige la evidencia que respalda el avance:
// cambia su título o descripción y, si quiere, reemplaza sus archivos o enlaces.
// El backend avisa al tutor para que vuelva a revisar el avance.
export default function ActualizarEvidenciaPanel({ evidencias, observaciones, onClose, onActualizada }) {
  const [idEvidencia, setIdEvidencia] = useState(evidencias[0]?.id ?? null);
  const evidencia = evidencias.find((e) => e.id === idEvidencia) || evidencias[0];
  const [datos, setDatos] = useState(() => ({
    titulo: evidencia?.titulo ?? "",
    descripcion: evidencia?.descripcion ?? "",
    archivos: [],
    enlaces: "",
  }));
  const [errores, setErrores] = useState({});
  const [guardando, setGuardando] = useState(false);

  function elegir(ev) {
    setIdEvidencia(ev.id);
    setDatos({ titulo: ev.titulo ?? "", descripcion: ev.descripcion ?? "", archivos: [], enlaces: "" });
    setErrores({});
  }

  function actualizar(campo, valor) {
    setDatos((prev) => ({ ...prev, [campo]: valor }));
    setErrores((prev) => ({ ...prev, [campo]: undefined, general: undefined }));
  }

  function elegirArchivos(lista) {
    const archivos = Array.from(lista || []);
    const invalido = archivos.find((a) => !EXTENSIONES.includes(extension(a.name)));
    const pesado = archivos.find((a) => a.size > MAX_BYTES);
    actualizar("archivos", archivos);
    if (invalido) setErrores((p) => ({ ...p, archivos: `"${invalido.name}" no es un formato permitido (${EXTENSIONES.join(", ")}).` }));
    else if (pesado) setErrores((p) => ({ ...p, archivos: `"${pesado.name}" supera los 10 MB.` }));
  }

  async function guardar(e) {
    e.preventDefault();
    if (!datos.titulo.trim()) {
      setErrores({ titulo: "La evidencia necesita un título." });
      return;
    }
    if (errores.archivos) return;

    const enlaces = datos.enlaces.split("\n").map((x) => x.trim()).filter(Boolean);
    const formData = new FormData();
    formData.append("titulo", datos.titulo.trim());
    formData.append("descripcion", datos.descripcion.trim());
    // Si se adjunta algo, reemplaza todos los archivos y enlaces anteriores
    datos.archivos.forEach((archivo) => formData.append("archivos", archivo));
    enlaces.forEach((enlace) => formData.append("enlaces", enlace));
    // El tipo "enlace" no admite archivos: si se suben archivos a una evidencia de enlaces, pasa a documento
    if (datos.archivos.length && evidencia.tipo === "enlace") formData.append("tipo", "documento");

    setGuardando(true);
    try {
      await actualizarEvidencia(evidencia.id, formData);
      await onActualizada();
    } catch (err) {
      setErrores({ general: errorDelServidor(err) });
      setGuardando(false);
    }
  }

  const reemplaza = datos.archivos.length > 0 || datos.enlaces.trim() !== "";

  return (
    <PanelLateral
      titulo="Actualizar evidencia"
      subtitulo="Corrige lo que señaló tu tutor"
      etiquetaCerrar="Cerrar actualización de evidencia"
      onClose={onClose}
      ancho="max-w-lg"
    >
      <form onSubmit={guardar} noValidate className="space-y-6">
        {observaciones && (
          <div className="rounded-xl border border-ufps bg-white p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ufps">Observaciones del tutor</p>
            <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-700">{observaciones}</p>
          </div>
        )}

        {evidencias.length > 1 && (
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-slate-700">¿Qué evidencia vas a actualizar?</legend>
            <div className="grid gap-2">
              {evidencias.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  aria-pressed={ev.id === evidencia.id}
                  onClick={() => elegir(ev)}
                  className={claseOpcion(ev.id === evidencia.id)}
                >
                  <span className="block text-sm font-semibold text-slate-900">{ev.titulo}</span>
                  <span className="block text-xs text-slate-500">
                    {ev.actividad_nombre ? `Actividad: ${ev.actividad_nombre}` : "Sin actividad asociada"}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <Campo etiqueta="Título" requerido error={errores.titulo}>
          {(props) => (
            <input {...props} value={datos.titulo} onChange={(e) => actualizar("titulo", e.target.value)} className={CAMPO} />
          )}
        </Campo>

        <Campo etiqueta="Descripción" ayuda="Cuenta qué corregiste según las observaciones.">
          {(props) => (
            <textarea
              {...props}
              rows={3}
              value={datos.descripcion}
              onChange={(e) => actualizar("descripcion", e.target.value)}
              className={`${CAMPO} resize-y`}
            />
          )}
        </Campo>

        <div className="space-y-3">
          <Rotulo>Archivos y enlaces</Rotulo>
          <p className={AYUDA}>
            Actualmente tiene {evidencia?.documentos?.length ?? 0} adjunto(s). Si agregas archivos o enlaces nuevos,{" "}
            <strong className="font-semibold text-slate-700">reemplazan a todos los anteriores</strong>. Si no agregas nada,
            se conservan.
          </p>

          <Campo etiqueta="Archivos nuevos" error={errores.archivos} ayuda="PDF, Word, PowerPoint o imágenes. Máximo 10 MB cada uno.">
            {(props) => (
              <label
                htmlFor={props.id}
                className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-slate-300 bg-superficie-alta px-4 py-3 text-sm text-slate-600 transition-colors hover:border-ufps focus-within:border-ufps"
              >
                <FileUp className="h-5 w-5 shrink-0 text-ufps" aria-hidden="true" />
                <span className="min-w-0 truncate">
                  {datos.archivos.length
                    ? datos.archivos.map((a) => a.name).join(", ")
                    : "Elegir archivos…"}
                </span>
                <input
                  {...props}
                  type="file"
                  multiple
                  accept={EXTENSIONES.map((x) => `.${x}`).join(",")}
                  onChange={(e) => elegirArchivos(e.target.files)}
                  className="sr-only"
                />
              </label>
            )}
          </Campo>

          <Campo etiqueta="Enlaces nuevos" ayuda="Uno por línea (repositorio, prototipo, video…).">
            {(props) => (
              <div className="relative">
                <Link2 className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
                <textarea
                  {...props}
                  rows={2}
                  value={datos.enlaces}
                  onChange={(e) => actualizar("enlaces", e.target.value)}
                  placeholder="https://"
                  className={`${CAMPO} resize-y pl-10`}
                />
              </div>
            )}
          </Campo>
        </div>

        <p className="rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
          Al guardar, tu tutor recibe un aviso para revisar de nuevo el avance con la evidencia corregida.
        </p>

        <ErrorGeneral mensaje={errores.general} />

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={guardando} className={BOTON_SECUNDARIO}>
            Cancelar
          </button>
          <button type="submit" disabled={guardando} className={BOTON_PRIMARIO}>
            {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
            {guardando ? "Guardando..." : reemplaza ? "Reemplazar y guardar" : "Guardar cambios"}
          </button>
        </div>
      </form>
    </PanelLateral>
  );
}
