from django.contrib import admin

from .models import (
    Actividad,
    CambioIniciativa,
    Estudiante,
    EquipoEmprendedor,
    PlanTrabajo,
    Proyecto,
    ProyectoPeriodo,
)

admin.site.register(Estudiante)
admin.site.register(EquipoEmprendedor)
admin.site.register(Proyecto)


class ActividadInline(admin.TabularInline):
    model = Actividad
    extra = 0
    fields = ("nombre", "responsable", "fecha_fin", "estado")
    readonly_fields = ("estado",)


@admin.register(PlanTrabajo)
class PlanTrabajoAdmin(admin.ModelAdmin):
    list_display = ("id_plan_trabajo", "titulo", "proyecto", "hito", "estado", "fecha_inicio", "fecha_fin")
    list_filter = ("estado", "hito")
    search_fields = ("titulo", "proyecto__nombre_proyecto")
    list_select_related = ("proyecto", "hito")
    inlines = [ActividadInline]


@admin.register(Actividad)
class ActividadAdmin(admin.ModelAdmin):
    list_display = ("nombre", "plan_trabajo", "responsable", "fecha_fin", "estado")
    list_filter = ("estado", "plan_trabajo__hito")
    search_fields = ("nombre", "plan_trabajo__proyecto__nombre_proyecto", "responsable__nombre")
    list_select_related = ("plan_trabajo__proyecto", "plan_trabajo__hito", "responsable")
    readonly_fields = ("fecha_completada", "creado")


class SoloLecturaAdmin(admin.ModelAdmin):
    """HU-22: la trazabilidad se consulta, no se edita a mano."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(ProyectoPeriodo)
class ProyectoPeriodoAdmin(SoloLecturaAdmin):
    list_display = ("proyecto", "periodo", "resultado", "fecha_vinculacion", "fecha_cierre")
    list_filter = ("periodo", "resultado")
    list_select_related = ("proyecto", "periodo")


@admin.register(CambioIniciativa)
class CambioIniciativaAdmin(SoloLecturaAdmin):
    list_display = ("fecha", "iniciativa", "periodo", "categoria", "campo", "valor_anterior", "valor_nuevo", "autor_nombre")
    list_filter = ("periodo", "categoria")
    list_select_related = ("iniciativa", "periodo")
