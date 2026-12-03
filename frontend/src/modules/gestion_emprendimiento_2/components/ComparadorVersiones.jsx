import { useMemo, useState } from "react";
import { ArrowLeftRight, GitCompareArrows } from "lucide-react";
import {
  BOTON_ICONO,
  CabeceraTarjeta,
  Interruptor,
  Selector,
  TABLA_FILA,
  TABLA_TD,
  ENTRADA,
  Tabla,
  Tarjeta,
  cascada,
} from "../../../components/ui";
import { EstadoCompleto } from "../../gestion_acompaniamiento/components/panelComun";
import { filasDeVersion, versionesDisponibles } from "../utils/trayectoriaUtils";

// Compara dos versiones de la iniciativa (fotos de cierre de periodo u hoy) lado a lado (HU-22).
export default function ComparadorVersiones({ datos }) {
  const versiones = useMemo(() => versionesDisponibles(datos), [datos]);
  // Por defecto: la última foto de cierre contra hoy
  const [claveA, setClaveA] = useState(versiones[versiones.length - 2]?.clave || "");
  const [claveB, setClaveB] = useState(versiones[versiones.length - 1]?.clave || "");
  const [soloCambios, setSoloCambios] = useState(false);
  const [giros, setGiros] = useState(0);

  const versionA = versiones.find((v) => v.clave === claveA);
  const versionB = versiones.find((v) => v.clave === claveB);

  const filas = useMemo(() => {
    if (!versionA || !versionB) return [];
    const a = filasDeVersion(versionA.datos);
    const b = filasDeVersion(versionB.datos);
    const porClave = new Map(b.map((f) => [f.clave, f]));
    const claves = [...a.map((f) => f.clave), ...b.filter((f) => !a.some((x) => x.clave === f.clave)).map((f) => f.clave)];
    return claves.map((clave) => {
      const filaA = a.find((f) => f.clave === clave);
      const filaB = porClave.get(clave);
      const valorA = filaA?.valor ?? "—";
      const valorB = filaB?.valor ?? "—";
      return { clave, etiqueta: (filaA || filaB).etiqueta, valorA, valorB, cambio: valorA !== valorB };
    });
  }, [versionA, versionB]);

  if (versiones.length < 2) {
    return (
      <Tarjeta>
        <EstadoCompleto icono={GitCompareArrows} titulo="Aún no hay versiones para comparar">
          Cada vez que se cierra un periodo académico se guarda una versión de la iniciativa. Por ahora solo existe el
          estado de hoy.
        </EstadoCompleto>
      </Tarjeta>
    );
  }

  const opciones = versiones.map((v) => ({ valor: v.clave, texto: v.detalle ? `${v.etiqueta} (${v.detalle})` : v.etiqueta }));
  const cambios = filas.filter((f) => f.cambio).length;
  const visibles = soloCambios ? filas.filter((f) => f.cambio) : filas;
  const iguales = claveA === claveB;

  const intercambiar = () => {
    setClaveA(claveB);
    setClaveB(claveA);
    setGiros((n) => n + 1);
  };
  // Al cambiar versiones o el filtro, las filas vuelven a entrar en cascada
  const claveTabla = `${claveA}|${claveB}|${soloCambios}`;

  return (
    <Tarjeta
      cabecera={
        <CabeceraTarjeta
          seccion="Comparar versiones"
          titulo="¿Qué cambió entre dos momentos?"
          descripcion="Al cerrar cada periodo se guarda una versión de la iniciativa. Elige dos para verlas lado a lado."
        />
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
          <Selector etiqueta="Versión anterior" valor={claveA} onChange={setClaveA} opciones={opciones} />
          <button
            type="button"
            onClick={intercambiar}
            className={`${BOTON_ICONO} justify-self-center`}
            aria-label="Intercambiar versiones"
            title="Intercambiar versiones"
          >
            <ArrowLeftRight
              className="h-4 w-4 transition-transform duration-[400ms] ease-out-suave motion-reduce:transition-none"
              style={{ transform: `rotate(${giros * 180}deg)` }}
              aria-hidden="true"
            />
          </button>
          <Selector etiqueta="Versión a comparar" valor={claveB} onChange={setClaveB} opciones={opciones} />
        </div>

        {iguales ? (
          <p className="rounded-xl bg-slate-50 p-3.5 text-sm text-slate-700">Elige dos versiones distintas para compararlas.</p>
        ) : (
          <>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-slate-700" aria-live="polite">
                {cambios === 0 ? (
                  "No hay diferencias entre estas dos versiones."
                ) : (
                  <>
                    <strong className="font-semibold text-slate-900">
                      {cambios} {cambios === 1 ? "dato cambió" : "datos cambiaron"}
                    </strong>{" "}
                    entre {versionA.etiqueta.toLowerCase()} y {versionB.etiqueta.toLowerCase()}.
                  </>
                )}
              </p>
              <div className="flex items-center gap-2.5">
                <Interruptor
                  activo={soloCambios}
                  onChange={() => setSoloCambios((v) => !v)}
                  etiqueta="Mostrar solo lo que cambió"
                />
                <span className="text-sm text-slate-700" aria-hidden="true">
                  Solo lo que cambió
                </span>
              </div>
            </div>

            <Tabla
              key={claveTabla}
              etiqueta={`Comparación entre ${versionA.etiqueta} y ${versionB.etiqueta}`}
              columnas={[
                { id: "dato", label: "Dato" },
                { id: "a", label: versionA.etiqueta },
                { id: "b", label: versionB.etiqueta },
              ]}
            >
              {visibles.map((fila, i) => (
                <tr key={fila.clave} className={`${TABLA_FILA} ${ENTRADA}`} style={cascada(i, 30, 12)}>
                  <th scope="row" className={`${TABLA_TD} font-semibold text-slate-700`}>
                    <span className="inline-flex items-center gap-2">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${fila.cambio ? "bg-ufps" : "bg-transparent"}`}
                        aria-hidden="true"
                      />
                      {fila.etiqueta}
                      {fila.cambio && <span className="sr-only">(cambió)</span>}
                    </span>
                  </th>
                  <td className={`${TABLA_TD} ${fila.cambio ? "text-slate-500" : ""}`}>{fila.valorA}</td>
                  <td className={`${TABLA_TD} ${fila.cambio ? "font-semibold text-slate-900" : ""}`}>{fila.valorB}</td>
                </tr>
              ))}
            </Tabla>
            {cambios > 0 && (
              <p className="flex items-center gap-2 text-xs text-slate-500">
                <span className="h-2 w-2 rounded-full bg-ufps" aria-hidden="true" />
                Marca los datos que cambiaron.
              </p>
            )}
          </>
        )}
      </div>
    </Tarjeta>
  );
}
