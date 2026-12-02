lis"""HU-22: periodos por los que pasa cada proyecto y bitácora de cambios de la iniciativa."""
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from gestion_administrativa.models import PeriodoAcademico, Usuario

from .middleware import usuario_actual
from .models import CambioIniciativa, Proyecto, ProyectoPeriodo

ESTADOS_EN_CURSO = (Proyecto.Estado.ACTIVO, Proyecto.Estado.PAUSADO)


# ---------------------------------------------------------------------------
# Periodos
# ---------------------------------------------------------------------------
def periodo_actual_de(iniciativa):
    """El más reciente entre el periodo de su convocatoria y el vigente."""
    return (
        PeriodoAcademico.objects
        .filter(Q(pk=iniciativa.convocatoria.periodo_id) | Q(es_vigente=True))
        .order_by("-fecha_inicio")
        .first()
    )


def periodo_abierto(proyecto):
    return proyecto.periodos.filter(fecha_cierre__isnull=True).select_related("periodo").first()


def vincular(proyecto, periodo):
    """Vincula el proyecto al periodo, salvo que ya esté en uno abierto o en uno igual o posterior."""
    if proyecto.periodos.filter(fecha_cierre__isnull=True).exists():
        return
    if proyecto.periodos.filter(periodo__fecha_inicio__gte=periodo.fecha_inicio).exists():
        return
    ProyectoPeriodo.objects.create(proyecto=proyecto, periodo=periodo)


def vincular_al_periodo_actual(proyecto):
    periodo = periodo_actual_de(proyecto.iniciativa)
    if periodo:
        vincular(proyecto, periodo)


def _resultado_al_cerrar(proyecto):
    from gestion_evaluacion.calculos import esta_aprobado, nota_global

    Resultado = ProyectoPeriodo.Resultado
    if proyecto.estado == Proyecto.Estado.CANCELADO:
        return Resultado.CANCELADO
    if proyecto.estado == Proyecto.Estado.FINALIZADO:
        return Resultado.FINALIZADO
    if proyecto.estado == Proyecto.Estado.ACTIVO and esta_aprobado(nota_global(proyecto)):
        return Resultado.APROBADO
    return Resultado.TRASLADADO


@transaction.atomic
def trasladar_proyectos(periodo):
    """
    Al quedar vigente un periodo, cierra el anterior de cada proyecto guardando su foto:
    - aprobado (todos los hitos evaluados y nota aprobatoria): se finaliza y no pasa.
    - activo sin aprobar o pausado: pasa al nuevo periodo con todo lo que tenía.
    - cancelado o finalizado: se cierra y no pasa.
    Repetirla no duplica nada, y volver vigente un periodo anterior no mueve los proyectos hacia atrás.
    """
    for proyecto in Proyecto.objects.select_for_update().order_by("pk"):
        abierto = periodo_abierto(proyecto)
        if abierto:
            if abierto.periodo.fecha_inicio >= periodo.fecha_inicio:
                continue
            resultado = _resultado_al_cerrar(proyecto)
            if resultado == ProyectoPeriodo.Resultado.APROBADO:
                # Antes de cerrar, para que el cambio quede en el periodo en el que se aprobó
                proyecto.estado = Proyecto.Estado.FINALIZADO
                proyecto.save(update_fields=["estado"])
            abierto.resultado = resultado
            abierto.foto = tomar_foto(proyecto)
            abierto.fecha_cierre = timezone.now()
            abierto.save()
        if proyecto.estado in ESTADOS_EN_CURSO:
            vincular(proyecto, periodo)


# ---------------------------------------------------------------------------
# Foto del proyecto
# ---------------------------------------------------------------------------
def _texto(valor):
    return None if valor is None else str(valor)


def _persona(usuario):
    return {"id_usuario": usuario.pk, "nombre": usuario.nombre, "correo": usuario.correo} if usuario else None


