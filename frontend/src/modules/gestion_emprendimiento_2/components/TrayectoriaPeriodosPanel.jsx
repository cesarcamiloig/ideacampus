import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Camera,
  CircleDot,
  ClipboardCheck,
  FolderClosed,
  FolderKanban,
  GraduationCap,
  Handshake,
  Lightbulb,
  LogIn,
  RefreshCw,
  Route,
  ShieldOff,
  TrendingUp,
  User,
  Users,
} from "lucide-react";
import {
  BLOQUE_SUAVE,
  BOTON_SECUNDARIO,
  CabeceraTarjeta,
  Dato,
  Distintivo,
  Estadistica,
  Estadisticas,
  FOCO,
  Pestanas,
  Rotulo,
  Tarjeta,
} from "../../../components/ui";
import { useAuth } from "../../../context/AuthContext";
import { Esqueleto, EstadoCompleto } from "../../gestion_acompaniamiento/components/panelComun";
import { useManejarErrorSesion } from "../../gestion_acompaniamiento/components/panelUtilidades";
import { getTrayectoria } from "../services/trayectoriaService";
import {
  contarPorCategoria,
  describirCambio,
  etiquetaCategoria,
  formatFecha,
  formatFechaHora,
  formatNota,
  infoResultado,
  rangoPeriodo,
  resumenNotas,
  textoLegible,
  tonoEstadoProyecto,
} from "../utils/trayectoriaUtils";
import { VistaPagina } from "./LineaTiempoPanel";

const ICONOS_CATEGORIA = {
  iniciativa: Lightbulb,
  proyecto: FolderKanban,
  equipo: Users,
  mentoria: Handshake,
  evaluacion: ClipboardCheck,
  madurez: TrendingUp,
};

// Categorías cuyos cambios son personas asignadas o retiradas
const CATEGORIAS_PERSONA = ["proyecto", "mentoria", "equipo"];

// Sin token responde 403 (no 401), así que el apiClient no limpia la sesión
const SIN_CREDENCIALES = /credentials were not provided/i;

const nombreDe = (persona) => persona?.nombre || null;

// ---------------------------------------------------------------------------
// Foto del proyecto: la misma forma sirve para `vigente` y para `periodos[].evidencia`
// ---------------------------------------------------------------------------

function TextoVacio({ children = "Sin asignar" }) {
  return <span className="text-slate-500">{children}</span>;
}

