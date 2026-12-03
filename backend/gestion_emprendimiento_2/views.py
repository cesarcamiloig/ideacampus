from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status, viewsets
from rest_framework.permissions import IsAuthenticated
from django.db import transaction
from django.db.models import Q

from gestion_administrativa.authentication import JWTAuthentication
from gestion_administrativa.permissions import EsEstudiante, TieneRolPermitido
from .permissions import EsGestorOAcademico, EsTutorCoordinadorODireccion
from gestion_administrativa.models import Usuario, UsuarioRol

from .models import (
    Actividad,
    Estudiante,
    EquipoEmprendedor,
    PlanTrabajo,
    Proyecto,
)
from .services import (
    evaluadores_activos,
    tutores_activos,
    obtener_mentores_disponibles,
    asignar_mentor_a_proyecto,
    desasignar_mentor_de_proyecto,
    obtener_linea_tiempo_proyecto,
    es_lider_del_proyecto,
    proyectos_del_estudiante,
    proyectos_del_tutor,
    consultar_emprendimientos_madurez_maxima,
    es_proyecto_ajeno_al_coordinador,
)
from .trazabilidad import obtener_trayectoria
from .serializers import (
    ActividadSerializer,
    PlanTrabajoSerializer,
    EstudianteDisponibleSerializer,
    CrearEquipoSerializer,
    ActualizarEquipoSerializer,
    AgregarMiembroSerializer,
    MentorDisponibleSerializer,
    AsignarMentorSerializer,
    DesasignarMentorSerializer,
    ProyectoMentorDetalleSerializer,
    EtapaLineaTiempoSerializer,
    EmprendimientoMadurezMaximaSerializer,
)


