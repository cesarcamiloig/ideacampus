import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  Gauge,
  Globe,
  Layers,
  Lightbulb,
  LogIn,
  Rocket,
  Sparkles,
  Users,
} from "lucide-react";
import {
  BOTON_SECUNDARIO,
  Buscador,
  Cargando,
  Distintivo,
  ENTRADA,
  ErrorCarga,
  EstadoVacio,
  Pestanas,
  ROTULO,
  Selector,
  TARJETA,
  cascada,
} from "../../../components/ui";
import { getCatalogoPublico } from "../services/catalogoService";
import { ORIGENES, formatoFecha } from "../utils/catalogoUtils";

const LOGO_UFPS = "/ufps-logo.png";

// Marca institucional, igual a la del menú de la plataforma: logo UFPS + GENNOVA + programa
function MarcaInstitucional({ claro = false }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <img src={LOGO_UFPS} alt="Universidad Francisco de Paula Santander" className="h-10 w-10 shrink-0 object-contain" />
      <div className={`h-9 w-px shrink-0 ${claro ? "bg-white/40" : "bg-slate-300"}`} aria-hidden="true" />
      <div className="min-w-0 leading-tight">
        <p className={`font-marca text-lg font-bold tracking-[0.05em] ${claro ? "text-white" : "text-slate-900"}`}>GENNOVA</p>
        <p className={`truncate text-xs ${claro ? "text-white/75" : "text-slate-500"}`}>Programa de Ingeniería de Sistemas</p>
      </div>
    </div>
  );
}

function FichaIniciativa({ iniciativa, indice }) {
  const esEmprendimiento = iniciativa.tipo === "emprendimiento";
  const IconoTipo = esEmprendimiento ? Rocket : Lightbulb;
  const datos = [
    {
      icono: Building2,
      etiqueta: "Origen",
      texto: iniciativa.origen_academico_display + (iniciativa.detalle_origen ? ` · ${iniciativa.detalle_origen}` : ""),
    },
    iniciativa.sector_tecnologico && { icono: Layers, etiqueta: "Sector", texto: iniciativa.sector_tecnologico },
    iniciativa.equipo && { icono: Users, etiqueta: "Equipo", texto: iniciativa.equipo },
    iniciativa.convocatoria && { icono: CalendarDays, etiqueta: "Convocatoria", texto: iniciativa.convocatoria },
  ].filter(Boolean);

  return (
    <article
      className={`${TARJETA} group flex flex-col overflow-hidden transition-[transform,box-shadow,border-color] duration-200 ease-out-suave hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md motion-reduce:hover:translate-y-0 ${ENTRADA}`}
      style={cascada(indice, 50, 8)}
    >
      {/* Franja superior roja: identidad UFPS */}
      <div className="h-1 bg-ufps" aria-hidden="true" />
      <div className="flex flex-1 flex-col gap-4 p-5 sm:p-6">
        <header className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ufps text-white transition-transform duration-200 ease-out-suave group-hover:scale-105">
            <IconoTipo className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Distintivo tono={esEmprendimiento ? "rojo" : "oscuro"}>{iniciativa.tipo_display}</Distintivo>
              {iniciativa.nivel_madurez_display && (
                <Distintivo tono="contorno" icono={Gauge}>
                  {iniciativa.nivel_madurez_display}
                </Distintivo>
              )}
            </div>
            <h2 className="text-lg font-semibold leading-snug tracking-tight text-slate-900">{iniciativa.nombre}</h2>
          </div>
        </header>

        <p className="line-clamp-5 whitespace-pre-line text-sm leading-relaxed text-slate-700">{iniciativa.resumen_publico}</p>

        {iniciativa.resultados && (
          <div className="rounded-xl border-l-4 border-ufps bg-slate-50 px-4 py-3">
            <p className={`${ROTULO} flex items-center gap-1.5`}>
              <Sparkles className="h-3.5 w-3.5 text-ufps" aria-hidden="true" />
              Resultados
            </p>
            <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-700">{iniciativa.resultados}</p>
          </div>
        )}

        <dl className="mt-auto grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-4 sm:grid-cols-2">
          {datos.map(({ icono: Icono, etiqueta, texto }) => (
            <div key={etiqueta} className="flex min-w-0 items-start gap-2">
              <Icono className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{etiqueta}</dt>
                <dd className="break-words text-xs text-slate-700">{texto}</dd>
              </div>
            </div>
          ))}
        </dl>
        {iniciativa.fecha_publicacion && (
          <p className="text-[11px] text-slate-500">Publicada el {formatoFecha(iniciativa.fecha_publicacion)}</p>
        )}
      </div>
    </article>
  );
}

