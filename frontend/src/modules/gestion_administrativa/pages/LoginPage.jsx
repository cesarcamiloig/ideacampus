import { useEffect, useRef, useState } from "react";
import { ChevronDown, Globe } from "lucide-react";
import { authenticateWithGoogle } from "../services/authService";

// Logo institucional servido por la propia app (antes venía de un enlace externo de Google Imágenes)
const LOGO_UFPS_URL = "/ufps-logo.png";

const DEFAULT_GOOGLE_CLIENT_ID = "260735986909-fu7gptlsfojfho3kmaj212djjf8k6p60.apps.googleusercontent.com";
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_CLIENT_ID;

function InstitutionIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-6 w-6 shrink-0 fill-none stroke-current opacity-90 [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.6]"
    >
      <path d="M3 9.2 12 4l9 5.2-9 5.2-9-5.2Z" />
      <path d="M6.5 11.5v4.7c2.9 2.1 8.1 2.1 11 0v-4.7M20.5 10v5" />
    </svg>
  );
}

// Fondo real del campus: foto horizontal en escritorio y vertical en celular, con un velo
// semitransparente para que el formulario se lea bien. WebP con respaldo en JPG.
function FondoCampus() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <picture>
        <source media="(max-width: 767px)" srcSet="/fondos/login-movil.webp" type="image/webp" />
        <source media="(max-width: 767px)" srcSet="/fondos/login-movil.jpg" />
        <source srcSet="/fondos/login-escritorio.webp" type="image/webp" />
        <img
          src="/fondos/login-escritorio.jpg"
          alt=""
          className="h-full w-full scale-105 object-cover object-center animate-desvanecer"
          fetchPriority="high"
          decoding="async"
        />
      </picture>
      {/* Velo: oscurece y desatura un poco la foto para que el formulario resalte */}
      <div className="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_55%_at_50%_48%,rgba(15,23,42,0.05)_0%,rgba(15,23,42,0.55)_100%)]" />
    </div>
  );
}

// Carga al iniciar sesión: una hilera de círculos rodea la tarjeta por fuera y un grupo de
// círculos brillantes con estela da vueltas alrededor. No tapa ni desenfoca la tarjeta.
// Con pathLength = 100, cada círculo ocupa 100 / CIRCULOS del perímetro; un trazo de largo 0 con
// punta redonda dibuja un círculo.
const CIRCULOS = 64;
const PASO = 100 / CIRCULOS;
const DURACION_S = 2.4;

// n círculos seguidos y luego un hueco hasta completar el perímetro
function patron(n) {
  const huecos = Array.from({ length: n - 1 }, () => `0 ${PASO}`).join(" ");
  return `${huecos} 0 ${100 - (n - 1) * PASO}`;
}

function CirculosCarga() {
  const trazo = {
    x: 0,
    y: 0,
    width: "100%",
    height: "100%",
    rx: 30,
    pathLength: 100,
    fill: "none",
    strokeLinecap: "round",
  };
  const cabeza = 5;
  const estela = 12;
  // La cabeza va (estela - cabeza) círculos por delante de la estela
  const adelanto = (((estela - cabeza) * DURACION_S) / CIRCULOS).toFixed(3);
  return (
    <svg
      className="pointer-events-none absolute -inset-[14px] h-[calc(100%+28px)] w-[calc(100%+28px)] overflow-visible animate-desvanecer"
      aria-hidden="true"
    >
      {/* Hilera completa de círculos tenues */}
      <rect {...trazo} stroke="rgba(255,255,255,0.28)" strokeWidth="5" strokeDasharray={`0 ${PASO}`} />
      {/* Estela */}
      <rect
        {...trazo}
        stroke="rgba(255,255,255,0.55)"
        strokeWidth="6"
        strokeDasharray={patron(estela)}
        className="animate-puntos motion-reduce:animate-none"
      />
      {/* Cabeza brillante */}
      <rect
        {...trazo}
        stroke="#ffffff"
        strokeWidth="7"
        strokeDasharray={patron(cabeza)}
        className="animate-puntos drop-shadow-[0_0_4px_rgba(255,255,255,0.9)] motion-reduce:animate-none"
        style={{ animationDelay: `-${adelanto}s` }}
      />
    </svg>
  );
}

