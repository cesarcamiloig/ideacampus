from django.db.models.signals import post_delete, post_save, pre_delete, pre_save
from django.dispatch import receiver

from gestion_administrativa.models import PeriodoAcademico, Usuario
from gestion_acompaniamiento.models import Tutor
from gestion_convocatorias.models import Iniciativa
from gestion_evaluacion.models import Evaluacion, RegistroMadurez

from .models import CambioIniciativa, EquipoEmprendedor, Estudiante, Proyecto, ProyectoMentor
from .services import (
    cancelar_proyecto_de_iniciativa,
    crear_proyecto_desde_iniciativa,
    reactivar_proyecto_de_iniciativa,
)
from .trazabilidad import registrar_cambio, trasladar_proyectos, vincular_al_periodo_actual

ESTADOS_APROBADOS = ('aprobada', 'aceptada')
ESTADOS_RECHAZADOS = ('rechazada',)

Categoria = CambioIniciativa.Categoria

# Campos cuyos cambios son significativos para la trayectoria (HU-22), por modelo
CAMPOS_SEGUIDOS = {
    Iniciativa: {
        'estado': 'Estado de la iniciativa', 'nombre': 'Nombre de la iniciativa',
        'descripcion': 'Descripción de la iniciativa', 'tipo': 'Tipo de iniciativa',
        'origen_academico': 'Origen académico', 'detalle_origen': 'Detalle del origen',
        'sector_tecnologico': 'Sector tecnológico', 'etapa_actual': 'Etapa actual',
    },
    Proyecto: {
        'estado': 'Estado del proyecto', 'nombre_proyecto': 'Nombre del proyecto',
        'descripcion': 'Descripción del proyecto', 'coordinador_id': 'Coordinador',
        'evaluador_id': 'Evaluador', 'tutor_id': 'Tutor',
    },
    EquipoEmprendedor: {'nombre_equipo': 'Nombre del equipo', 'estudiante_lider_id': 'Líder del equipo'},
    Estudiante: {'equipo_id': 'Integrante del equipo'},
    Evaluacion: {'nota_final': 'Nota'},
}


def _recordar_valores(sender, instance, raw=False, **kwargs):
    """Guarda los valores que había en la base para compararlos después de guardar."""
    instance._previos = None
    if not raw and instance.pk:
        instance._previos = sender.objects.filter(pk=instance.pk).values(*CAMPOS_SEGUIDOS[sender]).first()


for modelo in CAMPOS_SEGUIDOS:
    pre_save.connect(_recordar_valores, sender=modelo, dispatch_uid=f'hu22_previos_{modelo.__name__}')


def _cambios(sender, instance, update_fields):
    """(campo, anterior, nuevo) de los campos seguidos que se guardaron con otro valor."""
    previos = getattr(instance, '_previos', None)
    if previos is None:
        return []
    cambios = []
    for campo, anterior in previos.items():
        guardado = update_fields is None or campo in update_fields or campo.removesuffix('_id') in update_fields
        nuevo = getattr(instance, campo)
        if guardado and nuevo != anterior:
            cambios.append((campo, anterior, nuevo))
    return cambios


def _nombre(campo, valor):
    """Nombre legible de la persona a la que apunta una llave foránea seguida."""
    if valor is None or not campo.endswith('_id'):
        return valor
    if campo == 'tutor_id':
        return Tutor.objects.filter(pk=valor).values_list('usuario__nombre', flat=True).first()
    if campo == 'estudiante_lider_id':
        return Estudiante.objects.filter(pk=valor).values_list('usuario__nombre', flat=True).first()
    return Usuario.objects.filter(pk=valor).values_list('nombre', flat=True).first()


def _registrar(sender, instance, iniciativa, categoria, update_fields):
    for campo, anterior, nuevo in _cambios(sender, instance, update_fields):
        registrar_cambio(
            iniciativa, categoria, CAMPOS_SEGUIDOS[sender][campo], _nombre(campo, anterior), _nombre(campo, nuevo)
        )


@receiver(post_save, sender=Iniciativa)
def sincronizar_proyecto_con_estado(sender, instance, raw=False, update_fields=None, **kwargs):
    """
    Mantiene el Proyecto sincronizado con el estado de la iniciativa (desde la API,
    el admin de Django o cualquier otro lugar):
    - Al aprobarse se crea oficialmente su Proyecto, o se reactiva si estaba cancelado.
    - Al rechazarse se cancela su Proyecto, sin perder su trayectoria.
    """
    if raw:
        return
    for campo, anterior, nuevo in _cambios(sender, instance, update_fields):
        # La etapa "Nivel Mx" la escribe el registro de madurez, que ya queda en la bitácora
        if not (campo == 'etapa_actual' and str(nuevo or '').startswith('Nivel M')):
            registrar_cambio(instance, Categoria.INICIATIVA, CAMPOS_SEGUIDOS[sender][campo], anterior, nuevo)

    if instance.estado in ESTADOS_APROBADOS:
        crear_proyecto_desde_iniciativa(instance)
        # Solo al pasar a aprobada: guardarla de nuevo no reactiva un proyecto cancelado a mano
        previos = instance._previos
        if previos and previos['estado'] not in ESTADOS_APROBADOS:
            reactivar_proyecto_de_iniciativa(instance)
    elif instance.estado in ESTADOS_RECHAZADOS:
        cancelar_proyecto_de_iniciativa(instance)
    # El proyecto pudo cambiar: que la respuesta no use el que estaba en caché
    instance._state.fields_cache.pop('proyecto', None)


