# CreatorBrain

**CreatorBrain** es una aplicación web para que creadores de contenido organicen su proceso creativo en un solo espacio: objetivos SMART, Punch Cards con pasos personalizados, banco de hooks y Candy Jar, calendario editorial, lluvia de ideas con tablero de corcho, perfil/ID Card, notificaciones y un Newsletter de tendencias internacionales.

La aplicación busca reducir la dispersión de herramientas y convertir las ideas en acciones medibles. En el modo multiusuario, cada cuenta trabaja con sus propios datos y los hooks solo se comparten con la comunidad cuando su autora o autor elige publicarlos.

## Tecnologías y librerías

- **HTML5:** estructura semántica de las vistas y formularios.
- **CSS3:** identidad visual adaptable, tarjetas editoriales, cuadrículas y navegación responsive.
- **JavaScript (ES Modules):** lógica del navegador, validaciones, navegación y comunicación con el servidor.
- **Node.js 20 o superior:** servidor HTTP nativo y ejecución local.
- **Supabase Auth:** registro, inicio/cierre de sesión, recuperación y verificación de sesiones.
- **Supabase PostgreSQL + PostgREST:** persistencia de perfiles, objetivos, pasos, hooks, calendario, ideas y notificaciones, protegida mediante Row Level Security (RLS).
- **Supabase Storage:** fotografías privadas del ID Card.
- **Google News RSS:** fuente externa para titulares recientes del Newsletter.
- **OpenAI API (opcional):** clasificación y síntesis de titulares RSS. El asistente conversacional fue retirado del producto.
- **Node.js `node:test`:** pruebas automatizadas. El proyecto no utiliza un framework de frontend ni dependencias de ejecución externas.

## Estructura del repositorio

```text
CreatorBrain/
├── data/
│   ├── db.json                 # Datos del modo local/respaldo (no es la BD multiusuario)
│   └── db.seed.json            # Datos iniciales del modo local
├── docs/                       # Guías de migración y cambios por etapa
├── lib/
│   ├── db.js                   # Lectura y escritura serializada del JSON local
│   ├── goal-steps.js           # Validación del plan de pasos de una Punch Card
│   ├── recomendaciones.js      # Cálculos heredados de avance y reglas de recomendación
│   ├── supabase-api.js         # Operaciones de los módulos sobre Supabase
│   ├── supabase-auth.js        # Cliente HTTP de Supabase Auth
│   ├── supabase-rest.js        # Cliente PostgREST y Storage
│   ├── supabase-url.js         # Normalización/validación de URL del proyecto
│   └── validaciones.js         # Validaciones compartidas de formularios y API
├── public/
│   ├── assets/                 # Frasco, tablero de corcho y logotipo
│   ├── css/styles.css          # Estilos de la aplicación
│   ├── js/                     # Navegación, autenticación, API y vistas
│   ├── auth-callback.html      # Retorno de confirmación/recuperación de Auth
│   └── index.html              # Punto de entrada de la interfaz
├── scripts/
│   ├── check-project.js        # Verificación sintáctica de JavaScript
│   ├── migrate-json-to-supabase.js # Importador legado (vista previa por defecto)
│   └── reset-db.js             # Restablecimiento del JSON local
├── supabase/                   # Migraciones SQL 001–007 y guías
├── test/                       # Pruebas automatizadas con node:test
├── .env.example                # Plantilla de variables (sin secretos)
├── .gitignore                  # Excluye .env, temporales y dependencias
├── package.json                # Scripts y requisito de Node
├── package-lock.json           # Bloqueo de dependencias
└── server.js                   # Servidor HTTP y rutas de aplicación/autenticación
```

## Instalación y configuración

### Requisitos

- Windows 10/11, macOS o Linux.
- Node.js 20 o superior.
- Un proyecto Supabase para el modo multiusuario.
- No es necesario entregar ni copiar una carpeta `node_modules`: el servidor utiliza módulos nativos de Node.js y no declara dependencias de ejecución externas.

### 1. Abrir el proyecto

Extrae el ZIP y abre en Visual Studio Code la carpeta interior que contiene directamente `server.js`, `package.json`, `lib/` y `public/`. La terminal debe estar ubicada en esa carpeta.

En Windows PowerShell, comprueba la raíz del proyecto:

```powershell
Test-Path .\lib\db.js
```

El resultado esperado es `True`.

### 2. Crear el archivo `.env`

Copia `.env.example` con el nombre `.env` en la raíz del proyecto y completa los valores del proyecto Supabase:

```dotenv
PORT=3000
SITE_URL=http://localhost:3000
SUPABASE_URL=https://TU-PROJECT-REF.supabase.co
SUPABASE_ANON_KEY=TU_PUBLISHABLE_KEY
CREATORBRAIN_DATA_BACKEND=supabase
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
```

