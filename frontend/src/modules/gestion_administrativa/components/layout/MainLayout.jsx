import React, { useState, useEffect, useCallback } from "react"
import {
    FileText,
    Lightbulb,
    Settings,
    ChevronDown,
    LogOut,
    Users,
    ClipboardCheck,
    ClipboardList,
    BookOpen,
    Award,
    Bell,
    Check,
    FileUp,
    TriangleAlert,
    FolderKanban,
    Globe,
    Menu,
    ShieldCheck,
    X,
} from "lucide-react"
import { useAuth } from "../../../../context/AuthContext"
import { Colapsable } from "../../../../components/ui"
import { NotificacionesModal } from "../../../gestion_convocatorias/components/NotificacionesModal"
import { getResumenNotificaciones } from "../../../gestion_convocatorias/services/convocatoriaService"
import { getResumenAlertas } from "../../../gestion_convocatorias/services/alertaService"
import {
    EVENTO_AVANCE_ACTUALIZADO,
    getPendientesAvance,
} from "../../../gestion_emprendimiento_2/services/registroAvanceService"

const CLAVE_MENU_OCULTO = "gennova:menu-lateral-oculto"

const ROLE_LABELS = {
    admin: "Administrador del Sistema",
    coordinador: "Coordinador de Emprendimiento",
    tutor: "Tutor Académico",
    mentor: "Mentor Especializado",
    evaluador: "Evaluador de Iniciativas",
    estudiante: "Estudiante Emprendedor",
    direccion_del_programa: "Dirección de Programa",
    direccion: "Dirección de Programa",
}

