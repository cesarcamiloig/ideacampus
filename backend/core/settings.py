import os
import sys
from pathlib import Path
from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

try:
    import dj_database_url
except ImportError:
    dj_database_url = None

BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / '../.env')
load_dotenv()

# DEBUG apagado por defecto: en desarrollo se enciende con DJANGO_DEBUG=True en el .env
DEBUG = os.getenv('DJANGO_DEBUG', 'False').lower() in ('true', '1', 'yes')
TESTING = 'test' in sys.argv


def secreto(nombre, respaldo_desarrollo):
    """
    Lee un secreto del entorno. En desarrollo (DEBUG) o pruebas (TESTING) hay un respaldo para
    poder arrancar sin configurarlo; en producción es obligatorio, para no usar nunca un valor
    publicado en el repo.
    """
    valor = os.getenv(nombre)
    if valor:
        return valor
    if DEBUG or TESTING:
        return respaldo_desarrollo
    raise ImproperlyConfigured(
        f"Falta la variable de entorno {nombre}. En producción es obligatoria "
        "(genera un valor largo y aleatorio y configúralo en el servidor)."
    )


SECRET_KEY = secreto('DJANGO_SECRET_KEY', 'solo-desarrollo-django-secret-key-no-usar-en-produccion')

ALLOWED_HOSTS = [
    host.strip()
    for host in os.getenv('DJANGO_ALLOWED_HOSTS', 'localhost,127.0.0.1,testserver,backend,.onrender.com').split(',')
    if host.strip()
]
if '*' not in ALLOWED_HOSTS:
    for default_h in ['.onrender.com', 'ideacampus-backend.onrender.com']:
        if default_h not in ALLOWED_HOSTS:
            ALLOWED_HOSTS.append(default_h)


INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'gestion_administrativa',
    'gestion_acompaniamiento',
    'gestion_convocatorias',
    'gestion_emprendimiento_2',
    'gestion_evaluacion',
    'gestion_evidencia',
    'gestion_analitica',
    'gestion_catalogo',
    'django.contrib.sites',
    'allauth',
    'allauth.account',
    'allauth.socialaccount',
    'allauth.socialaccount.providers.google',
    'rest_framework',
    'rest_framework.authtoken',
    'dj_rest_auth',
    'dj_rest_auth.registration',
    'corsheaders',
]

MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

AUTHENTICATION_BACKENDS = [
    'django.contrib.auth.backends.ModelBackend',
    'allauth.account.auth_backends.AuthenticationBackend',
]

# INICIO DE CONFIGURACION PARA GOOGLE LOGIN
SOCIALACCOUNT_PROVIDERS = {
    'google': {
        'APP': {
            'client_id': os.getenv("GOOGLE_CLIENT_ID"),
            'secret': os.getenv("GOOGLE_CLIENT_SECRET"),
            'key': ''
        },
        'SCOPE': ['profile', 'email'],
    }
}

# JWT SETTINGS
JWT_SECRET = secreto("JWT_KEY", "solo-desarrollo-jwt-secret-key-no-usar-en-produccion")
JWT_ALGORITHM = "HS256"
JWT_EXP_DELTA_HOURS = 24

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'gestion_administrativa.authentication.JWTAuthentication',
    ],
}

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
    'allauth.account.middleware.AccountMiddleware',
    'gestion_emprendimiento_2.middleware.PeticionActualMiddleware',
]

ROOT_URLCONF = 'core.urls'

# Configuración de CORS y CSRF
CORS_ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        'CORS_ALLOWED_ORIGINS',
        'http://localhost:5173,http://localhost:5000,http://127.0.0.1:5173,http://127.0.0.1:5000'
    ).split(',')
    if origin.strip()
]

for default_frontend in ['https://ideacampus.pages.dev']:
    if default_frontend not in CORS_ALLOWED_ORIGINS:
        CORS_ALLOWED_ORIGINS.append(default_frontend)

CORS_ALLOWED_ORIGIN_REGEXES = [
    r"^https://.*\.pages\.dev$",
]

CORS_ALLOW_ALL_ORIGINS = os.getenv('CORS_ALLOW_ALL_ORIGINS', 'False').lower() in ('true', '1', 'yes')

# El frontend indica en cada petición el rol con el que está trabajando (ver JWTAuthentication)
from corsheaders.defaults import default_headers  # noqa: E402

CORS_ALLOW_HEADERS = (*default_headers, 'x-rol-activo')

CSRF_TRUSTED_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        'CSRF_TRUSTED_ORIGINS',
        'http://localhost:5173,http://localhost:5000,http://127.0.0.1:5173,http://127.0.0.1:5000'
    ).split(',')
    if origin.strip()
]

for default_csrf in ['https://ideacampus.pages.dev', 'https://*.pages.dev']:
    if default_csrf not in CSRF_TRUSTED_ORIGINS:
        CSRF_TRUSTED_ORIGINS.append(default_csrf)

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'core.wsgi.application'


# Database
# https://docs.djangoproject.com/en/6.1/ref/settings/#databases

