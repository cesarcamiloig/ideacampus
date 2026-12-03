"""HU-22: trazabilidad de la iniciativa a través de los periodos académicos."""
from importlib import import_module

from django.apps import apps
from django.core.exceptions import ValidationError
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework import status

from gestion_acompaniamiento.models import Mentor, Tutor
from gestion_administrativa.jwt_utils import generar_token
from gestion_administrativa.models import PeriodoAcademico, Rol, Usuario, UsuarioRol
from gestion_evaluacion.calculos import nota_global
from gestion_evaluacion.models import Evaluacion, RegistroMadurez
from gestion_evaluacion.tests import EvaluacionBaseTests

from .models import CambioIniciativa, EquipoEmprendedor, Estudiante, Proyecto, ProyectoPeriodo


class TrazabilidadBase(EvaluacionBaseTests):
    """El proyecto nace con 2026-1 vigente. Hitos: 1 (60 %) y 2 (40 %)."""

    def setUp(self):
        self.p1 = self.crear_periodo("2026-1", "2026-01-15", vigente=True)
        super().setUp()
        self.iniciativa = self.proyecto.iniciativa
        # Al aprobar se elige el coordinador a cargo: solo él gestiona el proyecto
        Proyecto.objects.filter(pk=self.proyecto.pk).update(coordinador=self.usuarios["coordinador"])
        self.proyecto.refresh_from_db()
        rol, _ = Rol.objects.get_or_create(nombre_rol="direccion_del_programa")
        direccion = Usuario.objects.create(nombre="Dirección", correo="dir@ufps.edu.co", google_id="gid-dir-22")
        UsuarioRol.objects.create(usuario=direccion, rol=rol, estado="activo")
        self.usuarios["direccion"] = direccion
        self.tokens["direccion"] = generar_token(direccion, "direccion_del_programa")

    def crear_periodo(self, pk, inicio, vigente=False):
        anio, semestre = pk.split("-")
        return PeriodoAcademico.objects.create(
            id_periodo=pk, anio=int(anio), semestre=semestre, nombre=f"Periodo {pk}",
            fecha_inicio=inicio, fecha_fin=inicio[:5] + ("06-30" if semestre == "1" else "12-15"), es_vigente=vigente,
        )

    def pasar_a(self, pk="2026-2", inicio="2026-07-15"):
        PeriodoAcademico.objects.update(es_vigente=False)
        return self.crear_periodo(pk, inicio, vigente=True)

    def vinculos(self, proyecto=None):
        return {
            v.periodo_id: v.resultado
            for v in ProyectoPeriodo.objects.filter(proyecto=proyecto or self.proyecto)
        }

    def estado(self):
        return Proyecto.objects.get(pk=self.proyecto.pk).estado

    def poner_nota(self, hito, nota):
        Evaluacion.objects.update_or_create(
            proyecto=self.proyecto, subrubrica=hito, evaluador=self.usuarios["evaluador"],
            defaults={"nota_final": nota},
        )

    def trayectoria(self, clave="direccion", url=None):
        self.como(clave)
        return self.client.get(url or f"/api/proyectos/{self.proyecto.pk}/trayectoria/")


