'use strict';

// =============================================================================
// Dashboard/DashboardServices/DashboardServices.js
// Lógica de orquestación del Dashboard (CU-024).
// Delega en los otros servicios (cross-module) para obtener las métricas.
// =============================================================================

const { obtenerMetricasPedidos, listarPedidosAdmin } = require('../../Pedidos/PedidosServices/PedidosServices');
const { obtenerMetricasClientes } = require('../../Clientes/ClientesServices/ClientesServices');
const { obtenerEficienciaPagos, obtenerMetricasVentas, obtenerMasVendidos, listarPagos } = require('../../Pagos/PagosServices/PagosServices');
const { armarExcelMensual } = require('./DashboardExcel');

async function generarResumenDashboard() {
  const metricasPedidos = await obtenerMetricasPedidos();
  const metricasVentas = await obtenerMetricasVentas();
  const clientesTotales = await obtenerMetricasClientes();
  const eficienciaPagos = await obtenerEficienciaPagos();

  return {
    ...metricasPedidos,
    ...metricasVentas,
    clientesTotales,
    eficienciaPagos
  };
}

// CU-028 — Histórico por mes: los pedidos y la plata cobrada
async function exportarReporteExcel() {
  return armarExcelMensual(await listarPedidosAdmin(), await listarPagos({ estado: 'aprobado' }), mes => obtenerMasVendidos({ meses: 1, mes }));
}

module.exports = {
  generarResumenDashboard,
  exportarReporteExcel
};
