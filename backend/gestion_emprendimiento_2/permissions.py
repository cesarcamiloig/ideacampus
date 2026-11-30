from rest_framework.permissions import SAFE_METHODS
from gestion_administrativa.permissions import TieneRolPermitido


class EsCoordinador(TieneRolPermitido):
    """
    Permiso que valida que el usuario autenticado tenga el rol de 'Coordinador' activo.
    Acepta tanto 'coordinador' como 'Coordinador' para compatibilidad con el token y BD.
    """
    roles_permitidos = ("coordinador", "Coordinador")


class SoloCoordinadorParaMutaciones(TieneRolPermitido):
    """
    Aplica TieneRolPermitido restringiendo exclusivamente las operaciones
    de mutación (POST, DELETE, PATCH) al rol 'Coordinador'.
    Las operaciones de consulta (GET, HEAD, OPTIONS) se permiten a usuarios autenticados.
    """
    roles_permitidos = ("coordinador", "Coordinador")

    def has_permission(self, request, view):
        usuario = getattr(request, "user", None)
        if not usuario or not getattr(usuario, "is_authenticated", False):
            return False

        if request.method in SAFE_METHODS:
            return True

        return super().has_permission(request, view)


class EsGestorOAcademico(TieneRolPermitido):
    """
    HU-13: Permiso de acceso para consultar emprendimientos en nivel máximo de madurez
    elegibles para propiedad intelectual y patentes.
    Permitido a roles de gestión y supervisión: Dirección del Programa, Coordinador, Administrador y Tutores.
    """
    roles_permitidos = (
        "admin",
        "Admin",
        "coordinador",
        "Coordinador",
        "direccion_del_programa",
        "direccion",
        "Direccion",
        "tutor",
        "Tutor",
    )