function Cifra({ valor, etiqueta }) {
  return (
    <div className="rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/20 backdrop-blur-sm">
      <p className="text-2xl font-bold text-white">{valor}</p>
      <p className="text-xs text-white/80">{etiqueta}</p>
    </div>
  );
}

// Catálogo público de iniciativas autorizadas por la coordinación. Se abre sin iniciar sesión.
// onSalir lleva al inicio de sesión (o de vuelta a la plataforma si ya hay sesión).
export default function CatalogoPublicoPage({ onSalir, haySesion = false }) {
  const [iniciativas, setIniciativas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [tipo, setTipo] = useState("todas");
  const [origen, setOrigen] = useState("");

  const cargar = useCallback(async () => {
    setCargando(true);
    setError("");
    try {
      setIniciativas(await getCatalogoPublico());
    } catch (err) {
      setError(err.message || "No se pudo cargar el catálogo de iniciativas.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const q = busqueda.trim().toLowerCase();
  const visibles = iniciativas.filter((i) => {
    const texto = [i.nombre, i.resumen_publico, i.resultados, i.sector_tecnologico, i.equipo]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return (tipo === "todas" || i.tipo === tipo) && (!origen || i.origen_academico === origen) && (!q || texto.includes(q));
  });
  const contar = (valor) => iniciativas.filter((i) => i.tipo === valor).length;
  const hayFiltros = tipo !== "todas" || origen || q;

  return (
    <div className="flex min-h-screen flex-col bg-superficie">
      {/* Encabezado: misma franja roja y marca que la plataforma */}
      <header className="sticky top-[env(safe-area-inset-top,0px)] z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="h-1 bg-ufps" aria-hidden="true" />
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <MarcaInstitucional />
          <button type="button" onClick={onSalir} className={`${BOTON_SECUNDARIO} shrink-0`}>
            {haySesion ? <ArrowLeft className="h-4 w-4" aria-hidden="true" /> : <LogIn className="h-4 w-4" aria-hidden="true" />}
            <span className="hidden sm:inline">{haySesion ? "Volver a la plataforma" : "Iniciar sesión"}</span>
            <span className="sm:hidden">{haySesion ? "Volver" : "Ingresar"}</span>
          </button>
        </div>
      </header>

      {/* Portada con la foto del campus */}
      <section className="relative isolate overflow-hidden" aria-labelledby="titulo-catalogo">
        <picture>
          <source media="(max-width: 767px)" srcSet="/fondos/login-movil.webp" type="image/webp" />
          <source srcSet="/fondos/login-escritorio.webp" type="image/webp" />
          <img
            src="/fondos/login-escritorio.jpg"
            alt=""
            className="absolute inset-0 -z-10 h-full w-full object-cover object-[center_60%]"
            decoding="async"
          />
        </picture>
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-slate-950/90 via-slate-950/70 to-slate-950/30" aria-hidden="true" />
        <div className="mx-auto max-w-6xl px-4 pb-20 pt-12 sm:px-6 sm:pb-24 sm:pt-16">
          <div className={`max-w-2xl space-y-4 ${ENTRADA}`}>
            <p className="inline-flex items-center gap-2 rounded-full bg-ufps px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              Catálogo público de iniciativas
            </p>
            <h1 id="titulo-catalogo" className="text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl">
              Emprendimiento e innovación estudiantil
            </h1>
            <p className="text-base leading-relaxed text-white/85">
              Iniciativas de estudiantes del Programa de Ingeniería de Sistemas de la UFPS, aprobadas y autorizadas por la
              coordinación de emprendimiento para difundir sus resultados.
            </p>
          </div>
          {!cargando && !error && iniciativas.length > 0 && (
            <div className={`mt-8 grid max-w-xl grid-cols-3 gap-3 ${ENTRADA}`} style={cascada(2)}>
              <Cifra valor={iniciativas.length} etiqueta="Publicadas" />
              <Cifra valor={contar("emprendimiento")} etiqueta="Emprendimiento" />
              <Cifra valor={contar("innovacion")} etiqueta="Innovación" />
            </div>
          )}
        </div>
      </section>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 pb-12 sm:px-6">
        {/* Filtros: tarjeta que se monta sobre la portada */}
        <section
          className={`${TARJETA} relative -mt-10 flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between`}
          aria-label="Filtros del catálogo"
        >
          <Pestanas
            etiqueta="Filtrar por tipo de iniciativa"
            valor={tipo}
            onChange={setTipo}
            opciones={[
              { id: "todas", label: "Todas", count: iniciativas.length },
              { id: "emprendimiento", label: "Emprendimiento", count: contar("emprendimiento"), icono: Rocket },
              { id: "innovacion", label: "Innovación", count: contar("innovacion"), icono: Lightbulb },
            ]}
          />
          <div className="flex flex-col gap-2 sm:flex-row">
            <Selector valor={origen} onChange={setOrigen} opciones={ORIGENES} placeholder="Todos los orígenes" className="sm:w-56" />
            <Buscador valor={busqueda} onChange={setBusqueda} placeholder="Buscar iniciativas…" className="sm:w-64" />
          </div>
        </section>

        {cargando ? (
          <Cargando texto="Cargando el catálogo…" />
        ) : error ? (
          <ErrorCarga titulo="No se pudo cargar el catálogo" mensaje={error} onReintentar={cargar} />
        ) : visibles.length === 0 ? (
          <EstadoVacio icono={Globe} titulo={iniciativas.length ? "Ninguna iniciativa coincide" : "Aún no hay iniciativas publicadas"}>
            {iniciativas.length
              ? "Prueba con otros términos de búsqueda o quita los filtros."
              : "Pronto encontrarás aquí las iniciativas que la coordinación autorice para su difusión."}
          </EstadoVacio>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-600" aria-live="polite">
                <strong className="font-semibold text-slate-900">{visibles.length}</strong>{" "}
                {visibles.length === 1 ? "iniciativa" : "iniciativas"}
                {hayFiltros ? " con los filtros aplicados" : " publicadas"}
              </p>
              {hayFiltros && (
                <button
                  type="button"
                  onClick={() => {
                    setTipo("todas");
                    setOrigen("");
                    setBusqueda("");
                  }}
                  className="rounded-md text-sm font-semibold text-ufps underline decoration-ufps/40 underline-offset-4 hover:decoration-ufps"
                >
                  Quitar filtros
                </button>
              )}
            </div>
            {/* La clave por filtros hace que las tarjetas vuelvan a entrar en cascada */}
            <div key={`${tipo}|${origen}|${q}`} className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {visibles.map((iniciativa, i) => (
                <FichaIniciativa key={iniciativa.id_iniciativa} iniciativa={iniciativa} indice={i} />
              ))}
            </div>
          </>
        )}
      </main>

      {/* Pie institucional */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 py-6 text-center sm:flex-row sm:justify-between sm:px-6 sm:text-left">
          <MarcaInstitucional />
          <p className="text-xs leading-relaxed text-slate-500">
            © {new Date().getFullYear()} Universidad Francisco de Paula Santander
            <br className="hidden sm:block" />
            <span className="sm:hidden"> · </span>
            Avenida Gran Colombia No. 12 R Barrio Colsag · Cúcuta
          </p>
        </div>
      </footer>
    </div>
  );
}
