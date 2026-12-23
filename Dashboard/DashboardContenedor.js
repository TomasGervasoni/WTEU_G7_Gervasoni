'use strict';

// =============================================================================
// Dashboard/DashboardContenedor.js — Router del módulo Dashboard
// CU-027 Dashboard, CU-028 Ventas, CU-029 Pedidos, CU-030 Clientes, CU-031 Excel
// =============================================================================
// PLACEHOLDER — se completa al implementar con el prompt 2.6.
// =============================================================================

const express = require('express');
const router = express.Router();
const DashboardAdapter = require('./DashboardAdapters/DashboardAdapter');
const { requireAuth, requireRole } = require('../Seguridad/SeguridadServices/SeguridadServices');

// CU-027: GET /           ← KPIs del dashboard principal
router.get('/', requireAuth, requireRole('administrador'), DashboardAdapter.getResumen);

// CU-028: GET /ventas?meses=1|6|12&mes=AAAA-MM   ← serie del gráfico de ventas
router.get('/ventas', requireAuth, requireRole('administrador'), DashboardAdapter.getVentas);

// CU-028: GET /mas-vendidos?meses=1|6|12&mes=AAAA-MM   ← productos más vendidos del período
router.get('/mas-vendidos', requireAuth, requireRole('administrador'), DashboardAdapter.getMasVendidos);

// CU-031: GET /exportar   ← descarga del Excel (exceljs)
router.get('/exportar', requireAuth, requireRole('administrador'), DashboardAdapter.exportarExcel);

module.exports = router;
