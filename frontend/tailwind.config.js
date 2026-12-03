/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  // Los efectos hover: solo se aplican con mouse; en pantallas táctiles quedarían "pegados" tras tocar
  future: { hoverOnlyWhenSupported: true },
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      // Tipografía institucional: Inter para la interfaz, Montserrat para la marca GENNOVA
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        marca: ["Montserrat", "Inter", "sans-serif"],
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      colors: {
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        // Rojo institucional UFPS: acción principal, foco, error y selección
        ufps: {
          DEFAULT: "#c81e1e",
          hover: "#a81919",
          suave: "#fdf2f2",
          borde: "#f2c7c7",
        },
        // Fondos de trabajo del panel (mismo gris del MainLayout)
        superficie: {
          DEFAULT: "#f4f5f7",
          alta: "#fafafb",
          // Barras de navegación (lateral y superior): gris claro que se distingue del fondo de la página
          barra: "#e4e8ee",
        },
      },
      transitionTimingFunction: {
        // ease-out fuerte: arranca rápido y se asienta suave
        "out-suave": "cubic-bezier(0.23, 1, 0.32, 1)",
        // Curva de panel lateral (tipo iOS): entra decidido y se asienta sin rebote
        panel: "cubic-bezier(0.32, 0.72, 0, 1)",
      },
      keyframes: {
        aparecer: {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        confirmar: {
          from: { opacity: "0", transform: "scale(0.9)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        // Variante para prefers-reduced-motion: solo opacidad, sin desplazamiento
        desvanecer: {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        // Entrada de contenido con deslizamiento suave (listas, filas, vistas)
        deslizar: {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        // Cambio de paso en un recorrido: entra desde el lado hacia donde se avanzó
        "entrar-derecha": {
          from: { opacity: "0", transform: "translateX(16px)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        "entrar-izquierda": {
          from: { opacity: "0", transform: "translateX(-16px)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        // Secciones plegables: la altura crece con grid-template-rows (sirve para contenido de cualquier alto)
        desplegar: {
          from: { gridTemplateRows: "0fr", opacity: "0" },
          to: { gridTemplateRows: "1fr", opacity: "1" },
        },
        plegar: {
          from: { gridTemplateRows: "1fr", opacity: "1" },
          to: { gridTemplateRows: "0fr", opacity: "0" },
        },
        // Menús y ventanas: crecen un poco desde su origen (nunca desde scale 0)
        emerger: {
          from: { opacity: "0", transform: "scale(0.96) translateY(-4px)" },
          to: { opacity: "1", transform: "scale(1) translateY(0)" },
        },
        // Barra roja del ítem activo del menú lateral
        marcar: {
          from: { opacity: "0", transform: "scaleY(0.3)" },
          to: { opacity: "1", transform: "scaleY(1)" },
        },
        // Rueda de carga: el arco se estira y se encoge mientras gira (círculo de r=20: perímetro ≈ 126)
        arco: {
          "0%": { strokeDasharray: "1 200", strokeDashoffset: "0" },
          "50%": { strokeDasharray: "90 200", strokeDashoffset: "-35" },
          "100%": { strokeDasharray: "90 200", strokeDashoffset: "-124" },
        },
        // Campana de notificaciones al pasar el mouse
        campana: {
          "0%, 100%": { transform: "rotate(0deg)" },
          "20%": { transform: "rotate(14deg)" },
          "40%": { transform: "rotate(-10deg)" },
          "60%": { transform: "rotate(6deg)" },
          "80%": { transform: "rotate(-3deg)" },
        },
      },
      animation: {
        aparecer: "aparecer 200ms cubic-bezier(0.23, 1, 0.32, 1) both",
        confirmar: "confirmar 240ms cubic-bezier(0.23, 1, 0.32, 1) both",
        desvanecer: "desvanecer 150ms ease both",
        // Más pausadas que las de botones: se leen como un recorrido, sin sentirse lentas (ease-out fuerte)
        deslizar: "deslizar 380ms cubic-bezier(0.23, 1, 0.32, 1) both",
        "entrar-derecha": "entrar-derecha 400ms cubic-bezier(0.23, 1, 0.32, 1) both",
        "entrar-izquierda": "entrar-izquierda 400ms cubic-bezier(0.23, 1, 0.32, 1) both",
        // Abrir es pausado; cerrar es más rápido para no estorbar
        desplegar: "desplegar 380ms cubic-bezier(0.23, 1, 0.32, 1) both",
        plegar: "plegar 220ms cubic-bezier(0.23, 1, 0.32, 1) both",
        emerger: "emerger 200ms cubic-bezier(0.23, 1, 0.32, 1) both",
        marcar: "marcar 260ms cubic-bezier(0.23, 1, 0.32, 1) both",
        campana: "campana 600ms ease-in-out",
        arco: "arco 1.4s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
