'use strict';

// =============================================================================
// Pagos/PagosContenedor.js — Router del módulo Pagos
// CU-023 Pago manual, CU-024 MercadoPago, CU-025 Validar pago, CU-026 Historial
// =============================================================================

const express = require('express');
const router  = express.Router();

const adapters = require('./PagosAdapters/PagosAdapters');

// cross-module: autenticación y autorización por rol vienen de Seguridad
const { requireAuth, requireRole } = require('../Seguridad/SeguridadServices/SeguridadServices');

// ─── Rutas admin ──────────────────────────────────────────────────────────────

// CU-023 — Registrar pago manual
router.post(
  '/admin/manual',
  requireAuth,
  requireRole('administrador'),
  adapters.registrarManual
);

// CU-032 — Registrar un pedido hecho fuera de la tienda (y su cobro, si ya pagó)
router.post(
  '/admin/venta',
  requireAuth,
  requireRole('administrador'),
  adapters.registrarVenta
);

// CU-038 — Modificar un pedido: datos, productos, seña y pagos
router.put('/admin/venta/:pedidoId', requireAuth, requireRole('administrador'), adapters.editarVenta);

// CU-034 — Avisos de cobros en el dispositivo del administrador
router.get('/admin/avisos', requireAuth, requireRole('administrador'), adapters.claveAvisos);
router.post('/admin/avisos', requireAuth, requireRole('administrador'), adapters.activarAvisos);
router.delete('/admin/avisos', requireAuth, requireRole('administrador'), adapters.desactivarAvisos);
router.get('/admin/avisos/ultimo-cobro', requireAuth, requireRole('administrador'), adapters.ultimoCobro);

// CU-025 — Validar pago MP manualmente
router.put(
  '/admin/:pagoId/validar',
  requireAuth,
  requireRole('administrador'),
  adapters.validar
);

// CU-037 — Marcar como devuelto el pago de un pedido cancelado
router.put(
  '/admin/:pagoId/devolver',
  requireAuth,
  requireRole('administrador'),
  adapters.devolver
);

// CU-026 — Historial completo de pagos (admin)
router.get(
  '/admin/historial',
  requireAuth,
  requireRole('administrador'),
  adapters.historialAdmin
);

// ─── Rutas cliente ────────────────────────────────────────────────────────────

// CU-024 — Crear preferencia MercadoPago
router.post(
  '/mp/preferencia',
  requireAuth,
  adapters.crearPreferencia
);

// CU-024 — Webhook MercadoPago (sin auth — llamado por MP, no por el cliente)
router.post(
  '/mp/webhook',
  adapters.webhook
);

// CU-024 — Retorno desde MercadoPago (redirect)
router.get(
  '/mp/retorno',
  adapters.retornoMP
);

// CU-026 — Historial de pagos de un pedido específico (cliente)
router.get(
  '/pedido/:pedidoId',
  requireAuth,
  adapters.historialPedido
);

module.exports = router;
