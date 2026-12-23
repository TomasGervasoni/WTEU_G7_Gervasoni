'use strict';

// =============================================================================
// Pedidos/PedidosContenedor.js — Router del módulo Pedidos
// CU-009 Catálogo, CU-010 Carrito, CU-011 Generar Pedido,
// CU-012 Consultar Estado, CU-013 Listar Pedidos (admin), CU-014 Actualizar Estado
// Montado en app.js como: app.use('/api/v1/pedidos', PedidosContenedor)
// =============================================================================

const express  = require('express');
const router   = express.Router();
const adapters = require('./PedidosAdapters/PedidosAdapters');

const { requireAuth, requireRole } = require('../Seguridad/SeguridadServices/SeguridadServices');

const multer = require('multer');

// Vercel usa un sistema de archivos efímero; las imágenes se envían a Cloudinary.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype));
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// Rutas PÚBLICAS (sin autenticación)
// ─────────────────────────────────────────────────────────────────────────────

// CU-009 — Catálogo de productos (visitantes y clientes autenticados)
router.get('/productos', adapters.catalogo);

// CU-009 — Detalle de producto
router.get('/productos/:id', adapters.detalleProducto);

// ─────────────────────────────────────────────────────────────────────────────
// Rutas que REQUIEREN autenticación (cliente o admin)
// ─────────────────────────────────────────────────────────────────────────────

// CU-010 — Carrito guardado en la cuenta del usuario
router.get('/carrito', requireAuth, adapters.obtenerCarrito);

// CU-010 — Guardar carrito en servidor
router.post('/carrito', requireAuth, adapters.guardarCarrito);

// CU-011 — Generar pedido
router.post('/', requireAuth, adapters.generarPedidoAdapter);

// CU-012 — Mis pedidos (cliente)
router.get('/mis-pedidos', requireAuth, adapters.misPedidos);

// CU-012 — Detalle de un pedido del cliente
router.get('/:id', requireAuth, adapters.detallePedido);

// ─────────────────────────────────────────────────────────────────────────────
// Rutas ADMIN — requieren requireAuth + requireRole('administrador')
// ─────────────────────────────────────────────────────────────────────────────

// CU-013 — Listado admin con filtros de fecha y búsqueda
router.get('/admin/listado', requireAuth, requireRole('administrador'), adapters.listadoAdmin);

// CU-019 (admin) — Catálogo admin (activos + inactivos)
router.get('/admin/productos', requireAuth, requireRole('administrador'), adapters.catalogoAdmin);

// CU-015 (admin) — Crear producto
router.post('/admin/productos', requireAuth, requireRole('administrador'), adapters.crearProductoAdapter);

// Subir, ordenar y eliminar imagen de producto
router.post('/admin/productos/:id/imagenes', requireAuth, requireRole('administrador'), upload.single('imagen'), adapters.subirImagenProducto);
router.put('/admin/productos/:id/imagenes/orden', requireAuth, requireRole('administrador'), adapters.ordenarImagenesAdapter);
router.delete('/admin/productos/:id/imagenes/:imgId', requireAuth, requireRole('administrador'), adapters.eliminarImagenProductoAdapter);

// CU-016 (admin) — Actualizar producto
router.put('/admin/productos/:id', requireAuth, requireRole('administrador'), adapters.actualizarProductoAdapter);

// CU-014 — Cambiar estado de pedido (admin)
router.put('/admin/:id/estado', requireAuth, requireRole('administrador'), adapters.cambiarEstado);

// CU-033 — Tildar lo que ya está listo de un pedido (admin)
router.put('/admin/:id/preparacion', requireAuth, requireRole('administrador'), adapters.cambiarPreparacion);

module.exports = router;
