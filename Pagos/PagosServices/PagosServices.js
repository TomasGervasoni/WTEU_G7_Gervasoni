'use strict';

const crypto = require('crypto');

// =============================================================================
// Pagos/PagosServices/PagosServices.js
// Lógica de negocio del módulo Pagos (CU-023, CU-024, CU-025, CU-026).
// No conoce Express ni req/res. Accede a PostgreSQL vía pool.
// =============================================================================

const pool  = require('../../config/db');

// cross-module: Pagos necesita confirmar el pedido al aprobarse un pago,
// reutilizando la misma función de transición de PedidosServices (CU-014).
const { actualizarEstadoPedido, generarPedido, editarPedido } = require('../../Pedidos/PedidosServices/PedidosServices');

// Evita contar dos veces la plata de un pedido que ya está pago
async function exigirPedidoImpago(pedidoId) {
  const res = await pool.query(
    `SELECT COALESCE(SUM(pa.monto), 0) >= pe.total AS pagado
     FROM pedidos pe
     LEFT JOIN pagos pa ON pa.pedido_id = pe.id AND pa.estado = 'aprobado'
     WHERE pe.id = $1
     GROUP BY pe.id`,
    [pedidoId]
  );
  if (res.rows[0]?.pagado) {
    const err = new Error(`El pedido #${pedidoId} ya tiene el pago completo registrado`);
    err.status = 409;
    throw err;
  }
}

const METODOS_MANUALES = ['transferencia', 'efectivo', 'otro'];