class EstudiantesDisponiblesView(APIView):
    """
    Retorna la lista de usuarios con rol activo de 'estudiante' que
    actualmente NO pertenecen a ningún equipo emprendedor,
    excluyendo además al usuario que realiza la consulta.
    Permite filtrar por nombre o correo mediante ?nombre= o ?q=.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [EsEstudiante]

    def get(self, request):
        ids_usuarios_estudiantes = UsuarioRol.objects.filter(
            rol__nombre_rol='estudiante',
            estado='activo'
        ).values_list('usuario_id', flat=True)

        ids_usuarios_con_equipo = Estudiante.objects.filter(
            usuario_id__in=ids_usuarios_estudiantes,
            equipo__isnull=False
        ).values_list('usuario_id', flat=True)

        usuarios_disponibles = Usuario.objects.filter(
            id_usuario__in=ids_usuarios_estudiantes
        ).exclude(
            id_usuario__in=ids_usuarios_con_equipo
        ).exclude(
            id_usuario=request.user.id_usuario
        )

        busqueda = request.query_params.get('nombre') or request.query_params.get('q')
        if busqueda and busqueda.strip():
            busqueda = busqueda.strip()
            usuarios_disponibles = usuarios_disponibles.filter(
                Q(nombre__icontains=busqueda) | Q(correo__icontains=busqueda)
            )

        usuarios_disponibles = usuarios_disponibles.order_by('nombre')
        serializer = EstudianteDisponibleSerializer(usuarios_disponibles, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class CrearEquipoView(APIView):
    """
    Crea un nuevo equipo emprendedor asignando al usuario autenticado como líder
    y asociando a los miembros indicados.
    Cumple con las reglas institucionales:
    - Solo un estudiante activo puede crear un equipo.
    - El estudiante solo puede crear un equipo para una iniciativa que él mismo haya creado/subido.
    - La iniciativa debe haber sido aprobada por la coordinación.
    - Cada iniciativa aprobada puede tener como máximo un equipo activo.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [EsEstudiante]

    def post(self, request):
        usuario = request.user

        # 1. Verificar si el usuario ya pertenece a un equipo
        estudiante_actual = Estudiante.objects.filter(usuario=usuario, equipo__isnull=False).first()
        if estudiante_actual:
            return Response(
                {"error": f"Ya perteneces al equipo '{estudiante_actual.equipo.nombre_equipo}'. No puedes crear otro equipo."},
                status=status.HTTP_400_BAD_REQUEST
            )

        serializer = CrearEquipoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        nombre_equipo = serializer.validated_data['nombre_equipo'].strip()
        lider_usuario_id = serializer.validated_data['id_usuario_lider']
        usuarios_miembros = serializer.validated_data['usuarios_obj']
        id_iniciativa = serializer.validated_data.get('id_iniciativa')

        if usuario.id_usuario != lider_usuario_id:
            return Response(
                {"error": "Solo puedes crear un equipo donde tú seas el líder"},
                status=status.HTTP_403_FORBIDDEN
            )

        # 2. Validar reglas de la Iniciativa
        from gestion_convocatorias.models import Iniciativa, NotificacionConvocatoria

        def esta_aprobada(est):
            return str(est).strip().lower() in ['aprobada', 'aprobado', 'aceptada', 'aceptado', 'validada', 'validado']

        iniciativa = None
        if id_iniciativa:
            try:
                iniciativa = Iniciativa.objects.select_related('convocatoria').get(id_iniciativa=id_iniciativa)
            except Iniciativa.DoesNotExist:
                return Response(
                    {"error": "La iniciativa especificada no existe."},
                    status=status.HTTP_404_NOT_FOUND
                )

            # Regla: Un estudiante únicamente puede registrar un equipo para una iniciativa que él mismo haya creado/subido
            if iniciativa.usuario_id != usuario.id_usuario:
                return Response(
                    {"error": "Solo puedes registrar un equipo para una iniciativa que tú mismo hayas creado/subido."},
                    status=status.HTTP_403_FORBIDDEN
                )

            # Regla: Un estudiante únicamente puede registrar un equipo cuando la iniciativa correspondiente haya sido aprobada
            if not esta_aprobada(iniciativa.estado):
                return Response(
                    {"error": f"La iniciativa '{iniciativa.nombre}' se encuentra en estado '{iniciativa.estado}'. Un estudiante únicamente puede registrar un equipo cuando la iniciativa correspondiente haya sido aprobada."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            # Regla: La iniciativa no puede tener ya otro equipo
            if hasattr(iniciativa, 'equipo') and iniciativa.equipo is not None:
                return Response(
                    {"error": f"La iniciativa '{iniciativa.nombre}' ya tiene un equipo asignado ('{iniciativa.equipo.nombre_equipo}')."},
                    status=status.HTTP_400_BAD_REQUEST
                )
        else:
            # Si no se pasó id_iniciativa explícito, buscar si tiene alguna iniciativa aprobada disponible
            candidatas = [
                i for i in Iniciativa.objects.filter(usuario=usuario).select_related('convocatoria')
                if esta_aprobada(i.estado) and (not hasattr(i, 'equipo') or i.equipo is None)
            ]
            if not candidatas:
                tiene_iniciativas = Iniciativa.objects.filter(usuario=usuario).exists()
                if tiene_iniciativas:
                    return Response(
                        {"error": "Tus iniciativas aún no han sido aprobadas. Un estudiante únicamente puede registrar un equipo cuando la iniciativa correspondiente haya sido aprobada."},
                        status=status.HTTP_400_BAD_REQUEST
                    )
                else:
                    return Response(
                        {"error": "No tienes ninguna iniciativa registrada. Para crear un equipo debes contar con una iniciativa previa aprobada en una convocatoria abierta."},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            iniciativa = candidatas[0]

        with transaction.atomic():
            estudiantes_emprendedores = []
            for u in usuarios_miembros:
                ee, _ = Estudiante.objects.get_or_create(usuario=u)
                estudiantes_emprendedores.append(ee)

            ya_con_equipo = [ee for ee in estudiantes_emprendedores if ee.equipo_id is not None]
            if ya_con_equipo:
                nombres_ocupados = [ee.usuario.nombre for ee in ya_con_equipo]
                return Response(
                    {"error": f"Los siguientes usuarios ya pertenecen a un equipo: {', '.join(nombres_ocupados)}"},
                    status=status.HTTP_400_BAD_REQUEST
                )

            lider_ee = next(ee for ee in estudiantes_emprendedores if ee.usuario_id == lider_usuario_id)

            equipo = EquipoEmprendedor.objects.create(
                nombre_equipo=nombre_equipo,
                estudiante_lider=lider_ee,
                iniciativa=iniciativa
            )

            for ee in estudiantes_emprendedores:
                ee.equipo = equipo
                ee.save(update_fields=['equipo'])

            # Notificaciones institucionales
            if iniciativa and hasattr(iniciativa, 'convocatoria') and iniciativa.convocatoria:
                NotificacionConvocatoria.objects.create(
                    convocatoria=iniciativa.convocatoria,
                    usuario=usuario,
                    titulo="Equipo Emprendedor Registrado",
                    mensaje=f"Has registrado exitosamente el equipo '{nombre_equipo}' para tu iniciativa aprobada '{iniciativa.nombre}'.",
                    tipo="actualizacion"
                )
                for ee in estudiantes_emprendedores:
                    if ee.usuario_id != usuario.id_usuario:
                        NotificacionConvocatoria.objects.create(
                            convocatoria=iniciativa.convocatoria,
                            usuario=ee.usuario,
                            titulo="Incorporación a Equipo Emprendedor",
                            mensaje=f"Has sido vinculado como integrante del equipo '{nombre_equipo}' en la iniciativa '{iniciativa.nombre}'.",
                            tipo="actualizacion"
                        )

        return Response({
            "id_equipo": equipo.id_equipo,
            "nombre_equipo": equipo.nombre_equipo,
            "id_iniciativa": iniciativa.id_iniciativa if iniciativa else None,
            "iniciativa_nombre": iniciativa.nombre if iniciativa else None,
            "estudiante_lider": lider_usuario_id,
            "miembros": [ee.usuario_id for ee in estudiantes_emprendedores],
            "message": "Equipo creado exitosamente"
        }, status=status.HTTP_201_CREATED)


def motivo_para_no_salir(equipo, usuario):
    """
    Un integrante puede salirse del equipo por su cuenta, salvo:
    - el líder: el equipo quedaría sin líder (debe disolverlo o que otro asuma el liderazgo);
    - el titular de la iniciativa: la iniciativa es suya.
    Devuelve el motivo, o None si puede salir.
    """
    if equipo.estudiante_lider.usuario_id == usuario.id_usuario:
        return "Eres el líder del equipo: para salir, disuélvelo o pide que otro integrante asuma el liderazgo."
    iniciativa = getattr(equipo, "iniciativa", None)
    if iniciativa is not None and iniciativa.usuario_id == usuario.id_usuario:
        return "Eres el titular de la iniciativa del equipo, así que no puedes salirte de él."
    return None


class SalirEquipoView(APIView):
    """
    El estudiante se sale de su equipo y queda totalmente desvinculado de él: deja de ser integrante,
    sus actividades pendientes del plan de trabajo pasan al líder (las completadas se conservan como
    historial) y se avisa al líder. El cambio queda en la bitácora de la iniciativa (HU-22).
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [EsEstudiante]

    def post(self, request):
        estudiante = Estudiante.objects.select_related(
            'equipo__estudiante_lider__usuario', 'equipo__iniciativa__convocatoria'
        ).filter(usuario=request.user, equipo__isnull=False).first()
        if not estudiante:
            return Response({"error": "No perteneces a ningún equipo."}, status=status.HTTP_404_NOT_FOUND)

        equipo = estudiante.equipo
        motivo = motivo_para_no_salir(equipo, request.user)
        if motivo:
            return Response({"error": motivo}, status=status.HTTP_400_BAD_REQUEST)

        lider = equipo.estudiante_lider.usuario
        iniciativa = getattr(equipo, "iniciativa", None)
        proyecto = Proyecto.objects.filter(iniciativa=iniciativa).first() if iniciativa else None

        with transaction.atomic():
            reasignadas = 0
            if proyecto:
                reasignadas = Actividad.objects.filter(
                    plan_trabajo__proyecto=proyecto,
                    responsable=request.user,
                    estado=Actividad.Estado.PENDIENTE,
                ).update(responsable=lider)
            estudiante.equipo = None
            estudiante.save(update_fields=['equipo'])

            if iniciativa and iniciativa.convocatoria:
                from gestion_convocatorias.models import NotificacionConvocatoria
                detalle = (
                    f" Sus {reasignadas} actividad(es) pendiente(s) quedaron a tu cargo." if reasignadas else ""
                )
                NotificacionConvocatoria.objects.create(
                    convocatoria=iniciativa.convocatoria,
                    usuario=lider,
                    titulo="Un integrante salió del equipo",
                    mensaje=f"{request.user.nombre} salió del equipo '{equipo.nombre_equipo}'.{detalle}",
                    tipo="actualizacion",
                )
                NotificacionConvocatoria.objects.create(
                    convocatoria=iniciativa.convocatoria,
                    usuario=request.user,
                    titulo="Saliste del equipo",
                    mensaje=(
                        f"Ya no perteneces al equipo '{equipo.nombre_equipo}'. "
                        "Quedas disponible para integrar otro equipo."
                    ),
                    tipo="actualizacion",
                )

        return Response({
            "message": f"Saliste del equipo '{equipo.nombre_equipo}'.",
            "actividades_reasignadas": reasignadas,
        }, status=status.HTTP_200_OK)


class MiEquipoView(APIView):
    """
    Retorna los datos del equipo al que pertenece el estudiante autenticado
    (incluyendo nombre, líder, lista de miembros, iniciativa vinculada y si el usuario actual es el líder).
    Permite además eliminar el equipo completo si el solicitante es el líder.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [EsEstudiante]

    def get(self, request):
        estudiante = Estudiante.objects.select_related(
            'equipo__estudiante_lider__usuario',
            'equipo__iniciativa__convocatoria',
            'usuario'
        ).filter(usuario=request.user, equipo__isnull=False).first()

        if not estudiante or not estudiante.equipo:
            return Response({
                "tiene_equipo": False,
                "equipo": None
            }, status=status.HTTP_200_OK)

        equipo = estudiante.equipo
        miembros_qs = Estudiante.objects.select_related('usuario').filter(
            equipo=equipo
        ).order_by('usuario__nombre')

        lider_usuario = equipo.estudiante_lider.usuario
        es_lider = (lider_usuario.id_usuario == request.user.id_usuario)

        miembros_data = [
            {
                "id_usuario": m.usuario.id_usuario,
                "id_estudiante": m.id_estudiante,
                "nombre": m.usuario.nombre,
                "correo": m.usuario.correo,
                "codigo": m.codigo,
                "semestre": m.semestre,
                "es_lider": (m.id_estudiante == equipo.estudiante_lider_id),
            }
            for m in miembros_qs
        ]

        iniciativa_data = None
        if hasattr(equipo, 'iniciativa') and equipo.iniciativa:
            ini = equipo.iniciativa
            # El proyecto se crea al aprobar la iniciativa; el front lo necesita para subir evidencias (HU-07)
            proyecto = Proyecto.objects.exclude(estado=Proyecto.Estado.CANCELADO).filter(iniciativa=ini).only('id_proyecto').first()
            iniciativa_data = {
                "id_iniciativa": ini.id_iniciativa,
                "id_proyecto": proyecto.id_proyecto if proyecto else None,
                "nombre": ini.nombre,
                "tipo": ini.tipo,
                "estado": ini.estado,
                "convocatoria_nombre": ini.convocatoria.nombre if ini.convocatoria else None,
                "radicado": f"UFPS-POST-{ini.fecha_postulacion.year}-{ini.id_iniciativa:04d}" if ini.fecha_postulacion else None,
            }

        motivo_no_salir = motivo_para_no_salir(equipo, request.user)
        return Response({
            "tiene_equipo": True,
            "equipo": {
                "id_equipo": equipo.id_equipo,
                "nombre_equipo": equipo.nombre_equipo,
                "fecha_creacion": equipo.fecha_creacion.isoformat() if equipo.fecha_creacion else None,
                "es_lider": es_lider,
                # Si puede salirse del equipo por su cuenta y, si no, por qué
                "puede_salir": motivo_no_salir is None,
                "motivo_no_salir": motivo_no_salir,
                "iniciativa": iniciativa_data,
                "lider": {
                    "id_usuario": lider_usuario.id_usuario,
                    "nombre": lider_usuario.nombre,
                    "correo": lider_usuario.correo,
                },
                "miembros": miembros_data,
            }
        }, status=status.HTTP_200_OK)

    def delete(self, request):
        estudiante = Estudiante.objects.select_related('equipo__estudiante_lider').filter(
            usuario=request.user, equipo__isnull=False
        ).first()

        if not estudiante or not estudiante.equipo:
            return Response(
                {"error": "No perteneces a ningún equipo para eliminar"},
                status=status.HTTP_404_NOT_FOUND
            )

        equipo = estudiante.equipo
        if equipo.estudiante_lider.usuario_id != request.user.id_usuario:
            return Response(
                {"error": "Solo el líder del equipo tiene permisos para eliminar el equipo"},
                status=status.HTTP_403_FORBIDDEN
            )

        with transaction.atomic():
            nombre_eliminado = equipo.nombre_equipo
            # Los miembros quedan sin equipo por el SET_NULL de Estudiante.equipo
            equipo.delete()

        return Response({
            "message": f"El equipo '{nombre_eliminado}' ha sido eliminado exitosamente. Los estudiantes ya están disponibles para conformar o unirse a nuevos equipos."
        }, status=status.HTTP_200_OK)


class EquipoDetalleView(APIView):
    """
    Consulta, actualización del nombre o eliminación de un equipo específico.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [TieneRolPermitido]
    roles_permitidos = ["estudiante", "admin", "coordinador"]

    def _obtener_equipo(self, id_equipo):
        try:
            return EquipoEmprendedor.objects.select_related(
                'estudiante_lider__usuario',
                'iniciativa__convocatoria'
            ).get(id_equipo=id_equipo), None
        except EquipoEmprendedor.DoesNotExist:
            return None, Response({"error": "Equipo no encontrado"}, status=status.HTTP_404_NOT_FOUND)

    def get(self, request, id_equipo):
        equipo, error_response = self._obtener_equipo(id_equipo)
        if error_response:
            return error_response

        miembros_qs = Estudiante.objects.select_related('usuario').filter(
            equipo=equipo
        ).order_by('usuario__nombre')

        lider_usuario = equipo.estudiante_lider.usuario
        es_lider = (lider_usuario.id_usuario == request.user.id_usuario)

        miembros_data = [
            {
                "id_usuario": m.usuario.id_usuario,
                "id_estudiante": m.id_estudiante,
                "nombre": m.usuario.nombre,
                "correo": m.usuario.correo,
                "codigo": m.codigo,
                "semestre": m.semestre,
                "es_lider": (m.id_estudiante == equipo.estudiante_lider_id),
            }
            for m in miembros_qs
        ]

        iniciativa_data = None
        if hasattr(equipo, 'iniciativa') and equipo.iniciativa:
            ini = equipo.iniciativa
            # El proyecto se crea al aprobar la iniciativa; el front lo necesita para subir evidencias (HU-07)
            proyecto = Proyecto.objects.exclude(estado=Proyecto.Estado.CANCELADO).filter(iniciativa=ini).only('id_proyecto').first()
            iniciativa_data = {
                "id_iniciativa": ini.id_iniciativa,
                "id_proyecto": proyecto.id_proyecto if proyecto else None,
                "nombre": ini.nombre,
                "tipo": ini.tipo,
                "estado": ini.estado,
                "convocatoria_nombre": ini.convocatoria.nombre if ini.convocatoria else None,
                "radicado": f"UFPS-POST-{ini.fecha_postulacion.year}-{ini.id_iniciativa:04d}" if ini.fecha_postulacion else None,
            }

        return Response({
            "id_equipo": equipo.id_equipo,
            "nombre_equipo": equipo.nombre_equipo,
            "fecha_creacion": equipo.fecha_creacion.isoformat() if equipo.fecha_creacion else None,
            "es_lider": es_lider,
            "iniciativa": iniciativa_data,
            "lider": {
                "id_usuario": lider_usuario.id_usuario,
                "nombre": lider_usuario.nombre,
                "correo": lider_usuario.correo,
            },
            "miembros": miembros_data,
        }, status=status.HTTP_200_OK)

    def patch(self, request, id_equipo):
        equipo, error_response = self._obtener_equipo(id_equipo)
        if error_response:
            return error_response

        if equipo.estudiante_lider.usuario_id != request.user.id_usuario:
            return Response(
                {"error": "Solo el líder del equipo puede modificarlo"},
                status=status.HTTP_403_FORBIDDEN
            )

        serializer = ActualizarEquipoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        nombre_nuevo = serializer.validated_data.get('nombre_equipo')
        if nombre_nuevo:
            equipo.nombre_equipo = nombre_nuevo.strip()
            equipo.save(update_fields=['nombre_equipo'])

        return Response({
            "id_equipo": equipo.id_equipo,
            "nombre_equipo": equipo.nombre_equipo,
            "message": "Equipo actualizado exitosamente"
        }, status=status.HTTP_200_OK)

    def delete(self, request, id_equipo):
        equipo, error_response = self._obtener_equipo(id_equipo)
        if error_response:
            return error_response

        if equipo.estudiante_lider.usuario_id != request.user.id_usuario:
            return Response(
                {"error": "Solo el líder del equipo tiene permisos para eliminar el equipo"},
                status=status.HTTP_403_FORBIDDEN
            )

        with transaction.atomic():
            nombre_eliminado = equipo.nombre_equipo
            miembros = list(Estudiante.objects.filter(equipo=equipo).select_related('usuario'))
            # Los miembros quedan sin equipo por el SET_NULL de Estudiante.equipo
            if hasattr(equipo, 'iniciativa') and equipo.iniciativa and equipo.iniciativa.convocatoria:
                from gestion_convocatorias.models import NotificacionConvocatoria
                for m in miembros:
                    if m.usuario_id != request.user.id_usuario:
                        NotificacionConvocatoria.objects.create(
                            convocatoria=equipo.iniciativa.convocatoria,
                            usuario=m.usuario,
                            titulo="Disolución de Equipo Emprendedor",
                            mensaje=f"El equipo '{nombre_eliminado}' ha sido disuelto por su líder. Ya te encuentras disponible para conformar o unirte a otro equipo.",
                            tipo="actualizacion"
                        )
            equipo.delete()

        return Response({
            "message": f"El equipo '{nombre_eliminado}' ha sido eliminado exitosamente. Los estudiantes ya están disponibles para conformar o unirse a nuevos equipos."
        }, status=status.HTTP_200_OK)


class EquipoMiembroView(APIView):
    """
    Gestión de miembros de un equipo (agregar o eliminar).
    Solo el líder del equipo puede realizar estas acciones.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [EsEstudiante]

    def _obtener_equipo_y_validar_lider(self, request, id_equipo):
        try:
            equipo = EquipoEmprendedor.objects.select_related('estudiante_lider', 'iniciativa__convocatoria').get(id_equipo=id_equipo)
        except EquipoEmprendedor.DoesNotExist:
            return None, Response({"error": "Equipo no encontrado"}, status=status.HTTP_404_NOT_FOUND)

        if equipo.estudiante_lider.usuario_id != request.user.id_usuario:
            return None, Response(
                {"error": "Solo el líder del equipo puede gestionar sus miembros"},
                status=status.HTTP_403_FORBIDDEN
            )
        return equipo, None

    def post(self, request, id_equipo):
        equipo, error_response = self._obtener_equipo_y_validar_lider(request, id_equipo)
        if error_response:
            return error_response

        serializer = AgregarMiembroSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        id_usuario = serializer.validated_data['id_usuario']

        try:
            target_user = Usuario.objects.get(id_usuario=id_usuario)
        except Usuario.DoesNotExist:
            return Response({"error": "El usuario no existe"}, status=status.HTTP_404_NOT_FOUND)

        # Validar que tenga rol activo de estudiante
        tiene_rol_estudiante = UsuarioRol.objects.filter(
            usuario=target_user,
            rol__nombre_rol='estudiante',
            estado='activo'
        ).exists()
        if not tiene_rol_estudiante:
            return Response(
                {"error": "El usuario seleccionado no tiene un rol activo de estudiante"},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Verificar si ya pertenece a un equipo
        estudiante_target, _ = Estudiante.objects.get_or_create(usuario=target_user)
        if estudiante_target.equipo_id is not None:
            if estudiante_target.equipo_id == equipo.id_equipo:
                return Response(
                    {"error": "Este estudiante ya es miembro de este equipo"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            return Response(
                {"error": f"El estudiante ya pertenece a otro equipo ('{estudiante_target.equipo.nombre_equipo}')"},
                status=status.HTTP_400_BAD_REQUEST
            )

        estudiante_target.equipo = equipo
        estudiante_target.save(update_fields=['equipo'])

        # Notificación al nuevo integrante
        if hasattr(equipo, 'iniciativa') and equipo.iniciativa and equipo.iniciativa.convocatoria:
            from gestion_convocatorias.models import NotificacionConvocatoria
            NotificacionConvocatoria.objects.create(
                convocatoria=equipo.iniciativa.convocatoria,
                usuario=target_user,
                titulo="Incorporación a Equipo Emprendedor",
                mensaje=f"Has sido incorporado(a) como integrante del equipo '{equipo.nombre_equipo}' para la iniciativa '{equipo.iniciativa.nombre}'.",
                tipo="actualizacion"
            )

        return Response({
            "message": "Miembro agregado exitosamente",
            "miembro": {
                "id_usuario": target_user.id_usuario,
                "id_estudiante": estudiante_target.id_estudiante,
                "nombre": target_user.nombre,
                "correo": target_user.correo,
                "codigo": estudiante_target.codigo,
                "semestre": estudiante_target.semestre,
                "es_lider": False,
            }
        }, status=status.HTTP_201_CREATED)

    def delete(self, request, id_equipo, id_usuario):
        equipo, error_response = self._obtener_equipo_y_validar_lider(request, id_equipo)
        if error_response:
            return error_response

        if equipo.estudiante_lider.usuario_id == id_usuario:
            return Response(
                {"error": "El líder no puede eliminarse a sí mismo del equipo"},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            miembro = Estudiante.objects.select_related('usuario').get(usuario_id=id_usuario, equipo=equipo)
        except Estudiante.DoesNotExist:
            return Response(
                {"error": "Ese usuario no pertenece a este equipo"},
                status=status.HTTP_404_NOT_FOUND
            )

        miembro.equipo = None
        miembro.save(update_fields=['equipo'])

        # Notificación al integrante retirado
        if hasattr(equipo, 'iniciativa') and equipo.iniciativa and equipo.iniciativa.convocatoria:
            from gestion_convocatorias.models import NotificacionConvocatoria
            NotificacionConvocatoria.objects.create(
                convocatoria=equipo.iniciativa.convocatoria,
                usuario=miembro.usuario,
                titulo="Retiro de Equipo Emprendedor",
                mensaje=f"Has sido retirado(a) del equipo '{equipo.nombre_equipo}'. Ya te encuentras disponible para integrar otro equipo.",
                tipo="actualizacion"
            )

        return Response({"message": "Miembro eliminado del equipo exitosamente"}, status=status.HTTP_200_OK)

# El coordinador gestiona el evaluador desde su vista de Proyectos, igual que el tutor
ROLES_GESTORES_PROYECTO = ('admin', 'direccion_del_programa', 'direccion', 'coordinador')


class EvaluadoresDisponiblesView(APIView):
    """Lista de usuarios con rol 'evaluador' activo que pueden asignarse a un proyecto."""
    authentication_classes = [JWTAuthentication]
    permission_classes = [TieneRolPermitido]
    roles_permitidos = ROLES_GESTORES_PROYECTO

    def get(self, request):
        data = [
            {"id_usuario": u.id_usuario, "nombre": u.nombre, "correo": u.correo}
            for u in evaluadores_activos()
        ]
        return Response(data, status=status.HTTP_200_OK)


class AsignarEvaluadorView(APIView):
    """
    GET: evaluador actual del proyecto.
    PATCH: asigna (o quita, enviando id_evaluador = null) el evaluador de un proyecto.
    Solo se permiten usuarios con el rol 'evaluador' activo; un mismo evaluador
    puede estar asignado a varios proyectos.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [TieneRolPermitido]
    roles_permitidos = ROLES_GESTORES_PROYECTO

    def get(self, request, id_proyecto):
        proyecto = Proyecto.objects.select_related('evaluador').filter(pk=id_proyecto).first()
        if proyecto is None:
            return Response({"error": "Proyecto no encontrado."}, status=status.HTTP_404_NOT_FOUND)
        if es_proyecto_ajeno_al_coordinador(request.user, proyecto):
            return Response({"error": "Proyecto no encontrado."}, status=status.HTTP_404_NOT_FOUND)
        evaluador = proyecto.evaluador
        return Response(
            {
                "id_proyecto": proyecto.id_proyecto,
                "nombre_proyecto": proyecto.nombre_proyecto,
                "id_evaluador": evaluador.id_usuario if evaluador else None,
                "evaluador_nombre": evaluador.nombre if evaluador else None,
                "evaluador_correo": evaluador.correo if evaluador else None,
            },
            status=status.HTTP_200_OK
        )

    def patch(self, request, id_proyecto):
        proyecto = Proyecto.objects.exclude(estado=Proyecto.Estado.CANCELADO).filter(pk=id_proyecto).first()
        if proyecto is None:
            return Response({"error": "Proyecto no encontrado."}, status=status.HTTP_404_NOT_FOUND)
        if es_proyecto_ajeno_al_coordinador(request.user, proyecto):
            return Response({"error": "Proyecto no encontrado."}, status=status.HTTP_404_NOT_FOUND)

        if 'id_evaluador' not in request.data:
            return Response(
                {"error": "Debe enviar el campo 'id_evaluador'."},
                status=status.HTTP_400_BAD_REQUEST
            )

        id_evaluador = request.data.get('id_evaluador')
        evaluador = None
        if id_evaluador:
            evaluador = evaluadores_activos().filter(pk=id_evaluador).first()
            if evaluador is None:
                return Response(
                    {"error": "El usuario seleccionado no es un evaluador activo."},
                    status=status.HTTP_400_BAD_REQUEST
                )

        proyecto.evaluador = evaluador
        proyecto.save(update_fields=['evaluador'])
        return Response(
            {
                "id_proyecto": proyecto.id_proyecto,
                "nombre_proyecto": proyecto.nombre_proyecto,
                "id_evaluador": evaluador.id_usuario if evaluador else None,
                "evaluador_nombre": evaluador.nombre if evaluador else None,
                "evaluador_correo": evaluador.correo if evaluador else None,
            },
            status=status.HTTP_200_OK
        )


ROLES_GESTORES_TUTOR = ('admin', 'direccion_del_programa', 'direccion', 'coordinador')


class TutoresDisponiblesView(APIView):
    """
    HU-05: Lista de tutores académicos activos disponibles para ser asignados
    a iniciativas validadas y proyectos institucionales.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [TieneRolPermitido]
    roles_permitidos = ROLES_GESTORES_TUTOR

    def get(self, request):
        tutores = tutores_activos()
        data = [
            {
                "id_tutor": t.id_tutor,
                "id_usuario": t.usuario.id_usuario,
                "nombre": t.usuario.nombre,
                "correo": t.usuario.correo,
                "area_conocimiento": t.area_conocimiento,
                "nivel_academico": t.nivel_academico,
                "anios_experiencia": t.anios_experiencia,
                "enlace_perfil": t.enlace_perfil,
                "biografia": t.biografia,
            }
            for t in tutores
        ]
        return Response(data, status=status.HTTP_200_OK)


class AsignarTutorView(APIView):
    """
    HU-05: Asigna o desasigna (enviando id_tutor = null) el tutor académico
    a un proyecto correspondiente a una iniciativa validada/aprobada.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [TieneRolPermitido]
    roles_permitidos = ROLES_GESTORES_TUTOR

    def patch(self, request, id_proyecto):
        proyecto = (
            Proyecto.objects.select_related("iniciativa__convocatoria", "iniciativa__usuario", "tutor__usuario")
            .filter(pk=id_proyecto)
            .first()
        )
        if proyecto is None:
            return Response({"error": "Proyecto no encontrado."}, status=status.HTTP_404_NOT_FOUND)
        if es_proyecto_ajeno_al_coordinador(request.user, proyecto):
            return Response({"error": "Proyecto no encontrado."}, status=status.HTTP_404_NOT_FOUND)

        # Regla de negocio HU-05: Solo se pueden asignar tutores a iniciativas validadas / aprobadas
        ESTADOS_VALIDADOS = ("aprobada", "aceptada", "validada")
        if proyecto.iniciativa.estado.lower().strip() not in ESTADOS_VALIDADOS:
            return Response(
                {
                    "error": (
                        f"Solo se pueden asignar tutores a iniciativas validadas y aprobadas "
                        f"(estado actual: '{proyecto.iniciativa.estado}')."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if "id_tutor" not in request.data:
            return Response(
                {"error": "Debe enviar el campo 'id_tutor'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        id_tutor = request.data.get("id_tutor")
        tutor = None
        if id_tutor is not None:
            tutor = tutores_activos().filter(pk=id_tutor).first()
            if tutor is None:
                return Response(
                    {"error": "El tutor seleccionado no es un tutor académico activo o no existe."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        tutor_anterior = proyecto.tutor
        proyecto.tutor = tutor
        proyecto.save(update_fields=["tutor"])

        # HU-12: Emisión automática de alertas institucionales al asignar tutor
        if tutor is not None and (tutor_anterior is None or tutor_anterior.pk != tutor.pk):
            from gestion_convocatorias.models import AlertaRol, NotificacionConvocatoria
            from django.utils import timezone
            from datetime import timedelta

            # Alerta para el tutor académico asignado
            AlertaRol.objects.create(
                usuario=tutor.usuario,
                convocatoria=proyecto.iniciativa.convocatoria,
                titulo=f"Asignación de Tutoría: {proyecto.nombre_proyecto}",
                mensaje=(
                    f"Has sido asignado formalmente como tutor académico de la iniciativa validada '{proyecto.nombre_proyecto}'. "
                    f"Inicia el cronograma de acompañamiento y registro de bitácoras."
                ),
                rol_destinatario="tutor",
                tipo="compromiso_tutoria",
                prioridad="alta",
                fecha_vencimiento=timezone.now() + timedelta(days=7),
                modulo_destino="acompanamiento",
            )

            # Notificación institucional al estudiante autor/líder
            if proyecto.iniciativa.usuario and proyecto.iniciativa.convocatoria:
                NotificacionConvocatoria.objects.create(
                    convocatoria=proyecto.iniciativa.convocatoria,
                    usuario=proyecto.iniciativa.usuario,
                    titulo="Tutor Académico Asignado",
                    mensaje=(
                        f"Se ha asignado a {tutor.usuario.nombre} como tutor académico "
                        f"de tu iniciativa '{proyecto.nombre_proyecto}'."
                    ),
                    tipo="actualizacion",
                )

        return Response(
            {
                "id_proyecto": proyecto.id_proyecto,
                "id_iniciativa": proyecto.iniciativa_id,
                "nombre_proyecto": proyecto.nombre_proyecto,
                "id_tutor": tutor.id_tutor if tutor else None,
                "tutor_nombre": tutor.usuario.nombre if tutor else None,
                "tutor_correo": tutor.usuario.correo if tutor else None,
                "area_conocimiento": tutor.area_conocimiento if tutor else None,
                "message": (
                    "Tutor académico asignado exitosamente."
                    if tutor
                    else "Tutor académico desasignado exitosamente."
                ),
            },
            status=status.HTTP_200_OK,
        )


# =========================================================================
# HU-20: GESTIÓN DE PLANES DE TRABAJO Y ACTIVIDADES DEL PROYECTO
# =========================================================================

ROLES_LECTURA_ACTIVIDADES = ("estudiante", "admin", "direccion_del_programa",
                             "coordinador", "tutor", "mentor", "evaluador")
ACCIONES_ESCRITURA = ("create", "update", "partial_update", "destroy")


class PlanActividadesBaseViewSet(viewsets.ModelViewSet):
    """
    Base de planes de trabajo y actividades: solo el líder del equipo escribe;
    el estudiante solo ve lo de sus proyectos y el tutor lo de los que tiene asignados.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [TieneRolPermitido]
    # Ruta hasta el proyecto desde el modelo y filtros numéricos admitidos (?parametro=ID)
    ruta_proyecto = "proyecto"
    filtros = {}

    @property
    def roles_permitidos(self):
        return ("estudiante",) if self.action in ACCIONES_ESCRITURA else ROLES_LECTURA_ACTIVIDADES

    def filtrar(self, qs):
        for parametro, campo in self.filtros.items():
            valor = self.request.query_params.get(parametro)
            if valor:
                qs = qs.filter(**{campo: valor}) if valor.isdigit() else qs.none()
        estado = self.request.query_params.get("estado")
        if estado:
            qs = qs.filter(estado=estado)

        rol = getattr(self.request.user, "rol_activo", None)
        if rol == "estudiante":
            qs = qs.filter(**{f"{self.ruta_proyecto}__in": proyectos_del_estudiante(self.request.user)})
        elif rol == "tutor":
            qs = qs.filter(**{f"{self.ruta_proyecto}__in": proyectos_del_tutor(self.request.user)})
        return qs

    def proyecto_de(self, obj):
        raise NotImplementedError

    def destroy(self, request, *args, **kwargs):
        obj = self.get_object()
        if not es_lider_del_proyecto(request.user, self.proyecto_de(obj)):
            return Response(
                {"error": "Solo el líder del equipo puede gestionar el plan de trabajo del proyecto."},
                status=status.HTTP_403_FORBIDDEN,
            )
        obj.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PlanTrabajoViewSet(PlanActividadesBaseViewSet):
    """
    HU-20: Planes de trabajo del proyecto, uno por hito de su rúbrica.
    Eliminar un plan elimina sus actividades.
    Filtros: ?proyecto=ID, ?hito=ID, ?estado=pendiente|en_curso|finalizado
    """
    serializer_class = PlanTrabajoSerializer
    filtros = {"proyecto": "proyecto_id", "hito": "hito_id"}

    def get_queryset(self):
        return self.filtrar(PlanTrabajo.objects.select_related("proyecto__iniciativa", "hito__rubrica"))

    def proyecto_de(self, obj):
        return obj.proyecto


class ActividadViewSet(PlanActividadesBaseViewSet):
    """
    HU-20: Actividades de un plan de trabajo. El estado pasa a "completada"
    cuando el responsable sube su evidencia.
    Filtros: ?plan_trabajo=ID, ?proyecto=ID, ?hito=ID, ?estado=pendiente|completada
    """
    serializer_class = ActividadSerializer
    ruta_proyecto = "plan_trabajo__proyecto"
    filtros = {
        "plan_trabajo": "plan_trabajo_id",
        "proyecto": "plan_trabajo__proyecto_id",
        "hito": "plan_trabajo__hito_id",
    }

    def get_queryset(self):
        return self.filtrar(Actividad.objects.select_related(
            "plan_trabajo__proyecto__iniciativa", "plan_trabajo__hito", "responsable", "creado_por"))

    def proyecto_de(self, obj):
        return obj.plan_trabajo.proyecto


# ==============================================================================
# GENNOVA-80: Vistas para Asignación y Gestión de Mentores en Proyectos
# ==============================================================================

class MentoresDisponiblesView(APIView):
    """
    GENNOVA-80: Retorna la lista de mentores disponibles consultando la entidad correspondiente.
    Soporta filtrado opcional mediante el parámetro 'id_proyecto' (en URL o query param)
    para excluir a los mentores que ya cuenten con asignación activa en dicho proyecto.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [TieneRolPermitido]
    roles_permitidos = ["coordinador", "Coordinador", "admin", "direccion_del_programa", "direccion"]

    def get(self, request, id_proyecto=None):
        proyecto_id = id_proyecto or request.query_params.get("id_proyecto")
        if proyecto_id:
            try:
                proyecto_id = int(proyecto_id)
            except (ValueError, TypeError):
                return Response(
                    {"error": "El parámetro 'id_proyecto' debe ser un número entero válido."},
                    status=status.HTTP_400_BAD_REQUEST
                )

        if proyecto_id and es_proyecto_ajeno_al_coordinador(request.user, proyecto_id):
            return Response({"error": "Proyecto no encontrado."}, status=status.HTTP_404_NOT_FOUND)

        mentores = obtener_mentores_disponibles(id_proyecto=proyecto_id)
        serializer = MentorDisponibleSerializer(mentores, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class AsignarMentorProyectoView(APIView):
    """
    GENNOVA-80: Asigna un mentor a un proyecto invocando la capa de servicios.
    Restringido exclusivamente al rol 'Coordinador' mediante TieneRolPermitido.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [TieneRolPermitido]
    roles_permitidos = ["coordinador", "Coordinador"]

    def post(self, request, id_proyecto=None):
        data = request.data.copy() if hasattr(request.data, "copy") else dict(request.data)
        if id_proyecto is not None:
            data["id_proyecto"] = id_proyecto
        # Antes de validar: un proyecto ajeno al coordinador no revela nada
        if id_proyecto is not None and es_proyecto_ajeno_al_coordinador(request.user, id_proyecto):
            return Response({"error": "Proyecto no encontrado."}, status=status.HTTP_404_NOT_FOUND)

        serializer = AsignarMentorSerializer(data=data)
        serializer.is_valid(raise_exception=True)

        id_proy = serializer.validated_data["id_proyecto"]
        id_ment = serializer.validated_data["id_mentor"]
        if es_proyecto_ajeno_al_coordinador(request.user, id_proy):
            return Response({"error": "Proyecto no encontrado."}, status=status.HTTP_404_NOT_FOUND)

        asignacion, fue_creado = asignar_mentor_a_proyecto(
            id_proyecto=id_proy,
            id_mentor=id_ment
        )

        return Response(
            {
                "message": (
                    "Mentor asignado exitosamente al proyecto."
                    if fue_creado
                    else "Asignación de mentor reactivada exitosamente."
                ),
                "asignacion": ProyectoMentorDetalleSerializer(asignacion).data,
            },
            status=status.HTTP_201_CREATED if fue_creado else status.HTTP_200_OK
        )


class DesasignarMentorProyectoView(APIView):
    """
    GENNOVA-80: Desasigna un mentor de un proyecto eliminando su registro de proyecto_mentor.
    Permite métodos HTTP DELETE o PATCH, restringido exclusivamente al rol 'Coordinador'.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [TieneRolPermitido]
    roles_permitidos = ["coordinador", "Coordinador"]

    def _procesar_desasignacion(self, request, id_proyecto=None, id_mentor=None):
        target_proyecto = id_proyecto or request.data.get("id_proyecto")
        target_mentor = id_mentor or request.data.get("id_mentor")

        if not target_proyecto or not target_mentor:
            return Response(
                {"error": "Debe especificar 'id_proyecto' e 'id_mentor' para desasignar al mentor."},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            target_proyecto = int(target_proyecto)
            target_mentor = int(target_mentor)
        except (ValueError, TypeError):
            return Response(
                {"error": "'id_proyecto' e 'id_mentor' deben ser números enteros válidos."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if es_proyecto_ajeno_al_coordinador(request.user, target_proyecto):
            return Response({"error": "Proyecto no encontrado."}, status=status.HTTP_404_NOT_FOUND)

        asignacion = desasignar_mentor_de_proyecto(
            id_proyecto=target_proyecto,
            id_mentor=target_mentor
        )

        return Response(
            {
                "message": "Mentor desasignado exitosamente del proyecto.",
                "asignacion": ProyectoMentorDetalleSerializer(asignacion).data,
            },
            status=status.HTTP_200_OK
        )

    def delete(self, request, id_proyecto=None, id_mentor=None):
        return self._procesar_desasignacion(request, id_proyecto, id_mentor)

    def patch(self, request, id_proyecto=None, id_mentor=None):
        return self._procesar_desasignacion(request, id_proyecto, id_mentor)



# ==============================================================================
# GENNOVA-77: Endpoint de Consulta de Línea de Tiempo Evolutiva (HU-08)
# ==============================================================================

class LineaTiempoProyectoView(APIView):
    """
    GENNOVA-77 (HU-08): Endpoint RESTful de consulta de la línea de tiempo evolutiva
    de un proyecto o iniciativa.

    Requisito estricto de negocio: Solo puede ser consumido por los roles 'Tutor', 'Coordinador' y 'Direccion'.
    Invoca a la capa de servicios (GENNOVA-78) y retorna la lista serializada estrictamente ordenada.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [EsTutorCoordinadorODireccion]
    roles_permitidos = (
        "tutor",
        "Tutor",
        "coordinador",
        "Coordinador",
        "direccion",
        "Direccion",
        "direccion_del_programa",
    )

    def get(self, request, id_proyecto=None, id_iniciativa=None):
        orden_param = request.query_params.get("orden", "asc").lower()
        orden_ascendente = orden_param != "desc"

        eventos = obtener_linea_tiempo_proyecto(
            id_proyecto=id_proyecto,
            id_iniciativa=id_iniciativa,
            orden_ascendente=orden_ascendente,
        )

        if eventos is None:
            return Response(
                {"error": "No se encontró el proyecto o iniciativa especificada."},
                status=status.HTTP_404_NOT_FOUND,
            )

        serializer = EtapaLineaTiempoSerializer(eventos, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class LineaTiempoIniciativaView(LineaTiempoProyectoView):
    """
    GENNOVA-77 (HU-08): Endpoint alternativo que recibe el ID de la iniciativa por parámetro de ruta.
    Reutiliza el mismo control de acceso por roles y serialización estricta.
    """
    pass


# ==============================================================================
# HU-22: Trayectoria de la iniciativa a través de los periodos académicos
# ==============================================================================

class TrayectoriaPeriodosView(APIView):
    """
    Trayectoria completa por periodos académicos, para procesos de acreditación. Solo Dirección
    del Programa y admin. "vigente" es lo real; lo de los periodos cerrados es solo evidencia.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [TieneRolPermitido]
    roles_permitidos = ("direccion_del_programa", "direccion", "admin")

    def get(self, request, id_proyecto=None, id_iniciativa=None):
        trayectoria = obtener_trayectoria(id_proyecto=id_proyecto, id_iniciativa=id_iniciativa)
        if trayectoria is None:
            return Response(
                {"error": "No se encontró el proyecto o iniciativa especificada."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(trayectoria, status=status.HTTP_200_OK)


# ==============================================================================
# HU-13: Consulta de Emprendimientos en Nivel Máximo de Madurez (M9)
# ==============================================================================

class EmprendimientosMadurezMaximaView(APIView):
    """
    HU-13: Endpoint RESTful para consultar y listar únicamente los emprendimientos
    o iniciativas que han alcanzado el nivel máximo de madurez tecnológica (M9 / TRL 9),
    haciéndolos formalmente elegibles para procesos de patentes y propiedad intelectual.

    Seguridad y RBAC:
    - Autenticación obligatoria mediante JWT (JWTAuthentication).
    - Acceso restringido a roles de gestión y supervisión académica:
      'admin', 'coordinador', 'direccion_del_programa', 'direccion'.
    - Rechazo con 401 a usuarios anónimos y 403 a roles no autorizados (estudiante, mentor, tutor).

    Optimización:
    - Utiliza consultas optimizadas con select_related y prefetch_related para evitar N+1.
    """
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticated, EsGestorOAcademico]
    roles_permitidos = (
        "admin",
        "Admin",
        "coordinador",
        "Coordinador",
        "direccion_del_programa",
        "direccion",
        "Direccion",
    )

    def get(self, request):
        convocatoria = request.query_params.get("convocatoria", "").strip()
        if convocatoria and not (convocatoria.isascii() and convocatoria.isdigit()):
            return Response(
                {"error": "El parámetro 'convocatoria' debe ser un número entero."},
                status=status.HTTP_400_BAD_REQUEST
            )

        filtros = {
            "tipo": request.query_params.get("tipo"),
            "convocatoria": convocatoria,
            "q": request.query_params.get("q") or request.query_params.get("search"),
        }
        queryset = consultar_emprendimientos_madurez_maxima(filtros=filtros)
        serializer = EmprendimientoMadurezMaximaSerializer(queryset, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)
