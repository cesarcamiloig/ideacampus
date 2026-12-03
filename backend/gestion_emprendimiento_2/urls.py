from django.urls import path
from rest_framework.routers import DefaultRouter
from .views import (
    ActividadViewSet,
    PlanTrabajoViewSet,
    EstudiantesDisponiblesView,
    CrearEquipoView,
    MiEquipoView,
    EquipoDetalleView,
    EquipoMiembroView,
    EvaluadoresDisponiblesView,
    AsignarEvaluadorView,
    MentoresDisponiblesView,
    AsignarMentorProyectoView,
    DesasignarMentorProyectoView,
    TutoresDisponiblesView,
    AsignarTutorView,
    LineaTiempoProyectoView,
    LineaTiempoIniciativaView,
    TrayectoriaPeriodosView,
    EmprendimientosMadurezMaximaView,
    SalirEquipoView,
)

urlpatterns = [
    path('estudiantes-disponibles/', EstudiantesDisponiblesView.as_view(), name='estudiantes_disponibles'),
    path('equipos/crear/', CrearEquipoView.as_view(), name='crear_equipo'),
    path('equipos/mi-equipo/', MiEquipoView.as_view(), name='mi_equipo'),
    path('equipos/mi-equipo/salir/', SalirEquipoView.as_view(), name='salir_equipo'),
    path('equipos/<int:id_equipo>/', EquipoDetalleView.as_view(), name='equipo_detalle'),
    path('equipos/<int:id_equipo>/miembros/', EquipoMiembroView.as_view(), name='equipo_agregar_miembro'),
    path('equipos/<int:id_equipo>/miembros/<int:id_usuario>/', EquipoMiembroView.as_view(), name='equipo_eliminar_miembro'),
    path('proyectos/evaluadores/', EvaluadoresDisponiblesView.as_view(), name='evaluadores_disponibles'),
    path('proyectos/<int:id_proyecto>/evaluador/', AsignarEvaluadorView.as_view(), name='proyecto_asignar_evaluador'),
    # GENNOVA-80: Gestión y asignación de mentores
    path('proyectos/mentores/disponibles/', MentoresDisponiblesView.as_view(), name='mentores_disponibles'),
    path('proyectos/<int:id_proyecto>/mentores-disponibles/', MentoresDisponiblesView.as_view(), name='proyecto_mentores_disponibles'),
    path('proyectos/asignar-mentor/', AsignarMentorProyectoView.as_view(), name='asignar_mentor_proyecto'),
    path('proyectos/<int:id_proyecto>/mentores/', AsignarMentorProyectoView.as_view(), name='proyecto_mentores'),
    path('proyectos/<int:id_proyecto>/mentores/<int:id_mentor>/', DesasignarMentorProyectoView.as_view(), name='proyecto_desasignar_mentor'),
    path('proyectos/desasignar-mentor/', DesasignarMentorProyectoView.as_view(), name='desasignar_mentor_directo'),
    path('proyectos/tutores/', TutoresDisponiblesView.as_view(), name='tutores_disponibles'),
    path('proyectos/<int:id_proyecto>/tutor/', AsignarTutorView.as_view(), name='proyecto_asignar_tutor'),
    # HU-08: Línea de Tiempo Evolutiva (GENNOVA-77 / GENNOVA-78)
    path('proyectos/<int:id_proyecto>/linea-tiempo/', LineaTiempoProyectoView.as_view(), name='proyecto_linea_tiempo'),
    path('iniciativas/<int:id_iniciativa>/linea-tiempo/', LineaTiempoIniciativaView.as_view(), name='iniciativa_linea_tiempo'),
    # HU-22: Trayectoria por periodos académicos
    path('proyectos/<int:id_proyecto>/trayectoria/', TrayectoriaPeriodosView.as_view(), name='proyecto_trayectoria'),
    path('iniciativas/<int:id_iniciativa>/trayectoria/', TrayectoriaPeriodosView.as_view(), name='iniciativa_trayectoria'),
    # HU-13: Consulta de Emprendimientos en Nivel Máximo de Madurez (M9 / TRL 9 - Patentes)
    path('emprendimientos/madurez-maxima/', EmprendimientosMadurezMaximaView.as_view(), name='emprendimientos_madurez_maxima'),
    path('proyectos/madurez-maxima/', EmprendimientosMadurezMaximaView.as_view(), name='proyectos_madurez_maxima'),
    path('iniciativas/madurez-maxima/', EmprendimientosMadurezMaximaView.as_view(), name='iniciativas_madurez_maxima'),
]

# HU-20: Planes de trabajo (uno por hito) y sus actividades
router = DefaultRouter()
router.register('plan-trabajo', PlanTrabajoViewSet, basename='plan-trabajo')
router.register('actividad', ActividadViewSet, basename='actividad')
urlpatterns += router.urls
