import csv
import io
from collections import Counter
from xml.sax.saxutils import escape

from django.db.models import Prefetch
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework.exceptions import ValidationError

from gestion_convocatorias.models import Iniciativa
from gestion_evaluacion.models import NivelMadurez, RegistroMadurez

from .models import ESTADOS_AUTORIZABLES


# ---------------------------------------------------------------------------
# Datos comunes de una iniciativa (catálogo e informes)
# ---------------------------------------------------------------------------

def iniciativas_con_detalle():
    """Iniciativas con todo lo que piden el catálogo y los informes, sin consultas por fila."""
    return (Iniciativa.objects
            .select_related("convocatoria", "usuario", "equipo", "proyecto__tutor__usuario",
                            "publicacion_catalogo__autorizado_por")
            .prefetch_related("equipo__miembros",
                              Prefetch("proyecto__registros_madurez", queryset=RegistroMadurez.objects.all())))


def radicado(iniciativa):
    anio = iniciativa.fecha_postulacion.year if iniciativa.fecha_postulacion else timezone.now().year
    return f"UFPS-POST-{anio}-{iniciativa.id_iniciativa:04d}"


def _proyecto_vigente(iniciativa):
    """Proyecto activo de la iniciativa; HU-22 conserva los cancelados para trazabilidad."""
    proyecto = getattr(iniciativa, "proyecto", None)
    if proyecto is None or proyecto.estado == "cancelado":
        return None
    return proyecto


def nivel_madurez(iniciativa):
    """Nivel vigente (M0–M9) del proyecto de la iniciativa; None si aún no tiene proyecto vigente."""
    proyecto = _proyecto_vigente(iniciativa)
    if proyecto is None:
        return None
    # Los registros vienen precargados del más reciente al más antiguo
    registros = list(proyecto.registros_madurez.all())
    return registros[0].nivel if registros else NivelMadurez.M0


def etiqueta_madurez(nivel):
    return NivelMadurez(nivel).label if nivel else "Sin proyecto"


def esta_publicada(iniciativa):
    publicacion = getattr(iniciativa, "publicacion_catalogo", None)
    return bool(publicacion and publicacion.publicada and iniciativa.estado in ESTADOS_AUTORIZABLES)


# ---------------------------------------------------------------------------
# Filtros del informe
# ---------------------------------------------------------------------------

def _fecha(params, nombre):
    valor = (params.get(nombre) or "").strip()
    if not valor:
        return None
    fecha = parse_date(valor)
    if fecha is None:
        raise ValidationError({nombre: "Usa el formato AAAA-MM-DD."})
    return fecha


def filtrar_iniciativas(params):
    """
    Aplica los filtros del informe recibidos por query params:
    estado (aprobada agrupa aprobada y aceptada), tipo, origen, convocatoria,
    desde / hasta (fecha de postulación, AAAA-MM-DD) y catalogo (publicadas | no_publicadas).
    """
    qs = iniciativas_con_detalle()

    estado = (params.get("estado") or "").strip()
    if estado == "aprobada":
        qs = qs.filter(estado__in=ESTADOS_AUTORIZABLES)
    elif estado:
        qs = qs.filter(estado=estado)

    for campo in ("tipo", "origen"):
        valor = (params.get(campo) or "").strip()
        if valor:
            qs = qs.filter(**{"tipo" if campo == "tipo" else "origen_academico": valor})

    convocatoria = (params.get("convocatoria") or "").strip()
    if convocatoria:
        if not convocatoria.isdigit():
            raise ValidationError({"convocatoria": "Indica una convocatoria válida."})
        qs = qs.filter(convocatoria_id=convocatoria)

    desde, hasta = _fecha(params, "desde"), _fecha(params, "hasta")
    if desde and hasta and desde > hasta:
        raise ValidationError({"desde": "La fecha inicial no puede ser posterior a la final."})
    if desde:
        qs = qs.filter(fecha_postulacion__date__gte=desde)
    if hasta:
        qs = qs.filter(fecha_postulacion__date__lte=hasta)

    catalogo = (params.get("catalogo") or "").strip()
    if catalogo == "publicadas":
        qs = qs.filter(publicacion_catalogo__publicada=True, estado__in=ESTADOS_AUTORIZABLES)
    elif catalogo == "no_publicadas":
        qs = qs.exclude(publicacion_catalogo__publicada=True, estado__in=ESTADOS_AUTORIZABLES)

    return qs.order_by("-fecha_postulacion", "-id_iniciativa")


