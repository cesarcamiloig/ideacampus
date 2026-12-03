import { Gauge, ShieldCheck } from "lucide-react";
import { BLOQUE_SUAVE, Dato, Distintivo, PanelLateral, Rotulo } from "../../../components/ui";
import { formatoFecha } from "../../gestion_evaluacion/utils/evaluacionUtils";
import { ESTADO_INICIATIVA, ORIGEN_ACADEMICO, TIPO_INICIATIVA } from "../utils/madurezMaximaUtils";

function conMayuscula(texto) {
  return texto && texto.charAt(0).toUpperCase() + texto.slice(1).replaceAll("_", " ");
}

function Grupo({ titulo, vacio, datos }) {
  const visibles = datos?.filter(([, valor]) => valor) || [];
  return (
    <section className="space-y-2">
      <Rotulo>{titulo}</Rotulo>
      {visibles.length ? (
        <dl className={`${BLOQUE_SUAVE} grid grid-cols-1 gap-4 sm:grid-cols-2`}>
          {visibles.map(([etiqueta, valor]) => (
            <Dato key={etiqueta} etiqueta={etiqueta}>
              {valor}
            </Dato>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-slate-500">{vacio}</p>
      )}
    </section>
  );
}

// Expediente de solo lectura de una iniciativa en nivel máximo de madurez
export default function DetalleMadurezMaximaPanel({ iniciativa, onClose }) {
  const { autor, convocatoria, proyecto, equipo } = iniciativa;

  return (
    <PanelLateral titulo={iniciativa.nombre} subtitulo={iniciativa.radicado} ancho="max-w-lg" onClose={onClose}>
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2">
          <Distintivo tono="rojo" icono={Gauge}>{iniciativa.nivel_madurez}</Distintivo>
          {iniciativa.elegible_patente && (
            <Distintivo tono="contorno" icono={ShieldCheck}>Elegible para propiedad intelectual</Distintivo>
          )}
        </div>

        {iniciativa.descripcion && (
          <p className="whitespace-pre-line break-words text-sm leading-relaxed text-slate-700">{iniciativa.descripcion}</p>
        )}

        <Grupo
          titulo="Iniciativa"
          datos={[
            ["Tipo", TIPO_INICIATIVA[iniciativa.tipo] || iniciativa.tipo],
            ["Estado", ESTADO_INICIATIVA[iniciativa.estado] || iniciativa.estado],
            ["Origen académico", ORIGEN_ACADEMICO[iniciativa.origen_academico] || iniciativa.origen_academico],
            ["Detalle del origen", iniciativa.detalle_origen],
            ["Sector tecnológico", iniciativa.sector_tecnologico],
            ["Postulada", iniciativa.fecha_postulacion && formatoFecha(iniciativa.fecha_postulacion)],
            ["Actualizada", iniciativa.fecha_actualizacion && formatoFecha(iniciativa.fecha_actualizacion)],
          ]}
        />
        <Grupo
          titulo="Autor"
          vacio="Sin autor registrado."
          datos={autor && [["Nombre", autor.nombre], ["Correo", autor.correo]]}
        />
        <Grupo
          titulo="Equipo"
          vacio="Sin equipo conformado."
          datos={equipo && [["Equipo", equipo.nombre_equipo], ["Estudiante líder", equipo.estudiante_lider]]}
        />
        <Grupo
          titulo="Proyecto"
          vacio="Sin proyecto asociado."
          datos={
            proyecto && [
              ["Proyecto", proyecto.nombre_proyecto],
              ["Estado", conMayuscula(proyecto.estado)],
              ["Coordinador", proyecto.coordinador],
              ["Tutor", proyecto.tutor],
            ]
          }
        />
        <Grupo
          titulo="Convocatoria"
          vacio="Sin convocatoria asociada."
          datos={
            convocatoria && [
              ["Nombre", convocatoria.nombre],
              ["Categoría", convocatoria.categoria],
              ["Periodo", convocatoria.periodo],
            ]
          }
        />
      </div>
    </PanelLateral>
  );
}
