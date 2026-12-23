# WTEU_G7_Gervasoni — Web Town Estilo Urbano

E-commerce de indumentaria personalizada con estampado DTF.  
**Trabajo Práctico Final · PP3 · Analista de Sistemas · IES · Ciclo 2026**

---

## Stack tecnológico

| Capa | Tecnología |
|---|---|
| Backend | Node.js 20 + Express (JS puro) |
| Base de datos | PostgreSQL 16 (pool `pg`, SQL crudo) |
| Autenticación | JWT en cookie `httpOnly` (`sameSite: 'none'`, `secure: true`) |
| Contraseñas | bcrypt |
| Frontend | HTML + CSS + JS vanilla (sin frameworks ni bundlers) |
| Infra local | Docker Compose (`db` + `api`) |
| Infra producción | Vercel (web + API) + Neon (PostgreSQL) + Cloudinary (imágenes) |

---

## Comandos de trabajo diario

> **Requisito previo:** tener Docker Desktop corriendo.

### Atajos recomendados (vía npm)

```bash
npm run dev      # Levanta el entorno y muestra logs en vivo
npm run stop     # Apaga el entorno
npm run restart  # Reinicia de cero (útil si hay cambios grandes o fallos)
```

### Comandos manuales (Docker Compose puro)

```bash
# 1) Levantá el entorno (primera vez o después de un reinicio)
docker compose up -d

# 2) Ver logs de la API en tiempo real (nodemon recarga automáticamente)
docker compose logs -f api

# 3) Apagar todo (los datos de Postgres persisten en el volumen wteu_pgdata)
docker compose down

# 4) Apagar Y borrar los datos de la base (reinicio limpio)
docker compose down -v && docker compose up -d
```

---

## Configuración inicial

1. Copiá `.env.example` a `.env` y completá los valores:
   ```bash
   copy .env.example .env
   ```
2. Completá al menos:
   - `DB_USER`, `DB_PASSWORD`, `DB_NAME` (puede ser cualquier valor para local)
   - `JWT_SECRET` (cadena larga y aleatoria)
3. Levantá con `docker compose up -d`.

---

## Migración de producción: Railway → Neon + Vercel

El frontend y Express se despliegan juntos en Vercel; no hace falta un servicio
separado en Render. Neon aloja PostgreSQL y Cloudinary conserva las imágenes
subidas desde el panel, que no deben guardarse en el disco efímero de Vercel.

> El despliegue está pensado para planes gratuitos, si están disponibles para tu
> cuenta y uso. Las cuotas y condiciones pueden cambiar; confirmá precios durante
> el alta. Ningún proveedor garantiza gratuidad indefinida.

### 1. Crear las cuentas y guardar las credenciales de forma segura

- En Neon, crear un proyecto PostgreSQL y copiar por separado la conexión pooled
  (para Vercel) y la conexión directa (solo para restaurar el backup).
- En Cloudinary, crear una cuenta y guardar `Cloud name`, `API Key` y `API Secret`.
- No subir estas credenciales al repositorio ni enviarlas por chat. Se ingresan
  directamente en los paneles del proveedor.

### 2. Copiar Railway a Neon sin apagar Railway

Instalar/usar las herramientas cliente `pg_dump` y `pg_restore` (no hace falta
instalar ni ejecutar otro servidor PostgreSQL). En PowerShell, definir las URLs
de conexión en la terminal y hacer el backup/restauración:

```powershell
$env:RAILWAY_DATABASE_URL = Read-Host "URL pública de PostgreSQL en Railway"
$env:NEON_DIRECT_URL = Read-Host "URL directa de PostgreSQL en Neon"
pg_dump --format=custom --no-owner --no-acl --dbname="$env:RAILWAY_DATABASE_URL" --file="wteu-railway.dump"
pg_restore --no-owner --no-acl --dbname="$env:NEON_DIRECT_URL" "wteu-railway.dump"
```

La URL de Railway debe ser accesible desde la computadora; la URL privada
interna de Railway no sirve fuera de su red. Para Neon, usar la conexión directa
en `pg_restore`, no la pooled. No borrar Railway: primero comparar tablas,
usuarios, productos y pedidos en Neon.

Después de restaurar, ejecutar el contenido de
`db/migrations/005_product_images_cloudinary.sql` en el SQL Editor de Neon.
Esta migración añade el identificador que permite borrar correctamente las
nuevas imágenes de Cloudinary. En la base local de Docker también hay que
aplicarla una vez si ya existía antes de este cambio:

```bash
Get-Content -Raw .\db\migrations\005_product_images_cloudinary.sql | docker exec -i wteu_db psql -U usuario_db -d nombre_db
```

### 3. Desplegar en Vercel

Importar este repositorio en Vercel, usar la raíz del proyecto y la configuración
automática de Node. En **Settings → Environment Variables**, agregar:

| Variable | Valor |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Connection string **pooled** de Neon |
| `JWT_SECRET` | Secreto largo, único y aleatorio |
| `CLOUDINARY_CLOUD_NAME` | Cloud name de Cloudinary |
| `CLOUDINARY_API_KEY` | API Key de Cloudinary |
| `CLOUDINARY_API_SECRET` | API Secret de Cloudinary |
| `CORS_ORIGINS` | Dominio de producción de Vercel, sin `/` final (ej. `https://wteu.vercel.app`) |
| `MP_ACCESS_TOKEN` / `MP_PUBLIC_KEY` | Credenciales de MercadoPago existentes |
| `MP_WEBHOOK_SECRET` | Clave secreta del webhook, del panel de MercadoPago |
| `MP_ENV` | `production` para cobrar de verdad |
| `MP_BACK_URL_BASE` | URL pública final de Vercel |

No configurar `DB_HOST`, `DB_USER`, `DB_PASSWORD` ni `DB_NAME` en producción si
se usa `DATABASE_URL`. Primero se puede desplegar para obtener el dominio final;
después definir `CORS_ORIGINS` con ese origen exacto y hacer redeploy. La API
debe responder `{"status":"ok"}` en `/api/health`.

### 4. Comprobar y cambiar el tráfico

Probar login, cierre de sesión, catálogo, creación de pedido, panel admin,
pagos e imágenes antes de dar de baja Railway. Las imágenes antiguas cuyo URL
sea `/uploads/...` deben volver a subirse desde el panel admin: cargar primero
la copia nueva (queda en Cloudinary) y luego borrar la imagen anterior. Mantener
Railway activo hasta validar también esos productos y el historial de pedidos.

El archivo `wteu-railway.dump` contiene datos personales; guardarlo de forma
segura, no subirlo a GitHub y eliminarlo del equipo después de verificar la
migración.
Cloudinary acepta imágenes JPEG, PNG y WebP de hasta 4 MiB por archivo.

---

## Verificar que las tablas se crearon correctamente

```bash
# Conectarse al contenedor de Postgres
docker exec -it wteu_db psql -U <DB_USER> -d <DB_NAME>

# Dentro de psql, listar tablas:
\dt

# Deberías ver: usuarios, clientes, productos, producto_variantes,
#               producto_imagenes, pedidos, pedido_items,
#               solicitudes_cancelacion, pagos
```

---

## Estructura del proyecto

```
WTEU_G7_Gervasoni/
├── docker-compose.yml        ← orquestación de servicios db + api
├── Dockerfile                ← imagen del servicio api
├── app.js                    ← composition root (Express)
├── package.json
├── .env.example              ← variables necesarias (sin valores)
├── .gitignore
│
├── config/
│   ├── db.js                 ← pool de PostgreSQL (lee variables de entorno)
│   └── config.js             ← switcher window.API_URL para el frontend
│
├── db/
│   ├── init.sql              ← esquema inicial (9 tablas)
│   └── migrations/           ← scripts de cambios futuros (002_xxx.sql, ...)
│
├── Seguridad/                ← CU-001 a CU-003 y CU-036
├── api/                      ← función Express de Vercel
├── Clientes/                 ← CU-004 a CU-008
├── Pedidos/                  ← CU-009 a CU-019, CU-032, CU-033 y CU-035
├── Cancelacion/              ← CU-020 a CU-022
├── Pagos/                    ← CU-023 a CU-026, CU-034, CU-037 y CU-038
└── Dashboard/                ← CU-027 a CU-031
```

---

## Endpoints de verificación

- `GET http://localhost:3000/api/health` → `{ "status": "ok", ... }`

---

## Flujo de desarrollo recomendado

1. `docker compose up -d` una vez al empezar a trabajar.
2. Abrir una terminal separada con `docker compose logs -f api` para ver errores en vivo.
3. Implementar módulo por módulo siguiendo el orden del documento:  
   **Seguridad → Clientes → Pedidos → Cancelación → Pagos → Dashboard**
4. Al terminar: `docker compose down`.

> Para migraciones de tablas, agregar script en `db/migrations/` — no editar `init.sql`
> si ya hay datos en el volumen.