# ---------------------------------------------------------------------------
# Contenido del informe
# ---------------------------------------------------------------------------

COLUMNAS_INFORME = [
    "Radicado", "Iniciativa", "Tipo", "Origen académico", "Detalle del origen", "Sector tecnológico",
    "Convocatoria", "Estado", "Fecha de postulación", "Postulante", "Correo del postulante",
    "Equipo", "Integrantes", "Tutor", "Nivel de madurez", "Publicada en catálogo",
]


def fila_informe(iniciativa):
    equipo = getattr(iniciativa, "equipo", None)
    proyecto = _proyecto_vigente(iniciativa)
    tutor = proyecto.tutor if proyecto else None
    fecha = timezone.localtime(iniciativa.fecha_postulacion) if iniciativa.fecha_postulacion else None
    return [
        radicado(iniciativa),
        iniciativa.nombre,
        iniciativa.get_tipo_display(),
        iniciativa.get_origen_academico_display(),
        iniciativa.detalle_origen or "",
        iniciativa.sector_tecnologico or "",
        iniciativa.convocatoria.nombre if iniciativa.convocatoria else "",
        iniciativa.get_estado_display(),
        fecha.strftime("%Y-%m-%d %H:%M") if fecha else "",
        iniciativa.usuario.nombre if iniciativa.usuario else "",
        iniciativa.usuario.correo if iniciativa.usuario else "",
        equipo.nombre_equipo if equipo else "",
        len(equipo.miembros.all()) if equipo else 0,
        tutor.usuario.nombre if tutor and tutor.usuario else "",
        etiqueta_madurez(nivel_madurez(iniciativa)),
        "Sí" if esta_publicada(iniciativa) else "No",
    ]


def resumen_informe(iniciativas):
    """Totales del informe: por estado, tipo, origen académico y nivel de madurez."""
    iniciativas = list(iniciativas)

    def contar(valores):
        return [{"etiqueta": etiqueta, "total": total} for etiqueta, total in Counter(valores).most_common()]

    return {
        "total": len(iniciativas),
        "publicadas_catalogo": sum(1 for i in iniciativas if esta_publicada(i)),
        "con_proyecto": sum(1 for i in iniciativas if _proyecto_vigente(i) is not None),
        "por_estado": contar(i.get_estado_display() for i in iniciativas),
        "por_tipo": contar(i.get_tipo_display() for i in iniciativas),
        "por_origen": contar(i.get_origen_academico_display() for i in iniciativas),
        "por_madurez": contar(
            etiqueta_madurez(nivel_madurez(i)) for i in iniciativas if _proyecto_vigente(i) is not None
        ),
    }


def nombre_archivo(extension):
    return f"informe_iniciativas_{timezone.localdate():%Y%m%d}.{extension}"


PREFIJOS_FORMULA = ("=", "+", "-", "@", "\t", "\r")


def sanitizar_celda_hoja(valor):
    """Neutraliza valores de texto que inicien con prefijos de fórmula en hojas de cálculo."""
    if not isinstance(valor, str) or not valor:
        return valor
    if valor[0] in PREFIJOS_FORMULA or valor.lstrip(" \t\r\n").startswith(("=", "+", "-", "@")):
        return f"'{valor}"
    return valor


def generar_csv(iniciativas):
    # BOM UTF-8 para que Excel muestre bien las tildes al abrir el CSV
    salida = io.StringIO()
    salida.write("\ufeff")
    escritor = csv.writer(salida)
    escritor.writerow(COLUMNAS_INFORME)
    for iniciativa in iniciativas:
        escritor.writerow([sanitizar_celda_hoja(celda) for celda in fila_informe(iniciativa)])
    return salida.getvalue().encode("utf-8")