- `SUPABASE_URL`: URL raíz del proyecto; no agregues `/rest/v1` ni `/auth/v1`.
- `SUPABASE_ANON_KEY`: Publishable key del proyecto. No uses la `service_role` en la aplicación.
- `CREATORBRAIN_DATA_BACKEND=supabase`: activa el backend multiusuario.
- `OPENAI_API_KEY`: opcional; solo habilita la clasificación/síntesis de noticias del Newsletter. No reactiva el asistente conversacional.

**Seguridad:** nunca compartas `.env`, no lo incluyas en ZIP ni lo subas a Git. El repositorio incluye `.gitignore` para excluirlo.

### 3. Configurar Supabase

En un proyecto Supabase nuevo, las migraciones deben ejecutarse una sola vez y en orden: `001` a `007`. En la instalación de CreatorBrain que ya tiene las siete migraciones aplicadas, no las vuelvas a ejecutar.

En Supabase → Authentication → URL Configuration, añade esta Redirect URL para desarrollo local:

```text
http://localhost:3000/auth-callback.html
```

Confirma que el proveedor de correo esté habilitado si el proyecto requiere verificación por email.

### 4. Iniciar la aplicación

Desde la raíz del proyecto:

```powershell
npm.cmd start
```

Abre `http://localhost:3000` e inicia sesión con la cuenta existente. Para detener el servidor, pulsa `Ctrl + C` en la terminal.

Si `CREATORBRAIN_DATA_BACKEND` no está configurado como `supabase`, la aplicación utiliza el modo JSON local de una sola cuenta y muestra **Modo local · 1 cuenta**. Ese modo es para pruebas locales, no para compartir cuentas.

## Publicación web en Render

El repositorio incluye `render.yaml` para desplegar CreatorBrain como Web Service de Node.js. Para el proceso paso a paso, las variables seguras, la configuración de Supabase Auth y las pruebas con dos cuentas, consulta [`docs/DESPLIEGUE_RENDER.md`](docs/DESPLIEGUE_RENDER.md).

En producción, el servidor exige `CREATORBRAIN_DATA_BACKEND=supabase`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` y un `SITE_URL` HTTPS. Para beta privada se configura `ALLOW_PUBLIC_SIGNUPS=false`; las personas se incorporan mediante invitaciones enviadas desde Supabase Dashboard. Si falta una variable crítica, el proceso se detiene en vez de iniciar accidentalmente en modo JSON local. El endpoint `/healthz` se utiliza para la comprobación de salud de Render.

## Guía rápida de uso

1. **Perfil e ID Card:** completa nombre, nicho, redes y frecuencia; sube una foto JPG, PNG o WebP de hasta 2 MB y guarda el perfil.
2. **Objetivos SMART:** crea un objetivo con meta, métrica, plazo y entre 3 y 12 pasos personalizados (uno por línea).
3. **Punch Cards:** consulta el progreso, completa la siguiente perforación circular o deshaz la última. Edita las descripciones de los pasos cuando lo necesites.
4. **Hooks / Candy Jar:** explora hooks, guarda tus favoritos en el frasco y decide si cada hook propio permanece privado o se publica en el banco comunitario.
5. **Calendario:** programa publicaciones, selecciona red/formato y vincula hooks. La lluvia de ideas vive como sección integrada en Calendario.
6. **Lluvia de ideas:** pega notas en el tablero de corcho, arrástralas y selecciona dos notas para conectarlas con un hilo rojo.
7. **Newsletter:** consulta titulares RSS por categorías. Si el proveedor RSS limita las peticiones o no responde, la aplicación informa que no hay noticias disponibles en vez de inventar titulares.
8. **Centro de notificaciones:** revisa avisos recientes desde Inicio o el panel de notificaciones.

## Verificación y pruebas

Comprobación sintáctica de todos los archivos JavaScript:

```powershell
npm.cmd run check
```

Pruebas automatizadas:

```powershell
npm.cmd test
```

Las pruebas verifican autenticación simulada, rutas, aislamiento por UUID, validación de formularios, planes de Punch Cards, cálculo de avance, persistencia de fotografía, layout y utilidades de Supabase. Son pruebas locales con proveedor simulado; no sustituyen una prueba de integración contra el proyecto Supabase real ni la prueba manual de dos cuentas distintas.

## Privacidad y límites

- En el modo Supabase, el servidor verifica la sesión y deriva el UUID de la persona usuaria; no confía en un `user_id` enviado por el navegador.
- Las tablas privadas usan RLS. Los hooks públicos se leen mediante las políticas comunitarias; los privados permanecen restringidos a su autora o autor.
- Las fotografías del ID Card se guardan en el bucket privado `profile-photos` y se muestran mediante URL firmada.
- `data/db.json` se conserva como respaldo del modo local. No es la base de datos multiusuario y no debe utilizarse para almacenar cuentas reales compartidas.
- El asistente conversacional de IA fue eliminado. Las tablas históricas de chat que puedan permanecer en el esquema Supabase no se utilizan desde la interfaz actual.
- El proyecto está preparado para desarrollo local y pruebas; antes de publicarlo en producción se recomienda configurar HTTPS, dominio y Redirect URLs de producción, revisar políticas RLS con dos cuentas reales y definir monitoreo/backups.