# Compatibilidad con TiDB Cloud Serverless (MySQL 8.0.11+)
try:
    from django.db.backends.mysql.features import DatabaseFeatures
    from django.db.backends.mysql.schema import DatabaseSchemaEditor

    DatabaseFeatures.minimum_database_version = (8, 0, 11)

    # 1. En TiDB, agregar columna y FK en la misma sentencia falla con error 1072.
    # Desactivar inline FK hace que Django agregue primero la columna y luego la FK en pasos separados.
    DatabaseSchemaEditor.sql_create_column_inline_fk = None

    # 2. CREATE TABLE IF NOT EXISTS para resiliencia ante migraciones interrumpidas
    DatabaseSchemaEditor.sql_create_table = "CREATE TABLE IF NOT EXISTS %(table)s (%(definition)s)"

    # 3. En TiDB (< 8.0.13), las columnas BLOB, TEXT y JSON no soportan expresiones DEFAULT ('{}').
    # Omitir DEFAULT inline en tipos limitados y aplicar el valor por defecto mediante UPDATE.
    DatabaseSchemaEditor.skip_default = DatabaseSchemaEditor._is_limited_data_type

    # 4. En TiDB, agregar columna con restriccion UNIQUE en ALTER TABLE falla con error 8200.
    # Desacoplar UNIQUE para que Django cree la columna primero y el UNIQUE KEY despues.
    _orig_add_field = DatabaseSchemaEditor.add_field

    def _tidb_add_field(self, model, field):
        orig_unique = getattr(field, 'unique', False)
        if orig_unique:
            field.unique = False
            try:
                _orig_add_field(self, model, field)
            finally:
                field.unique = orig_unique
            stmt = self._create_unique_sql(model, [field])
            if stmt:
                self.deferred_sql.append(stmt)
        else:
            _orig_add_field(self, model, field)

    DatabaseSchemaEditor.add_field = _tidb_add_field

    # 5. Idempotencia DDL ante reintentos de migraciones y conversiones restringidas en TiDB
    _orig_execute = DatabaseSchemaEditor.execute

    def _tidb_execute(self, sql, params=()):
        try:
            return _orig_execute(self, sql, params)
        except Exception as e:
            # 1050: Table already exists
            # 1060: Duplicate column name
            # 1061: Duplicate key name
            # 1068: Multiple primary key defined
            # 1826: Duplicate foreign key constraint name
            # 8200: Unsupported modify column (ej. longtext -> json en TiDB)
            args = getattr(e, 'args', None)
            code = args[0] if (args and len(args) > 0 and isinstance(args[0], int)) else None
            msg = str(e).lower()
            if (
                code in (1050, 1060, 1061, 1068, 1826)
                or (code == 8200 and 'unsupported modify column' in msg)
                or 'already exists' in msg
                or 'duplicate column' in msg
                or 'duplicate key' in msg
            ):
                return None
            raise

    DatabaseSchemaEditor.execute = _tidb_execute
except Exception:
    pass

DATABASE_URL = os.getenv('DATABASE_URL', '').strip()
db_host = os.getenv('DB_HOST', '').strip()
db_ssl = os.getenv('DB_SSL', '').lower() in ('true', '1', 'yes')

db_options = {}
if db_ssl or 'tidbcloud.com' in db_host or 'tidbcloud.com' in DATABASE_URL:
    db_options['ssl_mode'] = 'REQUIRED'

if DATABASE_URL and dj_database_url:
    DATABASES = {
        'default': dj_database_url.config(default=DATABASE_URL)
    }
    if db_options:
        DATABASES['default'].setdefault('OPTIONS', {}).update(db_options)
else:
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.mysql',
            'NAME': os.getenv('DB_NAME'),
            'USER': os.getenv('DB_USER'),
            'PASSWORD': os.getenv('DB_PASSWORD'),
            'HOST': db_host,
            'PORT': os.getenv('DB_PORT', '3306'),
            'OPTIONS': db_options,
        }
    }
if TESTING:
    DATABASES['default'] = {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': ':memory:',
    }
elif not db_host or 'ingresa_aqui' in db_host or 'placeholder' in db_host:
    DATABASES['default'] = {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': BASE_DIR / 'db.sqlite3',
    }


# Password validation
# https://docs.djangoproject.com/en/6.1/ref/settings/#auth-password-validators

AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]


# Internationalization
# https://docs.djangoproject.com/en/6.1/topics/i18n/

LANGUAGE_CODE = 'en-us'

TIME_ZONE = 'UTC'

USE_I18N = True

USE_TZ = True


# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/6.1/howto/static-files/

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
os.makedirs(STATIC_ROOT, exist_ok=True)
STATICFILES_STORAGE = 'whitenoise.storage.CompressedManifestStaticFilesStorage'
WHITENOISE_USE_FINDERS = True

# Silenciar advertencia W036 de django-allauth en motores MySQL/TiDB (restricciones unicas condicionales)
SILENCED_SYSTEM_CHECKS = ['models.W036']

SITE_ID = 1

# Email
# https://docs.djangoproject.com/en/6.1/topics/email/#topic-email-configuration

MAILERS = {
    'default': {
        'BACKEND': 'django.core.mail.backends.console.EmailBackend',
    },
}

MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

""" urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('gestion_administrativa.urls')),
] """


# ---------------------------------------------------------------------------
# Seguridad en producción (DEBUG apagado): solo HTTPS y cookies seguras
# ---------------------------------------------------------------------------
if not DEBUG and not TESTING:
    # Render (y otros) terminan el HTTPS en un proxy y avisan con X-Forwarded-Proto
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SECURE_SSL_REDIRECT = os.getenv('DJANGO_SECURE_SSL_REDIRECT', 'True').lower() in ('true', '1', 'yes')
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    # HSTS obliga a los navegadores a usar siempre HTTPS. Se activa a propósito con
    # DJANGO_HSTS_SECONDS (p. ej. 3600 para probar y luego 31536000), porque no se puede deshacer
    # fácilmente en los navegadores que ya lo recibieron.
    SECURE_HSTS_SECONDS = int(os.getenv('DJANGO_HSTS_SECONDS', '0'))