export default function MainLayout({
    children,
    activeModule = "parametros",
    onModuleChange,
    onNavigate,
    activeRole: propActiveRole,
    onRoleChange,
    modulosOcultos = [],
}) {
    // Estado del menú desplegable de perfil
    const [profileMenuOpen, setProfileMenuOpen] = useState(false)

    // Menú lateral: en pantallas pequeñas se abre encima del contenido; en escritorio se puede esconder
    const [menuMovilAbierto, setMenuMovilAbierto] = useState(false)
    const [menuEscritorioOculto, setMenuEscritorioOculto] = useState(() => {
        try {
            return localStorage.getItem(CLAVE_MENU_OCULTO) === "1"
        } catch {
            return false
        }
    })

    // Con el menú escondido en escritorio, acercar el mouse al borde izquierdo lo asoma encima del
    // contenido; al sacar el mouse se vuelve a esconder. La hamburguesa lo fija o lo esconde del todo.
    const [menuAsomado, setMenuAsomado] = useState(false)
    const temporizadorAsomo = React.useRef(null)

    // En escritorio el menú se ve si está fijo (hamburguesa) o asomado con el mouse
    const menuEscritorioVisible = !menuEscritorioOculto || menuAsomado

    function asomarMenu() {
        window.clearTimeout(temporizadorAsomo.current)
        setMenuAsomado(true)
    }

    function esconderAsomo() {
        window.clearTimeout(temporizadorAsomo.current)
        // Pequeña espera: si el mouse sale un instante por el borde, el menú no parpadea
        temporizadorAsomo.current = window.setTimeout(() => setMenuAsomado(false), 220)
    }

    useEffect(() => () => window.clearTimeout(temporizadorAsomo.current), [])

    function alternarMenu() {
        const esEscritorio = window.matchMedia?.("(min-width: 1024px)").matches
        if (esEscritorio) {
            window.clearTimeout(temporizadorAsomo.current)
            setMenuAsomado(false)
            setMenuEscritorioOculto((oculto) => {
                try {
                    localStorage.setItem(CLAVE_MENU_OCULTO, oculto ? "0" : "1")
                } catch {
                    // Sin almacenamiento disponible: solo se recuerda mientras la página siga abierta
                }
                return !oculto
            })
        } else {
            setMenuMovilAbierto((abierto) => !abierto)
        }
    }

    useEffect(() => {
        if (!menuMovilAbierto) return
        const cerrarConEscape = (e) => {
            if (e.key === "Escape") setMenuMovilAbierto(false)
        }
        document.addEventListener("keydown", cerrarConEscape)
        return () => document.removeEventListener("keydown", cerrarConEscape)
    }, [menuMovilAbierto])

    // Conexión a la sesión real del usuario autenticado
    const { usuario, rolActivo, logout, switchRole, rolesAsignados } = useAuth()
    const [activeRole, setActiveRole] = useState(propActiveRole || rolActivo || "admin")

    React.useEffect(() => {
        if (propActiveRole) {
            setActiveRole(propActiveRole)
        } else if (rolActivo) {
            setActiveRole(rolActivo)
        }
    }, [propActiveRole, rolActivo])

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (!e.target.closest("#header-profile-menu")) {
                setProfileMenuOpen(false)
            }
        }
        document.addEventListener("click", handleClickOutside)
        return () => document.removeEventListener("click", handleClickOutside)
    }, [])

    // Gestión de notificaciones institucionales
    const [notificacionesOpen, setNotificacionesOpen] = useState(false)
    const [unreadNotifCount, setUnreadNotifCount] = useState(0)

    const fetchResumenNotificaciones = useCallback(async () => {
        try {
            const [notifData, alertaData] = await Promise.all([
                getResumenNotificaciones().catch(() => null),
                getResumenAlertas(activeRole).catch(() => null),
            ]);
            const notifUnread = (notifData && typeof notifData.no_leidas === "number") ? notifData.no_leidas : 0;
            const alertaUnread = (alertaData && typeof alertaData.no_leidas === "number") ? alertaData.no_leidas : 0;
            setUnreadNotifCount(notifUnread + alertaUnread);
        } catch {
            // Silencioso
        }
    }, [activeRole])

    useEffect(() => {
        if (usuario) {
            fetchResumenNotificaciones()
            const timer = setInterval(fetchResumenNotificaciones, 45000)
            return () => clearInterval(timer)
        }
    }, [usuario, fetchResumenNotificaciones])

    // Actividades a las que les falta registrar el avance: aviso en "Avance por Etapas" (estudiante)
    const [pendientesAvance, setPendientesAvance] = useState(0)
    const esEstudiante = activeRole === "estudiante"

    const fetchPendientesAvance = useCallback(async () => {
        try {
            const data = await getPendientesAvance()
            setPendientesAvance(typeof data?.total === "number" ? data.total : 0)
        } catch {
            setPendientesAvance(0)
        }
    }, [])

    useEffect(() => {
        if (!usuario || !esEstudiante) return undefined
        fetchPendientesAvance()
        const timer = setInterval(fetchPendientesAvance, 60000)
        window.addEventListener(EVENTO_AVANCE_ACTUALIZADO, fetchPendientesAvance)
        return () => {
            clearInterval(timer)
            window.removeEventListener(EVENTO_AVANCE_ACTUALIZADO, fetchPendientesAvance)
        }
    }, [usuario, esEstudiante, fetchPendientesAvance])

    // Aviso por ítem del menú: { mensaje, cantidad }
    const avisoDe = (id) =>
        // Solo el estudiante ve el aviso (si cambia de rol, el contador anterior se ignora)
        id === "avance" && esEstudiante && pendientesAvance > 0
            ? {
                  cantidad: pendientesAvance,
                  mensaje: `${pendientesAvance} ${pendientesAvance === 1 ? "actividad sin" : "actividades sin"} registro de avance`,
              }
            : null

    const userName = (typeof usuario?.nombre === "string" && usuario.nombre) || "Usuario Institucional"
    const userEmail = (typeof usuario?.correo === "string" && usuario.correo) || ""
    const initials =
        (typeof userName === "string" ? userName : "UI")
            .split(" ")
            .filter(Boolean)
            .map((n) => n[0])
            .slice(0, 2)
            .join("")
            .toUpperCase() || "UI"


    // Menús de navegación según el rol seleccionado en la cabecera (HU-12 Centro de Alertas)
    const menuConfigByRole = {
        admin: [
            { id: "convocatorias", label: "Convocatorias", icon: FileText },
            { id: "emprendimientos", label: "Emprendimientos", icon: Lightbulb },
            { id: "propiedad-intelectual", label: "Propiedad Intelectual", icon: ShieldCheck },
            { id: "parametros", label: "Administración Paramétrica", icon: Settings },
            { id: "alertas", label: "Centro de Alertas", icon: Bell },
        ],
        tutor: [
            { id: "tutorias", label: "Mis Iniciativas Asignadas", icon: BookOpen },
            { id: "avance", label: "Avance de Proyectos", icon: ClipboardCheck },
            { id: "acompanamiento", label: "Registro de Tutorías", icon: Users },
            { id: "perfil", label: "Mi Perfil Académico", icon: Award },
            { id: "alertas", label: "Centro de Alertas", icon: Bell },
        ],
        mentor: [
            { id: "mentorias", label: "Mentorías Asignadas", icon: BookOpen },
            { id: "acompanamiento", label: "Sesiones de Asesoría", icon: Users },
            { id: "perfil", label: "Mi Perfil Profesional", icon: Award },
            { id: "alertas", label: "Centro de Alertas", icon: Bell },
        ],
        evaluador: [
            { id: "evaluaciones", label: "Iniciativas por Evaluar", icon: ClipboardCheck },
            { id: "rubricas", label: "Historial de Calificaciones", icon: Award },
            { id: "alertas", label: "Centro de Alertas", icon: Bell },
        ],
        coordinador: [
            { id: "iniciativas", label: "Proyectos", icon: FolderKanban },
            { id: "catalogo", label: "Catálogo e Informes", icon: Globe },
            { id: "propiedad-intelectual", label: "Propiedad Intelectual", icon: ShieldCheck },
            { id: "alertas", label: "Centro de Alertas", icon: Bell },
        ],
        estudiante: [
            {
                id: "proyecto",
                label: "Proyecto",
                icon: FolderKanban,
                children: [
                    { id: "equipo", label: "Equipo Emprendedor", icon: Users },
                    { id: "plan-trabajo", label: "Plan de Trabajo", icon: ClipboardList },
                    { id: "evidencias", label: "Evidencias de Avance", icon: FileUp },
                    { id: "avance", label: "Avance por Etapas", icon: ClipboardCheck },
                ],
            },
            { id: "postulaciones", label: "Convocatorias Abiertas", icon: FileText },
            { id: "mi-iniciativa", label: "Mis Iniciativas", icon: Lightbulb },
            { id: "alertas", label: "Centro de Alertas", icon: Bell },
        ],
        direccion_del_programa: [
            { id: "indicadores", label: "Métricas e Indicadores", icon: FileText },
            { id: "convocatorias", label: "Gestión de Convocatorias", icon: FileText },
            { id: "iniciativas", label: "Banco de Iniciativas", icon: Lightbulb },
            { id: "propiedad-intelectual", label: "Propiedad Intelectual", icon: ShieldCheck },
            { id: "alertas", label: "Centro de Alertas", icon: Bell },
            { id: "rubricas", label: "Rúbricas de Evaluación", icon: ClipboardCheck },
        ],
        direccion: [
            { id: "indicadores", label: "Métricas e Indicadores", icon: FileText },
            { id: "convocatorias", label: "Gestión de Convocatorias", icon: FileText },
            { id: "iniciativas", label: "Banco de Iniciativas", icon: Lightbulb },
            { id: "propiedad-intelectual", label: "Propiedad Intelectual", icon: ShieldCheck },
            { id: "alertas", label: "Centro de Alertas", icon: Bell },
            { id: "rubricas", label: "Rúbricas de Evaluación", icon: ClipboardCheck },
        ],
    }

    const allKnownRoles = [
        "estudiante",
        "tutor",
        "mentor",
        "evaluador",
        "coordinador",
        "admin",
        "direccion_del_programa",
    ]

    const rawRoles =
        Array.isArray(rolesAsignados) && rolesAsignados.length > 0
            ? rolesAsignados
            : (rolActivo ? [rolActivo] : allKnownRoles)

    const assignedRoles = Array.from(new Set(rawRoles))
        .filter(Boolean)
        .map((r) => {
            const rId = typeof r === "string" ? r : (r?.nombre_rol || r?.rol || r?.id || String(r));
            const label = ROLE_LABELS[rId] || (typeof rId === "string" ? rId.replace(/_/g, " ").toUpperCase() : String(rId));
            return {
                id: rId,
                label,
            };
        });

    // Si el rol activo deja de estar entre los roles asignados tras una edición en el panel de administrador,
    // conmutar inmediatamente al primer rol asignado disponible
    useEffect(() => {
        if (assignedRoles.length > 0 && !assignedRoles.some((r) => r.id === activeRole)) {
            const fallbackRole = assignedRoles[0].id
            setActiveRole(fallbackRole)
            if (switchRole) {
                switchRole(fallbackRole)
            }
            if (onRoleChange) {
                onRoleChange(fallbackRole)
            }
        }
    }, [assignedRoles, activeRole, switchRole, onRoleChange])

    const handleRoleSwitch = (roleId) => {
        setActiveRole(roleId)
        setProfileMenuOpen(false)
        if (onRoleChange) {
            onRoleChange(roleId)
        }
        if (onNavigate) {
            onNavigate(null)
        }
        if (switchRole) {
            switchRole(roleId)
        }
    }

    const activeRoleLabel = ROLE_LABELS[activeRole] || (typeof activeRole === "string" ? activeRole.replace(/_/g, " ").toUpperCase() : "ROL")

    // Se quitan los apartados que el usuario no puede ver; un grupo sin apartados visibles desaparece
    const currentMenuItems = (menuConfigByRole[activeRole] || menuConfigByRole.admin || [])
        .filter((item) => !modulosOcultos.includes(item.id))
        .map((item) =>
            item.children
                ? { ...item, children: item.children.filter((hijo) => !modulosOcultos.includes(hijo.id)) }
                : item
        )
        .filter((item) => !item.children || item.children.length > 0)

    // Grupos del menú lateral (p. ej. "Proyecto"): se abren solos si contienen el apartado activo
    const [gruposAbiertos, setGruposAbiertos] = useState({})

    useEffect(() => {
        const grupoActivo = currentMenuItems.find((item) => item.children?.some((hijo) => hijo.id === activeModule))
        if (grupoActivo) {
            setGruposAbiertos((prev) => (prev[grupoActivo.id] ? prev : { ...prev, [grupoActivo.id]: true }))
        }
    }, [activeModule, activeRole])

    function navegarA(id) {
        setMenuMovilAbierto(false)
        if (onModuleChange) {
            onModuleChange(id)
        }
        if (onNavigate) {
            onNavigate(id)
        }
    }

    function IconoAviso({ aviso }) {
        if (!aviso) return null
        return (
            <span
                className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-ufps px-1.5 py-0.5 text-[10px] font-bold leading-none text-white animate-confirmar motion-reduce:animate-desvanecer"
                title={aviso.mensaje}
            >
                <TriangleAlert className="h-3 w-3" aria-hidden="true" />
                {aviso.cantidad}
                <span className="sr-only">: {aviso.mensaje}</span>
            </span>
        )
    }

    function renderItemMenu(item, esHijo = false) {
        const Icon = item.icon
        const isActive = item.id === activeModule
        const aviso = avisoDe(item.id)

        return (
            <div key={item.id} className="relative flex items-center">
                {isActive && (
                    <div className="absolute bottom-0 left-0 top-0 w-1 origin-center rounded-r bg-ufps animate-marcar motion-reduce:animate-desvanecer" />
                )}
                <button
                    type="button"
                    onClick={() => navegarA(item.id)}
                    aria-current={isActive ? "page" : undefined}
                    className={`group flex w-full items-center gap-3 py-3 text-left text-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-ufps/15 ${esHijo ? "pl-12 pr-6" : "px-6"} ${isActive
                        ? "bg-white font-semibold text-slate-900 shadow-sm"
                        : "font-medium text-slate-600 hover:bg-white/70 hover:text-slate-900"
                        }`}
                >
                    <Icon
                        aria-hidden="true"
                        className={`h-5 w-5 shrink-0 transition-[transform,color] duration-200 ease-out-suave group-hover:translate-x-0.5 group-hover:scale-110 motion-reduce:transition-none motion-reduce:group-hover:transform-none ${isActive ? "text-ufps" : "text-slate-400 group-hover:text-ufps"
                            }`}
                    />
                    <span className="leading-tight transition-transform duration-200 ease-out-suave group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:transform-none">{item.label}</span>
                    <IconoAviso aviso={aviso} />
                </button>
            </div>
        )
    }

    function renderGrupoMenu(grupo) {
        const Icon = grupo.icon
        const abierto = !!gruposAbiertos[grupo.id]
        const contieneActivo = grupo.children.some((hijo) => hijo.id === activeModule)
        const idSubmenu = `submenu-${grupo.id}`
        // Plegado, el grupo muestra el aviso de sus ítems para que no se pierda
        const avisoHijo = grupo.children.map((hijo) => avisoDe(hijo.id)).find(Boolean)

        return (
            <div key={grupo.id}>
                <button
                    type="button"
                    onClick={() => setGruposAbiertos((prev) => ({ ...prev, [grupo.id]: !prev[grupo.id] }))}
                    aria-expanded={abierto}
                    aria-controls={idSubmenu}
                    className={`group flex w-full items-center gap-3 px-6 py-3 text-left text-sm transition-colors duration-200 hover:bg-white/70 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-ufps/15 ${contieneActivo ? "font-semibold text-slate-900" : "font-medium text-slate-600"
                        }`}
                >
                    <Icon
                        aria-hidden="true"
                        className={`h-5 w-5 shrink-0 transition-[transform,color] duration-200 ease-out-suave group-hover:scale-110 motion-reduce:transition-none motion-reduce:group-hover:transform-none ${contieneActivo ? "text-ufps" : "text-slate-400 group-hover:text-ufps"}`}
                    />
                    <span className="flex-1 leading-tight">{grupo.label}</span>
                    {!abierto && avisoHijo && (
                        <span className="inline-flex shrink-0 text-ufps animate-confirmar motion-reduce:animate-desvanecer" title={avisoHijo.mensaje}>
                            <TriangleAlert className="h-4 w-4" aria-hidden="true" />
                            <span className="sr-only">{avisoHijo.mensaje}</span>
                        </span>
                    )}
                    <ChevronDown
                        className={`h-4 w-4 text-slate-400 transition-transform duration-300 ease-out-suave motion-reduce:transition-none ${abierto ? "rotate-180" : ""}`}
                    />
                </button>
                <Colapsable abierto={abierto} id={idSubmenu} className="flex flex-col space-y-1">
                    {grupo.children.map((hijo) => renderItemMenu(hijo, true))}
                </Colapsable>
            </div>
        )
    }

    return (
        <div className="flex h-screen w-full bg-superficie font-sans text-slate-800 antialiased supports-[height:100dvh]:h-dvh">
            {/* Fondo que cierra el menú en pantallas pequeñas */}
            {menuMovilAbierto && (
                <div
                    className="fixed inset-0 z-30 bg-slate-900/40 animate-desvanecer lg:hidden"
                    onClick={() => setMenuMovilAbierto(false)}
                    aria-hidden="true"
                />
            )}

            {/* Franja invisible en el borde izquierdo: con el menú escondido, al llegar el mouse lo asoma */}
            {menuEscritorioOculto && !menuAsomado && (
                <div
                    className="fixed inset-y-0 left-0 z-30 hidden w-3 lg:block"
                    onMouseEnter={asomarMenu}
                    aria-hidden="true"
                />
            )}

            {/* 1. SIDEBAR IZQUIERDO INSTITUCIONAL */}
            <aside
                id="menu-lateral"
                onMouseEnter={menuEscritorioOculto ? asomarMenu : undefined}
                onMouseLeave={menuEscritorioOculto ? esconderAsomo : undefined}
                className={`fixed inset-y-0 left-0 z-40 w-64 max-w-[85vw] shrink-0 overflow-x-hidden overflow-y-auto border-r border-slate-300/70 bg-superficie-barra shadow-xl transition-[transform,width,visibility] duration-300 ease-panel motion-reduce:transition-none lg:static lg:z-auto lg:max-w-none lg:translate-x-0 lg:shadow-none ${menuMovilAbierto ? "translate-x-0" : "-translate-x-full"
                    } ${menuEscritorioVisible ? "lg:visible lg:w-64" : "lg:invisible lg:w-0 lg:border-r-0"}`}
            >
                {/* Ancho fijo: al abrirse o plegarse en escritorio el contenido no se reacomoda, solo se desliza
                    y el resto de la página se corre, igual con la hamburguesa que al asomarlo con el mouse */}
                <div
                    className={`flex min-h-full w-64 max-w-[85vw] flex-col justify-between transition-transform duration-300 ease-panel motion-reduce:transition-none lg:max-w-none ${menuEscritorioVisible ? "lg:translate-x-0" : "lg:-translate-x-full"
                        }`}
                >
                <div>
                    {/* Logo UFPS y Marca GENNOVA */}
                    <div className="flex items-center gap-3 px-6 py-6">
                        <img
                            src="/ufps-logo.png"
                            alt="Logo UFPS"
                            className="h-10 w-10 object-contain"
                        />
                        <span className="font-marca text-2xl font-bold tracking-[0.04em] text-slate-900">
                            GENNOVA
                        </span>
                        <button
                            type="button"
                            onClick={() => setMenuMovilAbierto(false)}
                            className="ml-auto flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-white/70 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ufps/15 lg:hidden"
                            aria-label="Cerrar menú"
                        >
                            <X className="h-5 w-5" />
                        </button>
                    </div>

                    {/* Menú de navegación dinámico según el rol activo */}
                    <nav className="mt-2 flex flex-col space-y-1">
                        {currentMenuItems.map((item) =>
                            item.children ? renderGrupoMenu(item) : renderItemMenu(item)
                        )}
                    </nav>
                </div>

                {/* Footer del Sidebar: Identidad UFPS */}
                <div className="px-6 py-6 text-[11px] text-slate-600 border-t border-slate-300/70">
                    <div className="flex items-center gap-2">
                        <img
                            src="/ufps-logo.png"
                            alt="Escudo UFPS"
                            className="h-7 w-7 object-contain"
                        />
                        <p className="font-semibold leading-tight text-slate-800">
                            Universidad Francisco
                            <br />
                            de Paula Santander
                        </p>
                    </div>
                </div>
                </div>
            </aside>

            {/* 2. ÁREA DE CONTENIDO */}
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                {/* Navbar superior */}
                <header className="relative flex h-16 w-full shrink-0 items-center justify-between gap-3 border-b border-slate-300/70 bg-superficie-barra px-3 sm:px-6 lg:px-8">
                    <div className="absolute left-0 right-0 top-0 h-1 bg-ufps" />

                    <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                        <button
                            type="button"
                            onClick={alternarMenu}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-white/70 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ufps/15"
                            aria-label="Mostrar u ocultar el menú"
                            aria-controls="menu-lateral"
                            aria-expanded={menuMovilAbierto}
                            title="Mostrar u ocultar el menú"
                        >
                            <Menu className="h-5 w-5" />
                        </button>
                        <span className="truncate text-sm font-medium text-slate-700">
                            <span className="sm:hidden">GENNOVA</span>
                            <span className="hidden sm:inline">Programa de Ingeniería de Sistemas</span>
                        </span>
                    </div>

                    {/* Zona derecha: Notificaciones y Perfil */}
                    <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                        {/* Campana de Notificaciones Institucionales */}
                        <button
                            type="button"
                            onClick={() => setNotificacionesOpen(true)}
                            className="group relative flex h-10 w-10 items-center justify-center rounded-xl bg-white text-slate-600 shadow-sm ring-1 ring-slate-200 transition-[background-color,color,transform,box-shadow] duration-200 ease-out-suave hover:-translate-y-px hover:bg-slate-50 hover:text-ufps hover:shadow-md active:scale-[0.97] motion-reduce:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ufps/15"
                            title="Notificaciones institucionales"
                            aria-label="Notificaciones institucionales"
                        >
                            <Bell className="h-4 w-4 origin-top group-hover:animate-campana motion-reduce:group-hover:animate-none" />
                            {unreadNotifCount > 0 && (
                                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-ufps px-1 text-[10px] font-bold text-white shadow-sm ring-2 ring-white">
                                    {unreadNotifCount > 9 ? "9+" : unreadNotifCount}
                                </span>
                            )}
                        </button>

                        {/* Menú de Perfil y Conmutador de Roles */}
                        <div id="header-profile-menu" className="relative">
                            <button
                                type="button"
                                onClick={() => setProfileMenuOpen(!profileMenuOpen)}
                                aria-expanded={profileMenuOpen}
                                aria-haspopup="menu"
                                className="flex min-h-10 select-none items-center gap-2 rounded-xl p-1.5 transition-colors hover:bg-white/70 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ufps/15 sm:gap-3"
                            >
                                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                                    {initials}
                                </div>
                                <div className="hidden max-w-[12rem] text-left sm:block">
                                    <span className="block truncate text-xs font-bold text-slate-800 leading-tight">
                                        {activeRoleLabel}
                                    </span>
                                    <span className="block truncate text-[10px] text-slate-500">
                                        {userName}
                                    </span>
                                </div>
                                <ChevronDown
                                    className={`h-4 w-4 text-slate-500 transition-transform duration-200 ease-out-suave motion-reduce:transition-none ${profileMenuOpen ? "rotate-180" : ""}`}
                                />
                            </button>

                            {/* Dropdown contextual */}
                            {profileMenuOpen && (
                                <div className="absolute right-0 z-50 mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200 bg-white py-2 shadow-lg origin-top-right animate-emerger motion-reduce:animate-desvanecer">
                                    <div className="px-4 py-2 border-b border-slate-100">
                                        <p className="text-xs font-bold text-slate-900 truncate">{userName}</p>
                                        <p className="text-[11px] text-slate-500 truncate">{userEmail}</p>
                                    </div>

                                    <div className="px-4 pb-1 pt-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                        Cambiar Vista de Rol
                                    </div>

                                    <div className="space-y-0.5 max-h-60 overflow-y-auto">
                                        {assignedRoles.map((role) => {
                                            const isSelected = activeRole === role.id
                                            return (
                                                <button
                                                    key={role.id}
                                                    type="button"
                                                    onClick={() => handleRoleSwitch(role.id)}
                                                    className={`w-full flex items-center justify-between px-4 py-2 text-xs text-left transition-[background-color,color,padding] duration-200 ease-out-suave ${
                                                        isSelected
                                                            ? "bg-slate-50 font-semibold text-slate-900"
                                                            : "text-slate-700 hover:bg-slate-50 hover:pl-5 motion-reduce:hover:pl-4"
                                                    }`}
                                                >
                                                    <span>{role.label}</span>
                                                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-ufps" aria-hidden="true" />}
                                                </button>
                                            )
                                        })}
                                    </div>

                                    <div className="my-1.5 border-t border-slate-100" />

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setProfileMenuOpen(false)
                                            if (logout) {
                                                logout()
                                            }
                                        }}
                                        className="group flex w-full items-center gap-2.5 px-4 py-2 text-left text-xs text-slate-600 transition-colors duration-200 hover:bg-slate-50 hover:text-ufps"
                                    >
                                        <LogOut className="h-4 w-4 transition-transform duration-200 ease-out-suave group-hover:translate-x-0.5 motion-reduce:transition-none" />
                                        <span>Cerrar Sesión</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                {/* 3. CONTENEDOR PRINCIPAL DINÁMICO */}
                <main className="flex flex-1 flex-col justify-between overflow-y-auto p-4 sm:p-6 lg:p-10">
                    {children}
                </main>
            </div>

            {/* Modal de Notificaciones Institucionales */}
            <NotificacionesModal
                open={notificacionesOpen}
                onOpenChange={setNotificacionesOpen}
                onNotificationRead={fetchResumenNotificaciones}
                onNavigate={(mod) => {
                    if (onModuleChange) onModuleChange(mod);
                    if (onNavigate) onNavigate(mod);
                }}
            />
        </div>
    )
}
