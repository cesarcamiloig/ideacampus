import shutil
import tempfile
from datetime import timedelta

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from gestion_administrativa.jwt_utils import generar_token
from gestion_administrativa.models import Rol, Usuario, UsuarioRol
from gestion_convocatorias.models import Convocatoria, Iniciativa
from gestion_emprendimiento_2.models import Actividad, EquipoEmprendedor, Estudiante, PlanTrabajo
from gestion_evaluacion.models import Rubrica, SubRubrica

from .models import DocumentoEvidencia, Evidencia, RegistroAvance, RetroalimentacionAvance

MEDIA_TEMPORAL = tempfile.mkdtemp()


@override_settings(MEDIA_ROOT=MEDIA_TEMPORAL)
class EvidenciaBaseTests(APITestCase):
    """Datos comunes: un titular, un integrante de equipo, un estudiante ajeno y un tutor."""
    URL = "/api/evidencias/"

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(MEDIA_TEMPORAL, ignore_errors=True)
        super().tearDownClass()

    def setUp(self):
        rol_estudiante, _ = Rol.objects.get_or_create(nombre_rol="estudiante")
        rol_tutor, _ = Rol.objects.get_or_create(nombre_rol="tutor")

        def crear_usuario(nombre, rol):
            usuario = Usuario.objects.create(
                nombre=nombre, correo=f"{nombre.lower()}@ufps.edu.co", google_id=f"gid-ev-{nombre}"
            )
            UsuarioRol.objects.create(usuario=usuario, rol=rol)
            return usuario

        self.titular = crear_usuario("Titular", rol_estudiante)
        self.integrante = crear_usuario("Integrante", rol_estudiante)
        self.ajeno = crear_usuario("Ajeno", rol_estudiante)
        self.tutor = crear_usuario("Tutor", rol_tutor)

        ahora = timezone.now()
        convocatoria = Convocatoria.objects.create(
            nombre="Convocatoria", fecha_apertura=ahora - timedelta(days=1),
            fecha_cierre=ahora + timedelta(days=5), estado="abierta",
        )
        # Al quedar aprobadas, la señal crea el Proyecto de cada iniciativa
        self.iniciativa = Iniciativa.objects.create(
            convocatoria=convocatoria, usuario=self.titular, nombre="Iniciativa con equipo",
            tipo="emprendimiento", origen_academico="asignatura", estado="aprobada",
        )
        self.iniciativa_sin_equipo = Iniciativa.objects.create(
            convocatoria=convocatoria, usuario=self.titular, nombre="Iniciativa sin equipo",
            tipo="emprendimiento", origen_academico="asignatura", estado="aprobada",
        )

        # Equipo de la primera iniciativa: el integrante es líder y único miembro
        lider = Estudiante.objects.create(usuario=self.integrante)
        equipo = EquipoEmprendedor.objects.create(
            nombre_equipo="Equipo", estudiante_lider=lider, iniciativa=self.iniciativa
        )
        lider.equipo = equipo
        lider.save(update_fields=["equipo"])

        self.hito = SubRubrica.objects.create(
            rubrica=Rubrica.objects.get(tipo_iniciativa="emprendimiento"),
            numero_hito=1, nombre="Hito 1", ponderacion="100",
        )

    def actividad_de(self, usuario, iniciativa):
        """Actividad pendiente del plan de trabajo del hito 1 asignada a ``usuario``."""
        plan, _ = PlanTrabajo.objects.get_or_create(proyecto=iniciativa.proyecto, hito=self.hito)
        return Actividad.objects.create(
            plan_trabajo=plan, responsable=usuario, creado_por=usuario,
            nombre="Entregable", fecha_fin=timezone.localdate() + timedelta(days=7))

    def subir(self, usuario, iniciativa, rol="estudiante"):
        # Toda evidencia se sube como entregable de una actividad del usuario
        actividad = self.actividad_de(usuario, iniciativa)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {generar_token(usuario, rol)}")
        archivo = SimpleUploadedFile("avance.pdf", b"%PDF-1.4 avance", content_type="application/pdf")
        return self.client.post(self.URL, {
            "proyecto": iniciativa.proyecto.pk, "actividad": actividad.pk, "titulo": "Avance",
            "tipo": "documento", "archivos": [archivo],
        }, format="multipart")


