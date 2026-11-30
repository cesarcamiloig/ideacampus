import { useCallback, useEffect, useState } from "react";
import { Eye, FolderKanban, Gauge, Lightbulb, RefreshCw, Rocket, ShieldCheck } from "lucide-react";
import {
  BOTON_SECUNDARIO,
  BOTON_SECUNDARIO_SM,
  Buscador,
  Cargando,
  Distintivo,
  EncabezadoPagina,
  ErrorCarga,
  Estadistica,
  Estadisticas,
  EstadoVacio,
  FilaMensaje,
  Pagina,
  Pestanas,
  Selector,
  TABLA_FILA,
  TABLA_TD,
  Tabla,
} from "../../../components/ui";
import { useManejarErrorSesion } from "../../gestion_acompaniamiento/components/panelUtilidades";
import { getEmprendimientosMadurezMaxima } from "../services/madurezMaximaService";
import { TIPO_INICIATIVA } from "../utils/madurezMaximaUtils";
import DetalleMadurezMaximaPanel from "../components/DetalleMadurezMaximaPanel";

const COLUMNAS = [
  { id: "iniciativa", label: "Iniciativa" },
  { id: "autor", label: "Autor y equipo" },
  { id: "convocatoria", label: "Convocatoria" },
  { id: "madurez", label: "Madurez" },
  { id: "acciones", label: "", className: "text-right" },
];

const SIN_DATO = <span className="text-slate-400">—</span>;

