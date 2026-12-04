# Despliegue en Render (Hoppscotch CE, login solo por correo)

Arquitectura: un único **Web Service** en Render con la imagen oficial AIO
`hoppscotch/hoppscotch` (app + admin + backend detrás de Caddy, en un solo dominio)
y **PostgreSQL en Neon (plan Free)**. Definido en [`render.yaml`](./render.yaml); el arranque está en
[`render/start.sh`](./render/start.sh), empaquetado sobre la imagen oficial por [`render/Dockerfile`](./render/Dockerfile).

| Ruta        | Servicio                  |
|-------------|---------------------------|
| `/`         | App de Hoppscotch         |
| `/admin`    | Panel de administración   |
| `/backend`  | API REST / GraphQL / WS   |

## Coste

| Pieza            | Opción elegida                | Coste    | Límites relevantes |
|------------------|-------------------------------|----------|--------------------|
| Base de datos    | Neon Free                     | 0 €      | 1 GB por proyecto, 100 CU-h/mes, se suspende a los 5 min sin uso (arranca en ~1 s). No caduca. |
| Web Service      | Render `free`                 | 0 €      | 512 MB RAM, se duerme a los 15 min sin tráfico (~1 min en despertar), 750 h/mes, **SMTP en 25/465/587 bloqueado**. |
| Correo (SMTP)    | Brevo Free, puerto **2525**   | 0 €      | 300 correos/día. |

Por qué Neon y no otra:
- **Render Postgres Free caduca a los 30 días** (se borra tras 14 días de gracia). Inútil para algo persistente.
- **Supabase Free** pausa el proyecto tras 7 días sin actividad y su conexión directa es solo IPv6 (hay que usar su pooler). Más fricción con Prisma.
- **Neon Free** no caduca, Prisma `migrate deploy` funciona con la conexión directa, y hay región Frankfurt (misma zona que el servicio de Render).

Probado en local: `render/Dockerfile` (imagen `2026.11.1`) + Postgres 16, límite de 512 MB:
migraciones aplicadas, `/`, `/admin` y `/backend/ping` responden 200, consumo ~340-400 MB.

Para que no se duerma: cambiar `plan: free` a `0.5c-512mb` (de pago). Con el plan de pago
el bloqueo SMTP desaparece, pero el puerto 2525 sigue funcionando igual.

## Variables de entorno

| Variable              | Obligatoria | Valor |
|-----------------------|-------------|-------|
| `DATABASE_URL`        | Sí          | Cadena **directa** de Neon (host sin `-pooler`), terminada en `?sslmode=require`. Ej.: `postgresql://user:pass@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require` |
| `DATA_ENCRYPTION_KEY` | Sí          | **Exactamente 32 caracteres**. `openssl rand -hex 16`. No la cambies nunca: cifra secretos guardados en la BD (SMTP, JWT). |
| `APP_URL`             | No          | Solo con dominio propio (`https://hoppscotch.midominio.com`). Vacío = URL `*.onrender.com`. |
| `TRUST_PROXY`         | Fijada      | `true` (Render va detrás de proxy). |
| `PROXY_APP_URL`       | Fijada      | `https://proxy.hoppscotch.io`. |
| `NODE_OPTIONS`        | Fijada      | `--max-old-space-size=320` para caber en 512 MB. |
| `PRISMA_TX_TIMEOUT_MS`| No          | Límite de las transacciones de la BD en ms. Por defecto `60000` (la imagen oficial trae `10000`, parcheado en `render/Dockerfile`). |

No hace falta definir `VITE_*`, `WHITELISTED_ORIGINS` ni `ENABLE_SUBPATH_BASED_ACCESS`:
`render/start.sh` las calcula a partir de `APP_URL` o de `RENDER_EXTERNAL_URL` (que Render inyecta).

**JWT / sesión / proveedores de login / SMTP no son variables de entorno** en esta versión.
Los secretos JWT y de sesión se generan solos en el primer arranque y se guardan cifrados en la BD.
SMTP y el método de login se configuran en el onboarding de `/admin` (paso 4).

## Pasos

### 1. Neon
1. Crear cuenta en <https://neon.com> → **New project** → región **AWS Europe Central 1 (Frankfurt)**, Postgres 16 o 17.
2. **Connect** → desmarcar **Connection pooling** → copiar la cadena. Es tu `DATABASE_URL`.

### 2. Brevo (SMTP)
1. Cuenta en <https://www.brevo.com>. Verificar el remitente (o el dominio) en **Senders, Domains & Dedicated IPs**.
2. **SMTP & API** → **SMTP** → generar una clave SMTP. Anotar: servidor `smtp-relay.brevo.com`, puerto `2525`, login (tipo `xxxx@smtp-brevo.com`) y la clave.