class PermisoSubirEvidenciaTests(EvidenciaBaseTests):
    def test_titular_de_iniciativa_aprobada_puede_subir_sin_equipo(self):
        res = self.subir(self.titular, self.iniciativa_sin_equipo)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

    def test_integrante_del_equipo_puede_subir_aunque_no_sea_titular(self):
        res = self.subir(self.integrante, self.iniciativa)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data["usuario_nombre"], "Integrante")

    def test_estudiante_ajeno_no_puede_subir(self):
        res = self.subir(self.ajeno, self.iniciativa)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("proyecto", res.data)
        self.assertFalse(Evidencia.objects.exists())

    def test_integrante_no_puede_subir_a_un_proyecto_de_otro_equipo(self):
        res = self.subir(self.integrante, self.iniciativa_sin_equipo)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_titular_sin_iniciativa_aprobada_ni_equipo_no_puede_subir(self):
        # La iniciativa deja de estar aprobada (sin pasar por la señal) y el titular no está en un equipo
        Iniciativa.objects.filter(pk=self.iniciativa_sin_equipo.pk).update(estado="en_revision")
        res = self.subir(self.titular, self.iniciativa_sin_equipo)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_rol_distinto_de_estudiante_recibe_403(self):
        res = self.subir(self.tutor, self.iniciativa, rol="tutor")
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_mi_equipo_entrega_el_id_del_proyecto_para_subir_evidencias(self):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {generar_token(self.integrante, 'estudiante')}")
        res = self.client.get("/api/equipos/mi-equipo/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["equipo"]["iniciativa"]["id_proyecto"], self.iniciativa.proyecto.pk)


class EvidenciasMiProyectoTests(EvidenciaBaseTests):
    URL_MI_PROYECTO = "/api/evidencias/mi-proyecto/"

    def setUp(self):
        super().setUp()
        # El integrante sube al proyecto de su equipo; el titular, al suyo sin equipo
        self.assertEqual(self.subir(self.integrante, self.iniciativa).status_code, 201)
        self.assertEqual(self.subir(self.titular, self.iniciativa_sin_equipo).status_code, 201)

    def consultar(self, usuario, rol="estudiante", **params):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {generar_token(usuario, rol)}")
        return self.client.get(self.URL_MI_PROYECTO, params)

    def nombres_iniciativa(self, res):
        return sorted(e["iniciativa"] for e in res.data)

    def test_titular_ve_las_evidencias_de_sus_proyectos_incluidas_las_del_equipo(self):
        res = self.consultar(self.titular)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        # Ve la de su proyecto sin equipo y la que subió el integrante en su otro proyecto
        self.assertEqual(self.nombres_iniciativa(res), ["Iniciativa con equipo", "Iniciativa sin equipo"])

    def test_integrante_solo_ve_las_del_proyecto_de_su_equipo(self):
        res = self.consultar(self.integrante)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(self.nombres_iniciativa(res), ["Iniciativa con equipo"])

    def test_filtro_por_proyecto_y_estudiante_ajeno(self):
        res = self.consultar(self.titular, proyecto=self.iniciativa_sin_equipo.proyecto.pk)
        self.assertEqual(self.nombres_iniciativa(res), ["Iniciativa sin equipo"])
        self.assertEqual(self.consultar(self.titular, proyecto="abc").data, [])
        self.assertEqual(self.consultar(self.ajeno).data, [])

    def test_tutor_asignado_ve_las_evidencias_del_proyecto_que_retroalimenta(self):
        from gestion_acompaniamiento.models import Tutor

        perfil_tutor = Tutor.objects.create(usuario=self.tutor)
        proyecto = self.iniciativa.proyecto
        proyecto.tutor = perfil_tutor
        proyecto.save(update_fields=["tutor"])

        res = self.consultar(self.tutor, rol="tutor")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        # Solo el proyecto que tiene asignado, no el otro proyecto del titular
        self.assertEqual(self.nombres_iniciativa(res), ["Iniciativa con equipo"])

    def test_tutor_sin_proyectos_asignados_no_ve_evidencias(self):
        res = self.consultar(self.tutor, rol="tutor")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data, [])

    def test_otros_roles_reciben_403_y_sin_token_se_rechaza(self):
        rol_mentor, _ = Rol.objects.get_or_create(nombre_rol="mentor")
        mentor = Usuario.objects.create(nombre="Mentor", correo="mentor@ufps.edu.co", google_id="gid-ev-mentor")
        UsuarioRol.objects.create(usuario=mentor, rol=rol_mentor)
        self.assertEqual(self.consultar(mentor, rol="mentor").status_code, status.HTTP_403_FORBIDDEN)

        self.client.credentials()
        self.assertIn(
            self.client.get(self.URL_MI_PROYECTO).status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )


class DescargaDocumentoEvidenciaTests(EvidenciaBaseTests):
    """El archivo se guarda en la base de datos: lo descargan todos los que tienen acceso al proyecto."""

    def setUp(self):
        super().setUp()
        # El titular sube al proyecto que comparte con el equipo del integrante
        res = self.subir(self.titular, self.iniciativa)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.documento = DocumentoEvidencia.objects.get()

    def descargar(self, usuario, rol="estudiante", documento=None):
        documento = documento or self.documento
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {generar_token(usuario, rol)}")
        return self.client.get(f"{self.URL}documentos/{documento.pk}/descargar/")

    def test_el_contenido_queda_en_la_base_de_datos_y_no_en_disco(self):
        self.assertEqual(bytes(self.documento.contenido), b"%PDF-1.4 avance")
        self.assertFalse(self.documento.archivo)

    def test_la_respuesta_entrega_la_url_de_descarga_de_la_api(self):
        res = self.subir(self.titular, self.iniciativa)
        url = res.data["documentos"][0]["archivo"]
        self.assertTrue(url.endswith(f"/api/evidencias/documentos/{res.data['documentos'][0]['id']}/descargar/"))

    def test_otro_integrante_del_equipo_descarga_el_archivo_de_quien_lo_subio(self):
        res = self.descargar(self.integrante)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.content, b"%PDF-1.4 avance")
        self.assertEqual(res["Content-Type"], "application/pdf")
        self.assertIn('filename="avance.pdf"', res["Content-Disposition"])

    def test_estudiante_ajeno_al_proyecto_recibe_403(self):
        self.assertEqual(self.descargar(self.ajeno).status_code, status.HTTP_403_FORBIDDEN)

    def test_enlace_o_documento_inexistente_da_404(self):
        enlace = DocumentoEvidencia.objects.create(
            evidencia=self.documento.evidencia, enlace="https://example.com"
        )
        self.assertEqual(self.descargar(self.titular, documento=enlace).status_code, status.HTTP_404_NOT_FOUND)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {generar_token(self.titular, 'estudiante')}")
        self.assertEqual(
            self.client.get(f"{self.URL}documentos/999999/descargar/").status_code, status.HTTP_404_NOT_FOUND
        )

    def test_adjunto_antiguo_cuyo_archivo_no_esta_en_disco_da_404(self):
        antiguo = DocumentoEvidencia.objects.create(
            evidencia=self.documento.evidencia, archivo="evidencias/no-existe.pptx",
            nombre_original="no-existe.pptx",
        )
        res = self.descargar(self.titular, documento=antiguo)
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertIn("volver a cargarse", res.data["error"])


class EquipoConMiembroMixin:
    """Agrega al equipo un miembro que no es el líder (en los datos base, el integrante es el líder)."""

    def agregar_miembro(self):
        rol_estudiante = Rol.objects.get(nombre_rol="estudiante")
        self.miembro = Usuario.objects.create(
            nombre="Miembro", correo="miembro@ufps.edu.co", google_id="gid-ev-miembro")
        UsuarioRol.objects.create(usuario=self.miembro, rol=rol_estudiante)
        Estudiante.objects.create(usuario=self.miembro, equipo=self.iniciativa.equipo)

    def crear_otro_equipo(self):
        """El estudiante ajeno pasa a ser líder de un equipo en el otro proyecto."""
        lider = Estudiante.objects.create(usuario=self.ajeno)
        equipo = EquipoEmprendedor.objects.create(
            nombre_equipo="Otro equipo", estudiante_lider=lider, iniciativa=self.iniciativa_sin_equipo)
        lider.equipo = equipo
        lider.save(update_fields=["equipo"])
        return self.iniciativa_sin_equipo.proyecto