@receiver(post_save, sender=Proyecto)
def seguir_proyecto(sender, instance, created, raw=False, update_fields=None, **kwargs):
    if raw:
        return
    if created:
        vincular_al_periodo_actual(instance)
        registrar_cambio(instance.iniciativa, Categoria.PROYECTO, 'Proyecto creado', None, instance.nombre_proyecto)
    else:
        _registrar(sender, instance, instance.iniciativa, Categoria.PROYECTO, update_fields)


@receiver(post_save, sender=PeriodoAcademico)
def trasladar_al_quedar_vigente(sender, instance, raw=False, **kwargs):
    """Cubre los tres caminos (crear, editar y hacer vigente) y el admin de Django."""
    if not raw and instance.es_vigente:
        # Se relee para comparar fechas y no el texto con el que pudo crearse
        trasladar_proyectos(PeriodoAcademico.objects.get(pk=instance.pk))


@receiver(post_save, sender=EquipoEmprendedor)
def seguir_equipo(sender, instance, created, raw=False, update_fields=None, **kwargs):
    if raw or not instance.iniciativa:
        return
    if created:
        registrar_cambio(instance.iniciativa, Categoria.EQUIPO, 'Equipo creado', None, instance.nombre_equipo)
    else:
        _registrar(sender, instance, instance.iniciativa, Categoria.EQUIPO, update_fields)


@receiver(pre_delete, sender=EquipoEmprendedor)
def seguir_equipo_disuelto(sender, instance, **kwargs):
    if instance.iniciativa:
        miembros = ', '.join(instance.miembros.order_by('pk').values_list('usuario__nombre', flat=True))
        registrar_cambio(
            instance.iniciativa, Categoria.EQUIPO, 'Equipo disuelto', f'{instance.nombre_equipo} ({miembros})', None
        )


@receiver(post_save, sender=Estudiante)
def seguir_integrante(sender, instance, created, raw=False, update_fields=None, **kwargs):
    if raw:
        return
    cambios = [('equipo_id', None, instance.equipo_id)] if created else _cambios(sender, instance, update_fields)
    for _, anterior, nuevo in cambios:
        nombre = instance.usuario.nombre
        for id_equipo, valores in ((anterior, (nombre, None)), (nuevo, (None, nombre))):
            equipo = EquipoEmprendedor.objects.select_related('iniciativa').filter(pk=id_equipo).first()
            if equipo and equipo.iniciativa:
                registrar_cambio(equipo.iniciativa, Categoria.EQUIPO, 'Integrante del equipo', *valores)


@receiver(post_save, sender=ProyectoMentor)
def seguir_mentor(sender, instance, raw=False, **kwargs):
    if not raw:
        nombre = instance.mentor.usuario.nombre
        valores = (None, nombre) if instance.activo else (nombre, None)
        registrar_cambio(instance.proyecto.iniciativa, Categoria.MENTORIA, 'Mentor', *valores)


@receiver(post_delete, sender=ProyectoMentor)
def seguir_mentor_retirado(sender, instance, **kwargs):
    if instance.activo:
        registrar_cambio(
            instance.proyecto.iniciativa, Categoria.MENTORIA, 'Mentor', instance.mentor.usuario.nombre, None
        )


@receiver(post_save, sender=Evaluacion)
def seguir_nota(sender, instance, raw=False, update_fields=None, **kwargs):
    if raw:
        return
    for _, anterior, nuevo in _cambios(sender, instance, update_fields):
        registrar_cambio(
            instance.proyecto.iniciativa, Categoria.EVALUACION,
            f'Nota del hito {instance.subrubrica.numero_hito} ({instance.evaluador.nombre})', anterior, nuevo,
        )


@receiver(pre_save, sender=RegistroMadurez)
def recordar_madurez(sender, instance, **kwargs):
    instance._nivel_anterior = None if instance.pk else instance.proyecto.nivel_madurez_actual


@receiver(post_save, sender=RegistroMadurez)
def seguir_madurez(sender, instance, created, raw=False, **kwargs):
    if created and not raw:
        registrar_cambio(
            instance.proyecto.iniciativa, Categoria.MADUREZ, 'Nivel de madurez',
            instance._nivel_anterior, instance.nivel,
        )
