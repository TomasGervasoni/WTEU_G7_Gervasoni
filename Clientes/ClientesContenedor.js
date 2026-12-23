'use strict';

// =============================================================================
// Clientes/ClientesContenedor.js — Router del módulo Clientes
// CU-004 Alta, CU-005 Modificar, CU-006 Consultar, CU-007 Baja, CU-008 Historial
// Montado en app.js como: app.use('/api/v1/clientes', ClientesContenedor)
// Todos los endpoints requieren requireAuth + requireRole('administrador').
// =============================================================================

const express  = require('express');
const router   = express.Router();
const adapters = require('./ClientesAdapters/ClientesAdapters');

// Middlewares de Seguridad (RF-004)
const { requireAuth, requireRole } = require('../Seguridad/SeguridadServices/SeguridadServices');

// Todos los endpoints de Clientes son exclusivos del administrador
router.use(requireAuth, requireRole('administrador'));

// CU-006 — Listar clientes (con búsqueda opcional ?busqueda=texto)
router.get('/', adapters.listar);

// CU-006 — Consultar un cliente por ID
router.get('/:id', adapters.obtenerUno);

// CU-004 — Alta manual de cliente
router.post('/', adapters.alta);

// CU-005 — Modificar datos del cliente
router.put('/:id', adapters.modificar);

// CU-007 — Dar de baja (lógica)
router.delete('/:id', adapters.baja);

// Extensión de CU-007 — Reactivar cliente
router.put('/:id/reactivar', adapters.reactivar);

// CU-008 — Historial de pedidos del cliente
router.get('/:id/historial', adapters.historial);

module.exports = router;
