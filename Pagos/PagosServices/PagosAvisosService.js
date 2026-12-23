'use strict';

// =============================================================================
// Pagos/PagosServices/PagosAvisosService.js
// Avisos al celular o la computadora de los administradores cuando entra un
// pago (Web Push). El aviso viaja sin datos: el dispositivo pide el último cobro
// con la sesión del administrador, así ningún tercero ve la venta.
// =============================================================================

const crypto = require('crypto');
const pool   = require('../../config/db');

const base64url = datos => Buffer.from(datos).toString('base64url');

// Par de claves que identifica a la tienda ante los navegadores (VAPID). Sale de JWT_SECRET
// para no sumar otra variable: si ese secreto cambia, hay que volver a activar los avisos.
function claves() {
  const privada = Buffer.from(crypto.hkdfSync('sha256', process.env.JWT_SECRET, '', 'wteu-avisos-vapid', 32));
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(privada);
  const publica = ecdh.getPublicKey();
  const firma = crypto.createPrivateKey({
    format: 'jwk',
    key: { kty: 'EC', crv: 'P-256', d: base64url(privada), x: base64url(publica.subarray(1, 33)), y: base64url(publica.subarray(33)) },
  });
  return { publica: base64url(publica), firma };
}
const clavePublica = () => claves().publica;

// Solo los servicios de avisos de Chrome, Firefox, Safari y Edge
const SERVICIOS = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)\//;

async function suscribir(usuarioId, endpoint) {
  if (typeof endpoint !== 'string' || !SERVICIOS.test(endpoint)) {
    throw Object.assign(new Error('Este navegador no permite recibir avisos'), { status: 400 });
  }
  await pool.query(
    `INSERT INTO avisos_suscripciones (endpoint, usuario_id) VALUES ($1, $2)
     ON CONFLICT (endpoint) DO UPDATE SET usuario_id = EXCLUDED.usuario_id`,
    [endpoint, usuarioId]
  );
}

async function desuscribir(endpoint) {
  await pool.query(`DELETE FROM avisos_suscripciones WHERE endpoint = $1`, [endpoint]);
}

async function enviar(endpoint, { publica, firma }) {
  const contenido = [
    { typ: 'JWT', alg: 'ES256' },
    { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 3600, sub: 'https://wteu-g7-gervasoni.vercel.app' },
  ].map(parte => base64url(JSON.stringify(parte))).join('.');
  const sello = crypto.sign('sha256', Buffer.from(contenido), { key: firma, dsaEncoding: 'ieee-p1363' });
  const res = await fetch(endpoint, {
    method:  'POST',
    headers: { Authorization: `vapid t=${contenido}.${base64url(sello)}, k=${publica}`, TTL: '86400', Urgency: 'high' },
    signal:  AbortSignal.timeout(4000),
  });
  if (res.status === 404 || res.status === 410) await desuscribir(endpoint); // desinstaló o bloqueó los avisos
  else if (!res.ok) console.error('[avisos] El servicio respondió', res.status, (await res.text()).slice(0, 200));
}

// Nunca falla: un aviso que no sale no puede frenar un cobro
async function avisarCobro() {
  try {
    const { rows } = await pool.query(
      `SELECT s.endpoint FROM avisos_suscripciones s
       JOIN usuarios u ON u.id = s.usuario_id
       WHERE u.rol = 'administrador' AND u.activo`
    );
    const par = claves();
    const envios = await Promise.allSettled(rows.map(r => enviar(r.endpoint, par)));
    envios.filter(e => e.status === 'rejected').forEach(e => console.error('[avisos] No se pudo enviar:', e.reason.message));
  } catch (err) {
    console.error('[avisos]', err.message);
  }
}

async function ultimoCobro() {
  const { rows } = await pool.query(
    `SELECT pa.id, pa.monto, pa.metodo, pa.pedido_id, pe.nombre_cliente
     FROM pagos pa JOIN pedidos pe ON pe.id = pa.pedido_id
     WHERE pa.estado = 'aprobado'
     ORDER BY pa.actualizado_en DESC, pa.id DESC LIMIT 1`
  );
  return rows[0] || null;
}

module.exports = { clavePublica, suscribir, desuscribir, avisarCobro, ultimoCobro };
