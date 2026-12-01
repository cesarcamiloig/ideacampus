from django.db import migrations
from django.utils import timezone


def vincular(apps, schema_editor):
    """
    Vincula los proyectos que ya existían al periodo de su convocatoria. Si el vigente es posterior
    y siguen en curso, también a ese; el anterior queda cerrado sin foto, porque no se puede
    reconstruir cómo estaban. Se puede repetir sin duplicar nada.
    """
    Proyecto = apps.get_model('gestion_emprendimiento_2', 'Proyecto')
    ProyectoPeriodo = apps.get_model('gestion_emprendimiento_2', 'ProyectoPeriodo')
    PeriodoAcademico = apps.get_model('gestion_administrativa', 'PeriodoAcademico')

    vigente = PeriodoAcademico.objects.filter(es_vigente=True).order_by('-fecha_inicio').first()
    for proyecto in Proyecto.objects.select_related('iniciativa__convocatoria__periodo'):
        origen = proyecto.iniciativa.convocatoria.periodo or vigente
        if origen is None:
            continue
        sigue = (
            vigente is not None
            and proyecto.estado in ('activo', 'pausado')
            and vigente.fecha_inicio > origen.fecha_inicio
        )
        ProyectoPeriodo.objects.get_or_create(
            proyecto=proyecto, periodo=origen,
            defaults={
                'resultado': 'trasladado' if sigue else 'en_curso',
                'fecha_cierre': timezone.now() if sigue else None,
            },
        )
        if sigue:
            ProyectoPeriodo.objects.get_or_create(proyecto=proyecto, periodo=vigente)


class Migration(migrations.Migration):

    dependencies = [
        ('gestion_emprendimiento_2', '0011_proyecto_periodo_y_bitacora'),
    ]

    operations = [migrations.RunPython(vincular, migrations.RunPython.noop)]