function LoginCard({ status, errorMessage, googleButtonRef, rolSeleccionado, setRolSeleccionado, onVerCatalogo }) {
  const conectando = status === "loading";
  return (
    // Mientras se conecta, círculos dan vueltas alrededor de la tarjeta roja, por fuera
    <div className="relative z-10 rounded-2xl shadow-[0_32px_80px_rgba(2,6,23,0.45)]">
      {conectando && <CirculosCarga />}
    <main
      className={`relative flex w-[min(88vw,366px)] flex-col items-center rounded-2xl border border-white/20 bg-ufps/95 px-6 pb-6 pt-7 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-sm transition-opacity duration-300 sm:w-[430px] sm:px-11 sm:pb-7 sm:pt-9 ${
        conectando ? "pointer-events-none" : ""
      }`}
      aria-labelledby="gennova-title"
      aria-busy={conectando}
    >
      <header className="flex flex-col items-center text-center">
        <img
          className="mb-4 h-14 w-14 shadow-[0_10px_22px_rgba(90,12,20,0.3),0_2px_6px_rgba(90,12,20,0.2)] animate-aparecer motion-reduce:animate-none sm:h-[72px] sm:w-[72px]"
          src={LOGO_UFPS_URL}
          alt="Universidad Francisco de Paula Santander"
          width="72"
          height="72"
        />
        <h1 id="gennova-title" className="mb-2 font-marca text-[27px] font-bold leading-tight tracking-[0.055em] sm:text-[31px]">
          GENNOVA
        </h1>
        <p className="text-[13px] font-medium leading-snug sm:text-sm">
          Gestión de emprendimientos e<br />innovación estudiantil
        </p>
        <p className="mt-1.5 max-w-[260px] text-[11px] leading-snug text-white/80 sm:max-w-none">
          Universidad Francisco de Paula Santander
        </p>
      </header>

      <div className="relative mt-6 w-full max-w-[340px]">
        <select
          disabled={conectando}
          className="h-[50px] disabled:cursor-wait w-full cursor-pointer appearance-none rounded-xl border border-white/90 bg-white pl-4 pr-11 text-sm text-slate-800 shadow-[0_4px_14px_rgba(114,27,34,0.12)] transition-shadow duration-150 hover:shadow-[0_6px_18px_rgba(114,27,34,0.2)] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-white/70"
          aria-label="Selecciona un rol para iniciar sesión"
          value={rolSeleccionado}
          onChange={(e) => setRolSeleccionado(e.target.value)}
        >
          <option value="">Selecciona un rol</option>
          <option value="estudiante">Estudiante</option>
          <option value="admin">Administrador</option>
          <option value="direccion_del_programa">Dirección del Programa</option>
          <option value="coordinador">Coordinador</option>
          <option value="tutor">Tutor</option>
          <option value="mentor">Mentor</option>
          <option value="evaluador">Evaluador</option>
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ufps"
          aria-hidden="true"
        />
      </div>

      <div ref={googleButtonRef} className="mt-6 flex justify-center" />

      <p className="sr-only" role="status" aria-live="polite">
        {conectando ? "Conectando con tu cuenta institucional…" : ""}
      </p>
      {status === "error" && (
        <p className="mt-3.5 rounded-lg bg-black/15 px-3 py-2 text-[12.5px] text-white" role="alert">
          {errorMessage}
        </p>
      )}

      <section className="mt-5 flex items-center justify-center gap-2.5 text-left" aria-label="Acceso institucional">
        <InstitutionIcon />
        <div>
          <p className="text-[11.5px] leading-tight text-white/80">Solo cuentas institucionales</p>
          <strong className="mt-px block text-[13.5px] font-semibold tracking-[0.01em]">@ufps.edu.co</strong>
        </div>
      </section>

      {onVerCatalogo && (
        <div className="mt-5 w-full border-t border-white/20 pt-4">
          <button
            type="button"
            onClick={onVerCatalogo}
            className="group inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-white/10 px-4 text-[13px] font-semibold text-white ring-1 ring-white/30 transition-[background-color,transform,box-shadow] duration-200 ease-out-suave hover:-translate-y-px hover:bg-white/15 hover:ring-white/60 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 motion-reduce:hover:translate-y-0"
          >
            <Globe className="h-4 w-4 transition-transform duration-300 ease-out-suave group-hover:rotate-12 motion-reduce:transition-none" aria-hidden="true" />
            Explorar el catálogo público de iniciativas
          </button>
        </div>
      )}
    </main>
    </div>
  );
}