class CambioDePeriodoTests(TrazabilidadBase):
    def test_el_proyecto_nace_vinculado_al_periodo_vigente(self):
        self.assertEqual(self.vinculos(), {"2026-1": "en_curso"})

    def test_crear_un_periodo_no_vigente_no_mueve_nada(self):
        self.crear_periodo("2026-2", "2026-07-15")
        self.assertEqual(self.vinculos(), {"2026-1": "en_curso"})

    def test_sin_aprobar_pasa_al_nuevo_periodo_conservando_lo_que_tenia(self):
        self.poner_nota(self.hito1, "4.0")
        self.pasar_a()
        self.assertEqual(self.vinculos(), {"2026-1": "trasladado", "2026-2": "en_curso"})
        self.assertEqual(self.estado(), "activo")
        self.assertEqual(Evaluacion.objects.get(proyecto=self.proyecto).nota_final, 4)

    def test_aprobado_se_finaliza_y_no_pasa(self):
        self.poner_nota(self.hito1, "3.0")
        self.poner_nota(self.hito2, "3.0")
        self.pasar_a()
        self.assertEqual(self.vinculos(), {"2026-1": "aprobado"})
        self.assertEqual(self.estado(), "finalizado")
        # El cambio de estado queda en el periodo en el que se aprobó
        cambio = CambioIniciativa.objects.get(campo="Estado del proyecto")
        self.assertEqual((cambio.periodo_id, cambio.valor_nuevo), ("2026-1", "finalizado"))

    def test_todo_evaluado_por_debajo_de_3_pasa(self):
        self.poner_nota(self.hito1, "2.99")
        self.poner_nota(self.hito2, "2.99")
        self.pasar_a()
        self.assertEqual(self.vinculos()["2026-2"], "en_curso")

    def test_con_un_hito_sin_evaluar_no_aprueba_aunque_llegue_a_3(self):
        self.poner_nota(self.hito1, "5.0")  # 5 × 60 % = 3.0
        self.assertEqual(str(nota_global(self.proyecto)["nota_global"]), "3.00")
        self.pasar_a()
        self.assertEqual(self.vinculos()["2026-2"], "en_curso")

    def test_pausado_pasa_pausado_y_cancelado_no_pasa(self):
        otro = self.crear_proyecto("Cancelado")
        Proyecto.objects.filter(pk=otro.pk).update(estado="cancelado")
        Proyecto.objects.filter(pk=self.proyecto.pk).update(estado="pausado")
        self.pasar_a()
        self.assertEqual((self.vinculos()["2026-2"], self.estado()), ("en_curso", "pausado"))
        self.assertEqual(self.vinculos(otro), {"2026-1": "cancelado"})

    def test_los_tres_caminos_de_la_api_trasladan(self):
        self.como("admin")
        datos = {"id": "2026-2", "year": 2026, "semester": "2", "name": "Periodo 2026-2",
                 "startDate": "2026-07-15", "endDate": "2026-12-15", "isCurrent": True}
        res = self.client.post("/api/parametros/periodos/", datos, format="json")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertIn("2026-2", self.vinculos())

        self.crear_periodo("2027-1", "2027-01-15")
        res = self.client.put("/api/parametros/periodos/2027-1/", {"isCurrent": True}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        # Editar sin enviar el id no crea un periodo duplicado
        self.assertEqual(PeriodoAcademico.objects.count(), 3)
        self.assertIn("2027-1", self.vinculos())

        self.crear_periodo("2027-2", "2027-07-15")
        res = self.client.post("/api/parametros/periodos/2027-2/hacer-vigente/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(self.vinculos(), {
            "2026-1": "trasladado", "2026-2": "trasladado", "2027-1": "trasladado", "2027-2": "en_curso",
        })

    def test_repetir_o_volver_a_un_periodo_anterior_no_cambia_nada(self):
        p2 = self.pasar_a()
        esperado = self.vinculos()
        p2.save()
        self.p1.refresh_from_db()
        self.p1.es_vigente = True
        self.p1.save()
        p2.save()
        self.assertEqual(self.vinculos(), esperado)

    def test_proyecto_creado_sin_periodo_se_vincula_al_primero_vigente(self):
        PeriodoAcademico.objects.update(es_vigente=False)
        otro = self.crear_proyecto("Sin periodo")
        self.assertEqual(self.vinculos(otro), {})
        self.pasar_a()
        self.assertEqual(self.vinculos(otro), {"2026-2": "en_curso"})