function FotoProyecto({ datos }) {
  const { proyecto, iniciativa, equipo, notas, madurez, actividades, evidencias } = datos || {};
  const nota = resumenNotas(notas);
  const mentores = proyecto?.mentores || [];
  const miembros = equipo?.miembros || [];

  return (
    <div className="space-y-5">
      {proyecto ? (
        <Estadisticas columnas="sm:grid-cols-2 lg:grid-cols-4">
          <Estadistica etiqueta="Nota global" valor={nota.valor} detalle={nota.detalle} icono={ClipboardCheck} />
          <Estadistica
            etiqueta="Madurez"
            valor={madurez?.nivel || "Sin nivel"}
            detalle={madurez?.fecha ? `Desde ${formatFecha(madurez.fecha)}` : undefined}
            icono={TrendingUp}
          />
          <Estadistica
            etiqueta="Actividades"
            valor={actividades?.total ? `${actividades.completadas ?? 0} de ${actividades.total}` : "Sin actividades"}
            detalle={actividades?.total ? "completadas" : undefined}
            icono={FolderKanban}
          />
          <Estadistica
            etiqueta="Evidencias"
            valor={evidencias?.length ?? 0}
            detalle={`${datos.registros_avance ?? 0} registros de avance`}
            icono={Camera}
          />
        </Estadisticas>
      ) : (
        <p className={`${BLOQUE_SUAVE} text-sm text-slate-700`}>
          La iniciativa no tiene proyecto: no hay notas, madurez, evidencias ni actividades que mostrar.
        </p>
      )}

      <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        <Dato etiqueta="Estado de la iniciativa" icono={Lightbulb}>
          {iniciativa?.estado ? textoLegible(iniciativa.estado) : <TextoVacio>Sin estado</TextoVacio>}
          {iniciativa?.etapa_actual && <> · etapa {textoLegible(iniciativa.etapa_actual).toLowerCase()}</>}
        </Dato>
        <Dato etiqueta="Titular" icono={User}>
          {nombreDe(iniciativa?.titular) || <TextoVacio />}
        </Dato>
        <Dato etiqueta="Equipo" icono={Users}>
          {equipo ? (
            <>
              {equipo.nombre || "Sin nombre"} · {miembros.length} {miembros.length === 1 ? "integrante" : "integrantes"}
              {nombreDe(equipo.lider) && <> · líder {equipo.lider.nombre}</>}
            </>
          ) : (
            <TextoVacio>Sin equipo</TextoVacio>
          )}
        </Dato>
        {proyecto && (
          <>
            <Dato etiqueta="Tutor" icono={GraduationCap}>
              {nombreDe(proyecto.tutor) || <TextoVacio />}
            </Dato>
            <Dato etiqueta="Evaluador" icono={ClipboardCheck}>
              {nombreDe(proyecto.evaluador) || <TextoVacio />}
            </Dato>
            <Dato etiqueta="Coordinador" icono={User}>
              {nombreDe(proyecto.coordinador) || <TextoVacio />}
            </Dato>
            <Dato etiqueta="Mentores" icono={Handshake}>
              {mentores.length ? mentores.map(nombreDe).filter(Boolean).join(", ") : <TextoVacio>Sin mentores</TextoVacio>}
            </Dato>
          </>
        )}
      </dl>

      {notas?.hitos?.length > 0 && (
        <div className="space-y-2">
          <Rotulo>Notas por hito</Rotulo>
          <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
            {notas.hitos.map((hito) => {
              const valor = formatNota(hito.nota);
              return (
                <li key={hito.numero_hito} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="font-semibold text-slate-900">
                      Hito {hito.numero_hito}
                      {hito.nombre && hito.nombre !== `Hito ${hito.numero_hito}` ? `: ${hito.nombre}` : ""}
                    </span>
                    {hito.ponderacion && (
                      <span className="ml-1.5 text-xs text-slate-500">({formatNota(hito.ponderacion)?.replace(/\.00$/, "")}%)</span>
                    )}
                  </span>
                  {valor === null ? (
                    <Distintivo tono="gris">Sin calificar</Distintivo>
                  ) : (
                    <Distintivo tono={Number(valor) >= 3 ? "rojo" : "alerta"}>{valor}</Distintivo>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cambios
// ---------------------------------------------------------------------------

function DescripcionCambio({ cambio }) {
  const { tipo, anterior, nuevo } = describirCambio(cambio);
  const esPersona = CATEGORIAS_PERSONA.includes(cambio.categoria) && !/creado|disuelto/i.test(cambio.campo || "");

  if (tipo === "asignado") {
    return (
      <p className="text-sm text-slate-700">
        {esPersona ? "Se asignó a " : "Se registró "}
        <strong className="font-semibold text-slate-900">{nuevo}</strong>
      </p>
    );
  }
  if (tipo === "quitado") {
    return (
      <p className="text-sm text-slate-700">
        {esPersona ? "Se retiró a " : "Se quitó "}
        <strong className="font-semibold text-slate-900">{anterior}</strong>
      </p>
    );
  }
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-sm text-slate-700">
      <span className="text-slate-500 line-through decoration-slate-400">{anterior ?? "Sin valor"}</span>
      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ufps" aria-hidden="true" />
      <span className="sr-only">cambió a</span>
      <strong className="font-semibold text-slate-900">{nuevo ?? "Sin valor"}</strong>
    </p>
  );
}

function ListaCambios({ cambios }) {
  return (
    <ol className="relative ml-3.5 space-y-3 border-l-2 border-slate-200">
      {cambios.map((cambio, i) => {
        const Icono = ICONOS_CATEGORIA[cambio.categoria] || CircleDot;
        const fecha = formatFechaHora(cambio.fecha);
        return (
          <li key={`${cambio.fecha}-${cambio.campo}-${i}`} className="ml-7">
            <span
              className="absolute -left-3.5 flex h-7 w-7 items-center justify-center rounded-full bg-slate-800 text-white ring-4 ring-white"
              aria-hidden="true"
            >
              <Icono className="h-3.5 w-3.5" />
            </span>
            <div className="space-y-1 rounded-2xl bg-white p-3.5 ring-1 ring-slate-200">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                <span className="font-semibold uppercase tracking-wide text-slate-700">{etiquetaCategoria(cambio.categoria)}</span>
                <span aria-hidden="true">·</span>
                {fecha ? <time dateTime={cambio.fecha}>{fecha}</time> : <span>Sin fecha</span>}
              </div>
              <p className="break-words text-sm font-semibold text-slate-900">{cambio.campo}</p>
              <DescripcionCambio cambio={cambio} />
              <p className="inline-flex items-center gap-1 text-xs text-slate-600">
                <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="sr-only">Hecho por:</span>
                {cambio.autor || "Sin autor registrado"}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function CambiosFiltrados({ cambios, filtro }) {
  const visibles = filtro === "todos" ? cambios : cambios.filter((c) => c.categoria === filtro);
  if (cambios.length === 0) return <p className="text-sm text-slate-500">No se registraron cambios en este periodo.</p>;
  if (visibles.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        Sin cambios de {etiquetaCategoria(filtro).toLowerCase()} en este periodo.
      </p>
    );
  }
  return <ListaCambios cambios={visibles} />;
}

// ---------------------------------------------------------------------------
// Periodo
// ---------------------------------------------------------------------------

function FotoDelCierre({ periodo }) {
  const cerrado = Boolean(periodo.fecha_cierre);

  if (periodo.es_actual) {
    return (
      <p className={`${BLOQUE_SUAVE} text-sm text-slate-700`}>
        Periodo en curso: su estado es el vigente, el que aparece arriba en <strong>Cómo está hoy</strong>.
      </p>
    );
  }
  if (periodo.evidencia) {
    return (
      <details className="group rounded-xl ring-1 ring-slate-200 [&_summary::-webkit-details-marker]:hidden">
        <summary
          className={`flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50 ${FOCO}`}
        >
          <span className="inline-flex items-center gap-2">
            <Camera className="h-4 w-4 text-ufps" aria-hidden="true" />
            Así terminó en {periodo.id_periodo}
          </span>
          <span className="text-xs font-medium text-slate-500 group-open:hidden">Ver foto del cierre</span>
          <span className="hidden text-xs font-medium text-slate-500 group-open:inline">Ocultar</span>
        </summary>
        <div className="space-y-4 border-t border-slate-200 p-4">
          <p className="text-xs text-slate-600">
            Foto histórica tomada al cerrar el periodo{periodo.fecha_cierre ? ` (${formatFecha(periodo.fecha_cierre)})` : ""}.
            No refleja el estado actual de la iniciativa.
          </p>
          <FotoProyecto datos={periodo.evidencia} />
        </div>
      </details>
    );
  }
  if (periodo.resultado === null || periodo.resultado === undefined) {
    return (
      <p className={`${BLOQUE_SUAVE} text-sm text-slate-700`}>
        La iniciativa todavía no era proyecto en este periodo: solo se registran sus cambios.
      </p>
    );
  }
  if (cerrado) {
    return <p className={`${BLOQUE_SUAVE} text-sm text-slate-700`}>No se conserva registro de este periodo.</p>;
  }
  return null;
}

function TarjetaPeriodo({ periodo, filtro }) {
  const resultado = infoResultado(periodo.resultado);
  const idTitulo = `periodo-${periodo.id_periodo}`;
  const vinculado = formatFecha(periodo.fecha_vinculacion);
  const cerrado = formatFecha(periodo.fecha_cierre);
  const cambios = periodo.cambios || [];

  return (
    <li>
      <Tarjeta
        aria-labelledby={idTitulo}
        className={periodo.es_actual ? "ring-2 ring-ufps" : ""}
        cabecera={
          <CabeceraTarjeta
            id={idTitulo}
            seccion={periodo.es_actual ? "Periodo actual" : "Periodo académico"}
            titulo={periodo.nombre || periodo.id_periodo}
            descripcion={rangoPeriodo(periodo)}
            acciones={<Distintivo tono={resultado.tono}>{resultado.texto}</Distintivo>}
          />
        }
      >
        <div className="space-y-5">
          {(vinculado || cerrado) && (
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
              {vinculado && <span>Vinculado el {vinculado}</span>}
              {cerrado && <span>Cerrado el {cerrado}</span>}
            </p>
          )}
          <FotoDelCierre periodo={periodo} />
          <div className="space-y-3">
            <Rotulo>Cambios del periodo ({cambios.length})</Rotulo>
            <CambiosFiltrados cambios={cambios} filtro={filtro} />
          </div>
        </div>
      </Tarjeta>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Vista
// ---------------------------------------------------------------------------

function Contenido({ datos, filtro, setFiltro }) {
  const vigente = datos.vigente || {};
  const periodos = datos.periodos || [];
  const sinPeriodo = datos.cambios_sin_periodo || [];
  const estadoProyecto = vigente.proyecto?.estado;

  const conteo = useMemo(
    () => contarPorCategoria([...(datos.periodos || []).map((p) => p.cambios || []), datos.cambios_sin_periodo || []]),
    [datos],
  );
  const total = Object.values(conteo).reduce((suma, n) => suma + n, 0);
  // Si la categoría elegida no existe en esta trayectoria, se muestra todo
  const filtroActivo = filtro !== "todos" && conteo[filtro] ? filtro : "todos";

  return (
    <div className="space-y-6">
      <Tarjeta
        cabecera={
          <CabeceraTarjeta
            seccion="Estado vigente"
            titulo="Cómo está hoy"
            descripcion="Datos reales al momento de la consulta."
            acciones={
              estadoProyecto ? (
                <Distintivo tono={tonoEstadoProyecto(estadoProyecto)}>Proyecto {textoLegible(estadoProyecto).toLowerCase()}</Distintivo>
              ) : (
                <Distintivo tono="contorno">Sin proyecto</Distintivo>
              )
            }
          />
        }
      >
        <FotoProyecto datos={vigente} />
      </Tarjeta>

      <section aria-labelledby="titulo-trayectoria" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="titulo-trayectoria" className="text-lg font-semibold tracking-tight text-slate-900">
              Trayectoria por periodos
            </h2>
            <p className="text-sm text-slate-600">
              {periodos.length} {periodos.length === 1 ? "periodo" : "periodos"} · {total}{" "}
              {total === 1 ? "cambio registrado" : "cambios registrados"}
            </p>
          </div>
        </div>

        {total > 0 && (
          <Pestanas
            etiqueta="Filtrar cambios por categoría"
            valor={filtroActivo}
            onChange={setFiltro}
            opciones={[
              { id: "todos", label: "Todos", count: total },
              ...Object.entries(conteo).map(([categoria, cantidad]) => ({
                id: categoria,
                label: etiquetaCategoria(categoria),
                count: cantidad,
                icono: ICONOS_CATEGORIA[categoria],
              })),
            ]}
          />
        )}

        {periodos.length === 0 ? (
          <Tarjeta>
            <EstadoCompleto icono={Route} titulo="Aún no tiene periodos académicos">
              Cuando la iniciativa quede vinculada a un periodo académico, su trayectoria aparecerá aquí.
            </EstadoCompleto>
          </Tarjeta>
        ) : (
          <ol className="space-y-5">
            {periodos.map((periodo) => (
              <TarjetaPeriodo key={periodo.id_periodo} periodo={periodo} filtro={filtroActivo} />
            ))}
          </ol>
        )}
      </section>

      {sinPeriodo.length > 0 && (
        <Tarjeta
          cabecera={
            <CabeceraTarjeta
              seccion="Sin periodo"
              titulo="Cambios sin periodo académico"
              descripcion="Se hicieron cuando no había ningún periodo al cual asociarlos."
            />
          }
        >
          <CambiosFiltrados cambios={sinPeriodo} filtro={filtroActivo} />
        </Tarjeta>
      )}
    </div>
  );
}

// Trayectoria de una iniciativa a lo largo de los periodos académicos (HU-22), para acreditación.
// Recibe idIniciativa (Banco de Iniciativas, funciona aunque no tenga proyecto) o idProyecto.
export default function TrayectoriaPeriodosPanel({
  idIniciativa,
  idProyecto,
  nombre,
  onClose,
  textoVolver = "Volver",
  seccion = "Trayectoria por periodos",
}) {
  const { logout } = useAuth();
  const manejarErrorSesion = useManejarErrorSesion();
  const [estado, setEstado] = useState({ fase: "cargando" }); // cargando | listo | sinSesion | sinPermiso | noEncontrado | error
  const [datos, setDatos] = useState(null);
  const [filtro, setFiltro] = useState("todos");

  const ultimaConsulta = useRef(0);
  const cargar = useCallback(async () => {
    const consulta = ++ultimaConsulta.current;
    setEstado({ fase: "cargando" });
    try {
      const respuesta = await getTrayectoria({ idIniciativa, idProyecto, nombre });
      if (consulta !== ultimaConsulta.current) return;
      setDatos(respuesta);
      setEstado({ fase: "listo" });
    } catch (err) {
      if (consulta !== ultimaConsulta.current || manejarErrorSesion(err)) return;
      if (err.status === 403 && SIN_CREDENCIALES.test(err.message || "")) setEstado({ fase: "sinSesion" });
      else if (err.status === 403) setEstado({ fase: "sinPermiso", mensaje: err.message });
      else if (err.status === 404) setEstado({ fase: "noEncontrado", mensaje: err.message });
      else setEstado({ fase: "error", mensaje: err.message });
    }
  }, [idIniciativa, idProyecto, nombre, manejarErrorSesion]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const anuncio = estado.fase === "listo" ? `Trayectoria cargada: ${datos?.periodos?.length ?? 0} periodos` : "";

  const contenido =
    estado.fase === "cargando" ? (
      <Tarjeta>
        <Esqueleto texto="Cargando la trayectoria..." />
      </Tarjeta>
    ) : estado.fase === "listo" ? (
      <Contenido datos={datos} filtro={filtro} setFiltro={setFiltro} />
    ) : (
      <Tarjeta>
        {estado.fase === "sinSesion" ? (
          <EstadoCompleto
            icono={LogIn}
            titulo="Tu sesión no está activa"
            accion={
              <button type="button" onClick={logout} className={BOTON_SECUNDARIO}>
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Iniciar sesión de nuevo
              </button>
            }
          >
            Inicia sesión otra vez para consultar la trayectoria.
          </EstadoCompleto>
        ) : estado.fase === "sinPermiso" ? (
          <EstadoCompleto icono={ShieldOff} titulo="Sin acceso a la trayectoria">
            {estado.mensaje || "Solo Dirección del Programa y el administrador pueden consultarla."}
          </EstadoCompleto>
        ) : estado.fase === "noEncontrado" ? (
          <EstadoCompleto icono={FolderClosed} titulo="Iniciativa no encontrada">
            {estado.mensaje || "No se encontró el proyecto o iniciativa especificada."}
          </EstadoCompleto>
        ) : (
          <EstadoCompleto
            icono={RefreshCw}
            titulo="No se pudo cargar la trayectoria"
            accion={
              <button type="button" onClick={cargar} className={BOTON_SECUNDARIO}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Reintentar
              </button>
            }
          >
            {estado.mensaje}
          </EstadoCompleto>
        )}
      </Tarjeta>
    );

  return (
    <VistaPagina
      nombre={datos?.nombre || nombre}
      seccion={seccion}
      textoVolver={textoVolver}
      onVolver={onClose}
      anuncio={anuncio}
      enTarjeta={false}
      descripcion="Versiones y cambios significativos de la iniciativa en cada periodo académico, para reconstruir su trayectoria ante procesos de acreditación."
    >
      {contenido}
    </VistaPagina>
  );
}