class EliminarEvidenciaTests(EquipoConMiembroMixin, EvidenciaBaseTests):
    """El líder elimina todas las evidencias del proyecto; los demás, solo las que subieron."""

    def setUp(self):
        super().setUp()
        self.agregar_miembro()
        # La sube el titular, que no es el líder del equipo
        res = self.subir(self.titular, self.iniciativa)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.evidencia_id = res.data["id"]

    def eliminar(self, usuario, rol="estudiante", evidencia_id=None):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {generar_token(usuario, rol)}")
        return self.client.delete(f"{self.URL}{evidencia_id or self.evidencia_id}/")

    def test_lider_elimina_la_evidencia_aunque_la_haya_subido_otro(self):
        res = self.eliminar(self.integrante)
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Evidencia.objects.filter(pk=self.evidencia_id).exists())
        self.assertFalse(DocumentoEvidencia.objects.filter(evidencia_id=self.evidencia_id).exists())

    def test_quien_la_subio_puede_eliminarla_aunque_no_sea_lider(self):
        self.assertEqual(self.eliminar(self.titular).status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Evidencia.objects.filter(pk=self.evidencia_id).exists())

    def test_miembro_no_elimina_la_evidencia_de_otro(self):
        self.assertEqual(self.eliminar(self.miembro).status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Evidencia.objects.filter(pk=self.evidencia_id).exists())

    def test_estudiante_ajeno_y_otros_roles_no_eliminan(self):
        self.assertEqual(self.eliminar(self.ajeno).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.eliminar(self.tutor, rol="tutor").status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Evidencia.objects.filter(pk=self.evidencia_id).exists())

    def test_evidencia_inexistente_da_404(self):
        self.assertEqual(self.eliminar(self.integrante, evidencia_id=999999).status_code, status.HTTP_404_NOT_FOUND)


# ===========================================================================
# HU-19 — Tests de Registro de Avance
# ===========================================================================

class RegistroAvanceBaseTests(EvidenciaBaseTests):
    """Fixture base reutilizable para los tests de RegistroAvance."""
    URL_AVANCE = "/api/registros-avance/"

    def autenticar(self, usuario, rol="estudiante"):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {generar_token(usuario, rol)}")

    def publicar_evidencia(self, proyecto, etapa=None):
        return Evidencia.objects.create(
            proyecto=proyecto, usuario=self.titular, etapa=etapa or self.hito,
            titulo="Evidencia publicada", tipo="enlace",
        )

    def crear_registro(self, usuario, proyecto, etapa=None, rol="estudiante", **extra):
        self.autenticar(usuario, rol)
        etapa = etapa or self.hito
        payload = {
            "proyecto": proyecto.pk,
            "etapa": etapa.pk,
            "evidencias": [self.publicar_evidencia(proyecto, etapa).pk],
            "descripcion_avance": "Avanzamos en el diseño de la base de datos.",
            "dificultades": "Falta de acceso a servidores de prueba.",
            "riesgos": "Posible retraso si no se resuelven los permisos.",
            **extra,
        }
        return self.client.post(self.URL_AVANCE, payload, format="json")


