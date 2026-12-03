import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  ClipboardCheck,
  Download,
  FolderClosed,
  FolderKanban,
  GitCompareArrows,
  GraduationCap,
  Handshake,
  History,
  Info,
  Lightbulb,
  LogIn,
  RefreshCw,
  Route,
  ShieldOff,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  BOTON_SECUNDARIO_SM,
  CabeceraTarjeta,
  Dato,
  Desplegable,
  Distintivo,
  ENTRADA,
  Estadistica,
  Estadisticas,
  FOCO,
  PRESION,
  Pestanas,
  Rotulo,
  Selector,
  Tarjeta,
  cascada,
  prefiereMenosMovimiento,
} from "../../../components/ui";
import { useAuth } from "../../../context/AuthContext";
import { Esqueleto, EstadoCompleto } from "../../gestion_acompaniamiento/components/panelComun";
import { useManejarErrorSesion } from "../../gestion_acompaniamiento/components/panelUtilidades";
import { getTrayectoria } from "../services/trayectoriaService";
import {
  contarPorCategoria,
  etiquetaCategoria,
  formatFecha,
  formatFechaHora,
  formatNota,
  fraseCambio,
  indicadoresTrayectoria,
  infoResultado,
  periodoCorto,
  rangoPeriodo,
  resumenNotas,
  resumenTrayectoria,
  textoLegible,
} from "../utils/trayectoriaUtils";
import { descargarInforme } from "../utils/informeTrayectoria";
import ComparadorVersiones from "./ComparadorVersiones";
import { VistaPagina } from "./LineaTiempoPanel";

const ICONOS_CATEGORIA = {
  iniciativa: Lightbulb,
  proyecto: FolderKanban,
  equipo: Users,
  mentoria: Handshake,
  evaluacion: ClipboardCheck,
  madurez: TrendingUp,
};

// Sin token responde 403 (no 401), así que el apiClient no limpia la sesión
const SIN_CREDENCIALES = /credentials were not provided/i;

const nombreDe = (persona) => persona?.nombre || null;

// ---------------------------------------------------------------------------
// Pasos del recorrido: cada periodo, más "Sin periodo" (al inicio) y "Hoy" (si no hay periodo abierto)
// ---------------------------------------------------------------------------

function armarPasos(datos) {
  const periodos = datos.periodos || [];
  const sinPeriodo = datos.cambios_sin_periodo || [];
  const pasos = [];

  if (sinPeriodo.length) {
    pasos.push({
      clave: "sin-periodo",
      tipo: "sinPeriodo",
      corto: "Sin periodo",
      subtitulo: "Cambios sueltos",
      titulo: "Cambios sin periodo académico",
      cambios: sinPeriodo,
    });
  }
  periodos.forEach((periodo) => {
    pasos.push({
      clave: `periodo-${periodo.id_periodo}`,
      tipo: "periodo",
      corto: periodoCorto(periodo),
      subtitulo: periodo.es_actual ? "Hoy" : infoResultado(periodo.resultado).texto,
      titulo: periodo.nombre || `Periodo ${periodoCorto(periodo)}`,
      cambios: periodo.cambios || [],
      periodo,
    });
  });
  // Si ningún periodo está abierto (p. ej. el proyecto ya finalizó), el estado de hoy va en su propio paso
  if (!periodos.some((p) => p.es_actual)) {
    pasos.push({ clave: "hoy", tipo: "hoy", corto: "Hoy", subtitulo: "Estado actual", titulo: "Cómo está hoy", cambios: [] });
  }
  return pasos;
}

function pasoInicial(pasos) {
  const actual = pasos.find((p) => p.periodo?.es_actual);
  return (actual || pasos[pasos.length - 1])?.clave;
}