// Búsqueda sin distinguir mayúsculas ni tildes
function normalizar(texto) {
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

// HU-13: iniciativas en el nivel máximo de madurez (M9 / TRL 9), elegibles para derechos de autor y patentes.
// Se trae la lista completa y se filtra aquí: así los totales y las convocatorias no dependen del filtro.
export default function PropiedadIntelectualPage() {
  const manejarErrorSesion = useManejarErrorSesion();
  const [iniciativas, setIniciativas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [tipo, setTipo] = useState("todas");
  const [convocatoria, setConvocatoria] = useState("");
  const [seleccionada, setSeleccionada] = useState(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError("");
    try {
      setIniciativas(await getEmprendimientosMadurezMaxima());
    } catch (err) {
      if (manejarErrorSesion(err)) return;
      setError(
        err.status === 404
          ? "El servidor aún no ofrece la consulta de iniciativas en nivel máximo de madurez."
          : err.message || "No se pudieron cargar las iniciativas."
      );
    } finally {
      setCargando(false);
    }
  }, [manejarErrorSesion]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const contar = (valor) => iniciativas.filter((i) => i.tipo === valor).length;
  const convocatorias = [
    ...new Map(
      iniciativas
        .filter((i) => i.convocatoria)
        .map((i) => [
          i.convocatoria.id_convocatoria,
          { valor: String(i.convocatoria.id_convocatoria), texto: i.convocatoria.nombre },
        ])
    ).values(),
  ];
  // Si al actualizar desaparece la convocatoria elegida, el filtro deja de aplicarse
  const convocatoriaActiva = convocatorias.some((c) => c.valor === convocatoria) ? convocatoria : "";

  const q = normalizar(busqueda.trim());
  const visibles = iniciativas.filter((i) => {
    const texto = [i.nombre, i.descripcion, i.autor?.nombre, i.sector_tecnologico, i.radicado, i.equipo?.nombre_equipo]
      .filter(Boolean)
      .join(" ");
    return (
      (tipo === "todas" || i.tipo === tipo) &&
      (!convocatoriaActiva || String(i.convocatoria?.id_convocatoria) === convocatoriaActiva) &&
      (!q || normalizar(texto).includes(q))
    );
  });

  return (
    // El panel va fuera de Pagina: su separación vertical (space-y) lo desplazaría hacia abajo
    <div>
      <Pagina>
        <EncabezadoPagina
          seccion="Madurez tecnológica M9 · TRL 9"
          titulo="Propiedad Intelectual"
          descripcion="Emprendimientos e innovaciones que completaron su madurez tecnológica y son elegibles para procesos de derechos de autor, registro y patentes."
          acciones={
            <button type="button" onClick={cargar} disabled={cargando} className={BOTON_SECUNDARIO}>
              <RefreshCw className={`h-4 w-4 ${cargando ? "animate-spin text-ufps" : ""}`} aria-hidden="true" />
              Actualizar
            </button>
          }
        >
          {!cargando && !error && (
            <Estadisticas columnas="sm:grid-cols-2 lg:grid-cols-4">
              <Estadistica etiqueta="Elegibles" valor={iniciativas.length} icono={ShieldCheck} />
              <Estadistica etiqueta="Emprendimiento" valor={contar("emprendimiento")} icono={Rocket} />
              <Estadistica etiqueta="Innovación" valor={contar("innovacion")} icono={Lightbulb} />
              <Estadistica
                etiqueta="Con proyecto"
                valor={iniciativas.filter((i) => i.proyecto).length}
                icono={FolderKanban}
              />
            </Estadisticas>
          )}
        </EncabezadoPagina>

        {cargando ? (
          <Cargando texto="Cargando iniciativas elegibles…" />
        ) : error ? (
          <ErrorCarga titulo="No se pudieron cargar las iniciativas" mensaje={error} onReintentar={cargar} />
        ) : iniciativas.length === 0 ? (
          <EstadoVacio icono={ShieldCheck} titulo="Aún no hay iniciativas en nivel máximo de madurez">
            Cuando una iniciativa alcance el nivel M9 aparecerá aquí como elegible para propiedad intelectual.
          </EstadoVacio>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <Pestanas
                etiqueta="Filtrar por tipo de iniciativa"
                valor={tipo}
                onChange={setTipo}
                opciones={[
                  { id: "todas", label: "Todas", count: iniciativas.length },
                  { id: "emprendimiento", label: "Emprendimiento", count: contar("emprendimiento") },
                  { id: "innovacion", label: "Innovación", count: contar("innovacion") },
                ]}
              />
              <div className="flex flex-col gap-2 sm:flex-row">
                <Selector
                  valor={convocatoriaActiva}
                  onChange={setConvocatoria}
                  opciones={convocatorias}
                  placeholder="Todas las convocatorias"
                  className="sm:w-60"
                />
                <Buscador
                  valor={busqueda}
                  onChange={setBusqueda}
                  placeholder="Buscar por nombre, autor o sector…"
                  className="sm:w-72"
                />
              </div>
            </div>

            <Tabla columnas={COLUMNAS} etiqueta="Iniciativas elegibles para propiedad intelectual">
              {visibles.length === 0 ? (
                <FilaMensaje columnas={COLUMNAS.length}>No hay iniciativas que coincidan con los filtros.</FilaMensaje>
              ) : (
                visibles.map((iniciativa) => (
                  <tr key={iniciativa.id_iniciativa} className={TABLA_FILA}>
                    <td className={`${TABLA_TD} max-w-xs`}>
                      <p className="break-words font-semibold text-slate-900">{iniciativa.nombre}</p>
                      <p className="text-xs text-slate-500">
                        {iniciativa.radicado} · {TIPO_INICIATIVA[iniciativa.tipo] || iniciativa.tipo}
                      </p>
                      {iniciativa.sector_tecnologico && (
                        <p className="text-xs text-slate-500">{iniciativa.sector_tecnologico}</p>
                      )}
                    </td>
                    <td className={TABLA_TD}>
                      <p>{iniciativa.autor?.nombre || SIN_DATO}</p>
                      <p className="text-xs text-slate-500">{iniciativa.equipo?.nombre_equipo || "Sin equipo"}</p>
                    </td>
                    <td className={TABLA_TD}>{iniciativa.convocatoria?.nombre || SIN_DATO}</td>
                    <td className={TABLA_TD}>
                      <Distintivo tono="rojo" icono={Gauge} className="whitespace-nowrap">
                        {iniciativa.nivel_madurez}
                      </Distintivo>
                    </td>
                    <td className={`${TABLA_TD} text-right`}>
                      <button
                        type="button"
                        onClick={() => setSeleccionada(iniciativa)}
                        aria-haspopup="dialog"
                        aria-label={`Ver detalle de ${iniciativa.nombre}`}
                        className={`${BOTON_SECUNDARIO_SM} whitespace-nowrap`}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Ver detalle
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </Tabla>
          </div>
        )}
      </Pagina>

      {seleccionada && (
        <DetalleMadurezMaximaPanel
          key={seleccionada.id_iniciativa}
          iniciativa={seleccionada}
          onClose={() => setSeleccionada(null)}
        />
      )}
    </div>
  );
}