def foto_iniciativa(iniciativa):
    return {
        "id_iniciativa": iniciativa.pk,
        "nombre": iniciativa.nombre,
        "descripcion": iniciativa.descripcion,
        "tipo": iniciativa.tipo,
        "origen_academico": iniciativa.origen_academico,
        "detalle_origen": iniciativa.detalle_origen,
        "sector_tecnologico": iniciativa.sector_tecnologico,
        "etapa_actual": iniciativa.etapa_actual,
        "estado": iniciativa.estado,
        "titular": _persona(iniciativa.usuario),
    }


def foto_equipo(iniciativa):
    equipo = getattr(iniciativa, "equipo", None)
    if not equipo:
        return None
    return {
        "nombre": equipo.nombre_equipo,
        "lider": _persona(equipo.estudiante_lider.usuario),
        "miembros": [_persona(m.usuario) for m in equipo.miembros.select_related("usuario").order_by("pk")],
    }


def tomar_foto(proyecto):
    """Cómo está el proyecto en este momento, en datos planos que se pueden guardar como JSON."""
    from gestion_evaluacion.calculos import nota_global
    from gestion_evidencia.models import Evidencia, RegistroAvance
    from .models import Actividad

    # Se relee para no usar relaciones en caché
    proyecto = Proyecto.objects.select_related(
        "iniciativa__usuario", "coordinador", "evaluador", "tutor__usuario"
    ).get(pk=proyecto.pk)
    notas = nota_global(proyecto)
    madurez = proyecto.registro_madurez_vigente
    actividades = Actividad.objects.filter(plan_trabajo__proyecto=proyecto)
    return {
        "proyecto": {
            "id_proyecto": proyecto.pk,
            "nombre": proyecto.nombre_proyecto,
            "descripcion": proyecto.descripcion,
            "estado": proyecto.estado,
            "coordinador": _persona(proyecto.coordinador),
            "evaluador": _persona(proyecto.evaluador),
            "tutor": _persona(proyecto.tutor.usuario if proyecto.tutor else None),
            "mentores": [
                _persona(a.mentor.usuario)
                for a in proyecto.asignaciones_mentor.filter(activo=True).select_related("mentor__usuario").order_by("pk")
            ],
        },
        "iniciativa": foto_iniciativa(proyecto.iniciativa),
        "equipo": foto_equipo(proyecto.iniciativa),
        "notas": {
            "nota_global": _texto(notas["nota_global"]),
            "parcial": notas["parcial"],
            "hitos_evaluados": notas["hitos_evaluados"],
            "hitos_totales": notas["hitos_totales"],
            "hitos": [
                {**h, "ponderacion": _texto(h["ponderacion"]), "nota": _texto(h["nota"])} for h in notas["hitos"]
            ],
        },
        "evaluaciones": [
            {
                "hito": e.subrubrica.nombre,
                "numero_hito": e.subrubrica.numero_hito,
                "evaluador": _persona(e.evaluador),
                "nota_final": _texto(e.nota_final),
                "comentario": e.comentario,
                "criterios": [
                    {
                        "criterio": n.criterio.nombre,
                        "ponderacion": _texto(n.criterio.ponderacion),
                        "escala_min": n.criterio.escala_min,
                        "escala_max": n.criterio.escala_max,
                        "nota": _texto(n.nota),
                        "comentario": n.comentario,
                    }
                    for n in e.notas.all()
                ],
            }
            for e in proyecto.evaluaciones.select_related("subrubrica", "evaluador")
            .prefetch_related("notas__criterio").order_by("subrubrica__numero_hito", "pk")
        ],
        "madurez": {
            "nivel": proyecto.nivel_madurez_actual,
            "criterio_cumplido": madurez.criterio_cumplido if madurez else None,
            "fecha": madurez.fecha_registro.isoformat() if madurez else None,
        },
        "evidencias": [
            {"id": e["id"], "titulo": e["titulo"], "hito": e["etapa__nombre"]}
            for e in Evidencia.objects.filter(proyecto=proyecto).order_by("pk").values("id", "titulo", "etapa__nombre")
        ],
        "actividades": {
            "total": actividades.count(),
            "completadas": actividades.filter(estado=Actividad.Estado.COMPLETADA).count(),
        },
        "registros_avance": RegistroAvance.objects.filter(proyecto=proyecto).count(),
    }