def generar_excel(iniciativas, filtros_aplicados):
    """Libro con la hoja de iniciativas (filtrable) y una hoja de resumen con los totales."""
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill
    from openpyxl.utils import get_column_letter

    iniciativas = list(iniciativas)
    libro = Workbook()
    hoja = libro.active
    hoja.title = "Iniciativas"
    encabezado = Font(bold=True, color="FFFFFF")
    relleno = PatternFill("solid", fgColor="C81E1E")

    hoja.append(COLUMNAS_INFORME)
    for celda in hoja[1]:
        celda.font = encabezado
        celda.fill = relleno
    for iniciativa in iniciativas:
        hoja.append([sanitizar_celda_hoja(celda) for celda in fila_informe(iniciativa)])
    for indice, columna in enumerate(COLUMNAS_INFORME, start=1):
        largo = max([len(columna)] + [len(str(fila[indice - 1].value or "")) for fila in hoja.iter_rows(min_row=2)])
        hoja.column_dimensions[get_column_letter(indice)].width = min(largo + 2, 60)
    hoja.freeze_panes = "A2"
    hoja.auto_filter.ref = hoja.dimensions

    resumen = resumen_informe(iniciativas)
    hoja_resumen = libro.create_sheet("Resumen")
    hoja_resumen.append(["Informe de iniciativas — GENNOVA UFPS"])
    hoja_resumen["A1"].font = Font(bold=True, size=13)
    hoja_resumen.append(["Generado", timezone.localtime().strftime("%Y-%m-%d %H:%M")])
    hoja_resumen.append(["Filtros", sanitizar_celda_hoja(filtros_aplicados or "Sin filtros (todas las iniciativas)")])
    hoja_resumen.append([])
    hoja_resumen.append(["Total de iniciativas", resumen["total"]])
    hoja_resumen.append(["Con proyecto", resumen["con_proyecto"]])
    hoja_resumen.append(["Publicadas en el catálogo", resumen["publicadas_catalogo"]])
    for titulo, clave in (("Por estado", "por_estado"), ("Por tipo", "por_tipo"),
                          ("Por origen académico", "por_origen"), ("Por nivel de madurez", "por_madurez")):
        hoja_resumen.append([])
        hoja_resumen.append([titulo])
        hoja_resumen.cell(row=hoja_resumen.max_row, column=1).font = Font(bold=True)
        for item in resumen[clave]:
            hoja_resumen.append([sanitizar_celda_hoja(item["etiqueta"]), item["total"]])
    hoja_resumen.column_dimensions["A"].width = 34
    hoja_resumen.column_dimensions["B"].width = 50

    salida = io.BytesIO()
    libro.save(salida)
    return salida.getvalue()


