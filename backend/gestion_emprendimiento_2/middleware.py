from contextvars import ContextVar

_peticion = ContextVar("peticion_actual", default=None)


class PeticionActualMiddleware:
    """Deja disponible la petición en curso para que la bitácora (HU-22) sepa quién hizo el cambio."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        token = _peticion.set(request)
        try:
            return self.get_response(request)
        finally:
            _peticion.reset(token)


def usuario_actual():
    """Usuario de la petición en curso (DRF lo copia a la petición de Django al autenticar), o None."""
    usuario = getattr(_peticion.get(), "user", None)
    return usuario if getattr(usuario, "is_authenticated", False) else None