// Línea horizontal de semestres: cada uno es un botón que muestra ese periodo
function LineaPeriodos({ pasos, seleccion, onElegir }) {
  return (
    <ol className="-mx-2 flex overflow-x-auto px-2 pb-1" aria-label="Periodos de la iniciativa">
      {pasos.map((paso, i) => {
        const activo = paso.clave === seleccion;
        const esHoy = paso.periodo?.es_actual || paso.tipo === "hoy";
        return (
          <li key={paso.clave} className="relative flex min-w-[7.5rem] flex-1 justify-center">
            {i > 0 && <span className="absolute left-0 right-1/2 top-[1.4rem] h-0.5 bg-slate-200" aria-hidden="true" />}
            {i < pasos.length - 1 && (
              <span className="absolute left-1/2 right-0 top-[1.4rem] h-0.5 bg-slate-200" aria-hidden="true" />
            )}
            <button
              type="button"
              onClick={() => onElegir(paso.clave)}
              aria-pressed={activo}
              className={`group relative flex flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-center ${PRESION} ${FOCO}`}
            >
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ring-4 ring-white transition-[background-color,color,transform] duration-300 ease-out-suave motion-reduce:transition-colors ${
                  activo
                    ? "scale-110 bg-ufps text-white"
                    : esHoy
                      ? "bg-slate-900 text-white group-hover:bg-slate-700"
                      : "bg-slate-200 text-slate-700 group-hover:bg-slate-300"
                }`}
                aria-hidden="true"
              >
                {paso.tipo === "sinPeriodo" ? "·" : i + 1 - (pasos[0].tipo === "sinPeriodo" ? 1 : 0)}
              </span>
              <span className={`text-sm font-semibold transition-colors duration-300 ${activo ? "text-ufps" : "text-slate-900"}`}>
                {paso.corto}
              </span>
              <span className="max-w-[9rem] text-[11px] leading-tight text-slate-500">{paso.subtitulo}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Datos del proyecto (misma forma para `vigente` y para la foto de un periodo cerrado)
// ---------------------------------------------------------------------------

function DatosProyecto({ datos }) {
  const { proyecto, iniciativa, equipo, notas, madurez, actividades, evidencias } = datos || {};
  const nota = resumenNotas(notas);
  const miembros = equipo?.miembros || [];
  const mentores = proyecto?.mentores || [];
  const textoEquipo = equipo ? equipo.nombre || "Sin nombre" : "Sin equipo";
  const detalleEquipo = equipo ? `${miembros.length} ${miembros.length === 1 ? "integrante" : "integrantes"}` : undefined;

  return (
    <div className="space-y-4">
      {proyecto ? (
        <Estadisticas columnas="sm:grid-cols-2 lg:grid-cols-4">
          <Estadistica etiqueta="Nota global" valor={nota.valor} detalle={nota.detalle} icono={ClipboardCheck} />
          <Estadistica etiqueta="Madurez" valor={madurez?.nivel || "Sin nivel"} icono={TrendingUp} />
          <Estadistica etiqueta="Tutor" valor={nombreDe(proyecto.tutor) || "Sin asignar"} icono={GraduationCap} />
          <Estadistica etiqueta="Equipo" valor={textoEquipo} detalle={detalleEquipo} icono={Users} />
        </Estadisticas>
      ) : (
        <Estadisticas columnas="sm:grid-cols-2">
          <Estadistica
            etiqueta="Estado de la iniciativa"
            valor={iniciativa?.estado ? textoLegible(iniciativa.estado) : "Sin estado"}
            detalle="Todavía no es proyecto"
            icono={Lightbulb}
          />
          <Estadistica etiqueta="Equipo" valor={textoEquipo} detalle={detalleEquipo} icono={Users} />
        </Estadisticas>
      )}

      <Desplegable titulo="Ver todos los datos">
        <div className="space-y-5">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <Dato etiqueta="Estado de la iniciativa">{iniciativa?.estado ? textoLegible(iniciativa.estado) : "Sin estado"}</Dato>
            <Dato etiqueta="Etapa">{iniciativa?.etapa_actual ? textoLegible(iniciativa.etapa_actual) : "Sin etapa"}</Dato>
            <Dato etiqueta="Titular">{nombreDe(iniciativa?.titular) || "Sin titular"}</Dato>
            <Dato etiqueta="Líder del equipo">{nombreDe(equipo?.lider) || "Sin líder"}</Dato>
            <Dato etiqueta="Integrantes">{miembros.length ? miembros.map(nombreDe).filter(Boolean).join(", ") : "Sin integrantes"}</Dato>
            {proyecto && (
              <>
                <Dato etiqueta="Evaluador">{nombreDe(proyecto.evaluador) || "Sin asignar"}</Dato>
                <Dato etiqueta="Coordinador">{nombreDe(proyecto.coordinador) || "Sin asignar"}</Dato>
                <Dato etiqueta="Mentores">{mentores.length ? mentores.map(nombreDe).filter(Boolean).join(", ") : "Sin mentores"}</Dato>
                <Dato etiqueta="Actividades completadas">
                  {actividades?.total ? `${actividades.completadas ?? 0} de ${actividades.total}` : "Sin actividades"}
                </Dato>
                <Dato etiqueta="Evidencias">{evidencias?.length ?? 0}</Dato>
                <Dato etiqueta="Registros de avance">{datos.registros_avance ?? 0}</Dato>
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
                          <span className="ml-1.5 text-xs text-slate-500">
                            (vale {formatNota(hito.ponderacion)?.replace(/\.00$/, "")}%)
                          </span>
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
      </Desplegable>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cambios como frases: "Se asignó a Ana Torres como tutor" · por Carlos Pérez · 2 feb 2026
// ---------------------------------------------------------------------------

function FraseCambio({ cambio }) {
  return (
    <p className="text-sm text-slate-800">
      {fraseCambio(cambio).map((parte, i) =>
        parte.valor !== undefined ? (
          <strong key={i} className="font-semibold text-slate-900">
            {parte.valor}
          </strong>
        ) : (
          <span key={i}>{parte.texto}</span>
        ),
      )}
    </p>
  );
}

function ListaCambios({ cambios }) {
  return (
    <ol className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
      {cambios.map((cambio, i) => {
        const Icono = ICONOS_CATEGORIA[cambio.categoria] || CircleDot;
        const fecha = formatFechaHora(cambio.fecha);
        return (
          <li key={`${cambio.fecha}-${cambio.campo}-${i}`} className={`flex gap-3 px-3.5 py-3 ${ENTRADA}`} style={cascada(i)}>
            <span
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-superficie text-slate-700"
              title={etiquetaCategoria(cambio.categoria)}
            >
              <Icono className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">{etiquetaCategoria(cambio.categoria)}:</span>
            </span>
            <div className="min-w-0 space-y-0.5">
              <FraseCambio cambio={cambio} />
              <p className="text-xs text-slate-500">
                {cambio.autor ? `Por ${cambio.autor}` : "Autor no registrado"}
                {fecha && (
                  <>
                    {" · "}
                    <time dateTime={cambio.fecha}>{fecha}</time>
                  </>
                )}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function SeccionCambios({ cambios }) {
  const [filtro, setFiltro] = useState("todos");
  const conteo = useMemo(() => contarPorCategoria(cambios), [cambios]);
  const categorias = Object.keys(conteo);
  const visibles = filtro === "todos" ? cambios : cambios.filter((c) => c.categoria === filtro);

  return (
    <section className="space-y-3" aria-label="Qué pasó en este periodo">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h3 className="text-base font-semibold text-slate-900">
          Qué pasó en este periodo <span className="font-normal text-slate-500">({cambios.length})</span>
        </h3>
        {categorias.length > 1 && (
          <Selector
            className="sm:w-56"
            valor={filtro}
            onChange={setFiltro}
            aria-label="Mostrar cambios de"
            opciones={[
              { valor: "todos", texto: "Todos los cambios" },
              ...categorias.map((c) => ({ valor: c, texto: `${etiquetaCategoria(c)} (${conteo[c]})` })),
            ]}
          />
        )}
      </div>
      {cambios.length === 0 ? (
        <p className="text-sm text-slate-500">No se registraron cambios en este periodo.</p>
      ) : (
        // La clave por filtro hace que la lista vuelva a entrar en cascada al filtrar
        <ListaCambios key={filtro} cambios={visibles} />
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Detalle del paso elegido
// ---------------------------------------------------------------------------

function Explicacion({ children }) {
  return (
    <p className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-700">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-ufps" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

// Qué datos mostrar del paso: hoy (vigente), la foto del cierre o un aviso de que no hay foto
function EstadoDelPaso({ paso, vigente }) {
  const periodo = paso.periodo;

  if (paso.tipo === "hoy" || periodo?.es_actual) {
    return (
      <section className="space-y-3" aria-label="Cómo está hoy">
        <h3 className="text-base font-semibold text-slate-900">Cómo está hoy</h3>
        <DatosProyecto datos={vigente} />
      </section>
    );
  }
  if (!periodo) return null;
  if (periodo.evidencia) {
    return (
      <section className="space-y-3" aria-label={`Cómo terminó en ${periodoCorto(periodo)}`}>
        <div>
          <h3 className="text-base font-semibold text-slate-900">Cómo terminó en {periodoCorto(periodo)}</h3>
          <p className="text-xs text-slate-500">
            Así quedó al cerrar el periodo{periodo.fecha_cierre ? ` (${formatFecha(periodo.fecha_cierre)})` : ""}. Los datos de hoy
            pueden ser distintos.
          </p>
        </div>
        <DatosProyecto datos={periodo.evidencia} />
      </section>
    );
  }
  if (periodo.fecha_cierre && periodo.resultado !== null && periodo.resultado !== undefined) {
    return <Explicacion>No se conserva registro de cómo terminó este periodo.</Explicacion>;
  }
  return null;
}

// Animación de entrada del periodo: desde el lado hacia donde se avanzó en la línea de semestres
const ENTRADA_DIRECCION = {
  derecha: "animate-entrar-derecha motion-reduce:animate-desvanecer",
  izquierda: "animate-entrar-izquierda motion-reduce:animate-desvanecer",
};

function DetallePaso({ paso, pasos, vigente, onElegir, direccion }) {
  const indice = pasos.findIndex((p) => p.clave === paso.clave);
  const anterior = pasos[indice - 1];
  const siguiente = pasos[indice + 1];
  const periodo = paso.periodo;
  const resultado = periodo ? infoResultado(periodo.resultado) : null;

  const explicacion =
    paso.tipo === "sinPeriodo"
      ? "Estos cambios se hicieron cuando no había ningún periodo académico al cual asociarlos."
      : paso.tipo === "hoy"
        ? "Ningún periodo está abierto en este momento. Estos son los datos actuales de la iniciativa."
        : resultado.explicacion;

  return (
    <Tarjeta
      aria-labelledby="titulo-paso"
      className={ENTRADA_DIRECCION[direccion] || ""}
      cabecera={
        <CabeceraTarjeta
          id="titulo-paso"
          seccion={periodo?.es_actual ? "Periodo actual" : periodo ? "Periodo académico" : paso.corto}
          titulo={paso.titulo}
          descripcion={periodo ? rangoPeriodo(periodo) : undefined}
          acciones={resultado && <Distintivo tono={resultado.tono}>{resultado.texto}</Distintivo>}
        />
      }
    >
      <div className="space-y-6">
        {explicacion && <Explicacion>{explicacion}</Explicacion>}
        <EstadoDelPaso paso={paso} vigente={vigente} />
        {paso.tipo !== "hoy" && <SeccionCambios cambios={paso.cambios} />}

        {(anterior || siguiente) && (
          <nav className="flex items-center justify-between gap-2 border-t border-slate-100 pt-4" aria-label="Recorrer periodos">
            {anterior ? (
              <button type="button" onClick={() => onElegir(anterior.clave, { desplazar: true })} className={BOTON_SECUNDARIO_SM}>
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                {anterior.corto}
              </button>
            ) : (
              <span />
            )}
            {siguiente && (
              <button type="button" onClick={() => onElegir(siguiente.clave, { desplazar: true })} className={BOTON_SECUNDARIO_SM}>
                {siguiente.corto}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </nav>
        )}
      </div>
    </Tarjeta>
  );
}

// Cifras rápidas de toda la trayectoria
function Indicadores({ datos }) {
  const ind = useMemo(() => indicadoresTrayectoria(datos), [datos]);
  const madurez =
    ind.avanceMadurez === null
      ? { valor: "Sin nivel", detalle: undefined }
      : ind.avanceMadurez === 0
        ? { valor: "Sin cambios", detalle: `Sigue en ${ind.madurezActual}` }
        : {
          valor: `${ind.avanceMadurez > 0 ? "+" : ""}${ind.avanceMadurez} ${Math.abs(ind.avanceMadurez) === 1 ? "nivel" : "niveles"}`,
          detalle: `De ${ind.madurezInicial} a ${ind.madurezActual}`,
        };

  return (
    <Estadisticas columnas="grid-cols-2 lg:grid-cols-4">
      <Estadistica
        etiqueta="Periodos"
        valor={ind.periodos}
        detalle={ind.desde ? `Desde ${ind.desde}` : "Sin periodos"}
        icono={CalendarRange}
      />
      <Estadistica etiqueta="Cambios" valor={ind.cambios} detalle="registrados en total" icono={History} />
      <Estadistica
        etiqueta="Tutores"
        valor={ind.tutores}
        detalle={ind.tutores > 1 ? "Hubo cambio de tutor" : ind.tutores === 1 ? "Mismo tutor siempre" : "Nunca tuvo tutor"}
        icono={GraduationCap}
      />
      <Estadistica etiqueta="Madurez" valor={madurez.valor} detalle={madurez.detalle} icono={TrendingUp} />
    </Estadisticas>
  );
}

const VISTAS = [
  { id: "recorrido", label: "Recorrido por periodos", icono: Route },
  { id: "comparar", label: "Comparar versiones", icono: GitCompareArrows },
];

function Contenido({ datos }) {
  const { usuario } = useAuth();
  const pasos = useMemo(() => armarPasos(datos), [datos]);
  const [seleccion, setSeleccion] = useState(() => pasoInicial(pasos));
  const [direccion, setDireccion] = useState(null);
  const [vista, setVista] = useState("recorrido");
  const recorridoRef = useRef(null);
  const paso = pasos.find((p) => p.clave === seleccion) || pasos[pasos.length - 1];

  // desplazar: desde los botones del final de la tarjeta, se sube suavemente a la línea de semestres
  const elegir = (clave, { desplazar = false } = {}) => {
    if (clave === paso.clave) return;
    const desde = pasos.findIndex((p) => p.clave === paso.clave);
    const hacia = pasos.findIndex((p) => p.clave === clave);
    setDireccion(hacia > desde ? "derecha" : "izquierda");
    setSeleccion(clave);
    if (desplazar) {
      recorridoRef.current?.scrollIntoView({ block: "start", behavior: prefiereMenosMovimiento() ? "auto" : "smooth" });
    }
  };

  return (
    <div className="space-y-6">
      <Tarjeta>
        <div className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <p className="text-sm font-semibold leading-relaxed text-slate-900">{resumenTrayectoria(datos.periodos)}</p>
            <button
              type="button"
              onClick={() => descargarInforme({ datos, generadoPor: usuario?.nombre })}
              className={`${BOTON_PRIMARIO} shrink-0`}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Descargar informe
            </button>
          </div>
          <Indicadores datos={datos} />
        </div>
      </Tarjeta>

      <Pestanas opciones={VISTAS} valor={vista} onChange={setVista} etiqueta="Vista de la trayectoria" />

      {vista === "comparar" ? (
        <div key="comparar" className={ENTRADA}>
          <ComparadorVersiones datos={datos} />
        </div>
      ) : (
        <div key="recorrido" ref={recorridoRef} className={`scroll-mt-6 space-y-6 ${ENTRADA}`}>
          <Tarjeta>
            <div className="space-y-4">
              <p className="text-xs text-slate-500">Toca un periodo para ver cómo estaba y qué cambió en él.</p>
              <LineaPeriodos pasos={pasos} seleccion={paso.clave} onElegir={elegir} />
            </div>
          </Tarjeta>
          <DetallePaso
            key={paso.clave}
            paso={paso}
            pasos={pasos}
            vigente={datos.vigente}
            onElegir={elegir}
            direccion={direccion}
          />
        </div>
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

  const ultimaConsulta = useRef(0);
  const cargar = useCallback(async () => {
    const consulta = ++ultimaConsulta.current;
    setEstado({ fase: "cargando" });
    try {
      const respuesta = await getTrayectoria({ idIniciativa, idProyecto });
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
  }, [idIniciativa, idProyecto, manejarErrorSesion]);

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
      <Contenido datos={datos} />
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
      descripcion="La historia de la iniciativa semestre por semestre: cómo estaba, cómo terminó y qué cambió en cada periodo académico."
    >
      {contenido}
    </VistaPagina>
  );
}
