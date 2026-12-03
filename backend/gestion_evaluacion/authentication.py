from gestion_administrativa.authentication import JWTAuthentication


class JWTAuthenticationRubricas(JWTAuthentication):
    """
    Igual que JWTAuthentication (que ya declara el header WWW-Authenticate y responde 401
    sin token). Se conserva el nombre porque lo usan las vistas de rúbricas.
    """