def generar_pdf(iniciativas, filtros_aplicados):
    """Documento PDF institucional (A4 horizontal) con resumen ejecutivo y tabla de iniciativas."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    iniciativas = list(iniciativas)
    resumen = resumen_informe(iniciativas)

    salida = io.BytesIO()
    documento = SimpleDocTemplate(
        salida,
        pagesize=landscape(A4),
        leftMargin=24,
        rightMargin=24,
        topMargin=24,
        bottomMargin=24,
        title="Informe de iniciativas — GENNOVA UFPS",
    )

    estilos = getSampleStyleSheet()
    rojo_ufps = colors.HexColor("#C81E1E")
    borde = colors.HexColor("#CBD5E1")
    fondo_alterno = colors.HexColor("#F8FAFC")
    fondo_resumen = colors.HexColor("#F1F5F9")

    estilo_titulo = ParagraphStyle(
        "InformeTitulo",
        parent=estilos["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=14,
        leading=18,
        textColor=rojo_ufps,
        spaceAfter=4,
    )
    estilo_meta = ParagraphStyle(
        "InformeMeta",
        parent=estilos["Normal"],
        fontName="Helvetica",
        fontSize=8.5,
        leading=11,
        textColor=colors.HexColor("#334155"),
        spaceAfter=2,
    )
    estilo_seccion = ParagraphStyle(
        "InformeSeccion",
        parent=estilos["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=10,
        leading=13,
        textColor=colors.HexColor("#0F172A"),
        spaceBefore=6,
        spaceAfter=4,
    )
    estilo_encabezado = ParagraphStyle(
        "InformeEncabezado",
        parent=estilos["Normal"],
        fontName="Helvetica-Bold",
        fontSize=7,
        leading=8.5,
        textColor=colors.white,
    )
    estilo_celda = ParagraphStyle(
        "InformeCelda",
        parent=estilos["Normal"],
        fontName="Helvetica",
        fontSize=6.8,
        leading=8.5,
        textColor=colors.HexColor("#0F172A"),
    )

    def _p(texto, estilo=estilo_celda):
        seguro = escape(str(texto or "")).replace("\n", "<br/>")
        return Paragraph(seguro, estilo)

    elementos = [
        _p("Informe de iniciativas — GENNOVA UFPS", estilo_titulo),
        _p(f"Generado: {timezone.localtime().strftime('%Y-%m-%d %H:%M')}", estilo_meta),
        _p(f"Filtros: {filtros_aplicados or 'Sin filtros (todas las iniciativas)'}", estilo_meta),
        Spacer(1, 8),
        _p("Resumen ejecutivo", estilo_seccion),
    ]

    filas_resumen = [
        [_p("Indicador", estilo_encabezado), _p("Detalle", estilo_encabezado)],
        [_p("Total de iniciativas"), _p(resumen["total"])],
        [_p("Con proyecto"), _p(resumen["con_proyecto"])],
        [_p("Publicadas en el catálogo"), _p(resumen["publicadas_catalogo"])],
    ]
    for titulo, clave in (
        ("Por estado", "por_estado"),
        ("Por tipo", "por_tipo"),
        ("Por origen académico", "por_origen"),
        ("Por nivel de madurez", "por_madurez"),
    ):
        items = resumen[clave]
        if items:
            detalle = "; ".join(f"{item['etiqueta']}: {item['total']}" for item in items)
            filas_resumen.append([_p(titulo), _p(detalle)])

    tabla_resumen = Table(filas_resumen, colWidths=[180, 614])
    tabla_resumen.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), rojo_ufps),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, fondo_resumen]),
                ("GRID", (0, 0), (-1, -1), 0.5, borde),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elementos.extend([tabla_resumen, Spacer(1, 10), _p("Detalle de iniciativas", estilo_seccion)])

    if not iniciativas:
        elementos.append(_p("No hay iniciativas que coincidan con los filtros aplicados.", estilo_meta))
    else:
        encabezados = [
            "Radicado",
            "Iniciativa",
            "Tipo",
            "Origen académico",
            "Convocatoria",
            "Estado",
            "Postulación",
            "Postulante",
            "Equipo",
            "Tutor",
            "Madurez",
            "Catálogo",
        ]
        # Ancho útil de A4 horizontal con márgenes de 24 pt: 842 - 48 = 794 pt
        anchos = [74, 105, 58, 82, 72, 50, 54, 84, 68, 60, 55, 32]
        filas_tabla = [[_p(col, estilo_encabezado) for col in encabezados]]

        for iniciativa in iniciativas:
            equipo = getattr(iniciativa, "equipo", None)
            proyecto = _proyecto_vigente(iniciativa)
            tutor = proyecto.tutor if proyecto else None
            fecha = timezone.localtime(iniciativa.fecha_postulacion) if iniciativa.fecha_postulacion else None

            nombre_txt = iniciativa.nombre
            if iniciativa.sector_tecnologico:
                nombre_txt = f"{nombre_txt}\nSector: {iniciativa.sector_tecnologico}"

            origen_txt = iniciativa.get_origen_academico_display()
            if iniciativa.detalle_origen:
                origen_txt = f"{origen_txt}\n{iniciativa.detalle_origen}"

            postulante_nombre = iniciativa.usuario.nombre if iniciativa.usuario else ""
            postulante_correo = iniciativa.usuario.correo if iniciativa.usuario else ""
            postulante_txt = f"{postulante_nombre}\n{postulante_correo}".strip()

            equipo_txt = (
                f"{equipo.nombre_equipo}\n({len(equipo.miembros.all())} int.)"
                if equipo
                else ""
            )

            filas_tabla.append(
                [
                    _p(radicado(iniciativa)),
                    _p(nombre_txt),
                    _p(iniciativa.get_tipo_display()),
                    _p(origen_txt),
                    _p(iniciativa.convocatoria.nombre if iniciativa.convocatoria else ""),
                    _p(iniciativa.get_estado_display()),
                    _p(fecha.strftime("%Y-%m-%d %H:%M") if fecha else ""),
                    _p(postulante_txt),
                    _p(equipo_txt),
                    _p(tutor.usuario.nombre if tutor and tutor.usuario else ""),
                    _p(etiqueta_madurez(nivel_madurez(iniciativa))),
                    _p("Sí" if esta_publicada(iniciativa) else "No"),
                ]
            )

        tabla = Table(filas_tabla, colWidths=anchos, repeatRows=1)
        tabla.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), rojo_ufps),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, fondo_alterno]),
                    ("GRID", (0, 0), (-1, -1), 0.4, borde),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ("LEFTPADDING", (0, 0), (-1, -1), 4),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        elementos.append(tabla)

    documento.build(elementos)
    return salida.getvalue()


def describir_filtros(params):
    """Texto legible de los filtros aplicados, para la hoja de resumen."""
    nombres = {"estado": "Estado", "tipo": "Tipo", "origen": "Origen", "convocatoria": "Convocatoria",
               "desde": "Desde", "hasta": "Hasta", "catalogo": "Catálogo"}
    return "; ".join(f"{etiqueta}: {params.get(clave)}" for clave, etiqueta in nombres.items() if params.get(clave))