class RegistroAvanceCrearTests(RegistroAvanceBaseTests):

    def test_estudiante_titular_puede_crear_registro_de_avance(self):
        res = self.crear_registro(self.titular, self.iniciativa_sin_equipo.proyecto)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(RegistroAvance.objects.count(), 1)
        self.assertEqual(res.data["descripcion_avance"], "Avanzamos en el diseño de la base de datos.")
        self.assertEqual(res.data["dificultades"], "Falta de acceso a servidores de prueba.")
        self.assertEqual(res.data["riesgos"], "Posible retraso si no se resuelven los permisos.")

    def test_integrante_del_equipo_puede_crear_registro(self):
        res = self.crear_registro(self.integrante, self.iniciativa.proyecto)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data["registrado_por_nombre"], "Integrante")

    def test_estudiante_ajeno_no_puede_crear_registro(self):
        res = self.crear_registro(self.ajeno, self.iniciativa.proyecto)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("proyecto", res.data)
        self.assertFalse(RegistroAvance.objects.exists())

    def test_etapa_incorrecta_da_error_de_validacion(self):
        # Crear una SubRubrica de otro tipo de iniciativa
        rubrica_innovacion, _ = Rubrica.objects.get_or_create(tipo_iniciativa="innovacion")
        hito_otro = SubRubrica.objects.create(
            rubrica=rubrica_innovacion, numero_hito=99,
            nombre="Hito Innovación", ponderacion="100",
        )
        res = self.crear_registro(self.titular, self.iniciativa_sin_equipo.proyecto, etapa=hito_otro)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("etapa", res.data)

    def test_estado_porcentaje_y_recomendaciones_del_estudiante_se_ignoran(self):
        # Las recomendaciones las da el tutor al revisar; estado y porcentaje ya no se registran
        res = self.crear_registro(
            self.titular, self.iniciativa_sin_equipo.proyecto,
            estado_avance="completado", porcentaje_avance=150, recomendaciones="Las mías",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        registro = RegistroAvance.objects.get(pk=res.data["id"])
        self.assertEqual(
            (registro.estado_avance, registro.porcentaje_avance, registro.recomendaciones),
            ("en_progreso", None, ""),
        )
        self.assertEqual(res.data["estado_validacion"], "pendiente")

    def test_el_tutor_no_registra_avance_aunque_este_asignado(self):
        from gestion_acompaniamiento.models import Tutor

        proyecto = self.iniciativa.proyecto
        proyecto.tutor = Tutor.objects.create(usuario=self.tutor)
        proyecto.save(update_fields=["tutor"])

        res = self.crear_registro(self.tutor, proyecto, rol="tutor")
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(RegistroAvance.objects.exists())

    def test_la_evidencia_del_registro_trae_su_actividad(self):
        from gestion_emprendimiento_2.models import Actividad, PlanTrabajo

        proyecto = self.iniciativa_sin_equipo.proyecto
        plan = PlanTrabajo.objects.create(proyecto=proyecto, hito=self.hito)
        actividad = Actividad.objects.create(
            plan_trabajo=plan, responsable=self.titular, creado_por=self.titular,
            nombre="Entrevistas a clientes", fecha_fin="2026-12-01",
        )
        evidencia = self.publicar_evidencia(proyecto)
        Evidencia.objects.filter(pk=evidencia.pk).update(actividad=actividad)

        res = self.crear_registro(self.titular, proyecto, evidencias=[evidencia.pk])
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data["evidencias"][0]["actividad_nombre"], "Entrevistas a clientes")

        trayectoria = self.client.get(f"{self.URL_AVANCE}trayectoria/", {"proyecto": proyecto.pk}).data
        en_etapa = {e["id"]: e for e in trayectoria["etapas"][0]["evidencias"]}
        self.assertEqual(en_etapa[evidencia.pk]["actividad_nombre"], "Entrevistas a clientes")

    def test_otros_roles_reciben_403_al_crear(self):
        rol_mentor, _ = Rol.objects.get_or_create(nombre_rol="mentor")
        mentor = Usuario.objects.create(nombre="Mentor", correo="mentor@ufps.edu.co", google_id="gid-ev-mentor")
        UsuarioRol.objects.create(usuario=mentor, rol=rol_mentor)
        res = self.crear_registro(mentor, self.iniciativa.proyecto, rol="mentor")
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_el_registro_queda_vinculado_a_la_evidencia_publicada(self):
        proyecto = self.iniciativa_sin_equipo.proyecto
        evidencia = self.publicar_evidencia(proyecto)
        res = self.crear_registro(self.titular, proyecto, evidencias=[evidencia.pk])
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual([e["id"] for e in res.data["evidencias"]], [evidencia.pk])

    def test_registro_sin_evidencia_da_error(self):
        res = self.crear_registro(self.titular, self.iniciativa_sin_equipo.proyecto, evidencias=[])
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("evidencias", res.data)

    def test_evidencia_de_otra_etapa_u_otro_proyecto_da_error(self):
        proyecto = self.iniciativa_sin_equipo.proyecto
        otro_hito = SubRubrica.objects.create(
            rubrica=self.hito.rubrica, numero_hito=2, nombre="Hito 2", ponderacion="0",
        )
        for evidencia in (self.publicar_evidencia(proyecto, otro_hito),
                          self.publicar_evidencia(self.iniciativa.proyecto)):
            res = self.crear_registro(self.titular, proyecto, evidencias=[evidencia.pk])
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn("evidencias", res.data)
        self.assertFalse(RegistroAvance.objects.exists())

    def test_evidencia_vinculada_a_un_registro_no_se_puede_eliminar(self):
        # El integrante es el líder del equipo: es quien puede eliminar evidencias
        proyecto = self.iniciativa.proyecto
        evidencia = self.publicar_evidencia(proyecto)
        self.crear_registro(self.integrante, proyecto, evidencias=[evidencia.pk])
        res = self.client.delete(f"{self.URL}{evidencia.pk}/")
        self.assertEqual(res.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(Evidencia.objects.filter(pk=evidencia.pk).exists())

    def test_sin_token_se_rechaza(self):
        self.client.credentials()
        res = self.client.post(self.URL_AVANCE, {}, format="json")
        self.assertIn(res.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))


class RegistroAvanceLecturaTests(RegistroAvanceBaseTests):

    def setUp(self):
        super().setUp()
        # El titular crea un registro en su proyecto sin equipo
        res = self.crear_registro(self.titular, self.iniciativa_sin_equipo.proyecto)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.registro_id = res.data["id"]

    def test_estudiante_titular_puede_listar_sus_registros(self):
        self.autenticar(self.titular)
        res = self.client.get(self.URL_AVANCE)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res.data), 1)

    def test_estudiante_ajeno_no_ve_registros_del_titular(self):
        self.autenticar(self.ajeno)
        res = self.client.get(self.URL_AVANCE)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data, [])

    def test_filtro_por_proyecto(self):
        self.autenticar(self.titular)
        res = self.client.get(self.URL_AVANCE, {"proyecto": self.iniciativa_sin_equipo.proyecto.pk})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res.data), 1)

        res_vacio = self.client.get(self.URL_AVANCE, {"proyecto": 999999})
        self.assertEqual(res_vacio.data, [])

    def test_tutor_asignado_puede_listar_registros_de_su_proyecto(self):
        from gestion_acompaniamiento.models import Tutor

        perfil_tutor = Tutor.objects.create(usuario=self.tutor)
        proyecto = self.iniciativa_sin_equipo.proyecto
        proyecto.tutor = perfil_tutor
        proyecto.save(update_fields=["tutor"])

        self.autenticar(self.tutor, rol="tutor")
        res = self.client.get(self.URL_AVANCE)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res.data), 1)

    def test_tutor_sin_proyectos_no_ve_registros(self):
        self.autenticar(self.tutor, rol="tutor")
        res = self.client.get(self.URL_AVANCE)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data, [])