class FotoTests(TrazabilidadBase):
    def test_la_nota_anterior_queda_de_evidencia_y_la_real_es_la_vigente(self):
        self.poner_nota(self.hito1, "3.5")
        self.pasar_a()
        self.poner_nota(self.hito1, "3.7")

        res = self.trayectoria()
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        anterior, actual = res.data["periodos"]
        self.assertEqual(anterior["evidencia"]["notas"]["hitos"][0]["nota"], "3.50")
        self.assertIsNone(actual["evidencia"])
        self.assertTrue(actual["es_actual"])
        self.assertEqual(res.data["vigente"]["notas"]["hitos"][0]["nota"], "3.70")
        # Los cálculos usan solo la vigente: 3.7 × 60 %
        self.assertEqual(str(nota_global(self.proyecto)["nota_global"]), "2.22")

        notas = [(c["valor_anterior"], c["valor_nuevo"]) for c in actual["cambios"] if c["categoria"] == "evaluacion"]
        self.assertEqual(notas, [("3.50", "3.7")])

    def test_la_foto_incluye_responsables_equipo_criterios_y_madurez(self):
        tutor = Tutor.objects.create(usuario=self.usuarios["tutor"])
        self.proyecto.tutor = tutor
        self.proyecto.save()
        lider = Estudiante.objects.create(usuario=self.usuarios["estudiante"])
        equipo = EquipoEmprendedor.objects.create(
            nombre_equipo="Los Pioneros", estudiante_lider=lider, iniciativa=self.iniciativa)
        lider.equipo = equipo
        lider.save()
        RegistroMadurez.objects.create(
            proyecto=self.proyecto, nivel="M3", evaluador=self.usuarios["evaluador"], criterio_cumplido="Prueba")
        self.evaluar("evaluador", self.cuerpo())
        self.pasar_a()

        foto = ProyectoPeriodo.objects.get(proyecto=self.proyecto, periodo=self.p1).foto
        self.assertEqual(foto["proyecto"]["tutor"]["nombre"], "Usuario tutor")
        self.assertEqual([m["nombre"] for m in foto["equipo"]["miembros"]], ["Usuario estudiante"])
        self.assertEqual(foto["madurez"]["nivel"], "M3")
        self.assertEqual({c["criterio"]: c["nota"] for c in foto["evaluaciones"][0]["criterios"]},
                         {"C1": "4.00", "C2": "8.00"})
        self.assertEqual(len(foto["evidencias"]), 2)

    def test_un_periodo_cerrado_no_se_puede_modificar(self):
        self.pasar_a()
        cerrado = ProyectoPeriodo.objects.get(proyecto=self.proyecto, periodo=self.p1)
        cerrado.foto = {}
        with self.assertRaises(ValidationError):
            cerrado.save()


