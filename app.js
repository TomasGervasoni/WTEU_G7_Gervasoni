'use strict';

// =============================================================================
// app.js — Composition root de WTEU_G7_Gervasoni
// =============================================================================
// Este archivo monta todos los middlewares globales y registra los routers
// de cada módulo. NO contiene lógica de negocio ni queries SQL.
//
// Orden de montaje (AGENTS.md §5):
//   1. Middlewares globales (cookie-parser, cors, body-parser)
//   2. Rutas estáticas para servir los archivos de configuración del frontend
//   3. Routers de módulos (/api/v1/...)
//   4. Middleware de manejo de errores (siempre al final)
// =============================================================================

require('dotenv').config();

const express     = require('express');
const cookieParser = require('cookie-parser');
const cors        = require('cors');
const path        = require('path');

const app = express();

// ---------------------------------------------------------------------------
// CORS — producción sirve frontend y API desde el mismo origen.
// En desarrollo se aceptan los orígenes locales y el frontend estático.
// ---------------------------------------------------------------------------
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:5500,http://127.0.0.1:5500')
  .split(',')
  .map(o => o.trim());

app.use(cors({
  origin: function (origin, callback) {
    // Permitir peticiones sin origin (curl, Postman, mismo servidor)
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    callback(Object.assign(new Error(`CORS: origin "${origin}" no permitido`), { status: 403 }));
  },
  credentials: true,           // obligatorio para cookies httpOnly cross-domain
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// ---------------------------------------------------------------------------
// Body parsers y cookie parser
// ---------------------------------------------------------------------------
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use('/imagenes', express.static(path.join(__dirname, 'imagenes')));

// ---------------------------------------------------------------------------
// Archivos estáticos del frontend
// Solo Pages y Components son públicos: Services y Adapters nunca se sirven.
// config/config.js se sirve así para que los HTML lo puedan incluir con
// <script src="/config/config.js">.
// ---------------------------------------------------------------------------
app.get('/config/config.js', (_req, res) => res.sendFile(path.join(__dirname, 'config', 'config.js')));
for (const modulo of ['Seguridad', 'Clientes', 'Pedidos', 'Cancelacion', 'Pagos', 'Dashboard', 'Contenido']) {
  for (const capa of ['Pages', 'Components']) {
    app.use(`/${modulo}/${modulo}${capa}`, express.static(path.join(__dirname, modulo, modulo + capa)));
  }
}

// ---------------------------------------------------------------------------
// Ruta raíz — la página de inicio es el catálogo
// ---------------------------------------------------------------------------
app.get('/', (_req, res) => {
  res.redirect('/Pedidos/PedidosPages/PedidosCatalogo.html');
});

// ---------------------------------------------------------------------------
// Routers de módulos — se descomentan a medida que se implementan
// ---------------------------------------------------------------------------

// CU-001 a CU-003 y CU-036 — Seguridad
const SeguridadContenedor = require('./Seguridad/SeguridadContenedor');
app.use('/api/v1/seguridad', SeguridadContenedor);

// CU-004 a CU-008 — Clientes
const ClientesContenedor = require('./Clientes/ClientesContenedor');
app.use('/api/v1/clientes', ClientesContenedor);

// CU-009 a CU-019, CU-032, CU-033 y CU-035 — Pedidos
const PedidosContenedor = require('./Pedidos/PedidosContenedor');
app.use('/api/v1/pedidos', PedidosContenedor);

// CU-020 a CU-022 — Cancelación
const CancelacionContenedor = require('./Cancelacion/CancelacionContenedor');
app.use('/api/v1/cancelacion', CancelacionContenedor);

// CU-023 a CU-026, CU-034 y CU-037 — Pagos
const PagosContenedor = require('./Pagos/PagosContenedor');
app.use('/api/v1/pagos', PagosContenedor);

// CU-027 a CU-031 — Dashboard
const DashboardContenedor = require('./Dashboard/DashboardContenedor');
app.use('/api/v1/dashboard', DashboardContenedor);

// Contenido — Instagram en el panel
const ContenidoContenedor = require('./Contenido/ContenidoContenedor');
app.use('/api/v1/contenido', ContenidoContenedor);

// ---------------------------------------------------------------------------
// Health-check — útil para verificar que la API está viva
// ---------------------------------------------------------------------------
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ---------------------------------------------------------------------------
// Middleware de manejo de errores (SIEMPRE al final, después de las rutas)
// ---------------------------------------------------------------------------
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error('[error]', err.message);
  const status = err.status || err.statusCode || (
    err.name === 'MulterError'
      ? err.code === 'LIMIT_FILE_SIZE' ? 413 : 400
      : 500
  );
  const mensaje = err.code === 'LIMIT_FILE_SIZE'
    ? 'La imagen supera el límite de 4 MiB'
    : err.message || 'Error interno del servidor';
  res.status(status).json({
    ok: false,
    mensaje,
  });
});

// ---------------------------------------------------------------------------
// Arranque local. Vercel importa la aplicación como función serverless.
// ---------------------------------------------------------------------------
const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`[app] WTEU API corriendo en http://localhost:${PORT}`);
    console.log(`[app] Entorno: ${process.env.NODE_ENV || 'development'}`);
  });
}

module.exports = app;