class TrayectoriaAvanceTests(RegistroAvanceBaseTests):

    def setUp(self):
        super().setUp()
        from gestion_acompaniamiento.models import Tutor

        self.proyecto = self.iniciativa_sin_equipo.proyecto
        self.proyecto.tutor = Tutor.objects.create(usuario=self.tutor)
        self.proyecto.save(update_fields=["tutor"])
        self.hito_2 = SubRubrica.objects.create(
            rubrica=self.hito.rubrica, numero_hito=2, nombre="Hito 2", ponderacion="0",
        )

    def consultar(self, usuario, rol="estudiante", proyecto=None):
        self.autenticar(usuario, rol)
        return self.client.get(
            f"{self.URL_AVANCE}trayectoria/", {"proyecto": proyecto or self.proyecto.pk}
        )

    def test_recorre_las_etapas_con_su_evidencia_y_su_validacion(self):
        res = self.crear_registro(self.titular, self.proyecto)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

        res = self.consultar(self.titular)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([e["numero_hito"] for e in res.data["etapas"]], [1, 2])
        hito_1, hito_2 = res.data["etapas"]
        self.assertEqual(hito_1["estado_validacion"], "pendiente")
        self.assertEqual(len(hito_1["evidencias"]), 1)
        self.assertEqual(len(hito_1["registros"]), 1)
        self.assertEqual(hito_2["estado_validacion"], "sin_registro")
        self.assertEqual(hito_2["registros"], [])

    def test_la_validacion_de_la_etapa_es_la_del_registro_mas_reciente(self):
        primero = self.crear_registro(self.titular, self.proyecto).data["id"]
        self.autenticar(self.tutor, "tutor")
        self.client.post(
            f"{self.URL_AVANCE}{primero}/retroalimentar/", {"recomendaciones": "Bien"}, format="json"
        )
        self.assertEqual(self.consultar(self.titular).data["etapas"][0]["estado_validacion"], "aprobado")

        self.crear_registro(self.titular, self.proyecto)
        self.assertEqual(self.consultar(self.titular).data["etapas"][0]["estado_validacion"], "pendiente")

    def test_tutor_asignado_consulta_y_ajenos_reciben_403(self):
        self.assertEqual(self.consultar(self.tutor, rol="tutor").status_code, status.HTTP_200_OK)
        self.assertEqual(self.consultar(self.ajeno).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.consultar(self.tutor, rol="tutor", proyecto=self.iniciativa.proyecto.pk).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_proyecto_invalido_o_inexistente(self):
        self.autenticar(self.titular)
        url = f"{self.URL_AVANCE}trayectoria/"
        self.assertEqual(self.client.get(url).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.client.get(url, {"proyecto": "abc"}).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.client.get(url, {"proyecto": 999999}).status_code, status.HTTP_404_NOT_FOUND)

    def test_mis_proyectos_segun_el_rol(self):
        url = f"{self.URL_AVANCE}mis-proyectos/"
        self.autenticar(self.tutor, "tutor")
        self.assertEqual([p["id"] for p in self.client.get(url).data], [self.proyecto.pk])
        self.autenticar(self.integrante)
        self.assertEqual([p["id"] for p in self.client.get(url).data], [self.iniciativa.proyecto.pk])
        self.autenticar(self.ajeno)
        self.assertEqual(self.client.get(url).data, [])

        rol_mentor, _ = Rol.objects.get_or_create(nombre_rol="mentor")
        mentor = Usuario.objects.create(nombre="Mentor", correo="mentor@ufps.edu.co", google_id="gid-ev-mentor")
        UsuarioRol.objects.create(usuario=mentor, rol=rol_mentor)
        self.autenticar(mentor, "mentor")
        self.assertEqual(self.client.get(url).status_code, status.HTTP_403_FORBIDDEN)

    def test_quien_entra_como_admin_y_cambia_a_tutor_ve_sus_proyectos(self):
        # El mismo token sirve para todos sus roles; la interfaz envía el rol elegido en X-Rol-Activo
        rol_admin, _ = Rol.objects.get_or_create(nombre_rol="admin")
        UsuarioRol.objects.create(usuario=self.tutor, rol=rol_admin)
        self.autenticar(self.tutor, "admin")
        url = f"{self.URL_AVANCE}mis-proyectos/"

        # Como admin no tiene proyectos propios (antes daba 500)
        res = self.client.get(url, HTTP_X_ROL_ACTIVO="admin")
        self.assertEqual((res.status_code, res.data), (status.HTTP_200_OK, []))

        res = self.client.get(url, HTTP_X_ROL_ACTIVO="tutor")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([p["id"] for p in res.data], [self.proyecto.pk])
        self.assertEqual(
            self.client.get(f"{self.URL_AVANCE}trayectoria/", {"proyecto": self.proyecto.pk},
                            HTTP_X_ROL_ACTIVO="tutor").status_code,
            status.HTTP_200_OK,
        )

    def test_la_cabecera_de_rol_no_da_roles_que_el_usuario_no_tiene(self):
        # El integrante es solo estudiante: pedir "tutor" no lo vuelve tutor
        self.autenticar(self.integrante)
        res = self.client.get(f"{self.URL_AVANCE}mis-proyectos/", HTTP_X_ROL_ACTIVO="tutor")
        self.assertEqual([p["id"] for p in res.data], [self.iniciativa.proyecto.pk])
        res = self.client.get("/api/auth/me/", HTTP_X_ROL_ACTIVO="admin")
        self.assertEqual(res.data["rol"], "estudiante")


class ActividadesSinRegistroTests(RegistroAvanceBaseTests):
    """Actividades del plan a las que les falta registrar el avance (aviso del menú y de la etapa)."""

    def setUp(self):
        super().setUp()
        self.proyecto = self.iniciativa_sin_equipo.proyecto
        self.plan, _ = PlanTrabajo.objects.get_or_create(proyecto=self.proyecto, hito=self.hito)
        hoy = timezone.localdate()

        def actividad(nombre, fin, **extra):
            return Actividad.objects.create(
                plan_trabajo=self.plan, responsable=self.titular, creado_por=self.titular,
                nombre=nombre, fecha_fin=fin, **extra)

        self.a_tiempo = actividad("Aún a tiempo", hoy + timedelta(days=10))
        self.vencida = actividad("Vencida sin evidencia", hoy - timedelta(days=2))
        self.con_evidencia = actividad("Con evidencia sin registrar", hoy + timedelta(days=3))
        self.registrada = actividad("Ya registrada", hoy + timedelta(days=3))
        Evidencia.objects.create(proyecto=self.proyecto, usuario=self.titular, etapa=self.hito,
                                 actividad=self.con_evidencia, titulo="E1", tipo="enlace")
        evidencia = Evidencia.objects.create(proyecto=self.proyecto, usuario=self.titular, etapa=self.hito,
                                             actividad=self.registrada, titulo="E2", tipo="enlace")
        self.autenticar(self.titular)
        res = self.client.post(self.URL_AVANCE, {
            "proyecto": self.proyecto.pk, "etapa": self.hito.pk, "evidencias": [evidencia.pk],
            "descripcion_avance": "Listo.",
        }, format="json")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

    def test_la_trayectoria_marca_las_actividades_que_faltan_por_registrar(self):
        self.autenticar(self.titular)
        res = self.client.get(f"{self.URL_AVANCE}trayectoria/", {"proyecto": self.proyecto.pk})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        actividades = {a["nombre"]: a for a in res.data["etapas"][0]["actividades"]}
        self.assertFalse(actividades["Aún a tiempo"]["falta_registro"])
        self.assertTrue(actividades["Vencida sin evidencia"]["falta_registro"])
        self.assertFalse(actividades["Vencida sin evidencia"]["tiene_evidencia"])
        self.assertTrue(actividades["Con evidencia sin registrar"]["falta_registro"])
        self.assertTrue(actividades["Con evidencia sin registrar"]["tiene_evidencia"])
        self.assertFalse(actividades["Ya registrada"]["falta_registro"])
        self.assertTrue(actividades["Ya registrada"]["con_registro"])

    def test_pendientes_cuenta_por_proyecto_y_un_ajeno_no_ve_nada(self):
        self.autenticar(self.titular)
        res = self.client.get(f"{self.URL_AVANCE}pendientes/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        por_proyecto = {p["id"]: p["pendientes"] for p in res.data["proyectos"]}
        self.assertEqual(por_proyecto[self.proyecto.pk], 2)
        self.assertEqual(res.data["total"], sum(por_proyecto.values()))

        self.autenticar(self.ajeno)
        res = self.client.get(f"{self.URL_AVANCE}pendientes/")
        self.assertEqual(res.data, {"total": 0, "proyectos": []})


class EvidenciaActualizadaTrasObservacionesTests(RegistroAvanceBaseTests):
    """Al actualizar la evidencia de un avance con observaciones, se avisa al tutor."""

    def setUp(self):
        super().setUp()
        from gestion_acompaniamiento.models import Tutor

        self.proyecto = self.iniciativa_sin_equipo.proyecto
        self.proyecto.tutor = Tutor.objects.create(usuario=self.tutor)
        self.proyecto.save(update_fields=["tutor"])
        res = self.subir(self.titular, self.iniciativa_sin_equipo)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.evidencia_id = res.data["id"]
        self.autenticar(self.titular)
        res = self.client.post(self.URL_AVANCE, {
            "proyecto": self.proyecto.pk, "etapa": self.hito.pk, "evidencias": [self.evidencia_id],
            "descripcion_avance": "Primer avance.",
        }, format="json")
        self.registro_id = res.data["id"]

    def actualizar(self):
        self.autenticar(self.titular)
        return self.client.patch(f"{self.URL}{self.evidencia_id}/",
                                 {"enlaces": ["https://example.com/corregido"]}, format="multipart")

    def alertas_del_tutor(self):
        from gestion_convocatorias.models import AlertaRol
        return AlertaRol.objects.filter(usuario=self.tutor, rol_destinatario="tutor")

    def test_con_observaciones_se_avisa_al_tutor(self):
        self.autenticar(self.tutor, "tutor")
        self.client.post(f"{self.URL_AVANCE}{self.registro_id}/retroalimentar/",
                         {"recomendaciones": "", "errores": "Falta el diagrama."}, format="json")
        res = self.actualizar()
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(self.alertas_del_tutor().count(), 1)
        self.assertEqual(self.alertas_del_tutor().first().modulo_destino, "avance")

    def test_sin_observaciones_no_se_avisa(self):
        self.assertEqual(self.actualizar().status_code, status.HTTP_200_OK)
        self.assertEqual(self.alertas_del_tutor().count(), 0)


class RetroalimentacionAvanceTests(RegistroAvanceBaseTests):

    def setUp(self):
        super().setUp()
        from gestion_acompaniamiento.models import Tutor

        # El titular crea un registro en su proyecto sin equipo
        res = self.crear_registro(self.titular, self.iniciativa_sin_equipo.proyecto)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.registro_id = res.data["id"]

        # Crear perfil de tutor y asignarlo al proyecto
        self.perfil_tutor = Tutor.objects.create(usuario=self.tutor)
        proyecto = self.iniciativa_sin_equipo.proyecto
        proyecto.tutor = self.perfil_tutor
        proyecto.save(update_fields=["tutor"])

    def retroalimentar(self, usuario, registro_id=None, rol="tutor", **payload):
        self.autenticar(usuario, rol)
        data = {"recomendaciones": "Mejorar la documentación.", "errores": "", **payload}
        rid = registro_id or self.registro_id
        return self.client.post(f"{self.URL_AVANCE}{rid}/retroalimentar/", data, format="json")

    def test_tutor_revisa_con_recomendaciones_sin_errores_y_queda_aprobado(self):
        res = self.retroalimentar(self.tutor)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(RetroalimentacionAvance.objects.count(), 1)
        self.assertTrue(res.data["aprobado"])
        self.assertEqual(res.data["recomendaciones"], "Mejorar la documentación.")
        self.assertEqual(res.data["errores"], "")

    def test_si_el_tutor_senala_errores_queda_con_observaciones(self):
        res = self.retroalimentar(self.tutor, errores="  Falta el diagrama de clases.  ")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertFalse(res.data["aprobado"])
        self.assertEqual(res.data["errores"], "Falta el diagrama de clases.")

    def test_el_aprobado_enviado_se_ignora(self):
        res = self.retroalimentar(self.tutor, errores="Falta X", aprobado=True)
        self.assertFalse(res.data["aprobado"])

    def test_estado_de_validacion_sigue_a_la_ultima_retroalimentacion(self):
        def estado():
            self.autenticar(self.titular)
            return self.client.get(f"{self.URL_AVANCE}{self.registro_id}/").data["estado_validacion"]

        self.assertEqual(estado(), "pendiente")
        self.retroalimentar(self.tutor, errores="Falta el prototipo.")
        self.assertEqual(estado(), "observado")
        self.retroalimentar(self.tutor)
        self.assertEqual(estado(), "aprobado")
        # Las retroalimentaciones anteriores se conservan como historial
        self.assertEqual(RetroalimentacionAvance.objects.count(), 2)

    def test_revision_vacia_da_error(self):
        res = self.retroalimentar(self.tutor, recomendaciones="  ", errores="")
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(RetroalimentacionAvance.objects.exists())

    def test_retroalimentacion_aparece_en_el_detalle_del_registro(self):
        self.retroalimentar(self.tutor)
        self.autenticar(self.titular)
        res = self.client.get(f"{self.URL_AVANCE}{self.registro_id}/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res.data["retroalimentaciones"]), 1)
        self.assertEqual(res.data["retroalimentaciones"][0]["tutor_nombre"], "Tutor")

    def test_estudiante_no_puede_retroalimentar(self):
        res = self.retroalimentar(self.titular, rol="estudiante")
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(RetroalimentacionAvance.objects.exists())

    def test_tutor_sin_perfil_no_puede_retroalimentar(self):
        # Crear un usuario tutor sin perfil de Tutor
        rol_tutor, _ = Rol.objects.get_or_create(nombre_rol="tutor")
        tutor_sin_perfil = Usuario.objects.create(
            nombre="TutorSinPerfil", correo="tutor2@ufps.edu.co", google_id="gid-ev-tutor2"
        )
        UsuarioRol.objects.create(usuario=tutor_sin_perfil, rol=rol_tutor)
        res = self.retroalimentar(tutor_sin_perfil, rol="tutor")
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_tutor_no_asignado_al_proyecto_no_puede_retroalimentar(self):
        rol_tutor, _ = Rol.objects.get_or_create(nombre_rol="tutor")
        from gestion_acompaniamiento.models import Tutor
        otro_tutor_usuario = Usuario.objects.create(
            nombre="OtroTutor", correo="otrotutor@ufps.edu.co", google_id="gid-ev-otrotutor"
        )
        UsuarioRol.objects.create(usuario=otro_tutor_usuario, rol=rol_tutor)
        Tutor.objects.create(usuario=otro_tutor_usuario)
        res = self.retroalimentar(otro_tutor_usuario, rol="tutor")
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_registro_inexistente_da_404(self):
        res = self.retroalimentar(self.tutor, registro_id=999999)
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    def test_retroalimentacion_con_solicitud_de_ajustes_genera_alerta_al_estudiante(self):
        from gestion_convocatorias.models import AlertaRol
        AlertaRol.objects.all().delete()

        res = self.retroalimentar(self.tutor, errores="Faltan pruebas de laboratorio.")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)

        alerta = AlertaRol.objects.filter(usuario=self.titular).first()
        self.assertIsNotNone(alerta, "No se generó AlertaRol para el estudiante al solicitar ajustes")
        self.assertEqual(alerta.prioridad, "alta")
        self.assertIn("ajustes", alerta.titulo.lower())
        self.assertIn("Faltan pruebas", alerta.mensaje)

    def test_revision_sin_errores_no_genera_alerta(self):
        from gestion_convocatorias.models import AlertaRol
        AlertaRol.objects.all().delete()
        self.assertEqual(self.retroalimentar(self.tutor).status_code, status.HTTP_201_CREATED)
        self.assertFalse(AlertaRol.objects.filter(usuario=self.titular).exists())


class EditarEvidenciaTests(EquipoConMiembroMixin, EvidenciaBaseTests):
    def setUp(self):
        super().setUp()
        self.agregar_miembro()
        res = self.subir(self.miembro, self.iniciativa)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.evidencia_id = res.data["id"]

    def editar(self, usuario, datos, rol="estudiante"):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {generar_token(usuario, rol)}")
        return self.client.patch(f"{self.URL}{self.evidencia_id}/", datos, format="multipart")

    def test_quien_la_subio_la_edita(self):
        res = self.editar(self.miembro, {"titulo": "Nuevo título"})
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data["titulo"], "Nuevo título")
        self.assertEqual(len(res.data["documentos"]), 1)

    def test_lider_edita_la_de_otro_y_reemplaza_los_adjuntos(self):
        res = self.editar(self.integrante, {"enlaces": ["https://example.com/demo"]})
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual([d["enlace"] for d in res.data["documentos"]], ["https://example.com/demo"])

    def test_otro_integrante_no_edita_la_de_otro(self):
        self.assertEqual(self.editar(self.titular, {"titulo": "X"}).status_code, status.HTTP_403_FORBIDDEN)


class PlanTrabajoTests(EquipoConMiembroMixin, EvidenciaBaseTests):
    """Un plan de trabajo por hito del proyecto; solo el líder lo gestiona."""
    URL_PLANES = "/api/plan-trabajo/"

    def setUp(self):
        super().setUp()
        self.agregar_miembro()
        self.proyecto = self.iniciativa.proyecto

    def crear_plan(self, usuario, **cambios):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {generar_token(usuario, 'estudiante')}")
        datos = {"proyecto": self.proyecto.pk, "hito": self.hito.pk, "titulo": "Plan hito 1", **cambios}
        return self.client.post(self.URL_PLANES, datos, format="json")

    def test_lider_crea_el_plan_pendiente(self):
        res = self.crear_plan(self.integrante)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data["estado"], "pendiente")
        self.assertEqual(res.data["total_actividades"], 0)

    def test_quien_no_es_lider_no_crea_planes(self):
        self.assertEqual(self.crear_plan(self.miembro).status_code, status.HTTP_403_FORBIDDEN)

    def test_lider_de_otro_equipo_no_crea_planes_en_un_proyecto_ajeno(self):
        proyecto_propio = self.crear_otro_equipo()
        # En el proyecto de otro equipo: 403 y no se crea nada
        self.assertEqual(self.crear_plan(self.ajeno).status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(PlanTrabajo.objects.filter(proyecto=self.proyecto).exists())
        # En su propio proyecto sí puede
        res = self.crear_plan(self.ajeno, proyecto=proyecto_propio.pk)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

    def test_lider_de_otro_equipo_no_edita_ni_elimina_planes_ajenos(self):
        plan_id = self.crear_plan(self.integrante).data["id_plan_trabajo"]
        self.crear_otro_equipo()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {generar_token(self.ajeno, 'estudiante')}")
        # Ni siquiera lo ve: no es de sus proyectos
        self.assertEqual(self.client.patch(f"{self.URL_PLANES}{plan_id}/", {"estado": "finalizado"},
                                           format="json").status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.delete(f"{self.URL_PLANES}{plan_id}/").status_code,
                         status.HTTP_404_NOT_FOUND)
        self.assertEqual(PlanTrabajo.objects.get(pk=plan_id).estado, "pendiente")

    def test_un_solo_plan_por_hito_del_proyecto(self):
        self.assertEqual(self.crear_plan(self.integrante).status_code, status.HTTP_201_CREATED)
        res = self.crear_plan(self.integrante)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("hito", res.data)

    def test_otro_hito_del_proyecto_tiene_su_propio_plan(self):
        hito_2 = SubRubrica.objects.create(
            rubrica=self.hito.rubrica, numero_hito=2, nombre="Hito 2", ponderacion="0")
        self.assertEqual(self.crear_plan(self.integrante).status_code, status.HTTP_201_CREATED)
        self.assertEqual(self.crear_plan(self.integrante, hito=hito_2.pk).status_code, status.HTTP_201_CREATED)
        self.assertEqual(PlanTrabajo.objects.filter(proyecto=self.proyecto).count(), 2)

    def test_hito_inexistente_o_de_otra_rubrica_da_400(self):
        self.assertIn("hito", self.crear_plan(self.integrante, hito=999999).data)
        rubrica_otra, _ = Rubrica.objects.get_or_create(
            tipo_iniciativa="innovacion", defaults={"nombre": "Innovación"})
        hito_otro = SubRubrica.objects.create(
            rubrica=rubrica_otra, numero_hito=1, nombre="Hito innovación", ponderacion="100")
        res = self.crear_plan(self.integrante, hito=hito_otro.pk)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("hito", res.data)


class ActividadTests(EquipoConMiembroMixin, EvidenciaBaseTests):
    """Solo el líder crea actividades en un plan; la evidencia del responsable la completa."""
    URL_ACTIVIDADES = "/api/actividad/"

    def setUp(self):
        super().setUp()
        self.agregar_miembro()
        self.proyecto = self.iniciativa.proyecto
        self.plan = PlanTrabajo.objects.create(proyecto=self.proyecto, hito=self.hito)

    def crear_actividad(self, usuario, **cambios):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {generar_token(usuario, 'estudiante')}")
        datos = {"plan_trabajo": self.plan.pk, "responsable": self.miembro.pk,
                 "nombre": "Prototipo", "fecha_fin": "2026-12-01", **cambios}
        return self.client.post(self.URL_ACTIVIDADES, datos, format="json")

    def subir_de_actividad(self, usuario, actividad_id):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {generar_token(usuario, 'estudiante')}")
        archivo = SimpleUploadedFile("avance.pdf", b"%PDF-1.4 avance", content_type="application/pdf")
        return self.client.post(self.URL, {
            "proyecto": self.proyecto.pk, "actividad": actividad_id, "titulo": "Avance",
            "tipo": "documento", "archivos": [archivo],
        }, format="multipart")

    def test_lider_crea_la_actividad_pendiente(self):
        res = self.crear_actividad(self.integrante)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data["estado"], "pendiente")
        self.assertEqual(res.data["creado_por"], self.integrante.pk)
        self.assertEqual((res.data["proyecto"], res.data["hito"]), (self.proyecto.pk, self.hito.pk))

    def test_el_estado_no_se_puede_enviar(self):
        res = self.crear_actividad(self.integrante, estado="completada")
        self.assertEqual(res.data["estado"], "pendiente")

    def test_quien_no_es_lider_no_crea_actividades(self):
        self.assertEqual(self.crear_actividad(self.miembro).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.crear_actividad(self.titular).status_code, status.HTTP_403_FORBIDDEN)

    def test_lider_de_otro_equipo_no_crea_actividades_en_un_plan_ajeno(self):
        self.crear_otro_equipo()
        # Manda su propio usuario como responsable y el plan de otro proyecto
        res = self.crear_actividad(self.ajeno, responsable=self.ajeno.pk)
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Actividad.objects.exists())

    def test_responsable_fuera_del_equipo_da_400(self):
        res = self.crear_actividad(self.integrante, responsable=self.ajeno.pk)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("responsable", res.data)

    def test_plan_de_trabajo_inexistente_da_400(self):
        res = self.crear_actividad(self.integrante, plan_trabajo=999999)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("plan_trabajo", res.data)

    def test_evidencia_del_responsable_completa_la_actividad(self):
        actividad_id = self.crear_actividad(self.integrante).data["id"]
        res = self.subir_de_actividad(self.miembro, actividad_id)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data["etapa"], self.hito.pk)
        actividad = Actividad.objects.get(pk=actividad_id)
        self.assertEqual(actividad.estado, "completada")
        self.assertIsNotNone(actividad.fecha_completada)

        # Si se elimina su única evidencia, vuelve a quedar pendiente
        self.client.delete(f"{self.URL}{res.data['id']}/")
        actividad.refresh_from_db()
        self.assertEqual(actividad.estado, "pendiente")
        self.assertIsNone(actividad.fecha_completada)

    def test_sin_actividad_no_se_puede_subir_evidencia(self):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {generar_token(self.miembro, 'estudiante')}")
        archivo = SimpleUploadedFile("avance.pdf", b"%PDF-1.4 avance", content_type="application/pdf")
        res = self.client.post(self.URL, {
            "proyecto": self.proyecto.pk, "etapa": self.hito.pk, "titulo": "Avance",
            "tipo": "documento", "archivos": [archivo],
        }, format="multipart")
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("actividad", res.data)
        self.assertFalse(Evidencia.objects.exists())

    def test_actividad_de_otro_proyecto_da_400(self):
        otro_proyecto = self.crear_otro_equipo()
        otro_plan = PlanTrabajo.objects.create(proyecto=otro_proyecto, hito=self.hito)
        actividad = Actividad.objects.create(
            plan_trabajo=otro_plan, responsable=self.miembro, creado_por=self.ajeno,
            nombre="Ajena", fecha_fin="2026-12-01")
        res = self.subir_de_actividad(self.miembro, actividad.pk)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("actividad", res.data)

    def test_solo_el_responsable_sube_la_evidencia_de_la_actividad(self):
        actividad_id = self.crear_actividad(self.integrante).data["id"]
        res = self.subir_de_actividad(self.integrante, actividad_id)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("actividad", res.data)
        self.assertEqual(Actividad.objects.get(pk=actividad_id).estado, "pendiente")