# ---------------------------------------------------------------------------
# Bitácora
# ---------------------------------------------------------------------------
def registrar_cambio(iniciativa, categoria, campo, anterior, nuevo):
    usuario = usuario_actual()
    proyecto = Proyecto.objects.filter(iniciativa=iniciativa).first()
    abierto = periodo_abierto(proyecto) if proyecto else None
    CambioIniciativa.objects.create(
        iniciativa=iniciativa,
        periodo=abierto.periodo if abierto else periodo_actual_de(iniciativa),
        categoria=categoria,
        campo=campo,
        valor_anterior=_texto(anterior),
        valor_nuevo=_texto(nuevo),
        autor=usuario if isinstance(usuario, Usuario) else None,
        autor_nombre=usuario.nombre if isinstance(usuario, Usuario) else (str(usuario) if usuario else "Sistema"),
    )


# ---------------------------------------------------------------------------
# Consulta
# ---------------------------------------------------------------------------
def _cambio(c):
    return {
        "fecha": c.fecha,
        "categoria": c.categoria,
        "campo": c.campo,
        "valor_anterior": c.valor_anterior,
        "valor_nuevo": c.valor_nuevo,
        "id_autor": c.autor_id,
        "autor": c.autor_nombre,
    }


def obtener_trayectoria(id_proyecto=None, id_iniciativa=None):
    from gestion_convocatorias.models import Iniciativa

    filtro = {"pk": id_iniciativa} if id_iniciativa is not None else {"proyecto__pk": id_proyecto}
    iniciativa = Iniciativa.objects.select_related("convocatoria__periodo", "usuario").filter(**filtro).first()
    if iniciativa is None:
        return None

    proyecto = Proyecto.objects.filter(iniciativa=iniciativa).first()
    vinculos = {v.periodo_id: v for v in proyecto.periodos.all()} if proyecto else {}
    cambios = {}
    for c in iniciativa.cambios.all():
        cambios.setdefault(c.periodo_id, []).append(_cambio(c))

    # También los periodos con cambios previos a la aprobación, cuando aún no había proyecto
    ids = set(vinculos) | {pk for pk in cambios if pk}
    periodos = []
    for periodo in PeriodoAcademico.objects.filter(pk__in=ids).order_by("fecha_inicio"):
        v = vinculos.get(periodo.pk)
        periodos.append({
            "id_periodo": periodo.pk,
            "nombre": periodo.nombre,
            "fecha_inicio": periodo.fecha_inicio,
            "fecha_fin": periodo.fecha_fin,
            "resultado": v.resultado if v else None,
            "fecha_vinculacion": v.fecha_vinculacion if v else None,
            "fecha_cierre": v.fecha_cierre if v else None,
            "es_actual": bool(v and v.fecha_cierre is None),
            # Solo evidencia de cómo quedó al cerrar; lo real está en "vigente"
            "evidencia": v.foto if v else None,
            "cambios": cambios.get(periodo.pk, []),
        })
    return {
        "id_iniciativa": iniciativa.pk,
        "id_proyecto": proyecto.pk if proyecto else None,
        "nombre": iniciativa.nombre,
        "vigente": tomar_foto(proyecto) if proyecto else {
            "proyecto": None,
            "iniciativa": foto_iniciativa(iniciativa),
            "equipo": foto_equipo(iniciativa),
        },
        "periodos": periodos,
        "cambios_sin_periodo": cambios.get(None, []),
    }