class RechazoTests(TrazabilidadBase):
    def cambiar_estado(self, estado):
        self.iniciativa.estado = estado
        self.iniciativa.save()

    def test_rechazar_cancela_y_aprobar_de_nuevo_reactiva_el_mismo(self):
        self.poner_nota(self.hito1, "4.0")
        self.cambiar_estado("rechazada")  # antes fallaba: el proyecto tiene evaluaciones y evidencias
        self.assertEqual(self.estado(), "cancelado")
        self.cambiar_estado("pendiente")
        self.cambiar_estado("aprobada")
        self.assertEqual(self.estado(), "activo")
        self.assertEqual(Proyecto.objects.filter(iniciativa=self.iniciativa).count(), 1)

    def test_reactivado_en_un_periodo_posterior_retoma_la_trayectoria_en_ese(self):
        self.cambiar_estado("rechazada")
        self.pasar_a()
        self.cambiar_estado("aprobada")
        self.assertEqual(self.vinculos(), {"2026-1": "cancelado", "2026-2": "en_curso"})

    def test_guardar_la_iniciativa_no_reactiva_un_proyecto_cancelado_a_mano(self):
        Proyecto.objects.filter(pk=self.proyecto.pk).update(estado="cancelado")
        self.iniciativa.nombre = "Otro nombre"
        self.iniciativa.save()
        self.assertEqual(self.estado(), "cancelado")

    def test_un_proyecto_finalizado_no_se_cancela(self):
        Proyecto.objects.filter(pk=self.proyecto.pk).update(estado="finalizado")
        self.cambiar_estado("rechazada")
        self.assertEqual(self.estado(), "finalizado")

    def test_nadie_trabaja_sobre_un_proyecto_cancelado(self):
        mentor = Mentor.objects.create(usuario=self.usuarios["evaluador2"])
        self.cambiar_estado("rechazada")
        self.como("evaluador")
        self.assertEqual(self.post(self.cuerpo()).status_code, status.HTTP_403_FORBIDDEN)
        self.como("estudiante")
        self.assertEqual(self.client.get("/api/registros-avance/mis-proyectos/").data, [])
        res = self.client.post("/api/evidencias/", {
            "proyecto": self.proyecto.pk, "etapa": self.hito1.pk, "titulo": "X", "tipo": "enlace",
            "enlaces": ["https://example.com"],
        }, format="json")
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.como("coordinador")
        res = self.client.post(f"/api/proyectos/{self.proyecto.pk}/madurez/", {
            "nivel": "M2", "criterio_cumplido": "X"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.patch(f"/api/proyectos/{self.proyecto.pk}/evaluador/", {"id_evaluador": None}, format="json")
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.post("/api/proyectos/asignar-mentor/", {
            "id_proyecto": self.proyecto.pk, "id_mentor": mentor.pk}, format="json")
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)


class BitacoraTests(TrazabilidadBase):
    def cambios(self, **filtro):
        return [(c.campo, c.valor_anterior, c.valor_nuevo)
                for c in CambioIniciativa.objects.filter(iniciativa=self.iniciativa, **filtro)]

    def test_registra_quien_cambio_el_evaluador_desde_la_api(self):
        url = f"/api/proyectos/{self.proyecto.pk}/evaluador/"
        self.como("coordinador")
        for clave in ("evaluador", "evaluador2"):
            res = self.client.patch(url, {"id_evaluador": self.usuarios[clave].pk}, format="json")
            self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(self.cambios(campo="Evaluador"), [
            ("Evaluador", None, "Usuario evaluador"), ("Evaluador", "Usuario evaluador", "Usuario evaluador2"),
        ])
        cambio = CambioIniciativa.objects.filter(campo="Evaluador").last()
        self.assertEqual((cambio.autor, cambio.periodo_id), (self.usuarios["coordinador"], "2026-1"))

    def test_guardar_sin_cambios_o_campos_no_incluidos_no_registra(self):
        antes = len(self.cambios())
        self.proyecto.save()
        self.proyecto.nombre_proyecto = "No se guarda"
        self.proyecto.save(update_fields=["estado"])
        self.assertEqual(len(self.cambios()), antes)

    def test_mentores_asignados_y_retirados(self):
        asignacion = self.proyecto.asignaciones_mentor.create(
            mentor=Mentor.objects.create(usuario=self.usuarios["evaluador2"]), fecha_asignacion="2026-02-01")
        asignacion.delete()
        self.assertEqual(self.cambios(categoria="mentoria"), [
            ("Mentor", None, "Usuario evaluador2"), ("Mentor", "Usuario evaluador2", None),
        ])

    def test_integrantes_y_disolucion_del_equipo_por_la_api(self):
        lider = Estudiante.objects.create(usuario=self.usuarios["estudiante"])
        equipo = EquipoEmprendedor.objects.create(
            nombre_equipo="Los Pioneros", estudiante_lider=lider, iniciativa=self.iniciativa)
        lider.equipo = equipo
        lider.save()
        self.como("estudiante")
        res = self.client.delete("/api/equipos/mi-equipo/")
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(self.cambios(categoria="equipo"), [
            ("Equipo creado", None, "Los Pioneros"),
            ("Integrante del equipo", None, "Usuario estudiante"),
            ("Equipo disuelto", "Los Pioneros (Usuario estudiante)", None),
        ])
        lider.refresh_from_db()
        self.assertIsNone(lider.equipo)

    def test_madurez_se_registra_una_sola_vez(self):
        self.como("admin")
        res = self.client.post(f"/api/proyectos/{self.proyecto.pk}/madurez/", {
            "nivel": "M2", "criterio_cumplido": "Concepto validado con usuarios"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        nuevos = [c for c in self.cambios() if c[0] in ("Nivel de madurez", "Etapa actual")]
        self.assertEqual(nuevos, [("Nivel de madurez", "M0", "M2")])

    def test_cambios_de_la_iniciativa(self):
        self.iniciativa.nombre = "Nombre nuevo"
        self.iniciativa.save()
        self.assertIn(("Nombre de la iniciativa", "Iniciativa evaluada", "Nombre nuevo"), self.cambios())


class ConsultaTests(TrazabilidadBase):
    def test_por_iniciativa_da_lo_mismo_que_por_proyecto(self):
        res = self.trayectoria(url=f"/api/iniciativas/{self.iniciativa.pk}/trayectoria/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["id_proyecto"], self.proyecto.pk)
        self.assertEqual([p["id_periodo"] for p in res.data["periodos"]], ["2026-1"])

    def test_iniciativa_sin_proyecto_muestra_sus_cambios(self):
        self.proyecto.periodos.all().delete()
        Evaluacion.objects.all().delete()
        self.proyecto.evidencias.all().delete()
        self.proyecto.delete()
        res = self.trayectoria(url=f"/api/iniciativas/{self.iniciativa.pk}/trayectoria/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIsNone(res.data["id_proyecto"])

    def test_solo_direccion_y_admin(self):
        for clave in ("direccion", "admin"):
            self.assertEqual(self.trayectoria(clave).status_code, status.HTTP_200_OK, clave)
        for clave in ("estudiante", "tutor", "evaluador", "coordinador"):
            self.assertEqual(self.trayectoria(clave).status_code, status.HTTP_403_FORBIDDEN, clave)

    def test_inexistente_da_404(self):
        self.assertEqual(self.trayectoria(url="/api/proyectos/999999/trayectoria/").status_code, 404)
        self.assertEqual(self.trayectoria(url="/api/iniciativas/999999/trayectoria/").status_code, 404)

    def test_mas_cambios_no_multiplican_las_consultas(self):
        with CaptureQueriesContext(connection) as pocas:
            self.trayectoria()
        for n in range(10):
            self.iniciativa.nombre = f"Nombre {n}"
            self.iniciativa.save()
        with CaptureQueriesContext(connection) as muchas:
            self.trayectoria()
        self.assertEqual(len(pocas), len(muchas))


class VincularExistentesTests(TrazabilidadBase):
    """La migración que vincula los proyectos anteriores a HU-22."""

    def test_usa_el_periodo_de_la_convocatoria_y_el_vigente_si_sigue_en_curso(self):
        migracion = import_module("gestion_emprendimiento_2.migrations.0012_vincular_proyectos_existentes")
        convocatoria = self.iniciativa.convocatoria
        convocatoria.periodo = self.p1
        convocatoria.save()
        terminado = self.crear_proyecto("Terminado")
        Proyecto.objects.filter(pk=terminado.pk).update(estado="finalizado")
        type(convocatoria).objects.update(periodo=self.p1)
        self.pasar_a()
        ProyectoPeriodo.objects.all().delete()

        migracion.vincular(apps, None)
        migracion.vincular(apps, None)  # repetirla no duplica
        self.assertEqual(self.vinculos(), {"2026-1": "trasladado", "2026-2": "en_curso"})
        self.assertIsNone(ProyectoPeriodo.objects.get(proyecto=self.proyecto, periodo=self.p1).foto)
        self.assertEqual(self.vinculos(terminado), {"2026-1": "en_curso"})
