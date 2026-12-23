'use strict';

// =============================================================================
// Pagos/PagosAdapters/PagosAdapters.js
// Controladores HTTP del módulo Pagos (CU-023 a CU-026, CU-034 y CU-037).
// Solo valida el shape del request y delega al Service. No accede a la DB.
// =============================================================================

const {
  registrarPagoManual,
  registrarVentaManual,
  modificarPedido,
  crearPreferenciaMercadoPago,
  procesarWebhookMP,
  firmaWebhookValida,
  validarPago,
  registrarDevolucion,
  listarPagos,
  listarPagosPedido,
} = require('../PagosServices/PagosServices');
const avisos = require('../PagosServices/PagosAvisosService');

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/v1/pagos/admin/manual — CU-023 (admin)
// ─────────────────────────────────────────────────────────────────────────────
async function registrarManual(req, res, next) {
  try {
    const { pedido_id, metodo, monto, notas, comprobante_url } = req.body;

    if (!pedido_id || !metodo) {
      return res.status(400).json({ ok: false, mensaje: 'pedido_id y metodo son obligatorios' });
    }

    const pago = await registrarPagoManual({
      pedidoId:       parseInt(pedido_id, 10),
      metodo,
      monto:          monto != null ? parseFloat(monto) : null,
      notas:          notas || null,
      comprobanteUrl: comprobante_url || null,
      adminId:        req.usuario.id,
    });

    await avisos.avisarCobro();
    return res.status(201).json({ ok: true, pago });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/v1/pagos/mp/preferencia — CU-024 (cliente autenticado)
// ─────────────────────────────────────────────────────────────────────────────
async function crearPreferencia(req, res, next) {
  try {
    const { pedido_id } = req.body;
    if (!pedido_id) {
      return res.status(400).json({ ok: false, mensaje: 'pedido_id es obligatorio' });
    }

    const resultado = await crearPreferenciaMercadoPago(
      parseInt(pedido_id, 10),
      req.usuario.id
    );

    return res.status(200).json({ ok: true, ...resultado });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/v1/pagos/mp/webhook — CU-024 (sin auth — llamado por MP)
// ─────────────────────────────────────────────────────────────────────────────
async function webhook(req, res, next) {
  try {
    const type   = req.query.type || req.body?.type;
    const dataId = req.query['data.id'] || req.body?.data?.id;
    if (!firmaWebhookValida({ firma: req.get('x-signature'), requestId: req.get('x-request-id'), dataId })) {
      console.error('[webhook] Firma inválida, se rechaza (revisar MP_WEBHOOK_SECRET). data.id:', dataId);
      return res.status(401).json({ ok: false, mensaje: 'Firma inválida' });
    }
    const resultado = await procesarWebhookMP({ type, data: { id: dataId } });
    console.log('[webhook]', resultado);
    if (resultado.confirmado) await avisos.avisarCobro();
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[webhook] Error:', err.message);
    // Con un error MP reintenta más tarde; con 200 se perdería el pago
    return res.status(500).json({ ok: false, mensaje: 'No se pudo procesar el aviso' });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/v1/pagos/mp/retorno — CU-024 (redirect de MP tras pago)
// MP redirige al cliente aquí tras el intento de pago.
// Redirigimos al frontend con el estado.
// ─────────────────────────────────────────────────────────────────────────────
async function retornoMP(req, res) {
  const { status, pedido_id, payment_id } = req.query;
  // Confirmar en el momento, sin esperar el webhook. No se confía en la URL: el estado,
  // el monto y el pedido salen de consultar el pago en la API de MP.
  if (/^\d+$/.test(payment_id)) {
    try {
      const resultado = await procesarWebhookMP({ type: 'payment', data: { id: payment_id } });
      console.log('[retorno]', resultado);
      if (resultado.confirmado) await avisos.avisarCobro();
    } catch (err) {
      console.error('[retorno] Error:', err.message);
    }
  }
  // Redirigir a la pantalla de mis pedidos con un query param de resultado
  return res.redirect(
    `/Pedidos/PedidosPages/PedidosMisPedidos.html?pago=${status || 'pending'}&pedido=${pedido_id || ''}`
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PUT /api/v1/pagos/admin/:pagoId/validar — CU-025 (admin)
// ─────────────────────────────────────────────────────────────────────────────
async function validar(req, res, next) {
  try {
    const pagoId = parseInt(req.params.pagoId, 10);
    if (isNaN(pagoId)) {
      return res.status(400).json({ ok: false, mensaje: 'ID de pago inválido' });
    }

    const { estado } = req.body;
    if (!estado) {
      return res.status(400).json({ ok: false, mensaje: 'estado es obligatorio (aprobado | rechazado)' });
    }

    const pago = await validarPago(pagoId, estado, req.usuario.id);
    if (estado === 'aprobado') await avisos.avisarCobro();
    return res.status(200).json({ ok: true, pago });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PUT /api/v1/pagos/admin/:pagoId/devolver — CU-037 (admin)
// ─────────────────────────────────────────────────────────────────────────────
async function devolver(req, res, next) {
  try {
    const pagoId = parseInt(req.params.pagoId, 10);
    if (isNaN(pagoId)) {
      return res.status(400).json({ ok: false, mensaje: 'ID de pago inválido' });
    }
    return res.status(200).json({ ok: true, pago: await registrarDevolucion(pagoId) });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/v1/pagos/admin/historial — CU-026 (admin)
// Query params opcionales: estado, metodo, pedido_id
// ─────────────────────────────────────────────────────────────────────────────
async function historialAdmin(req, res, next) {
  try {
    const { estado, metodo, pedido_id } = req.query;
    const pagos = await listarPagos({
      estado:   estado   || null,
      metodo:   metodo   || null,
      pedidoId: pedido_id ? parseInt(pedido_id, 10) : null,
    });
    return res.status(200).json({ ok: true, pagos });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/v1/pagos/pedido/:pedidoId — CU-026 (cliente autenticado)
// ─────────────────────────────────────────────────────────────────────────────
async function historialPedido(req, res, next) {
  try {
    const pedidoId = parseInt(req.params.pedidoId, 10);
    if (isNaN(pedidoId)) {
      return res.status(400).json({ ok: false, mensaje: 'ID de pedido inválido' });
    }

    const pagos = await listarPagosPedido(pedidoId, req.usuario.id);
    return res.status(200).json({ ok: true, pagos });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/v1/pagos/admin/venta — CU-032 (admin)
// PUT  /api/v1/pagos/admin/venta/:pedidoId — CU-038 (admin)
// ─────────────────────────────────────────────────────────────────────────────
const pedidoCompleto = ({ datosCliente, items, cobros }) => datosCliente && Array.isArray(items) && Array.isArray(cobros);

async function registrarVenta(req, res, next) {
  try {
    if (!pedidoCompleto(req.body)) {
      return res.status(400).json({ ok: false, mensaje: 'datosCliente, items y cobros son obligatorios' });
    }
    const { datosCliente, items, envio, cobros, preparacion } = req.body;
    const { cobroNuevo, ...venta } = await registrarVentaManual({ adminId: req.usuario.id, datosCliente, items, envio, cobros, preparacion });
    if (cobroNuevo) await avisos.avisarCobro();
    return res.status(201).json({ ok: true, ...venta });
  } catch (err) {
    next(err);
  }
}

async function editarVenta(req, res, next) {
  try {
    const pedidoId = parseInt(req.params.pedidoId, 10);
    if (isNaN(pedidoId) || !pedidoCompleto(req.body)) {
      return res.status(400).json({ ok: false, mensaje: 'pedido, datosCliente, items y cobros son obligatorios' });
    }
    const { datosCliente, items, envio, cobros } = req.body;
    const { cobroNuevo, ...pedido } = await modificarPedido({ pedidoId, datosCliente, items, envio, cobros });
    if (cobroNuevo) await avisos.avisarCobro();
    return res.status(200).json({ ok: true, ...pedido });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// /api/v1/pagos/admin/avisos — CU-034 (admin) — Avisos de cobros en el dispositivo
// ─────────────────────────────────────────────────────────────────────────────
function claveAvisos(_req, res) {
  return res.status(200).json({ ok: true, clave: avisos.clavePublica() });
}

async function activarAvisos(req, res, next) {
  try {
    await avisos.suscribir(req.usuario.id, req.body.endpoint);
    return res.status(201).json({ ok: true });
  } catch (err) { next(err); }
}

async function desactivarAvisos(req, res, next) {
  try {
    await avisos.desuscribir(req.body.endpoint);
    return res.status(200).json({ ok: true });
  } catch (err) { next(err); }
}

async function ultimoCobro(_req, res, next) {
  try {
    return res.status(200).json({ ok: true, cobro: await avisos.ultimoCobro() });
  } catch (err) { next(err); }
}

module.exports = {
  claveAvisos,
  activarAvisos,
  desactivarAvisos,
  ultimoCobro,
  registrarManual,
  registrarVenta,
  editarVenta,
  crearPreferencia,
  webhook,
  retornoMP,
  validar,
  devolver,
  historialAdmin,
  historialPedido,
};