// ─────────────────────────────────────────────────────────────────────────────
// CU-032 / CU-038 — Seña y pagos de un pedido, tal como quedan en la ventana del panel.
// Cada uno es una fila de pagos: "aprobado" si ya se cobró (suma a las ventas) o "pendiente"
// si solo se acordó. Lo que se quita queda "rechazado" en el historial.
// Devuelve si entró plata nueva y si el pedido tiene algo cobrado.
// ─────────────────────────────────────────────────────────────────────────────
async function guardarCobros(client, pedidoId, total, cobros) {
  const { rows } = await client.query(
    `SELECT id, estado, metodo, monto::float AS monto FROM pagos
     WHERE pedido_id = $1 AND (estado = 'aprobado' OR (estado = 'pendiente' AND metodo <> 'mercadopago'))`,
    [pedidoId]
  );
  const manuales  = rows.filter(r => r.metodo !== 'mercadopago');
  const cobradoMP = rows.filter(r => r.metodo === 'mercadopago').reduce((s, r) => s + r.monto, 0);

  const lista = cobros.map(c => ({ ...c, monto: Math.round(Number(c.monto) * 100) / 100, anterior: manuales.find(r => r.id === c.id) }));
  for (const c of lista) {
    if (!(c.monto > 0)) throw Object.assign(new Error('Revisá el monto de la seña y los pagos'), { status: 400 });
    if (c.metodo && !METODOS_MANUALES.includes(c.metodo)) throw Object.assign(new Error('Elegí cómo pagó el cliente'), { status: 400 });
    if (c.id && !c.anterior) {
      throw Object.assign(new Error('Los pagos cambiaron mientras editabas. Cerrá la ventana y volvé a abrir el pedido.'), { status: 409 });
    }
  }
  if (lista.length && cobradoMP + lista.reduce((s, c) => s + c.monto, 0) > total + 0.005) {
    throw Object.assign(new Error('La seña y los pagos suman más que el total del pedido'), { status: 400 });
  }

  for (const { id, monto, metodo, sena, envio } of lista) {
    const datos = [metodo || 'otro', metodo ? 'aprobado' : 'pendiente', monto];
    if (id) {
      // La fecha de la venta es la del cobro: corregir el monto no la mueve
      await client.query(
        `UPDATE pagos SET metodo = $1, estado = $2::varchar, monto = $3,
                actualizado_en = CASE WHEN estado = $2::varchar THEN actualizado_en ELSE NOW() END
         WHERE id = $4`, [...datos, id]
      );
    } else {
      await client.query(
        `INSERT INTO pagos (metodo, estado, monto, pedido_id, notas) VALUES ($1, $2, $3, $4, $5)`,
        [...datos, pedidoId, envio ? 'Envío' : sena ? 'Seña' : 'Saldo']
      );
    }
  }
  const quitados = manuales.filter(r => !lista.some(c => c.id === r.id)).map(r => r.id);
  await client.query(`UPDATE pagos SET estado = 'rechazado', actualizado_en = NOW() WHERE id = ANY($1)`, [quitados]);

  return {
    cobroNuevo: lista.some(c => c.metodo && c.anterior?.estado !== 'aprobado'),
    hayCobro:   cobradoMP > 0 || lista.some(c => c.metodo),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-032 — Registrar un pedido hecho fuera de la tienda (admin)
// Queda "confirmado" si ya se cobró la seña o el total; si no, "pendiente".
// ─────────────────────────────────────────────────────────────────────────────
async function registrarVentaManual({ adminId, datosCliente, items, envio, cobros, preparacion }) {
  let cobro;
  // cross-module: el pedido lo crea Pedidos, a nombre del admin que lo carga
  const { pedidoId, total } = await generarPedido({
    usuarioId: adminId, datosCliente, items, envio, ventaManual: true, preparacion,
    alCrear: async (client, id, totalPedido) => { cobro = await guardarCobros(client, id, totalPedido, cobros); },
  });
  if (cobro.hayCobro) await actualizarEstadoPedido(pedidoId, 'confirmado');
  return { pedidoId, total, cobroNuevo: cobro.cobroNuevo };
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-038 — Modificar pedido (admin): datos, productos, seña y pagos, todo junto o nada
// ─────────────────────────────────────────────────────────────────────────────
async function modificarPedido({ pedidoId, datosCliente, items, envio, cobros }) {
  let pedido, cobro;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // cross-module: los datos y productos los guarda Pedidos
    pedido = await editarPedido(client, { pedidoId, datosCliente, items, envio });
    cobro  = await guardarCobros(client, pedidoId, pedido.total, cobros);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  // Va después del COMMIT porque usa otra conexión y el pedido estaba bloqueado
  if (pedido.estado === 'pendiente' && cobro.hayCobro) await actualizarEstadoPedido(pedidoId, 'confirmado');
  return { pedidoId, total: pedido.total, cobroNuevo: cobro.cobroNuevo };
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-023 — Registrar pago manual (admin)
// Un administrador registra un pago recibido fuera de MercadoPago
// (transferencia, efectivo, otro). El pedido pasa a "confirmado".
// ─────────────────────────────────────────────────────────────────────────────
async function registrarPagoManual({ pedidoId, metodo, monto, notas, comprobanteUrl, adminId }) {
  const metodosPermitidos = METODOS_MANUALES;
  if (!metodosPermitidos.includes(metodo)) {
    const err = new Error(`Método de pago inválido para registro manual. Opciones: ${metodosPermitidos.join(', ')}`);
    err.status = 400;
    throw err;
  }

  // Verificar que el pedido exista y no sea un carrito
  const pedidoRes = await pool.query(
    `SELECT id, estado,
            total - (SELECT COALESCE(SUM(monto), 0) FROM pagos WHERE pedido_id = pedidos.id AND estado = 'aprobado') AS saldo
     FROM pedidos WHERE id = $1 AND estado != '__carrito__'`,
    [pedidoId]
  );
  if (pedidoRes.rows.length === 0) {
    const err = new Error('Pedido no encontrado');
    err.status = 404;
    throw err;
  }

  const pedido = pedidoRes.rows[0];
  const estadosFinales = ['entregado', 'cancelado'];
  if (estadosFinales.includes(pedido.estado)) {
    const err = new Error(`No se puede registrar un pago para un pedido en estado "${pedido.estado}"`);
    err.status = 422;
    throw err;
  }

  await exigirPedidoImpago(pedidoId);

  const montoFinal = monto != null ? Number(monto) : Number(pedido.saldo);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Insertar pago aprobado
    const pagoRes = await client.query(
      `INSERT INTO pagos (pedido_id, metodo, estado, monto, comprobante_url, notas, creado_en, actualizado_en)
       VALUES ($1, $2, 'aprobado', $3, $4, $5, NOW(), NOW())
       RETURNING *`,
      [pedidoId, metodo, montoFinal, comprobanteUrl || null, notas || null]
    );
    const pago = pagoRes.rows[0];

    // cross-module: transicionar el pedido a "confirmado" via PedidosServices
    // Solo si el pedido está en "pendiente" (evitar doble-confirmación)
    if (pedido.estado === 'pendiente') {
      await actualizarEstadoPedido(pedidoId, 'confirmado', adminId);
    }

    await client.query('COMMIT');
    return pago;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-024 — Crear preferencia de MercadoPago
// Crea una preferencia en la API de MP y devuelve init_point para redirigir al cliente.
// ─────────────────────────────────────────────────────────────────────────────
async function crearPreferenciaMercadoPago(pedidoId, usuarioId) {
  const MP_ACCESS_TOKEN = process.env.MP_ACCESS_TOKEN;
  if (!MP_ACCESS_TOKEN) {
    const err = new Error('Las credenciales de MercadoPago no están configuradas en el servidor');
    err.status = 503;
    throw err;
  }

  // Verificar que el pedido pertenece al usuario y está en estado adecuado
  const pedidoRes = await pool.query(
    `SELECT p.id, p.total, p.envio, p.estado, p.nombre_cliente, p.email,
            json_agg(
              json_build_object(
                'nombre_producto', i.nombre_producto,
                'precio_unitario', i.precio_unitario,
                'cantidad',        i.cantidad
              )
            ) AS items
     FROM pedidos p
     JOIN pedido_items i ON i.pedido_id = p.id
     WHERE p.id = $1 AND p.usuario_id = $2 AND p.estado != '__carrito__'
     GROUP BY p.id`,
    [pedidoId, usuarioId]
  );

  if (pedidoRes.rows.length === 0) {
    const err = new Error('Pedido no encontrado o no pertenece a tu cuenta');
    err.status = 404;
    throw err;
  }

  const pedido = pedidoRes.rows[0];
  if (!['pendiente'].includes(pedido.estado)) {
    const err = new Error(`Solo se puede iniciar el pago de un pedido en estado "pendiente". Estado actual: "${pedido.estado}"`);
    err.status = 422;
    throw err;
  }

  const BASE_URL = process.env.MP_BACK_URL_BASE || 'http://localhost:3000';

  // Construir items para MP a partir de los items del pedido
  const items = (pedido.items || []).map(i => ({
    title:       i.nombre_producto,
    quantity:    Number(i.cantidad),
    unit_price:  Number(i.precio_unitario),
    currency_id: 'ARS',
  }));
  if (Number(pedido.envio) > 0) items.push({ title: 'Envío', quantity: 1, unit_price: Number(pedido.envio), currency_id: 'ARS' });

  // Llamada a la API de MercadoPago v1
  const mpRes = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: {
      'Authorization':  `Bearer ${MP_ACCESS_TOKEN}`,
      'Content-Type':   'application/json',
      'X-Idempotency-Key': `wteu-pedido-${pedidoId}-${Date.now()}`,
    },
    body: JSON.stringify({
      items,
      external_reference: String(pedidoId),
      payer: {
        name:  pedido.nombre_cliente,
        email: pedido.email || 'sin-email@wteu.com',
      },
      back_urls: {
        success: `${BASE_URL}/api/v1/pagos/mp/retorno?status=success&pedido_id=${pedidoId}`,
        failure: `${BASE_URL}/api/v1/pagos/mp/retorno?status=failure&pedido_id=${pedidoId}`,
        pending: `${BASE_URL}/api/v1/pagos/mp/retorno?status=pending&pedido_id=${pedidoId}`,
      },
      // MP solo acepta auto_return con https (en localhost da error)
      ...(BASE_URL.startsWith('https://') ? { auto_return: 'approved' } : {}),
      notification_url: `${BASE_URL}/api/v1/pagos/mp/webhook?source_news=webhooks`,
    }),
  });

  if (!mpRes.ok) {
    const errBody = await mpRes.json().catch(() => ({}));
    const err = new Error(`Error al crear preferencia en MercadoPago: ${errBody.message || mpRes.status}`);
    err.status = 502;
    throw err;
  }

  const preferencia = await mpRes.json();

  // Guardar el registro de pago en nuestra BD (estado pendiente, con preference_id)
  await pool.query(
    `INSERT INTO pagos (pedido_id, metodo, estado, monto, mp_preference_id, creado_en, actualizado_en)
     VALUES ($1, 'mercadopago', 'pendiente', $2, $3, NOW(), NOW())`,
    [pedidoId, pedido.total, preferencia.id]
  );

  const esProduccion = process.env.MP_ENV === 'production';

  return {
    preference_id: preferencia.id,
    checkout_url:  esProduccion ? preferencia.init_point : preferencia.sandbox_init_point,
    init_point:    preferencia.init_point,       // URL de pago (producción)
    sandbox_init_point: preferencia.sandbox_init_point, // URL de pago (sandbox test)
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-024 — Comprobar que el aviso lo firmó MercadoPago (header x-signature)
// Sin MP_WEBHOOK_SECRET no se comprueba: el pago igual se consulta en la API de MP.
// ─────────────────────────────────────────────────────────────────────────────
function firmaWebhookValida({ firma, requestId, dataId }) {
  const secreto = process.env.MP_WEBHOOK_SECRET?.trim();
  if (!secreto) return true;

  const partes = Object.fromEntries(String(firma || '').split(',').map(p => p.trim().split('=')));
  const manifiesto = `id:${String(dataId).toLowerCase()};` +
    (requestId ? `request-id:${requestId};` : '') + `ts:${partes.ts};`;
  const esperada = crypto.createHmac('sha256', secreto).update(manifiesto).digest();
  const recibida = Buffer.from(partes.v1 || '', 'hex');
  return recibida.length === esperada.length && crypto.timingSafeEqual(recibida, esperada);
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-024 / CU-025 — Webhook de MercadoPago
// Recibe la notificación IPN/webhook de MP, consulta el estado real del pago
// via la API de MP y actualiza nuestra tabla `pagos`.
// Si el pago es aprobado → transiciona el pedido a "confirmado".
//
// TODO (pendiente conocido — AGENTS.md §8): la confirmación automática vía
// webhook requiere que el endpoint sea accesible desde internet (ngrok / Railway).
// En desarrollo local sin túnel, MP no puede enviar la notificación y este
// código nunca se ejecuta. El flujo de prueba local es: CU-025 (validar manual).
// ─────────────────────────────────────────────────────────────────────────────
async function procesarWebhookMP(body) {
  const MP_ACCESS_TOKEN = process.env.MP_ACCESS_TOKEN;

  // MP envía topic=payment y data.id con el payment_id real
  const { type, data } = body;

  if (type !== 'payment' || !data?.id) {
    // Tipo de notificación no relevante → ignorar silenciosamente
    return { procesado: false, motivo: 'tipo de notificación ignorado' };
  }

  const mpPaymentId = String(data.id);

  // Consultar el pago real en la API de MP para validar el estado
  const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(mpPaymentId)}`, {
    headers: { 'Authorization': `Bearer ${MP_ACCESS_TOKEN}` },
  });

  if (mpRes.status === 404) {
    return { procesado: false, motivo: 'el pago no existe en MP (ej. simulación del panel)' };
  }
  if (!mpRes.ok) {
    const err = new Error(`No se pudo consultar el pago ${mpPaymentId} en MP`);
    err.status = 502;
    throw err;
  }

  const mpPago = await mpRes.json();
  const { status, status_detail, external_reference } = mpPago;

  // external_reference es el pedido_id que enviamos al crear la preferencia
  const pedidoId = parseInt(external_reference, 10);
  if (isNaN(pedidoId)) {
    return { procesado: false, motivo: 'external_reference inválida' };
  }

  // Mapear estado de MP a estado interno
  const estadoInterno = status === 'approved' ? 'aprobado'
                      : status === 'rejected' || status === 'cancelled' ? 'rechazado'
                      : status === 'refunded' || status === 'charged_back' ? 'devuelto'
                      : 'en_proceso';

  let pedido;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // MP puede mandar el mismo aviso varias veces a la vez: el bloqueo los pone en fila
    const pedidoRes = await client.query(
      `SELECT estado, total FROM pedidos WHERE id = $1 FOR UPDATE`, [pedidoId]
    );
    pedido = pedidoRes.rows[0];
    if (!pedido) {
      await client.query('ROLLBACK');
      return { procesado: false, motivo: `el pedido ${pedidoId} no existe` };
    }

    // Completar el registro creado al iniciar el pago; si no hay ninguno libre, crear otro
    const datos = [pedidoId, estadoInterno, mpPago.transaction_amount, mpPaymentId, status, status_detail];
    const actualizado = await client.query(
      `UPDATE pagos
       SET estado = $2::varchar, monto = $3, mp_payment_id = $4, mp_status = $5, mp_status_detail = $6,
           -- un aviso repetido no cambia la fecha de la venta
           actualizado_en = CASE WHEN estado = $2::varchar THEN actualizado_en ELSE NOW() END
       WHERE id = (
         SELECT id FROM pagos
         WHERE pedido_id = $1 AND metodo = 'mercadopago' AND (mp_payment_id = $4 OR mp_payment_id IS NULL)
         ORDER BY mp_payment_id NULLS LAST, id DESC LIMIT 1
       )`, datos
    );
    if (actualizado.rowCount === 0) {
      await client.query(
        `INSERT INTO pagos (pedido_id, metodo, estado, monto, mp_payment_id, mp_status, mp_status_detail)
         VALUES ($1, 'mercadopago', $2, $3, $4, $5, $6)`, datos
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  // Confirmar el pedido solo si se pagó el total. Va después del COMMIT porque usa otra
  // conexión; si falla, MP reintenta el aviso y se completa.
  if (estadoInterno === 'aprobado' && pedido.estado === 'pendiente') {
    if (mpPago.currency_id !== 'ARS' || Number(mpPago.transaction_amount) < Number(pedido.total)) {
      console.error(`[webhook] Pedido ${pedidoId}: se pagó ${mpPago.transaction_amount} ${mpPago.currency_id} de ${pedido.total} ARS, no se confirma`);
      return { procesado: true, pedidoId, estadoInterno, motivo: 'el monto no cubre el pedido' };
    }
    // cross-module: usar actualizarEstadoPedido para respetar el diagrama de estados
    await actualizarEstadoPedido(pedidoId, 'confirmado', null);
    return { procesado: true, pedidoId, estadoInterno, confirmado: true };
  }
  return { procesado: true, pedidoId, estadoInterno };
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-025 — Validar pago manualmente (admin)
// Permite al admin aprobar o rechazar un pago MP pendiente sin esperar el webhook.
// ─────────────────────────────────────────────────────────────────────────────
async function validarPago(pagoId, nuevoEstado, adminId) {
  const estadosValidos = ['aprobado', 'rechazado'];
  if (!estadosValidos.includes(nuevoEstado)) {
    const err = new Error(`Estado inválido. Opciones: ${estadosValidos.join(', ')}`);
    err.status = 400;
    throw err;
  }

  const pagoRes = await pool.query(
    `SELECT id, pedido_id, estado FROM pagos WHERE id = $1`, [pagoId]
  );
  if (pagoRes.rows.length === 0) {
    const err = new Error('Pago no encontrado');
    err.status = 404;
    throw err;
  }
  const pago = pagoRes.rows[0];
  if (pago.estado === nuevoEstado) {
    const err = new Error(`El pago ya está en estado "${nuevoEstado}"`);
    err.status = 409;
    throw err;
  }
  if (nuevoEstado === 'aprobado') await exigirPedidoImpago(pago.pedido_id);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `UPDATE pagos SET estado = $1, actualizado_en = NOW() WHERE id = $2`,
      [nuevoEstado, pagoId]
    );

    // Si se aprueba → confirmar pedido (cross-module)
    if (nuevoEstado === 'aprobado') {
      const pedidoRes = await client.query(
        `SELECT estado FROM pedidos WHERE id = $1`, [pago.pedido_id]
      );
      if (pedidoRes.rows[0]?.estado === 'pendiente') {
        await actualizarEstadoPedido(pago.pedido_id, 'confirmado', adminId);
      }
    }

    await client.query('COMMIT');
    const actualizado = await pool.query(`SELECT * FROM pagos WHERE id = $1`, [pagoId]);
    return actualizado.rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-026 — Consultar historial de pagos (admin)
// Retorna todos los pagos con datos del pedido y cliente.
// Acepta filtros: estado, metodo, pedido_id.
// ─────────────────────────────────────────────────────────────────────────────
async function listarPagos({ estado, metodo, pedidoId } = {}) {
  const condiciones = ['1=1'];
  const params      = [];

  if (estado)   { params.push(estado);   condiciones.push(`pa.estado = $${params.length}`); }
  if (metodo)   { params.push(metodo);   condiciones.push(`pa.metodo = $${params.length}`); }
  if (pedidoId) { params.push(pedidoId); condiciones.push(`pa.pedido_id = $${params.length}`); }

  const res = await pool.query(
    `SELECT
       pa.id,
       pa.pedido_id,
       pa.metodo,
       pa.estado,
       pa.monto,
       pa.mp_preference_id,
       pa.mp_payment_id,
       pa.mp_status,
       pa.mp_status_detail,
       pa.comprobante_url,
       pa.notas,
       pa.creado_en,
       pa.actualizado_en,
       -- Datos del pedido
       pe.estado         AS pedido_estado,
       pe.nombre_cliente,
       pe.email          AS cliente_email
     FROM pagos pa
     JOIN pedidos pe ON pe.id = pa.pedido_id
     WHERE ${condiciones.join(' AND ')}
     ORDER BY pa.creado_en DESC`,
    params
  );

  return res.rows;
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-026 — Consultar historial de pagos de UN pedido específico (cliente)
// ─────────────────────────────────────────────────────────────────────────────
async function listarPagosPedido(pedidoId, usuarioId) {
  // Verificar que el pedido pertenece al usuario
  const check = await pool.query(
    `SELECT id FROM pedidos WHERE id = $1 AND usuario_id = $2 AND estado != '__carrito__'`,
    [pedidoId, usuarioId]
  );
  if (check.rows.length === 0) {
    const err = new Error('Pedido no encontrado o no pertenece a tu cuenta');
    err.status = 404;
    throw err;
  }

  const res = await pool.query(
    `SELECT id, metodo, estado, monto, mp_status, mp_status_detail, creado_en
     FROM pagos WHERE pedido_id = $1 ORDER BY creado_en DESC`,
    [pedidoId]
  );
  return res.rows;
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-027 — Ventas para el Dashboard: solo plata cobrada (pagos aprobados),
// en el mes en que se aprobó el pago
// ─────────────────────────────────────────────────────────────────────────────
const FECHA_VENTA = `(actualizado_en AT TIME ZONE 'America/Argentina/Buenos_Aires')`;
const MES_ACTUAL = `DATE_TRUNC('month', NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')`;

async function obtenerMetricasVentas() {
  const resVentas = await pool.query(`
    SELECT 
      SUM(CASE WHEN DATE_TRUNC('month', ${FECHA_VENTA}) = ${MES_ACTUAL} THEN monto ELSE 0 END) AS ventas_mes_actual,
      SUM(CASE WHEN DATE_TRUNC('month', ${FECHA_VENTA}) = ${MES_ACTUAL} - INTERVAL '1 month' THEN monto ELSE 0 END) AS ventas_mes_anterior
    FROM pagos
    WHERE estado = 'aprobado'
  `);
  
  const ventasMesActual = parseFloat(resVentas.rows[0].ventas_mes_actual || 0);
  const ventasMesAnterior = parseFloat(resVentas.rows[0].ventas_mes_anterior || 0);
  let crecimientoVentas = 0;
  if (ventasMesAnterior > 0) {
    crecimientoVentas = ((ventasMesActual - ventasMesAnterior) / ventasMesAnterior) * 100;
  }

  return { ventasMesActual, crecimientoVentas };
}

function validarPeriodo({ meses, mes }) {
  if (![1, 6, 12].includes(meses) || (mes && !/^20\d{2}-(0[1-9]|1[0-2])$/.test(mes))) {
    const err = new Error('Período inválido');
    err.status = 400;
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-028 — Serie del gráfico de ventas: un mes día por día (meses = 1) o los
// últimos 6 / 12 meses mes por mes. Incluye los días y meses sin ventas.
// ─────────────────────────────────────────────────────────────────────────────
async function obtenerSerieVentas({ meses, mes }) {
  validarPeriodo({ meses, mes });
  const unidad = meses === 1 ? 'day' : 'month';
  const res = await pool.query(`
    WITH fin AS (SELECT COALESCE($1::timestamp, ${MES_ACTUAL}) AS mes),
    ventas AS (
      SELECT DATE_TRUNC($3, ${FECHA_VENTA}) AS fecha, SUM(monto) AS total
      FROM pagos WHERE estado = 'aprobado' GROUP BY 1
    )
    SELECT TO_CHAR(s.fecha, 'YYYY-MM-DD') AS fecha, COALESCE(v.total, 0)::float AS total
    FROM fin
    CROSS JOIN generate_series(
      fin.mes - ($2::int - 1) * INTERVAL '1 month',
      fin.mes + INTERVAL '1 month' - INTERVAL '1 day',
      ('1 ' || $3)::interval
    ) AS s(fecha)
    LEFT JOIN ventas v ON v.fecha = s.fecha
    ORDER BY s.fecha
  `, [mes ? `${mes}-01` : null, meses, unidad]);
  return res.rows;
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-028 — Los 10 productos con más unidades vendidas en el mismo período del gráfico.
// Cuenta los pedidos cobrados y no cancelados, por la fecha en que se cobraron. Lo que
// un pedido manual describe a mano (sin producto del catálogo) se agrupa por su texto.
// ─────────────────────────────────────────────────────────────────────────────
async function obtenerMasVendidos({ meses, mes }) {
  validarPeriodo({ meses, mes });
  const res = await pool.query(`
    WITH fin AS (SELECT COALESCE($1::timestamp, ${MES_ACTUAL}) AS mes),
    cobrados AS (
      SELECT pedido_id, MIN(${FECHA_VENTA}) AS fecha
      FROM pagos WHERE estado = 'aprobado' GROUP BY pedido_id
    )
    SELECT COALESCE(pr.nombre, i.nombre_producto) AS nombre,
           SUM(i.cantidad)::int AS unidades, SUM(i.subtotal)::float AS total
    FROM fin
    JOIN cobrados c ON c.fecha >= fin.mes - ($2::int - 1) * INTERVAL '1 month'
                   AND c.fecha <  fin.mes + INTERVAL '1 month'
    JOIN pedidos p ON p.id = c.pedido_id AND p.estado != 'cancelado'
    JOIN pedido_items i ON i.pedido_id = p.id
    LEFT JOIN productos pr ON pr.id = i.producto_id
    GROUP BY i.producto_id, COALESCE(pr.nombre, i.nombre_producto)
    ORDER BY unidades DESC, total DESC, nombre
    LIMIT 10
  `, [mes ? `${mes}-01` : null, meses]);
  return res.rows;
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-027 — Métricas para el Dashboard
// ─────────────────────────────────────────────────────────────────────────────
async function obtenerEficienciaPagos() {
  const res = await pool.query(`
    SELECT 
      COUNT(*) AS total_intentos,
      SUM(CASE WHEN estado = 'aprobado' THEN 1 ELSE 0 END) AS validados
    FROM pagos
  `);
  const total = parseInt(res.rows[0].total_intentos, 10);
  const validados = parseInt(res.rows[0].validados, 10);
  if (total === 0) return 0;
  return (validados / total) * 100;
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-037 — Registrar Devolución
// Para pagos manuales de pedidos cancelados: dejan de sumar en las ventas.
// Las de MercadoPago se hacen allá y llegan solas por el webhook.
// ─────────────────────────────────────────────────────────────────────────────
async function registrarDevolucion(pagoId) {
  const res = await pool.query(
    `UPDATE pagos pa SET estado = 'devuelto', actualizado_en = NOW()
     FROM pedidos pe
     WHERE pa.id = $1 AND pe.id = pa.pedido_id
       AND pa.estado = 'aprobado' AND pa.metodo <> 'mercadopago' AND pe.estado = 'cancelado'
     RETURNING pa.*`,
    [pagoId]
  );
  if (res.rows.length === 0) {
    throw Object.assign(
      new Error('Solo se puede marcar como devuelto un pago aprobado, por fuera de Mercado Pago, de un pedido cancelado'),
      { status: 409 }
    );
  }
  return res.rows[0];
}

module.exports = {
  registrarDevolucion,
  registrarPagoManual,
  registrarVentaManual,
  modificarPedido,
  crearPreferenciaMercadoPago,
  procesarWebhookMP,
  firmaWebhookValida,
  validarPago,
  listarPagos,
  listarPagosPedido,
  obtenerMetricasVentas,
  obtenerSerieVentas,
  obtenerMasVendidos,
  obtenerEficienciaPagos,
};