function PageFooter() {
  return (
    <div
      className="pointer-events-none absolute bottom-3.5 left-1/2 z-10 flex -translate-x-1/2 select-none flex-wrap items-center justify-center gap-2 whitespace-nowrap px-4 text-center text-[10px] tracking-[0.01em] text-white/75 sm:bottom-6 sm:gap-2.5 sm:text-[11px]"
      aria-hidden="true"
    >
      <span>© {new Date().getFullYear()} Universidad Francisco de Paula Santander</span>
      <span className="h-[3px] w-[3px] shrink-0 rounded-full bg-white/60" />
      <span>GENNOVA — Innovación y Emprendimiento</span>
    </div>
  );
}

function LoginPage({ onLoginSuccess, onVerCatalogo }) {
  const [status, setStatus] = useState("idle");
  const [errorMessage, setErrorMessage] = useState("No pudimos verificar tu cuenta.");
  const [rolSeleccionado, setRolSeleccionado] = useState("");
  const rolRef = useRef(rolSeleccionado);
  const onLoginSuccessRef = useRef(onLoginSuccess);
  const googleButtonRef = useRef(null);

  useEffect(() => {
    rolRef.current = rolSeleccionado;
  }, [rolSeleccionado]);

  useEffect(() => {
    onLoginSuccessRef.current = onLoginSuccess;
  }, [onLoginSuccess]);

  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    async function handleCredentialResponse(response) {
      console.log("[Google] Callback ejecutado");

      if (!response?.credential) {
        console.error("[Google] La respuesta no contiene un token credential", response);
        setErrorMessage("La respuesta de Google no contiene un token válido.");
        setStatus("error");
        return;
      }

      const rolActual = rolRef.current;
      if (!rolActual) {
        setErrorMessage("Por favor selecciona un rol antes de iniciar sesión.");
        setStatus("error");
        return;
      }

      setStatus("loading");
      try {
        const data = await authenticateWithGoogle(response.credential, rolActual);
        console.log("Sesión iniciada:", data.usuario);
        onLoginSuccessRef.current();
      } catch (err) {
        console.error(err);
        setErrorMessage(err.message || "No pudimos verificar tu cuenta.");
        setStatus("error");
      }
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => {
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleCredentialResponse,
      });
      // Ancho según el espacio real de la tarjeta: en celular un ancho fijo de 340 px se saldría de ella.
      // Google admite entre 200 y 400 px.
      const disponible = googleButtonRef.current?.parentElement?.clientWidth || 340;
      const ancho = Math.max(200, Math.min(340, Math.floor(disponible - 48)));
      window.google.accounts.id.renderButton(googleButtonRef.current, {
        theme: "outline",
        size: "large",
        width: ancho,
        text: "continue_with",
      });
    };
    script.onerror = () => {
      console.error("[Google] No se pudo cargar Google Identity Services");
      setStatus("error");
    };
    document.body.appendChild(script);
  }, []);

  return (
  <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-900 px-4 pb-14 pt-5 supports-[min-height:100dvh]:min-h-dvh sm:px-8 sm:pb-16 sm:pt-10">
    <FondoCampus />
    <LoginCard
      status={status}
      errorMessage={errorMessage}
      googleButtonRef={googleButtonRef}
      rolSeleccionado={rolSeleccionado}
      setRolSeleccionado={setRolSeleccionado}
      onVerCatalogo={onVerCatalogo}
    />
    <PageFooter />
  </div>
);
}

export default LoginPage;