### 3. Render
1. <https://dashboard.render.com> → **New** → **Blueprint** → conectar `josjimnzj/hoppscotch` y la rama con este `render.yaml`.
2. Rellenar `DATABASE_URL` y `DATA_ENCRYPTION_KEY` (y `APP_URL` solo si hay dominio propio) → **Apply**.
3. Esperar el deploy. En los logs del primer arranque verás `Stopping app in 5 seconds...`: es normal,
   el backend se reinicia una vez tras inicializar la configuración y `start.sh` lo relanza solo.

### 4. Onboarding (solo correo)
1. Abrir `https://<servicio>.onrender.com/admin` → **Start Onboarding**.
2. Método de autenticación: marcar **solo Email**. No configurar Google, GitHub ni Microsoft.
3. SMTP (configuración personalizada):
   - Host `smtp-relay.brevo.com`, puerto `2525`, secure `false` (STARTTLS).
   - Usuario y contraseña: los de Brevo.
   - Remitente (`From`): el email verificado en Brevo.
4. Guardar. El backend se reinicia (unos segundos).
5. Entrar en `/admin` con tu correo → llega el magic link. **El primer usuario que entra al admin queda como administrador.**
6. Desde `/admin` → Users se puede invitar a más usuarios por correo.

### Frontend propio (cambios en la app web)
Render no puede compilar el monorepo (512 MB). El workflow
[`build-web-overlay.yml`](./.github/workflows/build-web-overlay.yml) compila solo el
frontend web (etapa `fe_builder` de `prod.Dockerfile`) en cada push a `main` que toque
`packages/hoppscotch-common`, `hoppscotch-selfhost-web` u otras dependencias del frontend,
lo publica como `ghcr.io/josjimnzj/hoppscotch-web:<sha>` y hace un commit que cambia la
línea `FROM ... AS web` de `render/Dockerfile`. Ese commit dispara el despliegue en Render,
que solo copia los estáticos sobre la imagen oficial. Backend y admin siguen siendo los oficiales.

La imagen incluye también el `webapp-server` de este repo, que sirve el frontend a la app
de escritorio. La app de escritorio solo vuelve a descargar el frontend cuando cambia la
versión del bundle; la oficial es fija (`2026.11.1`), así que este informa
`2026.11.1-<hash del contenido>` y cada despliegue llega también al escritorio la próxima
vez que se abre o se reconecta a la instancia.

### Estado del servidor en la barra inferior
La barra inferior muestra si el backend responde (`/backend/health`, que también hace ping a
la BD): verde *Servidor en línea*, amarillo *Base de datos caída*, rojo *Servidor caído*
(dormido, arrancando o caído). Comprueba cada 60 s si está en línea y cada 15 s si no,
solo con la ventana visible. Un clic comprueba al momento y despierta un servicio dormido.
Mientras la app está abierta y visible, estas comprobaciones mantienen despiertos Render y
Neon (cuentan horas de cómputo).

Una sola vez, tras la primera ejecución: en GitHub, *Packages → hoppscotch-web →
Package settings → Change visibility → Public*, para que Render descargue la imagen sin
credenciales (solo contiene HTML/JS estáticos). También se puede lanzar a mano desde
*Actions → Build web overlay for Render → Run workflow*.

### Actualizar de versión
Cambiar la etiqueta de los dos `FROM hoppscotch/hoppscotch:...` en `render/Dockerfile`
(p. ej. `2026.12.0`), traer a este repo el código de esa misma versión y hacer merge: el
frontend propio debe ser de la misma versión que el backend oficial.
Las migraciones se aplican solas en el arranque.

### Problemas típicos
- **Importar una colección falla con `team_coll/creation_failed`** y en los logs sale `P2003 Foreign key constraint violated` (`TeamRequest_collectionID_fkey` o `TeamCollection_parentID_fkey`): la transacción superó su límite de tiempo por la latencia con la BD. `render/Dockerfile` sube el límite a 60 s; si aún falla, subir `PRISMA_TX_TIMEOUT_MS` o poner Neon en la misma región que Render (Frankfurt).
- **`sh: set -e; ...: not found` (exit 127)**: servicio creado con la versión anterior del blueprint (`runtime: image` + `dockerCommand`). Si el Blueprint no consigue pasar el servicio a `runtime: docker`, borrar el servicio y volver a aplicar el Blueprint.
- **No llega el correo**: puerto distinto de 2525 en plan free (bloqueado por Render), o remitente no verificado en Brevo.
- **`ENV_INVALID_DATA_ENCRYPTION_KEY`**: la clave no tiene 32 caracteres.
- **Migración falla con timeout / advisory lock**: estás usando la URL con `-pooler`; usa la directa.
- **Primer acceso muy lento**: el servicio free estaba dormido (~1 min) y Neon despierta (~1 s). Normal.
- **Dominio propio**: añadirlo en Render → Settings → Custom Domains y poner `APP_URL` con `https://`. Redeploy.
