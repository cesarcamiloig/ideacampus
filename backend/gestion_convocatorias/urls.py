from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    ConvocatoriaViewSet,
    NotificacionConvocatoriaViewSet,
    IniciativaViewSet,
    AlertaRolViewSet,
)

from gestion_emprendimiento_2.views import EmprendimientosMadurezMaximaView

router = DefaultRouter()
router.register(r'convocatorias', ConvocatoriaViewSet, basename='convocatoria')
router.register(r'notificaciones-convocatoria', NotificacionConvocatoriaViewSet, basename='notificaciones_convocatoria')
router.register(r'iniciativas', IniciativaViewSet, basename='iniciativa')
router.register(r'alertas', AlertaRolViewSet, basename='alerta_rol')

urlpatterns = [
    path('iniciativas/madurez-maxima/', EmprendimientosMadurezMaximaView.as_view(), name='iniciativas_madurez_maxima'),
    path('', include(router.urls)),
]